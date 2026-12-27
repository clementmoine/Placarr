/**
 * Foils sous lesquels une même carte a été vendue (Cosmos d'un blister, Sequin
 * d'un paquet de céréales…). Écrits par la Sync
 * (`scrape/soldFoils/syncSoldFoils.ts`) ; l'exemplaire choisit le sien.
 */
import type { FoilSheetStyle } from "@/core/render/foil/types";
import {
  LIVE_PH_FINISH,
  LIVE_STD_FINISH,
} from "@/effects/pokemon/liveFinishVariants";
import { createTtlCache } from "@/lib/cache";
import { readJsonFileIfExists } from "@/lib/fs/jsonFile";
import {
  packSyncedSourcePath,
  resolvePackSyncedSourcePath,
} from "@/lib/packPaths";

import { POKEMON_PACK_ID } from "../paths";

const FILE = "sold-foils.json";
const PLAIN_FINISH = "normal";
const HOLO_FINISH = "holo";

export type SoldFoil = {
  finish: string;
  material: string;
  /** Langues où une source l'atteste. */
  langs: string[];
  /** Fiche qui l'atteste. */
  sourceUrl: string;
  /** La carte n'a pas d'autre holo : sa finition `holo` est ce foil. */
  sole?: boolean;
};

export type SoldFoilPrint = {
  /** Finitions que TCGdex donne à la carte. */
  finishes: string[];
  foils: SoldFoil[];
  /** Masque détouré par la Sync, quand le client n'en a pas pour la holo. */
  mask?: string;
  method?: string;
};

export type SoldFoilIndex = {
  version: 1;
  observedAt: string;
  prints: Record<string, SoldFoilPrint>;
};

const cache = createTtlCache<SoldFoilIndex | "none">({ ttlMs: 60_000, max: 1 });

export function soldFoilsPath(): string {
  return packSyncedSourcePath(POKEMON_PACK_ID, FILE);
}

export function clearSoldFoilsCache(): void {
  cache.clear();
}

export function soldFoilsFor(printKey: string): SoldFoilPrint | null {
  let index = cache.get(FILE);
  if (!index) {
    try {
      index =
        readJsonFileIfExists<SoldFoilIndex>(
          resolvePackSyncedSourcePath(POKEMON_PACK_ID, FILE),
        ) ?? "none";
    } catch {
      // Pas encore de Sync : aucun foil à ajouter.
      index = "none";
    }
    cache.set(FILE, index);
  }
  return index === "none" ? null : (index.prints[printKey] ?? null);
}

/** Rendu d'une carte, par finition. */
type FinishLook = {
  finishes: string[];
  finishShaders: Record<string, string>;
  finishFoilMaskUrls: Record<string, string>;
  finishSheets: Record<string, FoilSheetStyle>;
  variantImageUrls: Record<string, string>;
};

/**
 * Ajoute à `look` les foils attestés dans la langue. Sans masque de holo, rien :
 * le foil prendrait celui de la reverse. Rend la finition d'un exemplaire dont
 * le choix n'est pas noté, quand la carte n'en avait qu'une jusque-là.
 */
export function addSoldFoils(
  look: FinishLook,
  print: SoldFoilPrint,
  context: {
    language: string;
    /** La carte montre l'image du client. */
    live: boolean;
    sheetOf: (material: string) => FoilSheetStyle | null;
  },
): string | null {
  const { language, live } = context;
  const { finishes, finishShaders, finishFoilMaskUrls } = look;
  const listed = [...finishes];
  const holo = [HOLO_FINISH, LIVE_STD_FINISH].find((id) =>
    finishes.includes(id),
  );
  const holoMask = holo ? finishFoilMaskUrls[holo] : undefined;
  const borrowed = ["reverse", LIVE_PH_FINISH].some(
    (id) => !!holoMask && finishFoilMaskUrls[id] === holoMask,
  );
  // Le masque détouré est posé sur l'image du client, pas sur un scan.
  const mask = holoMask && !borrowed ? holoMask : live ? print.mask : undefined;
  if (!mask) return null;
  const drawn = holo && !borrowed ? finishShaders[holo] : undefined;
  const image = holo && look.variantImageUrls[holo];
  for (const { finish, material, langs, sole } of print.foils) {
    if (material === drawn || !langs.includes(language)) continue;
    const target = sole && holo === HOLO_FINISH ? HOLO_FINISH : finish;
    if (!finishes.includes(target)) finishes.push(target);
    finishShaders[target] = material;
    finishFoilMaskUrls[target] = mask;
    const sheet = context.sheetOf(material);
    if (sheet) look.finishSheets[target] = sheet;
    else delete look.finishSheets[target];
    if (image) look.variantImageUrls[target] = image;
  }
  const [only] = listed;
  return listed.length === 1 && finishes.length > 1 && only !== PLAIN_FINISH
    ? only!
    : null;
}
