/**
 * Liens entre cartes Bleach Soul Card Battle (ADR-060).
 *
 * - **Même carte** : la référence imprimée (`A-001`). Les numéros français et
 *   japonais ne se recouvrent pas : aucune source ne les rapproche.
 * - **Personnage** : nom d'une carte que le relevé type « âme » (ソウル), promo
 *   exceptée. Le duo « 志波 空鶴＆兕丹坊 » donne des liens **déduits**.
 * - **Type** : champ du relevé.
 * - **Decks** : les deux starters français, quantités de carddass.fr.
 */
import {
  nameKey,
  readCataloguePrints,
  readSealedDecks,
  readSourceLedger,
  relatePrints,
  withSealedDecks,
  type CataloguePrint,
  type SealedDeck,
  type SourcePage,
} from "@/providers/shared/cardCatalogue/relationPrints";
import type { CardRelations } from "@/types/cardRelations";

import { BLEACH_SCB_PACK_ID, BLEACH_SCB_PROVIDER_ID } from "./pack";

const FACETS = [
  { kind: "type", label: { fr: "Type de carte", en: "Card type" } },
] as const;
const SOUL = { key: "soul", fr: "Âme", ja: "ソウル" };
const BATTLE = { key: "battle", fr: "Combat", ja: "バトル" };
const EVENT = { key: "event", fr: "Événement", ja: "イベント" };
const ZANPAKUTO = { key: "zanpakuto", fr: "Zanpakutô", ja: "斬魄刀" };
/** Mots du relevé français, puis japonais. */
const TYPES: Record<string, { key: string; fr: string; ja: string }> = {
  ame: SOUL,
  combat: BATTLE,
  evenement: EVENT,
  zanpakuto: ZANPAKUTO,
  メインソウル: SOUL,
  ペアメインソウル: SOUL,
  ブラストソウル: SOUL,
  アシストソウル: SOUL,
  バンカイソウル: SOUL,
  バトル: BATTLE,
  イベント: EVENT,
  斬魄刀: ZANPAKUTO,
  アビリティ: { key: "ability", fr: "Capacité", ja: "アビリティ" },
};
/** Page des starters et des cartes françaises, copie Wayback. */
const FRENCH_CATALOGUE =
  "https://web.archive.org/web/20081119171941/http://www.carddass.fr/bleach/catalogue_S1_Bleach.html";

export type BleachLedger = {
  url: string;
  observed: string;
  cards: { set?: string; number?: string; type?: string }[];
};

type BleachRow = {
  type: (typeof TYPES)[string] | undefined;
  page: SourcePage;
};

export function buildBleachRelations({
  prints,
  ledgers,
  decks,
}: {
  prints: readonly CataloguePrint[];
  /** Relevé français, puis japonais. */
  ledgers: readonly BleachLedger[];
  decks: readonly SealedDeck[];
}): CardRelations {
  const rows = new Map<string, BleachRow>(
    [...ledgers].reverse().flatMap(({ url, observed, cards }) =>
      cards.map(
        (card) =>
          [
            `${card.set}-${card.number}`,
            {
              type: TYPES[card.type ?? ""],
              page: { url, observed: new Date(observed).toISOString() },
            },
          ] as const,
      ),
    ),
  );
  const fallback = {
    url: ledgers[0]!.url,
    observed: new Date(ledgers[0]!.observed).toISOString(),
  };
  const relations = relatePrints({
    provider: BLEACH_SCB_PROVIDER_ID,
    prints,
    facets: FACETS,
    describe: (print) => {
      const key = `${print.setCode}-${print.number}`;
      const row = rows.get(key);
      const lang = print.titles.fr ? "fr" : "ja";
      const names = (print.titles[lang] ?? "").split(/\s*[&＆]\s*/);
      return {
        page: row?.page ?? fallback,
        card: {
          key,
          label: names[0] ? print.titles : { en: key.toUpperCase() },
        },
        characters:
          row?.type === SOUL && names[0]
            ? names.map((name) => ({
                key: nameKey(name),
                label: { [lang]: name },
                basis:
                  names.length > 1 ? ("deduced" as const) : ("source" as const),
                confidence: names.length > 1 ? 0.8 : 0.95,
              }))
            : [],
        facets: row?.type
          ? [
              {
                kind: "type",
                key: row.type.key,
                label: { fr: row.type.fr, ja: row.type.ja },
              },
            ]
          : [],
      };
    },
  });
  return withSealedDecks(relations, {
    provider: BLEACH_SCB_PROVIDER_ID,
    observed: fallback.observed,
    decks,
    pageOf: () => FRENCH_CATALOGUE,
  });
}

export function loadBleachRelations(): CardRelations | null {
  const prints = readCataloguePrints(BLEACH_SCB_PACK_ID);
  const ledgers = [
    "carddass-fr-bleach.json",
    "soul-card-battle-ja.json",
  ].flatMap(
    (file) => readSourceLedger<BleachLedger>(BLEACH_SCB_PACK_ID, file) ?? [],
  );
  if (!prints.length || !ledgers.length) return null;
  return buildBleachRelations({
    prints,
    ledgers: ledgers.map((ledger) =>
      ledger.cards.some((card) => card.type === "ame")
        ? { ...ledger, url: FRENCH_CATALOGUE }
        : ledger,
    ),
    decks: readSealedDecks(BLEACH_SCB_PACK_ID),
  });
}
