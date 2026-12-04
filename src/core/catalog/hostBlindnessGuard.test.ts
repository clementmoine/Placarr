import fs from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { PROVIDER_MODULES } from "./registry";

/**
 * Le cœur ne nomme pas une source, ni par son id (`blindnessGuard.test.ts`)
 * ni par son adresse : une URL de source écrite dans `src/core/` est un
 * appel ou un tri qui devrait passer par un crochet du provider.
 *
 * Inventaire de la dette existante : il ne peut que rétrécir.
 */
const ALLOWED_HOSTS_BY_FILE: Record<string, readonly string[]> = {
  // Copie d'archive d'une source morte (règle de provenance) : infrastructure
  // partagée, pas une source.
  "src/core/enrich/citations/publicCitationUrl.ts": ["web.archive.org"],
  // Hôtes d'images de boutiques : à dériver des providers (dette connue).
  "src/core/enrich/media/scrapeCatalogImageHosts.ts": [
    "archi-chouette.fr",
    "bcd-jeux.fr",
    "cestlejeu.com",
    "didacto.com",
    "espritjeu.com",
    "fairplay-jeux.com",
    "latelierdesjeux.com",
    "le-passe-temps.com",
    "lesgentlemendujeu.com",
    "ludifolie.com",
    "ludocortex.fr",
    "monsieurde.com",
    "myludo.fr",
    "netgamesretro.com",
    "okkazeo.com",
    "philibertnet.com",
    "play-in.com",
    "tokyogamestory.com",
  ],
};

function providerHosts(): string[] {
  const hosts = new Set<string>();
  for (const mdl of PROVIDER_MODULES) {
    const url = mdl.info.websiteUrl;
    if (!url) continue;
    try {
      const host = new URL(url).hostname.replace(/^www\./, "");
      if (host.includes(".")) hosts.add(host);
    } catch {
      // URL invalide : rien à garder.
    }
  }
  return [...hosts].sort();
}

function coreSourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return coreSourceFiles(full);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)
      ? [full]
      : [];
  });
}

describe("host blindness guard", () => {
  it("le cœur n'écrit pas l'adresse d'une source", () => {
    const hosts = providerHosts();
    expect(hosts.length).toBeGreaterThan(20);
    const found: Record<string, string[]> = {};
    for (const file of coreSourceFiles(path.join(process.cwd(), "src/core"))) {
      const text = fs.readFileSync(file, "utf8");
      const rel = path.relative(process.cwd(), file).split(path.sep).join("/");
      const inFile = hosts.filter((host) =>
        new RegExp(`https?://(www\\.)?${host.replace(/\./g, "\\.")}`).test(
          text,
        ),
      );
      if (inFile.length > 0) found[rel] = inFile;
    }
    expect(found).toEqual(ALLOWED_HOSTS_BY_FILE);
  });
});
