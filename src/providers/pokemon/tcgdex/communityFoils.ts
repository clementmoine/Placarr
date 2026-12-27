/**
 * Foils d'avant 2011, dont le masque vient de la communauté. Écrits par la Sync
 * (`scrape/communityMasks/syncCommunityFoils.ts`).
 */
import { createTtlCache } from "@/lib/cache";
import { readJsonFileIfExists } from "@/lib/fs/jsonFile";
import {
  packSyncedSourcePath,
  resolvePackSyncedSourcePath,
} from "@/lib/packPaths";

import { POKEMON_PACK_ID } from "../paths";

const FILE = "community-foils.json";
const PLAIN_FINISH = "normal";
const HOLO_FINISH = "holo";
const FIRST_EDITION_FINISH = "firstEdition";

export type CommunityFoilPrint = {
  material: string;
  /** Masque servi, par langue. */
  maskUrls: Record<string, string>;
  /** Dépôts qui ont donné le masque. */
  maskFrom: { name: string; url: string }[];
  /** Part de fenêtre où les deux dépôts sont d'accord ; absente s'il est seul. */
  agreement?: number;
  /**
   * Face mesurée dans chaque langue, et sa ressemblance au scan de référence.
   * Une langue présente ici sans masque montre une autre image : pas de foil.
   */
  faces: Record<string, { file: string; similarity: number }>;
  method: string;
  /** Existe aussi sans foil : la fiche propose les deux. */
  alsoPlain?: boolean;
};

export type CommunityFoilIndex = {
  version: 1;
  observedAt: string;
  prints: Record<string, CommunityFoilPrint>;
};

const cache = createTtlCache<CommunityFoilIndex | "none">({
  ttlMs: 60_000,
  max: 1,
});

export function communityFoilsPath(): string {
  return packSyncedSourcePath(POKEMON_PACK_ID, FILE);
}

export function clearCommunityFoilsCache(): void {
  cache.clear();
}

function readCommunityFoils(): CommunityFoilIndex | null {
  const hit = cache.get(FILE);
  if (hit) return hit === "none" ? null : hit;
  let index: CommunityFoilIndex | null = null;
  try {
    index = readJsonFileIfExists<CommunityFoilIndex>(
      resolvePackSyncedSourcePath(POKEMON_PACK_ID, FILE),
    );
  } catch {
    // Pas encore de Sync : aucun foil à ajouter.
  }
  cache.set(FILE, index ?? "none");
  return index;
}

/**
 * Foil d'une carte dans une langue. Sans masque posé sur la face de cette
 * langue, rien : la carte japonaise du même numéro peut être une autre carte.
 */
export function communityFoilFor(
  printKey: string,
  lang: string,
): CommunityFoilPrint | null {
  const print = readCommunityFoils()?.prints[printKey];
  return print?.maskUrls[lang] ? print : null;
}

/**
 * Finitions d'une carte. Une recherche la rend souvent sans aucune : le masque
 * atteste la brillante.
 */
export function listedFinishes(
  finishes: readonly string[],
  print: CommunityFoilPrint | null,
): string[] {
  if (print?.alsoPlain) {
    return [...new Set([PLAIN_FINISH, ...finishes, HOLO_FINISH])];
  }
  return print && finishes.length === 0 ? [HOLO_FINISH] : [...finishes];
}

/**
 * Finitions qui portent ce foil. Une première édition brille comme la carte
 * courante, sauf si celle-ci existe aussi en version mate.
 */
export function communityFoilFinishes(finishes: readonly string[]): string[] {
  return finishes.filter(
    (finish) =>
      finish === HOLO_FINISH ||
      (finish === FIRST_EDITION_FINISH && !finishes.includes(PLAIN_FINISH)),
  );
}
