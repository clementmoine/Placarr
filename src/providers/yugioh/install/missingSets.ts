/**
 * Séries Yu-Gi-Oh! que YGOPRODeck ne publie pas (Speed Duel récents…),
 * ajoutées quand leur code est imprimé sur les cartes listées par TCGplayer
 * et enregistré par Fullset.fr (ADR-059). La règle est partagée.
 */
import { packCardDir } from "@/lib/packPaths";
import { createPrintInstallBatch } from "@/providers/shared/cardCatalogue/printInstallBatch";
import type { LocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";
import type { FullsetSetsLedger } from "@/providers/shared/fullset/parseSets";
import { fullsetSetsLedgerReadPath } from "@/providers/shared/fullset/harvestSets";
import {
  mergeDiscoveredSets,
  readDiscoveredSets,
  writeDiscoveredSets,
  type StoredDiscoveredSet,
} from "@/providers/shared/setCrosswalk/discoveredSetStore";
import {
  discoverSetsByPrintedCode,
  type SetRegistryWitness,
} from "@/providers/shared/setCrosswalk/discoverSets";
import {
  refreshTcgplayerGroupIndex,
  TCGPLAYER_SOURCE_ID,
  tcgplayerProductUrl,
  tcgplayerSetWitness,
  type TcgplayerGroupIndex,
} from "@/providers/shared/tcgplayerCatalogue/groupIndex";
import { readJsonFile } from "@/lib/fs/jsonFile";

import { YUGIOH_PACK_ID } from "../pack";
import { parseYugiohPrintedCode, yugiohPrintKey } from "../printKey";

const TCGPLAYER_CATEGORY_ID = 2;
const LANG = "en";

/** Code imprimé d'une carte **anglaise** (`SGX4-ENA03`) ; sinon `null`. */
export function parseEnglishPrintedCode(
  printed: string,
): { code: string; number: string } | null {
  const parsed = parseYugiohPrintedCode(printed);
  return parsed && /^en/.test(parsed.number)
    ? { code: parsed.set, number: parsed.number }
    : null;
}

export function fullsetSetRegistry(
  ledger: FullsetSetsLedger,
): SetRegistryWitness {
  return {
    sourceId: "fullset",
    lang: "fr",
    observedAt: ledger.observed,
    sets: ledger.sets.flatMap((set) =>
      set.ref && set.path
        ? [
            {
              code: set.ref,
              name: set.nameFr || set.nameEn,
              url: new URL(set.path, "https://fullset.fr").toString(),
              releasedAt: set.releasedAt,
            },
          ]
        : [],
    ),
  };
}

export function findMissingYugiohSets(opts: {
  groups: TcgplayerGroupIndex;
  registry: SetRegistryWitness;
  knownCodes: ReadonlySet<string>;
  stored: readonly StoredDiscoveredSet[];
  today?: Date;
}): StoredDiscoveredSet[] {
  const found = discoverSetsByPrintedCode({
    list: tcgplayerSetWitness(opts.groups),
    registry: opts.registry,
    knownCodes: opts.knownCodes,
    parse: parseEnglishPrintedCode,
    today: opts.today,
  });
  return mergeDiscoveredSets(opts.stored, found, opts.knownCodes);
}

/** Écrit au catalogue les séries découvertes ; faces TCGplayer en option. */
export async function installMissingYugiohSets(
  index: LocalPrintsIndex,
  opts: {
    downloadFaces?: boolean;
    limit?: number;
    onProgress?: (message: string) => void;
  } = {},
): Promise<{ sets: string[]; prints: number; titles: number; faces: number }> {
  const stored = readDiscoveredSets(YUGIOH_PACK_ID);
  const own = new Set(stored.map((set) => set.setId));
  const rows = index
    .openForWrite()
    .prepare("SELECT DISTINCT set_code FROM prints")
    .all() as { set_code: string }[];
  const knownCodes = new Set(
    rows
      .map((row) => row.set_code.toLowerCase())
      .filter((code) => !own.has(code)),
  );
  // Sans catalogue, tout paraîtrait manquer.
  if (knownCodes.size === 0)
    return { sets: [], prints: 0, titles: 0, faces: 0 };

  const groups = await refreshTcgplayerGroupIndex({
    packId: YUGIOH_PACK_ID,
    categoryId: TCGPLAYER_CATEGORY_ID,
    skip: (group) =>
      group.abbreviation != null &&
      knownCodes.has(group.abbreviation.toLowerCase()),
  });
  const registry = fullsetSetRegistry(
    readJsonFile<FullsetSetsLedger>(fullsetSetsLedgerReadPath(YUGIOH_PACK_ID)),
  );
  const sets = findMissingYugiohSets({ groups, registry, knownCodes, stored });
  writeDiscoveredSets(YUGIOH_PACK_ID, sets);

  const rarities = new Map(
    groups.groups.flatMap((group) =>
      group.cards.map((card) => [String(card.productId), card.rarity] as const),
    ),
  );
  const batch = createPrintInstallBatch(index);
  // La clé vient du code imprimé : si YGOPRODeck publie la série, c'est la même.
  const cards = sets
    .flatMap((set) => set.cards.map((card) => ({ set, card })))
    .slice(0, opts.limit);
  let done = 0;
  for (const { set, card } of cards) {
    const printKey = yugiohPrintKey(set.setId, card.number);
    const title = card.titles[LANG];
    const productId = card.keys[TCGPLAYER_SOURCE_ID];
    if (!printKey || !title || !productId) continue;
    batch.addPrint({
      printKey,
      setCode: set.setId,
      number: card.number,
      cardType: set.setId,
      sourceUrl: tcgplayerProductUrl(productId),
      titles: [
        { lang: LANG, fullName: title, rarity: rarities.get(productId) },
      ],
    });
    if (opts.downloadFaces === false) continue;
    await batch.installFace({
      printKey,
      lang: LANG,
      destDir: packCardDir(YUGIOH_PACK_ID, {
        set: set.setId,
        lang: LANG,
        card: card.number,
      }),
      artName: "art.tcgplayer.webp",
      url: `https://product-images.tcgplayer.com/fit-in/1000x1000/${productId}.jpg`,
      sourceUrl: tcgplayerProductUrl(productId),
    });
    done += 1;
    if (done % 100 === 0) opts.onProgress?.(`${done}/${cards.length} faces`);
  }
  return {
    sets: sets.map((set) => `${set.code.toUpperCase()} (${set.cards.length})`),
    ...batch.commit(),
  };
}
