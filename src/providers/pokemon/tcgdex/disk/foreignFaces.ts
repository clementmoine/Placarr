/**
 * Faces rangées dans le dossier d'une langue alors qu'elles en montrent une
 * autre : TCGdex sert la carte anglaise sous `/fr/` pour des séries entières.
 * Relevées par la Sync (`scrape/faceLanguage.ts`). Le fichier reste sur
 * disque ; il ne compte simplement plus comme face de cette langue.
 */
import { statSync } from "node:fs";
import path from "node:path";

import { createTtlCache } from "@/lib/cache";
import { readJsonFileIfExists } from "@/lib/fs/jsonFile";
import { packSyncedSourcePath } from "@/lib/packPaths";

import { POKEMON_PACK_ID } from "../../paths";

const FILE = "foreign-faces.json";

export type ForeignFace = {
  /** Langue que la carte montre. */
  language: string;
  /** Taille du fichier jugé : une face remplacée n'est plus celle-là. */
  size: number;
  /**
   * `text` : même texte imprimé que la face `reference`.
   * `set` : la source sert toute la série dans cette langue.
   * `curated` : relue à l'œil.
   */
  by: "text" | "set" | "curated";
  reference?: string;
};

export type ForeignFaceIndex = {
  version: 1;
  method: number;
  observedAt: string;
  /** Dernier passage par série, pour ne relire que les faces nouvelles. */
  sets: Record<
    string,
    {
      checkedAt: string;
      faces: number;
      foreign: number;
      /** Empreinte du relevé fait à l'œil, s'il cite la série. */
      ledger?: string;
    }
  >;
  /** `fr/ex7/001/art.tcgdex.webp` → langue réelle. */
  faces: Record<string, ForeignFace>;
};

const cache = createTtlCache<ForeignFaceIndex | "none">({
  ttlMs: 60_000,
  max: 4,
});

export function foreignFacesPath(): string {
  return packSyncedSourcePath(POKEMON_PACK_ID, FILE);
}

export function clearForeignFacesCache(): void {
  cache.clear();
}

export function readForeignFaces(): ForeignFaceIndex | null {
  const file = foreignFacesPath();
  const hit = cache.get(file);
  if (hit) return hit === "none" ? null : hit;
  let index: ForeignFaceIndex | null = null;
  try {
    const raw = readJsonFileIfExists<ForeignFaceIndex>(file);
    if (raw?.version === 1 && raw.faces) index = raw;
  } catch {
    // Relevé illisible : la prochaine Sync le refait.
  }
  cache.set(file, index ?? "none");
  return index;
}

/** `…/cards/fr/ex7/001` + fichier → `fr/ex7/001/art.tcgdex.webp`. */
export function faceKey(cardDir: string, file: string): string {
  return [...path.resolve(cardDir).split(path.sep).slice(-3), file].join("/");
}

/** La face montre une autre langue que celle de son dossier. */
export function isForeignPokemonFace(cardDir: string, file: string): boolean {
  const known = readForeignFaces()?.faces[faceKey(cardDir, file)];
  if (!known) return false;
  try {
    return statSync(path.join(cardDir, file)).size === known.size;
  } catch {
    return false;
  }
}
