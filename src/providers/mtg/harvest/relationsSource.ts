/**
 * Ce que le fichier Scryfall dit des liens entre cartes (ADR-060) : identité
 * de règles, illustrations, cartes liées, couleurs, types, formats. Relevé
 * pendant l'amorçage du catalogue, dans la même lecture du fichier, et gardé
 * dans `data/mtg/sources/scryfall-relations.json` : le fichier de Scryfall,
 * lui, est effacé après lecture.
 */
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { packSyncedSourcePath } from "@/lib/packPaths";

import { MTG_PACK_ID } from "../pack";
import { mtgPrintKey } from "../printKey";
import type { ScryfallCard } from "./scryfallBulk";

export type MtgCardFacts = {
  name: string;
  /** Nom et ligne de type d'un tirage français, tels qu'imprimés. */
  frName?: string;
  frType?: string;
  type: string;
  layout: string;
  colors: string[];
  identity: string[];
  /** Formats où la carte est jouable, même limitée à un exemplaire. */
  formats: string[];
  /** Cartes liées : `[rôle, identité de règles]`. */
  parts: [string, string][];
};

export type MtgRelationsSource = {
  observed: string;
  /** Par `oracle_id`. */
  cards: Record<string, MtgCardFacts>;
  /** Par tirage : `[oracle_id, …illustration_id]`. */
  prints: Record<string, string[]>;
};

export const mtgRelationsSourcePath = () =>
  packSyncedSourcePath(MTG_PACK_ID, "scryfall-relations.json");

export const readMtgRelationsSource = () =>
  readJsonFileIfExists<MtgRelationsSource>(mtgRelationsSourcePath());

const unique = (values: readonly (string | undefined)[]) => [
  ...new Set(values.filter((value): value is string => Boolean(value))),
];

export function createMtgRelationsCollector() {
  const cards: MtgRelationsSource["cards"] = {};
  const prints: MtgRelationsSource["prints"] = {};
  /** `all_parts` vise un tirage : il faut remonter à sa carte. */
  const oracleOfPrint = new Map<string, string>();
  const parts = new Map<string, Map<string, string>>();

  return {
    add(card: ScryfallCard): void {
      const faces = card.card_faces ?? [];
      const oracle = card.oracle_id ?? faces[0]?.oracle_id;
      const printKey = mtgPrintKey(card.set, card.collector_number);
      if (!oracle || !printKey) return;

      const known = cards[oracle];
      if (card.lang === "fr") {
        // Les tirages français suivent souvent l'anglais ; sinon, on attend.
        const target = (cards[oracle] ??= factsOf(card));
        target.frName ??= card.printed_name;
        target.frType ??= card.printed_type_line;
      } else if (!known) {
        cards[oracle] = factsOf(card);
      }

      prints[printKey] = unique([
        oracle,
        ...(prints[printKey]?.slice(1) ?? []),
        card.illustration_id,
        ...faces.map((face) => face.illustration_id),
      ]);

      if (card.lang !== "en") return;
      oracleOfPrint.set(card.id, oracle);
      for (const part of card.all_parts ?? []) {
        if (part.id === card.id) continue;
        const own = parts.get(oracle) ?? new Map<string, string>();
        own.set(part.id, part.component);
        parts.set(oracle, own);
      }
    },
    finish(observed = new Date().toISOString()): MtgRelationsSource {
      for (const [oracle, linked] of parts) {
        const seen = new Set<string>();
        for (const [printId, component] of linked) {
          const other = oracleOfPrint.get(printId);
          if (!other || other === oracle || seen.has(component + other)) {
            continue;
          }
          seen.add(component + other);
          cards[oracle]!.parts.push([component, other]);
        }
      }
      return { observed, cards, prints };
    },
  };
}

function factsOf(card: ScryfallCard): MtgCardFacts {
  const faces = card.card_faces ?? [];
  return {
    name: card.name,
    type: card.type_line ?? "",
    layout: card.layout ?? "",
    colors: unique(card.colors ?? faces.flatMap((face) => face.colors ?? [])),
    identity: card.color_identity ?? [],
    formats: Object.entries(card.legalities ?? {})
      .filter(([, status]) => status === "legal" || status === "restricted")
      .map(([format]) => format),
    parts: [],
  };
}

export function writeMtgRelationsSource(source: MtgRelationsSource): void {
  // Un fichier tronqué ne doit pas effacer un relevé complet.
  if (!Object.keys(source.prints).length) return;
  writeJsonFile(mtgRelationsSourcePath(), source);
}
