/**
 * Finitions des séries que TCGdex ne décrit pas et dont le foil manque à TCG
 * Live, écrites par la Sync (`scrape/reprints/syncReprintFoils.ts`).
 */
import { createTtlCache } from "@/lib/cache";
import { readJsonFile } from "@/lib/fs/jsonFile";
import {
  packSyncedSourcePath,
  resolvePackSyncedSourcePath,
} from "@/lib/packPaths";

import { POKEMON_PACK_ID } from "../paths";

const FILE = "reprint-foils.json";
/** Rangé à part : le japonais partage des clés avec d'autres cartes (ADR-062). */
const JAPANESE_FILE = "reprint-foils.ja.json";

const fileOf = (lang?: string | null) =>
  lang?.trim().toLowerCase() === "ja" ? JAPANESE_FILE : FILE;

export type ReprintFoilPrint = {
  /** Finitions attestées, au vocabulaire du catalogue (`normal`, `holo`…). */
  finishes: string[];
  /** Fiche qui atteste ces finitions. */
  sourceUrl: string;
  /** Date du dernier rapprochement avec TCG Live (cartes japonaises). */
  checkedAt?: string;
  /** Rendu du foil, quand la face et le masque ont été reconstitués. */
  foil?: {
    finish: string;
    material: string;
    /** Version du calcul qui a écrit la face et le masque. */
    method?: number;
    /** Carte TCG Live qui porte la même illustration, et sa ressemblance. */
    reprintOf: string;
    similarity: number;
    /** D'où viennent les zones brillantes. */
    maskFrom?: ReprintMaskSource;
    /** Masque servi, par langue. */
    maskUrls: Record<string, string>;
  };
  /** Pourquoi une carte brillante garde son scan, sans foil. */
  refusal?: {
    reason: ReprintRefusal;
    method: number;
    checkedAt: string;
    /** Meilleure ressemblance trouvée, même insuffisante. */
    closest?: string;
  };
};

export type ReprintMaskSource =
  /** Masque dessiné par l'éditeur pour cette illustration. */
  | { kind: "official"; card: string }
  /** Mesuré sur ces scans. */
  | { kind: "scan"; scans: string[] }
  /** Mesuré pour une autre carte de la même illustration. */
  | { kind: "print"; printKey: string };

/** `no-reprint` : carte absente de TCG Live, ou seulement dans un autre type,
 *  donc pas d'image nette.
 *  `no-attested-foil` : aucune source ne nomme le motif de foil de la série.
 *  `no-visible-foil` : aucun masque officiel, et aucun scan ne montre le foil. */
export type ReprintRefusal =
  "no-reprint" | "no-visible-foil" | "no-stamp" | "no-attested-foil";

export type ReprintFoilIndex = {
  version: 1;
  observedAt: string;
  prints: Record<string, ReprintFoilPrint>;
};

const cache = createTtlCache<ReprintFoilIndex | "none">({
  ttlMs: 60_000,
  max: 2,
});

export function reprintFoilsPath(): string {
  return packSyncedSourcePath(POKEMON_PACK_ID, FILE);
}

export function japaneseFoilsPath(): string {
  return packSyncedSourcePath(POKEMON_PACK_ID, JAPANESE_FILE);
}

export function clearReprintFoilsCache(): void {
  cache.clear();
}

export function readReprintFoils(
  lang?: string | null,
): ReprintFoilIndex | null {
  const file = fileOf(lang);
  const hit = cache.get(file);
  if (hit) return hit === "none" ? null : hit;
  let index: ReprintFoilIndex | null = null;
  try {
    const raw = readJsonFile<ReprintFoilIndex>(
      resolvePackSyncedSourcePath(POKEMON_PACK_ID, file),
    );
    if (raw?.version === 1 && raw.prints) index = raw;
  } catch {
    // Pas encore de Sync : aucune finition à ajouter.
  }
  cache.set(file, index ?? "none");
  return index;
}

export function reprintFoilFor(
  printKey: string,
  lang?: string | null,
): ReprintFoilPrint | null {
  return readReprintFoils(lang)?.prints[printKey] ?? null;
}
