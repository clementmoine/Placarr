/**
 * Plaque du laminé de chaque carte Live : le champ `_cc` de son
 * `MaterialManifest`. Le client charge la texture que ce champ nomme et allume
 * le laminé ; un champ vide le laisse éteint. Rangé dans
 * `data/<pack>/foil/laminates.json`, seule trace une fois les bundles purgés.
 */

import { readFileSync } from "node:fs";
import path from "node:path";

import {
  FOIL_LAMINATES_VERSION,
  laminateKey,
  laminateSeries,
  type LaminatesFile,
} from "@/effects/pokemon/laminates";
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { resetFoilMetaCache } from "@/lib/foilMetaLoad";
import { parseMaterialManifests } from "@/lib/unity/materialManifest";

import type { MaterialManifestRow } from "./extractCardTextures";

export const LAMINATES_FILE = "laminates.json";

const STANDARD_MANIFEST = "MaterialManifest";

/**
 * `MaterialManifest_sph` → `sph` ; `MaterialManifest` → `std`. Une carte qui
 * n'a pas de manifeste standard mais une illustration alternative (`_alt`) n'a
 * que celle-là : c'est sa version standard.
 */
function manifestVariant(manifest: string, hasStandard: boolean): string {
  const suffix = manifest.slice(STANDARD_MANIFEST.length + 1).toLowerCase();
  return !suffix || (suffix === "alt" && !hasStandard) ? "std" : suffix;
}

/**
 * Un relevé d'avant ce champ, complété depuis le bundle encore sur disque, sans
 * redécoder ses textures. `null` : rien à compléter.
 */
export function withLaminates(
  rows: readonly MaterialManifestRow[],
  bundlePath: string,
): MaterialManifestRow[] | null {
  if (rows.every((row) => row.laminate !== undefined)) return null;
  let manifests: ReturnType<typeof parseMaterialManifests>;
  try {
    manifests = parseMaterialManifests(readFileSync(bundlePath));
  } catch {
    // Bundle illisible : le relevé reste celui d'avant, sans laminé connu.
    return null;
  }
  if (manifests.length !== rows.length) return null;
  return rows.map((row, index) => ({
    ...row,
    manifest: manifests[index]!.name,
    laminate: manifests[index]!._cc ?? "",
  }));
}

/**
 * Ajoute ces relevés à ce que le fichier savait déjà : une carte relue
 * remplace son entrée, une carte absente cette fois garde la sienne.
 */
export function mergeLaminates(
  previous: Partial<LaminatesFile> | null,
  rows: readonly MaterialManifestRow[],
): LaminatesFile {
  const cards = { ...previous?.cards };
  const read = new Set(previous?.read ?? []);
  const standard = new Set(
    rows
      .filter((row) => row.manifest === STANDARD_MANIFEST)
      .map((row) => row.bundle),
  );
  for (const row of rows) {
    if (row.laminate === undefined || !row.manifest) continue;
    read.add(laminateSeries(row.bundle));
    const key = laminateKey(
      row.bundle,
      manifestVariant(row.manifest, standard.has(row.bundle)),
    );
    if (row.laminate) cards[key] = { foil: row.foil, plate: row.laminate };
    else delete cards[key];
  }
  return {
    version: FOIL_LAMINATES_VERSION,
    source:
      "bundle de la carte, MonoBehaviour MaterialManifest[_variante], champ _cc",
    read: [...read].sort(),
    cards: Object.fromEntries(
      Object.entries(cards).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    ),
  };
}

export function writeCardLaminates(
  foilDir: string,
  rows: readonly MaterialManifestRow[],
): number {
  const file = path.join(foilDir, LAMINATES_FILE);
  let previous: Partial<LaminatesFile> | null = null;
  try {
    previous = readJsonFileIfExists<Partial<LaminatesFile>>(file);
  } catch {
    // Illisible : réécrit.
  }
  const next = mergeLaminates(previous, rows);
  if (JSON.stringify(previous) !== JSON.stringify(next)) {
    writeJsonFile(file, next);
    resetFoilMetaCache();
  }
  return Object.keys(next.cards).length;
}
