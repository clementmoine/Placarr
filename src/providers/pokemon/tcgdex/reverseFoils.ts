/**
 * Cartes reverse d'avant 2011, absentes de TCG Live. Écrites par la Sync
 * (`scrape/reverses/syncReverseFoils.ts`).
 */
import { POKEMON_OWN_NUMBERING_LOCALES } from "@/effects/pokemon/ownNumbering";
import { createTtlCache } from "@/lib/cache";
import { readJsonFileIfExists } from "@/lib/fs/jsonFile";
import {
  packSyncedSourcePath,
  resolvePackSyncedSourcePath,
} from "@/lib/packPaths";

import { POKEMON_PACK_ID } from "../paths";

const FILE = "reverse-foils.json";
export const REVERSE_FINISH = "reverse";

export type ReverseLayout = {
  material: string;
  /** Masque commun à la mise en page ; absent quand chaque carte a le sien. */
  maskUrl?: string;
};

export type ReversePrint = {
  layout: string;
  finishes: string[];
  /** Masque de cette carte : son illustration sans le Pokémon. */
  own?: {
    maskUrls: Record<string, string>;
    faces: Record<string, { file: string; similarity: number }>;
    method: string;
  };
};

export type ReverseFoilIndex = {
  version: 1;
  observedAt: string;
  layouts: Record<string, ReverseLayout>;
  /** Mise en page et finitions attestées de chaque carte. */
  prints: Record<string, ReversePrint>;
};

export type ReverseFoil = {
  material: string;
  maskUrl: string;
  finishes: readonly string[];
};

const cache = createTtlCache<ReverseFoilIndex | "none">({
  ttlMs: 60_000,
  max: 1,
});

export function reverseFoilsPath(): string {
  return packSyncedSourcePath(POKEMON_PACK_ID, FILE);
}

export function clearReverseFoilsCache(): void {
  cache.clear();
}

export function readReverseFoils(): ReverseFoilIndex | null {
  const hit = cache.get(FILE);
  if (hit) return hit === "none" ? null : hit;
  let index: ReverseFoilIndex | null = null;
  try {
    index = readJsonFileIfExists<ReverseFoilIndex>(
      resolvePackSyncedSourcePath(POKEMON_PACK_ID, FILE),
    );
  } catch {
    // Pas encore de Sync : aucune reverse à ajouter.
  }
  cache.set(FILE, index ?? "none");
  return index;
}

/** Même numéro, autre carte au Japon : la reverse occidentale n'y vaut rien. */
export function reverseFoilFor(
  printKey: string,
  lang: string,
): ReverseFoil | null {
  if ((POKEMON_OWN_NUMBERING_LOCALES as readonly string[]).includes(lang)) {
    return null;
  }
  const index = readReverseFoils();
  const print = index?.prints[printKey];
  const layout = print && index?.layouts[print.layout];
  const maskUrl = layout?.maskUrl ?? print?.own?.maskUrls[lang];
  return layout && maskUrl
    ? { material: layout.material, maskUrl, finishes: print.finishes }
    : null;
}

/** Finitions de la carte, avec celles que son relevé atteste. */
export function withReverseFinishes(
  finishes: readonly string[],
  reverse: ReverseFoil | null,
): string[] {
  return reverse
    ? [...new Set([...reverse.finishes, ...finishes])]
    : [...finishes];
}
