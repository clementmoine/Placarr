/**
 * Ce que Scryfall dit des tirages foil : traitement, cadre imprimé et numéro
 * Magic Online. Relevé pendant l'amorçage du catalogue, dans la même lecture du
 * fichier, et gardé dans `data/mtg/sources/scryfall-foils.json`.
 */
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { packSyncedSourcePath } from "@/lib/packPaths";

import type { ScryfallCard } from "../harvest/scryfallBulk";
import { MTG_PACK_ID } from "../pack";
import { mtgPrintKey } from "../printKey";
import type { FoilFacts } from "./maskPlan";

export type FoilFactsSource = {
  observed: string;
  /** Foil traditionnel, tirages présents sur Magic Online. */
  prints: Record<string, FoilFacts>;
  /** Tirages en surge foil. */
  surge: string[];
  /** Tirage en fracture foil → même illustration en foil traditionnel. */
  fracture?: Record<string, string>;
};

export const foilFactsPath = () =>
  packSyncedSourcePath(MTG_PACK_ID, "scryfall-foils.json");
export const readFoilFacts = () =>
  readJsonFileIfExists<FoilFactsSource>(foilFactsPath());

/** Traitements spéciaux dont l'étiquette Scryfall ne finit pas par « foil ». */
const SPECIAL_TREATMENTS = new Set([
  "doublerainbow",
  "embossed",
  "gilded",
  "glossy",
  "invisibleink",
  "neonink",
  "oilslick",
  "serialized",
  "stepandcompleat",
  "textured",
  "thick",
]);

export function foilTreatment(
  card: ScryfallCard,
): "traditional" | "surge" | "fracture" | null {
  if (!card.finishes?.includes("foil")) return null;
  const promos = card.promo_types ?? [];
  if (promos.includes("surgefoil")) return "surge";
  if (promos.includes("fracturefoil")) return "fracture";
  return promos.some((p) => p.endsWith("foil") || SPECIAL_TREATMENTS.has(p))
    ? null
    : "traditional";
}

const foilFacts = (card: ScryfallCard): FoilFacts => ({
  id: card.mtgo_id ?? 0,
  frame: card.frame ?? "",
  border: card.border_color ?? "",
  layout: card.layout ?? "",
  effects: [
    ...new Set([
      ...(card.frame_effects ?? []),
      ...(card.full_art ? ["fullart"] : []),
    ]),
  ],
  type: card.type_line ?? "",
  cost: card.mana_cost ?? "",
  colors: (card.colors ?? []).join(""),
  power: card.power != null,
  stamp: card.security_stamp ?? null,
});

export function createFoilFactsCollector() {
  const prints: FoilFactsSource["prints"] = {};
  const surge = new Set<string>();
  const fracture = new Map<string, { facts: FoilFacts; art: string }>();
  /** Extension et illustration → tirage en foil traditionnel. */
  const byArt = new Map<string, string>();
  return {
    add(card: ScryfallCard): void {
      const printKey = mtgPrintKey(card.set, card.collector_number);
      const treatment = printKey ? foilTreatment(card) : null;
      if (!printKey || !treatment) return;
      if (treatment === "surge") {
        surge.add(printKey);
        return;
      }
      const art = card.illustration_id && `${card.set}|${card.illustration_id}`;
      if (treatment === "fracture") {
        if (art) fracture.set(printKey, { facts: foilFacts(card), art });
        return;
      }
      if (art) byArt.set(art, printKey);
      // Les traductions n'ont pas de numéro : la fiche d'origine le porte.
      if (!card.mtgo_id) return;
      prints[printKey] = foilFacts(card);
    },
    finish(observed = new Date().toISOString()): FoilFactsSource {
      const twins: Record<string, string> = {};
      for (const [printKey, { facts, art }] of fracture) {
        const plain = byArt.get(art);
        if (!plain) continue;
        twins[printKey] = plain;
        // Magic Online n'a souvent qu'une fiche pour les deux tirages.
        const id = facts.id || prints[plain]?.id;
        if (id) prints[printKey] = { ...facts, id, fracture: true };
      }
      return { observed, surge: [...surge], fracture: twins, prints };
    },
  };
}

export function writeFoilFacts(source: FoilFactsSource): void {
  // Un fichier tronqué ne doit pas effacer un relevé complet.
  if (!Object.keys(source.prints).length) return;
  writeJsonFile(foilFactsPath(), source);
}
