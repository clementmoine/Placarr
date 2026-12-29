/**
 * Séries japonaises que TCGdex ne donne pas (ADR-066). Limitless liste leurs
 * cartes, TCGplayer Japon les atteste ; une série que lui seul cite n'entre pas.
 *
 * Une série ajoutée prend le code imprimé suivi de `-ja` : le Japon et
 * l'Occident ont utilisé les mêmes codes (`XY2`, `BW4`) pour d'autres cartes.
 * Une série déjà au catalogue reçoit seulement les numéros qui lui manquent.
 */
import { textMatchKey } from "@/lib/text/fold";
import type { StoredDiscoveredSet } from "@/providers/shared/setCrosswalk/discoveredSetStore";
import {
  crosswalkNumberKey,
  type CrosswalkCatalogueSet,
} from "@/providers/shared/setCrosswalk/learnSetCrosswalk";
import {
  refreshTcgplayerGroupIndex,
  TCGPLAYER_SOURCE_ID,
  type TcgplayerGroup,
  type TcgplayerGroupIndex,
} from "@/providers/shared/tcgplayerCatalogue/groupIndex";
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { pokemonSyncedSourcePath } from "@/providers/pokemon/syncedSources";

import { POKEMON_PACK_ID } from "../paths";
import {
  JAPANESE_SET_SUFFIX,
  storeJapaneseSets,
  writeDiscoveredSetPrints,
} from "./discoveredSets";
import {
  matchJapaneseGroups,
  sameCodeGroup,
  tcgplayerTitle,
  type JapaneseGroup,
  type JapaneseSet,
} from "./japaneseGroups";
import {
  LIMITLESS_JA_SOURCE_ID,
  limitlessJaLocalId,
  limitlessJaSetUrl,
  refreshLimitlessJaSets,
  type LimitlessJaSet,
} from "./scrape/limitless/japaneseSets";

const LANG = "ja";
export const TCGPLAYER_JAPAN_CATEGORY_ID = 85;
const GROUPS_FILE = "tcgplayer-groups.ja.json";
/** Part des cartes qui doit concorder pour dire « déjà au catalogue ». */
const KNOWN_SHARE = 0.5;

export function readJapaneseTcgplayerGroups(): TcgplayerGroup[] {
  return (
    readJsonFileIfExists<TcgplayerGroupIndex>(
      pokemonSyncedSourcePath(GROUPS_FILE),
    )?.groups ?? []
  );
}

async function refreshJapaneseTcgplayerGroups(
  signal?: AbortSignal,
): Promise<TcgplayerGroupIndex> {
  const file = pokemonSyncedSourcePath(GROUPS_FILE);
  const index = await refreshTcgplayerGroupIndex({
    packId: POKEMON_PACK_ID,
    categoryId: TCGPLAYER_JAPAN_CATEGORY_ID,
    // L'index international garde son propre fichier.
    persist: false,
    previous: readJsonFileIfExists<TcgplayerGroupIndex>(file),
    signal,
  });
  writeJsonFile(file, index);
  return index;
}

/** Les séries japonaises du catalogue, prêtes à rapprocher de TCGplayer. */
export function catalogueJapaneseSets(
  sets: readonly CrosswalkCatalogueSet[],
  releasedAt: (setId: string) => string | null,
): JapaneseSet[] {
  return sets.map((set) => ({
    setId: set.setId,
    code: set.setId.replace(new RegExp(`${JAPANESE_SET_SUFFIX}$`), ""),
    releasedAt: releasedAt(set.setId),
    cards: set.cards,
  }));
}

/**
 * Cartes d'une liste Limitless, une par numéro. Une reverse listée à part
 * (`1r` à côté de `1`) est le même tirage ; deux cartes différentes sous un
 * même numéro ne se départagent pas : aucune n'entre.
 */
export function uniqueCards(
  cards: LimitlessJaSet["cards"],
): { localId: string; title: string; key: string }[] {
  const titleOf = new Map(cards.map((card) => [card.number, card.title]));
  const byId = Map.groupBy(
    cards.filter(
      ({ number, title }) =>
        !/^\d+r$/.test(number) || titleOf.get(number.slice(0, -1)) !== title,
    ),
    ({ number }) => limitlessJaLocalId(number),
  );
  return [...byId].flatMap(([localId, same]) =>
    new Set(same.map((card) => card.title)).size === 1
      ? [{ localId, title: same[0]!.title, key: same[0]!.number }]
      : [],
  );
}

/** Total imprimé (`010/190`) que porte la majorité des cartes, sinon `null`. */
export function printedSetTotal(
  group: Pick<TcgplayerGroup, "cards"> | undefined,
  cardCount: number,
): number | null {
  const totals = Map.groupBy(
    group?.cards.flatMap(
      (card) => /\/\s*(\d+)$/.exec(card.number ?? "")?.[1] ?? [],
    ) ?? [],
    Number,
  );
  const [best] = [...totals].sort((a, b) => b[1].length - a[1].length);
  return best && best[1].length * 2 >= cardCount ? best[0] : null;
}

function sharedCards(
  a: readonly { localId: string; title: string }[],
  b: CrosswalkCatalogueSet,
): number {
  const titles = new Map(
    b.cards.map((card) => [
      crosswalkNumberKey(card.localId),
      textMatchKey(card.title),
    ]),
  );
  return a.filter(
    (card) =>
      titles.get(crosswalkNumberKey(card.localId)) === textMatchKey(card.title),
  ).length;
}

export type JapaneseSetPlan = {
  /** Séries nouvelles, attestées par les deux sources. */
  added: StoredDiscoveredSet[];
  /** Cartes manquantes d'une série déjà au catalogue. */
  completed: {
    setId: string;
    code: string;
    cards: { localId: string; title: string; key: string }[];
  }[];
  /** Citées par Limitless seul. */
  unattested: string[];
};

/** Décision seule, sans réseau ni écriture. */
export function planJapaneseSets(opts: {
  listed: readonly LimitlessJaSet[];
  groups: readonly TcgplayerGroup[];
  /** Séries japonaises du catalogue, sans celles que cette étape a ajoutées. */
  catalogue: readonly JapaneseSet[];
  observedAt: string;
  today?: Date;
}): JapaneseSetPlan {
  const today = opts.today ?? new Date();
  const plan: JapaneseSetPlan = { added: [], completed: [], unattested: [] };
  const listed = opts.listed.map((set) => {
    const cards = uniqueCards(set.cards);
    const setId = `${set.code.toLowerCase()}${JAPANESE_SET_SUFFIX}`;
    return { ...set, setId, cards };
  });
  const matches = matchJapaneseGroups(
    [...opts.catalogue, ...listed],
    opts.groups,
  );
  const heldByGroup = new Map(
    opts.catalogue.flatMap((set) => {
      const group = matches.get(set.setId);
      return group ? [[group.groupId, set] as const] : [];
    }),
  );
  const groupOf = new Map(opts.groups.map((group) => [group.groupId, group]));

  for (const set of listed) {
    const match: JapaneseGroup | undefined = matches.get(set.setId);
    const held =
      (match && heldByGroup.get(match.groupId)) ??
      opts.catalogue.find(
        (row) =>
          row.setId.replace(/-/g, "") === set.code.toLowerCase() ||
          // Deux decks d'une même gamme se ressemblent : TCGplayer les sépare,
          // le contenu ne sert que si l'un des deux n'y est pas reconnu.
          (!(match && matches.has(row.setId)) &&
            sharedCards(set.cards, row) >= set.cards.length * KNOWN_SHARE),
      );
    if (held) {
      const known = new Set(
        held.cards.map((card) => crosswalkNumberKey(card.localId)),
      );
      const cards = set.cards.filter(
        (card) =>
          !known.has(crosswalkNumberKey(card.localId)) &&
          // Sans numéro imprimé, rien ne dit si la carte est déjà là.
          !isUnnumbered(card.localId),
      );
      if (cards.length > 0) {
        plan.completed.push({ setId: held.setId, code: set.code, cards });
      }
      continue;
    }
    const group = match
      ? groupOf.get(match.groupId)!
      : sameCodeGroup(set, opts.groups);
    if (!group) {
      plan.unattested.push(set.code);
      continue;
    }
    const releasedAt = set.releasedAt ?? group.releasedAt;
    if (!releasedAt || !(Date.parse(releasedAt) <= today.getTime())) continue;
    plan.added.push({
      setId: set.setId,
      code: set.code,
      names: { [LANG]: set.name },
      releasedAt,
      cards: set.cards.map((card) => {
        const product = match?.products.get(card.localId);
        return {
          number: card.localId,
          titles: {
            [LANG]: card.title,
            ...(product ? { en: tcgplayerTitle(product.title) } : {}),
          },
          keys: {
            [LIMITLESS_JA_SOURCE_ID]: card.key,
            ...(product
              ? { [TCGPLAYER_SOURCE_ID]: String(product.productId) }
              : {}),
          },
        };
      }),
      evidence: [
        {
          sourceId: LIMITLESS_JA_SOURCE_ID,
          code: set.code,
          url: limitlessJaSetUrl(set.code),
          observedAt: set.observedAt,
        },
        {
          sourceId: TCGPLAYER_SOURCE_ID,
          code: String(group.groupId),
          url: `https://tcgcsv.com/tcgplayer/${TCGPLAYER_JAPAN_CATEGORY_ID}/${group.groupId}/products`,
          observedAt: opts.observedAt,
        },
      ],
    });
  }
  return plan;
}

/** Limitless range les cartes sans numéro imprimé sous `NAN1`, `NAN2`… */
export const isUnnumbered = (localId: string) => /^nan\d+$/i.test(localId);

export type JapaneseSetReport = {
  sets: number;
  cards: number;
  completed: string[];
  unattested: string[];
};

/** Étape de Sync : lit les deux listes et écrit les séries au catalogue. */
export async function syncJapaneseSets(
  opts: { signal?: AbortSignal; onProgress?: (message: string) => void } = {},
): Promise<JapaneseSetReport> {
  const { completeTcgdexSet, tcgdexReleaseDates } =
    await import("./indexStore");
  const { loadPokemonCatalogueSets } = await import("./scrape/setCrosswalks");
  const { printKeyFromTcgdexIds } = await import("./fetch");

  const listed = await refreshLimitlessJaSets(opts);
  const index = await refreshJapaneseTcgplayerGroups(opts.signal).catch(
    (error: unknown) => {
      opts.signal?.throwIfAborted();
      opts.onProgress?.(
        `TCGplayer Japon indisponible (${error instanceof Error ? error.message : error}) — liste précédente`,
      );
      return readJsonFileIfExists<TcgplayerGroupIndex>(
        pokemonSyncedSourcePath(GROUPS_FILE),
      );
    },
  );
  if (!index) return { sets: 0, cards: 0, completed: [], unattested: [] };

  const dates = tcgdexReleaseDates(LANG);
  const catalogue = catalogueJapaneseSets(
    loadPokemonCatalogueSets(LANG).filter(
      (set) => !set.setId.endsWith(JAPANESE_SET_SUFFIX),
    ),
    (setId) => dates.get(setId) ?? null,
  );
  const plan = planJapaneseSets({
    listed,
    groups: index.groups,
    catalogue,
    observedAt: index.observedAt,
  });

  let cards = 0;
  for (const set of storeJapaneseSets(plan.added)) {
    // Une série que TCGdex a publiée depuis est écrite par sa moisson.
    if (set.primaryId) continue;
    const groupId = set.evidence.find(
      (row) => row.sourceId === TCGPLAYER_SOURCE_ID,
    )?.code;
    const group = index.groups.find((row) => String(row.groupId) === groupId);
    cards += await writeDiscoveredSetPrints(
      set,
      set.code,
      printedSetTotal(group, set.cards.length),
    );
  }
  for (const { setId, code, cards: missing } of plan.completed) {
    cards += completeTcgdexSet({
      setId,
      lang: LANG,
      cards: missing.flatMap((card) => {
        const printKey = printKeyFromTcgdexIds(setId, card.localId);
        return printKey
          ? [
              {
                printKey,
                localId: card.localId,
                name: card.title,
                providerId: `${code}-${card.key}`,
              },
            ]
          : [];
      }),
    });
  }
  return {
    sets: plan.added.length,
    cards,
    completed: plan.completed.map((set) => `${set.setId} +${set.cards.length}`),
    unattested: plan.unattested,
  };
}
