import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

/**
 * L'admin Catalogue ne nomme pas de provider (ADR-050).
 *
 * `src/lib/admin` lit ce que les modules annoncent : les packs du hub
 * (`catalog.hubPacks`) et leurs crochets (`catalog.hubHooks`). Importer un
 * provider par son dossier, c'est recâbler à la main ce que le registre sait
 * déjà — et obliger à éditer l'admin pour chaque nouvelle ligne.
 *
 * Seul `@/providers/shared/` est commun. Tout le reste est un jeu ou une
 * source.
 */
const ADMIN_DIR = path.join(process.cwd(), "src/lib/admin");
const NAMED_PROVIDER_IMPORT = /from\s+"@\/providers\/(?!shared\/)([^"]+)"/g;

/**
 * Fichiers qui importent encore un provider nommé — **vide, et fait pour le
 * rester**. La liste comptait six fichiers le jour du garde (2026-12-15) ;
 * `catalogueCards.ts`, `catalogueIdentityBrowse.ts`, les prix, les récits, le
 * lanceur d'extraction puis l'audit foil en sont sortis le même jour. Ne rien
 * y ajouter : un besoin propre à un pack se déclare par un crochet
 * (`catalog.hubHooks`).
 */
const REMAINING: Record<string, number> = {};

function namedProviderImports(): Record<string, number> {
  const found: Record<string, number> = {};
  for (const name of readdirSync(ADMIN_DIR)) {
    if (!/\.tsx?$/.test(name) || /\.test\.tsx?$/.test(name)) continue;
    const source = readFileSync(path.join(ADMIN_DIR, name), "utf8");
    const count = [...source.matchAll(NAMED_PROVIDER_IMPORT)].length;
    if (count > 0) found[name] = count;
  }
  return found;
}

describe("adminProviderBlindnessGuard", () => {
  it("n'importe aucun provider nommé", () => {
    expect(namedProviderImports()).toEqual(REMAINING);
  });
});
