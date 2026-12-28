/**
 * Liens entre cartes Pokémon : lit ce que la Sync vient d'écrire (fiches TCGdex,
 * catalogue, illustrations mesurées, decks) et le passe aux règles de
 * `relations/buildRelations.ts`.
 */
import { listLiveBundles } from "./relations/liveBundles";
import {
  readSetCrosswalk,
  type StoredSetCrosswalk,
} from "@/providers/shared/setCrosswalk/store";
import {
  crosswalkNumberKey,
  crosswalkTitlesAgree,
} from "@/providers/shared/setCrosswalk/learnSetCrosswalk";
import type { CardRelations } from "@/types/cardRelations";

import { POKEMON_PACK_ID } from "../paths";
import {
  CARD_FACT_LANGUAGES,
  readTcgdexCardFacts,
  type CardFactLanguage,
  type TcgdexCardFacts,
} from "./cardFacts";
import { listTcgdexRowsForLanguage, tcgdexSetNames } from "./indexStore";
import {
  buildPokemonRelations,
  type MeasuredReprint,
  type PokemonDeckInput,
  type PokemonRelationPrint,
} from "./relations/buildRelations";
import { readReprintFoils } from "./reprintFoils";
import {
  CAMEOS_URL,
  ELITEFOURUM_PROVIDER,
  matchCameoPrints,
  readPokemonCameos,
} from "./scrape/elitefourum/cameos";
import {
  readLimitlessDecks,
  type LimitlessDeckLedger,
} from "./scrape/limitless/tournamentDecks";
import { readPokemontcgCardIndex } from "./scrape/pokemontcg/cardIndex";
import {
  readPokemontcgDecks,
  type PokemontcgDeckLedger,
} from "./scrape/pokemontcg/decks";
import {
  POKEMONTCG_CROSSWALK_SOURCE,
  pokemonSetAbbrHints,
} from "./scrape/setCrosswalks";

/** Un tirage du catalogue avec le numéro et la série qui servent aux decks. */
export type DeckPrint = PokemonRelationPrint & {
  setId: string;
  localId: string;
};

const refKey = (setId: string, number: string) =>
  `${setId.toLowerCase()}|${crosswalkNumberKey(number)}`;

export function officialDecks(
  ledger: PokemontcgDeckLedger | null,
  links: StoredSetCrosswalk["links"],
  prints: readonly DeckPrint[],
): PokemonDeckInput[] {
  const setsOf = Map.groupBy(links, (link) => link.code);
  const byRef = new Map(
    prints.map((print) => [refKey(print.setId, print.localId), print.printKey]),
  );
  return Object.values(ledger?.sets ?? {})
    .flat()
    .map((deck) => ({
      key: `pokemontcg-${deck.id.toLowerCase()}`,
      name: { en: deck.name },
      url: deck.url,
      cards: deck.cards.flatMap(({ id, count }) => {
        const cut = id.lastIndexOf("-");
        const printKey = (setsOf.get(id.slice(0, cut)) ?? [])
          .map(({ setId }) => byRef.get(refKey(setId, id.slice(cut + 1))))
          .find(Boolean);
        return printKey ? [{ printKey, quantity: count }] : [];
      }),
      proof: {
        provider: POKEMONTCG_CROSSWALK_SOURCE,
        basis: "source" as const,
        observedAt: ledger!.observedAt,
        confidence: 0.95,
        url: deck.url,
      },
    }));
}

/** « Psychic Energy » chez Limitless, « Basic Psychic Energy » sur la fiche. */
const sameTitle = (ours: string, theirs: string) =>
  crosswalkTitlesAgree(ours, theirs) ||
  crosswalkTitlesAgree(ours, `Basic ${theirs}`);

/** Le code de série se partage (galeries) : le titre confirme la carte. */
export function tournamentDecks(
  ledger: LimitlessDeckLedger | null,
  codes: readonly { setId: string; code: string }[],
  prints: readonly DeckPrint[],
): PokemonDeckInput[] {
  const setsOf = Map.groupBy(codes, ({ code }) => code.toUpperCase());
  const byRef = new Map(
    prints.map((print) => [refKey(print.setId, print.localId), print]),
  );
  return (ledger?.tournaments ?? []).flatMap((tournament) =>
    tournament.decks.map((deck) => ({
      key: `limitless-${tournament.id}-${deck.placing}`,
      name: {
        fr: `${deck.name} · ${deck.placing === 1 ? "1er" : `${deck.placing}e`} sur ${tournament.players} · ${tournament.name}`,
        en: `${deck.name} · #${deck.placing} of ${tournament.players} · ${tournament.name}`,
      },
      url: deck.url,
      format: tournament.format ? { en: tournament.format } : null,
      publishedAt: tournament.date || null,
      cards: deck.cards.flatMap(({ set, number, name, count }) => {
        const print = (setsOf.get(set.toUpperCase()) ?? [])
          .map(({ setId }) => byRef.get(refKey(setId, number)))
          .find((row) => row && sameTitle(row.names.en ?? "", name));
        return print ? [{ printKey: print.printKey, quantity: count }] : [];
      }),
      proof: {
        provider: "limitless",
        basis: "source" as const,
        observedAt: tournament.observedAt,
        confidence: 0.95,
        url: deck.url,
      },
    })),
  );
}

/** Tirages du catalogue, un seul par `printKey`, titres par langue. */
function cataloguePrints(): DeckPrint[] {
  const prints = new Map<string, DeckPrint>();
  for (const lang of CARD_FACT_LANGUAGES) {
    for (const row of listTcgdexRowsForLanguage(lang)) {
      const { printKey, providerId, setId, localId } = row;
      const print = prints.get(printKey) ?? {
        printKey,
        providerId,
        setId,
        localId,
        names: {},
      };
      print.names[lang] = row.name;
      prints.set(printKey, print);
    }
  }
  return [...prints.values()];
}

/** Illustrations que la Sync des foils a reconnues chez TCG Live. */
function measuredReprints(prints: readonly DeckPrint[]): MeasuredReprint[] {
  const index = readReprintFoils();
  const wanted = Object.entries(index?.prints ?? {}).flatMap(
    ([printKey, { foil, sourceUrl }]) =>
      foil ? [{ printKey, foil, sourceUrl }] : [],
  );
  const printOf = listLiveBundles(
    prints,
    new Set(wanted.map(({ foil }) => foil.reprintOf)),
  );
  return wanted.flatMap(({ printKey, foil, sourceUrl }) => {
    const sameAs = printOf.get(foil.reprintOf);
    return sameAs && sameAs !== printKey
      ? [
          {
            printKey,
            sameAs,
            similarity: foil.similarity,
            observedAt: index!.observedAt,
            url: sourceUrl,
          },
        ]
      : [];
  });
}

export function loadPokemonRelations(): CardRelations | null {
  const facts: Partial<Record<CardFactLanguage, TcgdexCardFacts>> = {};
  for (const lang of CARD_FACT_LANGUAGES) {
    const known = readTcgdexCardFacts(lang);
    if (known) facts[lang] = known;
  }
  const prints = cataloguePrints();
  if (!facts.en || !prints.length) return null;
  const crosswalk = readSetCrosswalk(
    POKEMON_PACK_ID,
    POKEMONTCG_CROSSWALK_SOURCE,
    "en",
  );
  const links = crosswalk?.links ?? [];
  // Codes imprimés sur les cartes : ceux de TCGdex, puis de pokemontcg.io.
  const setsOf = Map.groupBy(links, (link) => link.code);
  const codes = [
    ...pokemonSetAbbrHints(),
    ...(readPokemontcgCardIndex()?.sets ?? []).flatMap(({ code, ptcgoCode }) =>
      ptcgoCode
        ? (setsOf.get(code) ?? []).map(({ setId }) => ({
            setId,
            code: ptcgoCode,
          }))
        : [],
    ),
  ];
  const cameos = readPokemonCameos();
  return buildPokemonRelations({
    facts,
    catalogue: prints,
    reprints: measuredReprints(prints),
    cameos: matchCameoPrints(
      cameos?.cards ?? [],
      tcgdexSetNames("en"),
      prints,
    ).map((cameo) => ({
      ...cameo,
      provider: ELITEFOURUM_PROVIDER,
      observedAt: cameos!.observedAt,
      url: CAMEOS_URL,
    })),
    decks: [
      ...officialDecks(readPokemontcgDecks(), links, prints),
      ...tournamentDecks(readLimitlessDecks(), codes, prints),
    ],
  });
}
