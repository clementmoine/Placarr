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
 * Fichiers qui importent encore un provider nommé, avec leur nombre
 * d'imports — **liste qui doit rétrécir jusqu'à `{}`**. Le jour du garde
 * (2026-12-15), `catalogueCards.ts` venait d'en sortir avec ses 7 imports,
 * puis `catalogueIdentityBrowse.ts` avec ses 14.
 * Faire baisser un nombre : mettre la liste à jour. En ajouter : non.
 */
const REMAINING: Record<string, number> = {
  "catalogueCardPrices.ts": 1,
  "catalogueExtractRunner.ts": 1,
  "cataloguePackQueries.ts": 1,
  "foilGaps.ts": 1,
  "packStorytelling.ts": 3,
};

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
  it("n'importe aucun provider nommé hors de la liste qui rétrécit", () => {
    expect(namedProviderImports()).toEqual(REMAINING);
  });
});
