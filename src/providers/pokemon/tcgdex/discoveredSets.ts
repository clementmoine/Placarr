/**
 * Séries Pokémon que TCGdex ne publie pas encore (McDonald's 2026…), ajoutées
 * quand PokéCardex (FR) et TCGplayer (EN) les listent carte pour carte
 * (ADR-059). Le provider fournit les deux listes ; la règle est partagée.
 *
 * L'identifiant du set est le code imprimé sur les cartes. Si TCGdex publie la
 * série plus tard, `adoptPublishedTcgdexSet` garde cet identifiant : les cartes
 * déjà rangées ne changent pas de clé et rien n'est en double.
 *
 * Les séries japonaises (`japaneseSets.ts`) sont rangées dans le même fichier.
 */
import { createTtlCache } from "@/lib/cache";
import {
  crosswalkNumberKey,
  crosswalkTitleKey,
  type CrosswalkCatalogueSet,
} from "@/providers/shared/setCrosswalk/learnSetCrosswalk";
import {
  discoverSetsByTwoLists,
  type SetListWitness,
} from "@/providers/shared/setCrosswalk/discoverSets";
import {
  matchDiscoveredSet,
  mergeDiscoveredSets,
  readDiscoveredSets,
  writeDiscoveredSets,
  type StoredDiscoveredSet,
} from "@/providers/shared/setCrosswalk/discoveredSetStore";
import {
  readTcgplayerGroupIndex,
  refreshTcgplayerGroupIndex,
  TCGPLAYER_SOURCE_ID,
  tcgplayerSetWitness,
} from "@/providers/shared/tcgplayerCatalogue/groupIndex";

import { POKEMON_PACK_ID } from "../paths";

export const TCGPLAYER_CATEGORY_ID = 3;
const LIST_LANG = "fr";
const WITNESS_LANG = "en";

/** Fin d'identifiant d'une série japonaise ajoutée par la Sync. */
export const JAPANESE_SET_SUFFIX = "-ja";

const isJapanese = (set: StoredDiscoveredSet) =>
  set.setId.endsWith(JAPANESE_SET_SUFFIX);

type SetIndex = {
  sets: StoredDiscoveredSet[];
  bySetId: Map<string, StoredDiscoveredSet>;
  byPrimaryId: Map<string, StoredDiscoveredSet>;
  /** Numéro rangé, par série puis par numéro normalisé ; rempli à la demande. */
  numbers: Map<string, Map<string, string>>;
};

const cache = createTtlCache<SetIndex>({ ttlMs: 60_000, max: 1 });

/** Consulté pour chaque clé de tirage : lu par index, jamais par balayage. */
function setIndex(): SetIndex {
  const hit = cache.get(POKEMON_PACK_ID);
  if (hit) return hit;
  const sets = readDiscoveredSets(POKEMON_PACK_ID);
  const index: SetIndex = {
    sets,
    bySetId: new Map(sets.map((set) => [set.setId, set])),
    byPrimaryId: new Map(
      sets.flatMap((set) => (set.primaryId ? [[set.primaryId, set]] : [])),
    ),
    numbers: new Map(),
  };
  cache.set(POKEMON_PACK_ID, index);
  return index;
}

export function discoveredPokemonSets(): StoredDiscoveredSet[] {
  return setIndex().sets;
}

/** Série du catalogue que TCGdex ne publie pas : inutile de l'y chercher. */
export function isUnpublishedDiscoveredSet(setId: string): boolean {
  const set = setIndex().bySetId.get(setId.trim().toLowerCase());
  return set != null && !set.primaryId;
}

function store(sets: readonly StoredDiscoveredSet[]): void {
  writeDiscoveredSets(POKEMON_PACK_ID, sets);
  cache.clear();
}

/** Identifiant local d'un set que TCGdex a publié après sa découverte. */
export function discoveredLocalSetId(remoteId: string): string | null {
  return setIndex().byPrimaryId.get(remoteId)?.setId ?? null;
}

/** Identifiant TCGdex d'un set découvert avant d'être publié. */
export function discoveredRemoteSetId(setId: string): string | null {
  return setIndex().bySetId.get(setId)?.primaryId ?? null;
}

/**
 * Numéro sous lequel la carte est déjà rangée : TCGdex écrit `1` là où la
 * carte porte `001`, et la clé d'un tirage ne doit pas changer.
 */
export function discoveredLocalId(setId: string, localId: string): string {
  const { bySetId, numbers } = setIndex();
  const set = bySetId.get(setId);
  if (!set) return localId;
  let known = numbers.get(setId);
  if (!known) {
    known = new Map(
      set.cards.map(({ number }) => [crosswalkNumberKey(number), number]),
    );
    numbers.set(setId, known);
  }
  return known.get(crosswalkNumberKey(localId)) ?? localId;
}

/**
 * TCGdex vient de publier un set encore inconnu : s'il s'agit d'une série déjà
 * découverte, retient le lien et rend son identifiant local.
 */
export function adoptPublishedTcgdexSet(opts: {
  remoteSetId: string;
  lang: string;
  cards: readonly { number: string; title: string }[];
}): string | null {
  const sets = discoveredPokemonSets();
  const match = matchDiscoveredSet(sets, opts);
  if (!match) return null;
  const primaryId = opts.remoteSetId.trim().toLowerCase();
  store(sets.map((set) => (set === match ? { ...set, primaryId } : set)));
  return match.setId;
}

/** Titres anglais connus d'un titre français, lus dans le catalogue. */
export function buildTitleTranslator(
  from: readonly CrosswalkCatalogueSet[],
  to: readonly CrosswalkCatalogueSet[],
): (title: string) => string[] {
  const cardKey = (setId: string, localId: string) => `${setId}\0${localId}`;
  const target = new Map(
    to.flatMap((set) =>
      set.cards.map((card) => [cardKey(set.setId, card.localId), card.title]),
    ),
  );
  const out = new Map<string, Set<string>>();
  for (const set of from) {
    for (const card of set.cards) {
      const title = target.get(cardKey(set.setId, card.localId));
      if (!title) continue;
      const key = crosswalkTitleKey(card.title);
      out.set(key, (out.get(key) ?? new Set()).add(title));
    }
  }
  return (title) => [...(out.get(crosswalkTitleKey(title)) ?? [])];
}

/** Séries découvertes avec les listes déjà lues (sans réseau). */
export function findDiscoveredPokemonSets(opts: {
  list: SetListWitness;
  witness: SetListWitness;
  catalogueFr: readonly CrosswalkCatalogueSet[];
  catalogueEn: readonly CrosswalkCatalogueSet[];
  stored: readonly StoredDiscoveredSet[];
  today?: Date;
}): StoredDiscoveredSet[] {
  // Une série découverte n'est pas une preuve contre elle-même.
  const own = new Set(
    opts.stored.filter((set) => !set.primaryId).map((set) => set.setId),
  );
  const catalogue = [...opts.catalogueFr, ...opts.catalogueEn].filter(
    (set) => !own.has(set.setId),
  );
  const found = discoverSetsByTwoLists({
    left: opts.list,
    right: opts.witness,
    catalogueSets: catalogue,
    translate: buildTitleTranslator(opts.catalogueFr, opts.catalogueEn),
    today: opts.today,
  });
  return mergeDiscoveredSets(
    opts.stored,
    found,
    new Set(catalogue.map((set) => set.setId)),
  );
}

/** Page qui atteste une carte ajoutée par nous, sinon celle de sa série. */
export function discoveredCardUrl(
  setId: string,
  localId: string,
): string | null {
  const set = setIndex().bySetId.get(setId.trim().toLowerCase());
  const proof = set?.evidence[0];
  if (!set || !proof) return null;
  const key = crosswalkNumberKey(localId);
  const number = set.cards.find(
    (card) => crosswalkNumberKey(card.number) === key,
  )?.keys[proof.sourceId];
  // Limitless : la page d'une carte est celle de sa série, puis son numéro.
  return isJapanese(set) && number
    ? `${proof.url}/${encodeURIComponent(number)}`
    : proof.url;
}

/** Remplace les séries japonaises ajoutées ; un lien vers TCGdex est gardé. */
export function storeJapaneseSets(
  found: readonly StoredDiscoveredSet[],
): StoredDiscoveredSet[] {
  const { sets, bySetId } = setIndex();
  const foundIds = new Set(found.map((set) => set.setId));
  const japanese = [
    // Une source muette ne retire pas une série déjà au catalogue.
    ...sets.filter((set) => isJapanese(set) && !foundIds.has(set.setId)),
    ...found.map((set) => {
      const primaryId = bySetId.get(set.setId)?.primaryId;
      return primaryId ? { ...set, primaryId } : set;
    }),
  ];
  store([...sets.filter((set) => !isJapanese(set)), ...japanese]);
  return japanese;
}

/**
 * Écrit au catalogue une série découverte, dans chacune de ses langues.
 * `sourceCode` : début de l'identifiant de carte chez la source des images.
 * `printedTotal` : total imprimé sur les cartes, `null` quand il est inconnu.
 */
export async function writeDiscoveredSetPrints(
  set: StoredDiscoveredSet,
  sourceCode = set.setId,
  printedTotal: number | null = set.cards.length,
): Promise<number> {
  const { writeTcgdexSet } = await import("./indexStore");
  const { normalizeTcgdexLocalId } = await import("./localSetIds");
  const { printKeyFromTcgdexIds } = await import("./fetch");
  let prints = 0;
  for (const lang of Object.keys(set.names)) {
    const cards = set.cards.flatMap((card) => {
      const localId = normalizeTcgdexLocalId(card.number);
      const printKey = printKeyFromTcgdexIds(set.setId, localId);
      const name = card.titles[lang];
      return printKey && name ? [{ printKey, localId, name }] : [];
    });
    writeTcgdexSet({
      set: {
        setId: set.setId,
        lang,
        name: set.names[lang]!,
        serieName: null,
        releasedAt: set.releasedAt,
        totalCount: cards.length,
        officialCount: printedTotal,
      },
      prints: cards.map((card) => ({
        printKey: card.printKey,
        setId: set.setId,
        localId: card.localId,
        providerId: `${sourceCode}-${card.localId}`,
        imageBaseUrl: null,
      })),
      titles: cards.map((card) => ({
        printKey: card.printKey,
        lang,
        name: card.name,
        setName: set.names[lang]!,
        serieName: null,
      })),
    });
    prints += cards.length;
  }
  return prints;
}

export type PokemonSetDiscoveryReport = {
  sets: string[];
  /** Séries absentes de la passe précédente. */
  added: string[];
  prints: number;
};

/** Étape de Sync : relit les deux listes et écrit les séries au catalogue. */
export async function syncDiscoveredPokemonSets(
  opts: { signal?: AbortSignal; onProgress?: (message: string) => void } = {},
): Promise<PokemonSetDiscoveryReport> {
  const { refreshPokecardexSeriesIndex, pokecardexCrosswalkSourceSets } =
    await import("./scrape/pokecardex/seriesIndex");
  const { loadPokemonCatalogueSets, POKECARDEX_CROSSWALK_SOURCE } =
    await import("./scrape/setCrosswalks");

  const series = await refreshPokecardexSeriesIndex({
    onProgress: opts.onProgress,
  });
  const groups = await refreshTcgplayerGroupIndex({
    packId: POKEMON_PACK_ID,
    categoryId: TCGPLAYER_CATEGORY_ID,
    signal: opts.signal,
  }).catch((error: unknown) => {
    opts.signal?.throwIfAborted();
    opts.onProgress?.(
      `TCGplayer indisponible (${error instanceof Error ? error.message : error}) — index précédent`,
    );
    return readTcgplayerGroupIndex(POKEMON_PACK_ID);
  });

  const before = discoveredPokemonSets();
  const sets = groups
    ? findDiscoveredPokemonSets({
        list: {
          sourceId: POKECARDEX_CROSSWALK_SOURCE,
          lang: LIST_LANG,
          observedAt: series.observedAt,
          sets: pokecardexCrosswalkSourceSets(series),
        },
        witness: tcgplayerSetWitness(groups),
        catalogueFr: loadPokemonCatalogueSets(LIST_LANG),
        catalogueEn: loadPokemonCatalogueSets(WITNESS_LANG),
        stored: before,
      })
    : before;
  store(sets);

  const ours = sets.filter((set) => !isJapanese(set));
  let prints = 0;
  // Un set adopté par TCGdex est écrit par sa moisson, plus riche.
  for (const set of ours.filter((row) => !row.primaryId)) {
    prints += await writeDiscoveredSetPrints(set);
  }
  const known = new Set(before.map((set) => set.setId));
  const label = (set: StoredDiscoveredSet) =>
    `${set.names[LIST_LANG] ?? set.code} (${set.cards.length} cartes)`;
  return {
    sets: ours.map(label),
    added: ours.filter((set) => !known.has(set.setId)).map(label),
    prints,
  };
}

/** Produit TCGplayer d'une carte d'une série découverte. */
export function discoveredTcgplayerId(
  setId: string,
  localId: string,
): number | null {
  const card = setIndex()
    .bySetId.get(setId.trim().toLowerCase())
    ?.cards.find((row) => row.number === localId);
  const id = Number(card?.keys[TCGPLAYER_SOURCE_ID]);
  return Number.isInteger(id) && id > 0 ? id : null;
}
