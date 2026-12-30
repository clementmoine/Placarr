/**
 * Séries et cartes d'un jeu chez TCGplayer, lues dans l'export quotidien de
 * tcgcsv.com (JSON public, une requête par série).
 *
 * Sert de témoin à la découverte de séries (ADR-059) : une série déjà lue et
 * sortie depuis longtemps n'est plus redemandée.
 */
import { httpGet } from "@/lib/http/httpClient";
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";
import {
  packSyncedSourcePath,
  resolvePackSyncedSourcePath,
} from "@/lib/packPaths";
import type { SetListWitness } from "@/providers/shared/setCrosswalk/discoverSets";

export const TCGPLAYER_SOURCE_ID = "tcgplayer";
const EXPORT_ORIGIN = "https://tcgcsv.com/tcgplayer";
const INDEX_FILE = "tcgplayer-groups.en.json";
const MIN_INTERVAL_MS = 150;
const DAY_MS = 86_400_000;
/** Une fiche de série bouge encore quelques mois après sa sortie. */
const SETTLED_AFTER_MS = 120 * DAY_MS;
const RECHECK_AFTER_MS = 6 * DAY_MS;

export type TcgplayerGroupCard = {
  productId: number;
  number: string;
  title: string;
  rarity: string | null;
};

export type TcgplayerGroup = {
  groupId: number;
  name: string;
  abbreviation: string | null;
  releasedAt: string | null;
  observedAt: string;
  cards: TcgplayerGroupCard[];
};

export type TcgplayerGroupIndex = {
  version: 1;
  source: string;
  observedAt: string;
  groups: TcgplayerGroup[];
};

type RawGroup = {
  groupId: number;
  name: string;
  abbreviation?: string | null;
  publishedOn?: string | null;
};

type RawProduct = {
  productId: number;
  name: string;
  extendedData?: { name: string; value: string }[];
};

/** Cartes d'une série ; les produits scellés n'ont pas de numéro. */
export function parseTcgplayerProducts(
  products: readonly RawProduct[],
): TcgplayerGroupCard[] {
  return products.flatMap((product) => {
    const field = (name: string) =>
      product.extendedData?.find((row) => row.name === name)?.value?.trim();
    const number = field("Number");
    const title = product.name?.trim();
    if (!number || !title) return [];
    return [
      {
        productId: product.productId,
        number,
        // `Pikachu - 004/015` : le numéro répété n'est pas le titre.
        title: title.replace(` - ${number}`, ""),
        rarity: field("Rarity") || null,
      },
    ];
  });
}

export function readTcgplayerGroupIndex(
  packId: string,
): TcgplayerGroupIndex | null {
  try {
    const index = readJsonFile<TcgplayerGroupIndex>(
      resolvePackSyncedSourcePath(packId, INDEX_FILE),
    );
    return index?.version === 1 && Array.isArray(index.groups) ? index : null;
  } catch {
    return null;
  }
}

async function fetchResults<T>(
  url: string,
  signal?: AbortSignal,
): Promise<T[]> {
  const res = await httpGet<{ results?: T[] }>(url, {
    signal,
    timeout: 40_000,
    minIntervalMs: MIN_INTERVAL_MS,
  });
  return res.data?.results ?? [];
}

/**
 * Relit la liste des séries, puis les cartes des séries nouvelles ou récentes.
 * Une série en échec garde sa version précédente. Lève si la liste est
 * injoignable : l'appelant garde l'index déjà écrit.
 */
export async function refreshTcgplayerGroupIndex(opts: {
  packId: string;
  categoryId: number;
  /** Séries inutiles à lire (code déjà au catalogue). */
  skip?: (group: { name: string; abbreviation: string | null }) => boolean;
  now?: Date;
  signal?: AbortSignal;
  fetchGroups?: () => Promise<RawGroup[]>;
  fetchProducts?: (groupId: number) => Promise<RawProduct[]>;
  persist?: boolean;
  previous?: TcgplayerGroupIndex | null;
}): Promise<TcgplayerGroupIndex & { fetched: number; failed: number }> {
  const now = opts.now ?? new Date();
  const base = `${EXPORT_ORIGIN}/${opts.categoryId}`;
  const fetchGroups =
    opts.fetchGroups ??
    (() => fetchResults<RawGroup>(`${base}/groups`, opts.signal));
  const fetchProducts =
    opts.fetchProducts ??
    ((groupId: number) =>
      fetchResults<RawProduct>(`${base}/${groupId}/products`, opts.signal));
  const previous = new Map(
    (opts.previous === undefined
      ? readTcgplayerGroupIndex(opts.packId)
      : opts.previous
    )?.groups.map((group) => [group.groupId, group]),
  );

  const listed = await fetchGroups();
  if (listed.length === 0) throw new Error(`${base}/groups : liste vide`);

  const groups: TcgplayerGroup[] = [];
  let fetched = 0;
  let failed = 0;
  for (const raw of listed) {
    opts.signal?.throwIfAborted();
    const head = {
      groupId: raw.groupId,
      name: raw.name,
      abbreviation: raw.abbreviation?.trim() || null,
      releasedAt: raw.publishedOn?.slice(0, 10) || null,
    };
    if (opts.skip?.(head)) continue;
    const old = previous.get(raw.groupId);
    const released = Date.parse(head.releasedAt ?? "");
    const settled = now.getTime() - released > SETTLED_AFTER_MS;
    const recent = old
      ? now.getTime() - Date.parse(old.observedAt) < RECHECK_AFTER_MS
      : false;
    if (old && (settled || recent)) {
      groups.push({ ...old, ...head });
      continue;
    }
    try {
      const cards = parseTcgplayerProducts(await fetchProducts(raw.groupId));
      groups.push({ ...head, observedAt: now.toISOString(), cards });
      fetched += 1;
    } catch {
      opts.signal?.throwIfAborted();
      failed += 1;
      if (old) groups.push(old);
    }
  }

  const index: TcgplayerGroupIndex = {
    version: 1,
    source: `${base}/groups`,
    observedAt: now.toISOString(),
    groups,
  };
  if (opts.persist !== false) {
    writeJsonFile(packSyncedSourcePath(opts.packId, INDEX_FILE), index);
  }
  return { ...index, fetched, failed };
}

type TcgplayerPriceRow = {
  productId: number;
  subTypeName?: string;
  marketPrice?: number | null;
};

/** Ce qu'un produit vend sous une finition (`Normal`, `1st Edition Holofoil`). */
export type TcgplayerListing = {
  productId: number;
  listing: string;
  /** Prix de marché en centimes de dollar ; `null` sans vente récente. */
  marketCents: number | null;
};

/** Les prix demandés (`low`, `mid`) ne remplacent pas un prix de marché absent. */
export function parseTcgplayerListings(
  rows: readonly TcgplayerPriceRow[],
): TcgplayerListing[] {
  return rows.flatMap(({ productId, subTypeName, marketPrice }) => {
    const listing = subTypeName?.trim();
    if (!listing) return [];
    const cents = Math.round((marketPrice ?? 0) * 100);
    return [{ productId, listing, marketCents: cents > 0 ? cents : null }];
  });
}

/** Finitions et prix d'une série, en une requête. */
export async function fetchTcgplayerGroupListings(opts: {
  categoryId: number;
  groupId: number;
  signal?: AbortSignal;
}): Promise<TcgplayerListing[]> {
  return parseTcgplayerListings(
    await fetchResults<TcgplayerPriceRow>(
      `${EXPORT_ORIGIN}/${opts.categoryId}/${opts.groupId}/prices`,
      opts.signal,
    ),
  );
}

/** Finitions vendues par produit (`Normal`, `Holofoil`, `Reverse Holofoil`). */
export function groupTcgplayerFinishes(
  rows: readonly Pick<TcgplayerListing, "productId" | "listing">[],
): Map<number, string[]> {
  const out = new Map<number, string[]>();
  for (const { productId, listing } of rows) {
    out.set(productId, [...(out.get(productId) ?? []), listing]);
  }
  return out;
}

export async function fetchTcgplayerGroupFinishes(
  opts: Parameters<typeof fetchTcgplayerGroupListings>[0],
): Promise<Map<number, string[]>> {
  return groupTcgplayerFinishes(await fetchTcgplayerGroupListings(opts));
}

export function tcgplayerProductUrl(productId: number | string): string {
  return `https://www.tcgplayer.com/product/${productId}`;
}

/** Index → liste témoin ; la clé d'une carte est son identifiant produit. */
export function tcgplayerSetWitness(
  index: TcgplayerGroupIndex,
): SetListWitness {
  return {
    sourceId: TCGPLAYER_SOURCE_ID,
    lang: "en",
    observedAt: index.observedAt,
    sets: index.groups.map((group) => ({
      code: String(group.groupId),
      name: group.name,
      url: `${index.source.replace(/\/groups$/, "")}/${group.groupId}/products`,
      releasedAt: group.releasedAt,
      cards: group.cards.map((card) => ({
        number: card.number,
        title: card.title,
        key: String(card.productId),
        url: tcgplayerProductUrl(card.productId),
      })),
    })),
  };
}
