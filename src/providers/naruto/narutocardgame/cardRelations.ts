/**
 * Liens entre cartes Naruto Card Game, Bandai 2027 (ADR-060).
 *
 * - **Même carte** : le code imprimé (`N-013`, `CP-001`), quelle que soit la
 *   sortie. Les visuels d'annonce sans code restent seuls.
 * - **Personnage** : nom d'une carte que la source type « Character »,
 *   « EX-Character » ou « Leader ».
 * - **Type et couleur** : fiches NindoDB.
 */
import {
  nameKey,
  readCataloguePrints,
  readSourceLedger,
  readSourcePage,
  relatePrints,
  type CataloguePrint,
  type SourcePage,
} from "@/providers/shared/cardCatalogue/relationPrints";
import { loadNarutoCarddassCharacterTitles } from "@/providers/naruto/narutocarddass/cardRelations";
import { createNarutoCharacters } from "@/providers/naruto/shared/characterNames";
import type { CardRelations } from "@/types/cardRelations";

import { NARUTO_CARDGAME_PACK_ID, NARUTO_CARDGAME_PROVIDER_ID } from "./pack";

const FACETS = [
  { kind: "type", label: { fr: "Type de carte", en: "Card type" } },
  { kind: "color", label: { fr: "Couleur", en: "Color" } },
] as const;
const FRENCH: Record<string, string> = {
  character: "Personnage",
  "ex-character": "Personnage EX",
  leader: "Leader",
  chakra: "Chakra",
  summon: "Invocation",
  red: "Rouge",
  blue: "Bleu",
  green: "Vert",
  yellow: "Jaune",
  purple: "Violet",
  black: "Noir",
};
const ENGLISH: Record<string, string> = {
  チャクラ: "Chakra",
  サモン: "Summon",
};
const CHARACTER_TYPES = new Set(["character", "ex-character", "leader"]);
/** `g01` est un rang de galerie, `sample19` un spécimen : aucun code. */
const PRINTED_CODE = /^(?!g\d|sample)[a-z]+\d+$/;

type NindoCard = { printKey?: string; type?: string; color?: string };

export type CardGameRelationsInput = {
  prints: readonly CataloguePrint[];
  known: readonly CataloguePrint["titles"][];
  page: SourcePage;
  nindo: readonly NindoCard[];
};

export function buildCardGameRelations({
  prints,
  known,
  page,
  nindo,
}: CardGameRelationsInput): CardRelations {
  const rows = new Map(nindo.map((row) => [row.printKey, row]));
  const typeOf = (print: CataloguePrint) => {
    const type = rows.get(print.printKey)?.type || print.category || "";
    return ENGLISH[type] ?? type;
  };
  const isCharacter = (print: CataloguePrint) =>
    CHARACTER_TYPES.has(nameKey(typeOf(print)));
  const characters = createNarutoCharacters([
    ...known,
    ...prints.filter(isCharacter).map((print) => print.titles),
  ]);
  const facet = (kind: string, word: string | undefined) =>
    word
      ? [
          {
            kind,
            key: nameKey(word),
            label: {
              ...(FRENCH[nameKey(word)] ? { fr: FRENCH[nameKey(word)] } : {}),
              en: word,
            },
          },
        ]
      : [];
  return relatePrints({
    provider: NARUTO_CARDGAME_PROVIDER_ID,
    prints,
    facets: FACETS,
    describe: (print) => {
      const coded = PRINTED_CODE.test(print.number);
      return {
        page: print.sourceUrl ? { ...page, url: print.sourceUrl } : page,
        card: {
          key: coded ? print.number : `${print.setCode}-${print.number}`,
          label: print.titles,
        },
        characters: isCharacter(print) ? characters.of(print.titles) : [],
        facets: [
          ...facet("type", typeOf(print)),
          ...facet("color", rows.get(print.printKey)?.color),
        ],
      };
    },
  });
}

export function loadCardGameRelations(): CardRelations | null {
  const file = "nindodb-cards.json";
  const prints = readCataloguePrints(NARUTO_CARDGAME_PACK_ID);
  const page = readSourcePage(NARUTO_CARDGAME_PACK_ID, file);
  const ledger = readSourceLedger<{ rows?: NindoCard[] }>(
    NARUTO_CARDGAME_PACK_ID,
    file,
  );
  if (!prints.length || !page) return null;
  return buildCardGameRelations({
    prints,
    known: loadNarutoCarddassCharacterTitles(),
    page,
    nindo: ledger?.rows ?? [],
  });
}
