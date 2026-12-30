import { prisma } from "@/lib/db/prisma";
import { aliasBelongsInPriceLookup } from "@/core/identify/productTitleMatch";
import {
  buildMatchContext,
  toBarcodePriceRefreshContext,
} from "@/core/catalog/matchContext";
import {
  collectRefreshBarcodePriceOffers,
  priceProviderTokenFromOffers,
} from "@/core/catalog/barcodePrices";
import {
  copyLanguageGroup,
  quotesPrintLanguage,
} from "@/core/catalog/printLanguagePricing";
import { PROVIDER_MODULES } from "@/core/catalog/registry";
import { canonicalProviderIdForSource } from "@/core/catalog/sourceTraits";
import { recordPriceAffinityFromOffers } from "@/core/catalog/providerAffinity";
import {
  persistProviderExternalLinksForBarcodeItems,
  persistProviderExternalLinksForMetadata,
} from "@/core/enrich/persistProviderExternalLinks";
import { mergePriceOffers, type PriceOfferInput } from "@/core/enrich/evidence";
import { parsePriceProviderSources } from "@/core/commerce/pricing/cachePolicy";
import type {
  BarcodePricesResult,
  CacheSummaryFields,
  PriceObservation,
  RefreshBarcodePricesInput,
  RefreshItemPricesInput,
  ShelfItemPriceFields,
} from "@/core/commerce/pricing/priceTypes";
import {
  cleanBarcodeValue,
  emptyBarcodePrices,
  filterPriceOfferInputsForPersist,
  alignBarcodePricesForItemNames,
  priceSourcesFromOffers,
  resolveItemDisplayPrices,
  serializePriceOffers,
  summarizeObservedPrices,
  toPriceObservations,
  withFxPriceEstimated,
  withPriceSourceTraits,
  displayEstimatedCentsFromOffers,
} from "@/core/commerce/pricing/pricePipeline";
import { runWithConcurrency } from "@/lib/async";
import { createTtlCache } from "@/lib/cache";
import { imputePriceCents } from "@/core/collect/buyPlan";
import { createLog } from "@/lib/log";

const pricesLog = createLog("Prices");

export type {
  PriceObservation,
  BarcodePricesResult,
  RefreshBarcodePricesInput,
  RefreshItemPricesInput,
  ShelfItemPriceFields,
} from "@/core/commerce/pricing/priceTypes";

export {
  summarizeObservedPrices,
  filterPriceOfferInputsForPersist,
  filterItemPriceOffers,
  alignBarcodePricesForItemNames,
  resolveItemDisplayPrices,
} from "@/core/commerce/pricing/pricePipeline";

type GetCachedBarcodePricesOptions = {
  itemId?: string | null;
  metadataId?: string | null;
  itemNames?: string[];
  shelfName?: string | null;
  /** Barcode-cache summary only — skip PriceOffer reads (metadata refresh polling). */
  summaryOnly?: boolean;
};

export async function getCachedBarcodePrices(
  cleanedBarcode: string,
  shelfType: string,
  options: GetCachedBarcodePricesOptions = {},
): Promise<BarcodePricesResult | null> {
  const cached = await prisma.barcodeCache.findUnique({
    where: { barcode: cleanedBarcode },
    select: {
      id: true,
      shelfType: true,
      provider: true,
      priceNew: true,
      priceUsed: true,
      priceUsedCIB: true,
      priceLastUpdated: true,
    },
  });
  // A cache built for another shelf type isn't a reliable estimate here.
  const usableBarcodeCache =
    cached && (!cached.shelfType || cached.shelfType === shelfType)
      ? cached
      : null;

  const hasSummary =
    usableBarcodeCache?.priceNew != null ||
    usableBarcodeCache?.priceUsed != null ||
    usableBarcodeCache?.priceUsedCIB != null;

  if (options.summaryOnly) {
    if (!hasSummary) return null;
    return withPriceSourceTraits({
      priceNew: usableBarcodeCache!.priceNew,
      priceUsed: usableBarcodeCache!.priceUsed,
      priceUsedCIB: usableBarcodeCache!.priceUsedCIB,
      priceLastUpdated: usableBarcodeCache!.priceLastUpdated,
      priceSources: parsePriceProviderSources(usableBarcodeCache!.provider),
      priceObservations: [],
    });
  }

  const offerScopes = [
    ...(usableBarcodeCache ? [{ barcodeCacheId: usableBarcodeCache.id }] : []),
    ...(options.itemId ? [{ itemId: options.itemId }] : []),
    ...(options.metadataId ? [{ metadataId: options.metadataId }] : []),
  ];
  if (!usableBarcodeCache && offerScopes.length === 0) return null;

  const offers = await prisma.priceOffer.findMany({
    where: offerScopes.length === 1 ? offerScopes[0] : { OR: offerScopes },
    orderBy: { observedAt: "desc" },
    take: 24,
  });
  if (offers.length === 0 && !hasSummary) return null;

  const sourceOffers = toPriceObservations(offers);
  const itemNames = (options.itemNames ?? []).filter((name) => name.trim());

  if (itemNames.length > 0) {
    const resolved = resolveItemDisplayPrices(
      shelfType,
      options.shelfName,
      itemNames,
      sourceOffers,
      usableBarcodeCache
        ? {
            priceNew: usableBarcodeCache.priceNew,
            priceUsed: usableBarcodeCache.priceUsed,
            priceUsedCIB: usableBarcodeCache.priceUsedCIB,
            priceLastUpdated: usableBarcodeCache.priceLastUpdated,
          }
        : null,
    );
    const base =
      resolved ??
      (sourceOffers.length > 0
        ? withPriceSourceTraits({
            priceNew: null,
            priceUsed: null,
            priceUsedCIB: null,
            priceLastUpdated:
              usableBarcodeCache?.priceLastUpdated ??
              offers[0]?.observedAt ??
              null,
            priceSources: priceSourcesFromOffers(
              sourceOffers,
              usableBarcodeCache?.provider,
            ),
            priceObservations: serializePriceOffers(sourceOffers),
          })
        : null);
    if (!base) return null;
    return withFxPriceEstimated(base, sourceOffers, shelfType);
  }

  const observedSummary =
    offers.length > 0 ? summarizeObservedPrices(shelfType, offers) : null;
  const summary = {
    priceNew: observedSummary?.priceNew ?? usableBarcodeCache?.priceNew ?? null,
    priceFoil: observedSummary?.priceFoil ?? null,
    priceUsed:
      observedSummary?.priceUsed ?? usableBarcodeCache?.priceUsed ?? null,
    priceUsedCIB:
      observedSummary?.priceUsedCIB ?? usableBarcodeCache?.priceUsedCIB ?? null,
  };

  return withFxPriceEstimated(
    withPriceSourceTraits({
      priceNew: summary.priceNew,
      priceFoil: summary.priceFoil,
      priceUsed: summary.priceUsed,
      priceUsedCIB: summary.priceUsedCIB,
      priceLastUpdated:
        usableBarcodeCache?.priceLastUpdated ?? offers[0]?.observedAt ?? null,
      priceSources: priceSourcesFromOffers(
        offers,
        usableBarcodeCache?.provider,
      ),
      priceObservations: serializePriceOffers(offers),
    }),
    sourceOffers,
    shelfType,
  );
}

function shelfResultHasMarketPrice(
  result: Pick<
    ShelfItemPriceFields,
    "priceNew" | "priceFoil" | "priceUsed" | "priceUsedCIB"
  >,
): boolean {
  return (
    result.priceNew != null ||
    result.priceFoil != null ||
    result.priceUsed != null ||
    result.priceUsedCIB != null
  );
}

async function resolveShelfItemPriceFields(
  shelfType: string,
  shelfName: string | null | undefined,
  itemNames: string[],
  offers: PriceObservation[],
  cacheSummary: CacheSummaryFields | null,
): Promise<ShelfItemPriceFields | null> {
  const resolved = resolveItemDisplayPrices(
    shelfType,
    shelfName,
    itemNames,
    offers,
    cacheSummary,
  );
  if (!resolved) return null;

  // Strict resolve already filtered observations — re-align only on the
  // cache/relaxed path (empty observations) where FR/EN title gates still apply.
  const needsAlign =
    resolved.priceObservations.length === 0 && offers.length > 0;
  const needsFx = !shelfResultHasMarketPrice(resolved);
  let priced = resolved;
  if (needsFx) {
    priced = await withFxPriceEstimated(priced, offers, shelfType);
  }
  if (needsAlign) {
    priced = alignBarcodePricesForItemNames(
      shelfType,
      itemNames,
      priced,
      shelfName,
    );
  }
  // Catalog côtes (`condition: estimated`) are excluded from market summaries —
  // surface them as priceEstimated so the shelf grid can show ~ without a
  // second evidence-only pass when PriceOffer rows already exist.
  const catalogEstimate = catalogEstimatedCentsFromOffers(offers);
  const priceEstimated = priced.priceEstimated ?? catalogEstimate;

  return {
    priceNew: priced.priceNew,
    ...(priced.priceFoil != null ? { priceFoil: priced.priceFoil } : {}),
    priceUsed: priced.priceUsed,
    priceUsedCIB: priced.priceUsedCIB,
    ...(priceEstimated != null ? { priceEstimated } : {}),
    ...(priced.priceEstimatedFoil != null
      ? { priceEstimatedFoil: priced.priceEstimatedFoil }
      : {}),
    priceLastUpdated: priced.priceLastUpdated,
  };
}

function catalogEstimatedCentsFromOffers(
  offers: Array<Pick<PriceObservation, "condition" | "priceCents">>,
): number | null {
  const cents = offers
    .filter(
      (offer) =>
        offer.condition === "estimated" &&
        typeof offer.priceCents === "number" &&
        offer.priceCents > 0,
    )
    .map((offer) => offer.priceCents);
  return cents.length > 0 ? Math.min(...cents) : null;
}

/**
 * Batch price summaries for shelf grids: filtered offers when available, with
 * barcode-cache fallback when every listing title is noisy.
 *
 * For TCG printKeys, also fills `priceEstimated` from local reference sources
 * (`evidenceOnly`) — e.g. Collection Naruto dig — so the shelf grid shows ~cotes
 * without waiting for an item-page price refresh.
 */
export async function summarizeShelfItemPrices(
  shelfType: string,
  items: Array<{
    id: string;
    barcode?: string | null;
    name?: string | null;
    metadataTitle?: string | null;
    /** Soft aliases (filtered before title-match validation). */
    aliases?: string[] | null;
    printKey?: string | null;
    /** Langue imprimée de l'exemplaire (`Item.language`). */
    language?: string | null;
  }>,
  shelfName?: string | null,
): Promise<Map<string, ShelfItemPriceFields>> {
  const result = new Map<string, ShelfItemPriceFields>();
  if (items.length === 0) return result;

  const cleanBarcodes = [
    ...new Set(
      items.map((item) => cleanBarcodeValue(item.barcode)).filter(Boolean),
    ),
  ];
  const caches =
    cleanBarcodes.length > 0
      ? await prisma.barcodeCache.findMany({
          where: { barcode: { in: cleanBarcodes } },
        })
      : [];
  const cacheByBarcode = new Map(caches.map((cache) => [cache.barcode, cache]));

  const usableCacheIds = caches
    .filter((cache) => !cache.shelfType || cache.shelfType === shelfType)
    .map((cache) => cache.id);
  const itemIds = items.map((item) => item.id);

  // Shelf grid does not need rawValue JSON (~0.6MB on Lorcana): item-bound
  // rows are already matched at write time → treat as metadataScoped.
  const shelfOfferSelect = {
    itemId: true,
    barcodeCacheId: true,
    source: true,
    productName: true,
    merchantName: true,
    condition: true,
    priceCents: true,
    currency: true,
    sourceUrl: true,
    offerCount: true,
    observedAt: true,
  } as const;
  const offers =
    itemIds.length > 0 || usableCacheIds.length > 0
      ? await prisma.priceOffer.findMany({
          where: {
            OR: [
              ...(itemIds.length > 0 ? [{ itemId: { in: itemIds } }] : []),
              ...(usableCacheIds.length > 0
                ? [{ barcodeCacheId: { in: usableCacheIds } }]
                : []),
            ],
          },
          select: shelfOfferSelect,
          orderBy: { observedAt: "desc" },
        })
      : [];

  type ShelfOfferRow = (typeof offers)[number];
  const offersByItemId = new Map<string, ShelfOfferRow[]>();
  const offersByCacheId = new Map<number, ShelfOfferRow[]>();
  for (const offer of offers) {
    if (offer.itemId) {
      const bucket = offersByItemId.get(offer.itemId);
      if (bucket) bucket.push(offer);
      else offersByItemId.set(offer.itemId, [offer]);
    }
    if (offer.barcodeCacheId != null) {
      const bucket = offersByCacheId.get(offer.barcodeCacheId);
      if (bucket) bucket.push(offer);
      else offersByCacheId.set(offer.barcodeCacheId, [offer]);
    }
  }
  for (const item of items) {
    const clean = cleanBarcodeValue(item.barcode);
    const cache = clean ? cacheByBarcode.get(clean) : null;
    const usableCache =
      cache && (!cache.shelfType || cache.shelfType === shelfType)
        ? cache
        : null;
    const direct = offersByItemId.get(item.id) ?? [];
    const fromCache =
      usableCache?.id != null
        ? (offersByCacheId.get(usableCache.id) ?? [])
        : [];
    if (direct.length === 0 && fromCache.length === 0) {
      offersByItemId.delete(item.id);
      continue;
    }
    if (fromCache.length === 0) {
      offersByItemId.set(item.id, direct.slice(0, 24));
      continue;
    }
    // Merge item + barcode-cache offers, newest first (query is ordered desc).
    const seen = new Set<string>();
    const merged: ShelfOfferRow[] = [];
    for (const offer of [...direct, ...fromCache]) {
      const key = `${offer.source}|${offer.condition}|${offer.priceCents}|${offer.productName ?? ""}|${offer.sourceUrl ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(offer);
      if (merged.length >= 24) break;
    }
    offersByItemId.set(item.id, merged);
  }

  for (const item of items) {
    const clean = cleanBarcodeValue(item.barcode);
    const cache = clean ? cacheByBarcode.get(clean) : null;
    const usableCache =
      cache && (!cache.shelfType || cache.shelfType === shelfType)
        ? cache
        : null;
    const itemOffers = offersByItemId.get(item.id) ?? [];
    const primary = item.name?.trim() || item.metadataTitle?.trim() || "";
    const aliasNames = (item.aliases ?? []).filter(
      (alias): alias is string =>
        typeof alias === "string" &&
        !!alias.trim() &&
        (!primary || aliasBelongsInPriceLookup(primary, alias)),
    );
    const itemNames = [item.name, item.metadataTitle, ...aliasNames].filter(
      (name): name is string => !!name?.trim(),
    );
    const sourceOffers = toPriceObservations(
      itemOffers.map((offer) => ({
        ...offer,
        // TCG printKey digs stamp metadataScoped in rawValue; without loading
        // that JSON, item-bound TCG rows are still trusted. Other shelf types
        // keep title gates (wrong-issue / lot listings).
        metadataScoped: shelfType === "tcg" && Boolean(offer.itemId),
      })),
    );
    const cacheSummary = usableCache
      ? {
          priceNew: usableCache.priceNew,
          priceUsed: usableCache.priceUsed,
          priceUsedCIB: usableCache.priceUsedCIB,
          priceLastUpdated: usableCache.priceLastUpdated,
        }
      : null;

    const fields = await resolveShelfItemPriceFields(
      shelfType,
      shelfName,
      itemNames,
      sourceOffers,
      cacheSummary,
    );
    if (fields) {
      result.set(item.id, fields);
    }
  }

  if (shelfType === "tcg") {
    await fillShelfPrintKeyEstimates(result, items, shelfType);
  }

  return result;
}

const PRINT_KEY_ESTIMATE_CONCURRENCY = 8;

/**
 * Une étagère est relue à chaque rafraîchissement de l'écran : sans mémoire,
 * chaque carte sans prix de marché réinterroge toutes les sources de preuves.
 * Une cote trouvée tient cinq minutes ; une absence, trente secondes, pour
 * qu'une cote fraîchement écrite par un worker apparaisse vite.
 */
const PRINT_KEY_ESTIMATE_TTL_MS = 5 * 60 * 1000;
const PRINT_KEY_ESTIMATE_MISS_TTL_MS = 30 * 1000;
const printKeyEstimateCache = createTtlCache<number | null>({
  ttlMs: PRINT_KEY_ESTIMATE_TTL_MS,
  max: 20_000,
});

export function resetPrintKeyEstimateCacheForTests(): void {
  printKeyEstimateCache.clear();
}

type PrintEstimateInput = {
  shelfType: string;
  printKey: string;
  name: string;
  language: string | null;
};

async function estimatedCentsForPrintKey(
  input: PrintEstimateInput,
): Promise<number | null> {
  const cacheKey = `${input.shelfType}\0${input.printKey}\0${input.language ?? ""}\0${input.name.trim()}`;
  const cached = printKeyEstimateCache.get(cacheKey);
  if (cached !== undefined) return cached;
  const estimated = (await fetchEstimatedCentsForPrintKey(input)) ?? null;
  printKeyEstimateCache.set(
    cacheKey,
    estimated,
    estimated == null ? PRINT_KEY_ESTIMATE_MISS_TTL_MS : undefined,
  );
  return estimated;
}

async function fetchEstimatedCentsForPrintKey(
  input: PrintEstimateInput,
): Promise<number | null> {
  const name = input.name.trim();
  const offers = await collectRefreshBarcodePriceOffers({
    shelfType: input.shelfType,
    printKey: input.printKey,
    language: input.language,
    evidenceOnly: true,
    barcodes: [],
    cleanedBarcode: "",
    primaryTitle: name,
    primaryName: name,
    titles: name ? [name] : [],
    acceptanceTitles: name ? [name] : [],
    fallbackNames: [],
    leDenicheurQueries: [],
    isPal: false,
    isClassics: false,
  });
  const observations: PriceObservation[] = offers
    .filter(
      (offer) => typeof offer.priceCents === "number" && offer.priceCents > 0,
    )
    .map((offer) => ({
      source: offer.source,
      condition: offer.condition ?? null,
      priceCents: offer.priceCents,
      currency: offer.currency ?? null,
      productName: offer.productName ?? null,
      sourceUrl: offer.sourceUrl ?? null,
      metadataScoped: offer.metadataScoped,
    }));
  return displayEstimatedCentsFromOffers(input.shelfType, observations);
}

function shelfItemHasMarketPrice(
  fields: ShelfItemPriceFields | undefined,
): boolean {
  if (!fields) return false;
  return (
    fields.priceNew != null ||
    fields.priceFoil != null ||
    fields.priceUsed != null ||
    fields.priceUsedCIB != null
  );
}

function shelfItemDisplayCents(
  fields: ShelfItemPriceFields | undefined,
): number | null {
  if (!fields) return null;
  const candidates = [
    fields.priceNew,
    fields.priceFoil,
    fields.priceUsed,
    fields.priceUsedCIB,
    fields.priceEstimated,
    fields.priceEstimatedFoil,
  ];
  for (const cents of candidates) {
    if (typeof cents === "number" && Number.isFinite(cents) && cents > 0) {
      return cents;
    }
  }
  return null;
}

function writeShelfPriceEstimated(
  result: Map<string, ShelfItemPriceFields>,
  itemId: string,
  estimated: number,
): void {
  const prev = result.get(itemId);
  result.set(itemId, {
    priceNew: prev?.priceNew ?? null,
    ...(prev?.priceFoil != null ? { priceFoil: prev.priceFoil } : {}),
    priceUsed: prev?.priceUsed ?? null,
    priceUsedCIB: prev?.priceUsedCIB ?? null,
    priceEstimated: estimated,
    ...(prev?.priceEstimatedFoil != null
      ? { priceEstimatedFoil: prev.priceEstimatedFoil }
      : {}),
    priceLastUpdated: prev?.priceLastUpdated ?? null,
  });
}

/**
 * Après les cotes evidence-only : cartes encore sans aucun montant → médiane
 * des pairs déjà cotés sur l'étagère (`~`). Aligne la grille / total avec la
 * checklist (approximation), sans rareté catalogue ici (référence globale).
 * Une langue à numérotation propre n'emprunte rien aux autres.
 */
function fillShelfPeerMedianEstimates(
  result: Map<string, ShelfItemPriceFields>,
  items: Array<{
    id: string;
    printKey?: string | null;
    language?: string | null;
  }>,
): void {
  const references = new Map<
    string | null,
    { priceCents: number; rarity?: null }[]
  >();
  const groupOf = (item: (typeof items)[number]) =>
    copyLanguageGroup(item.printKey, item.language);
  for (const item of items) {
    const cents = shelfItemDisplayCents(result.get(item.id));
    if (cents == null) continue;
    const group = groupOf(item);
    const reference = references.get(group) ?? [];
    reference.push({ priceCents: cents });
    references.set(group, reference);
  }

  for (const item of items) {
    if (shelfItemDisplayCents(result.get(item.id)) != null) continue;
    // Print shelves only — barcode products keep empty rather than inventing.
    if (!item.printKey?.trim()) continue;
    const reference = references.get(groupOf(item));
    if (!reference) continue;
    const imputed = imputePriceCents({ reference });
    if (imputed == null) continue;
    writeShelfPriceEstimated(result, item.id, imputed);
  }
}

async function fillShelfPrintKeyEstimates(
  result: Map<string, ShelfItemPriceFields>,
  items: Array<{
    id: string;
    name?: string | null;
    metadataTitle?: string | null;
    printKey?: string | null;
    language?: string | null;
  }>,
  shelfType: string,
): Promise<void> {
  // Skip when a market bucket already displays on the grid — evidence-only
  // printKey ~cotes are only useful when there is nothing else to show.
  const needsEstimate = items.filter((item) => {
    const printKey = item.printKey?.trim();
    if (!printKey) return false;
    const fields = result.get(item.id);
    if (fields?.priceEstimated != null) return false;
    return !shelfItemHasMarketPrice(fields);
  });
  if (needsEstimate.length > 0) {
    await runWithConcurrency(
      needsEstimate,
      PRINT_KEY_ESTIMATE_CONCURRENCY,
      async (item) => {
        const printKey = item.printKey!.trim();
        const name =
          item.name?.trim() || item.metadataTitle?.trim() || printKey;
        const estimated = await estimatedCentsForPrintKey({
          shelfType,
          printKey,
          name,
          language: item.language?.trim().toLowerCase() || null,
        });
        if (estimated == null) return;
        writeShelfPriceEstimated(result, item.id, estimated);
      },
    );
  }

  fillShelfPeerMedianEstimates(result, items);
}

export async function getCachedItemPrices(
  shelfType: string,
  options: {
    itemId: string;
    metadataId?: string | null;
    itemNames?: string[];
    shelfName?: string | null;
  },
): Promise<BarcodePricesResult | null> {
  const offerScopes = [
    { itemId: options.itemId },
    ...(options.metadataId ? [{ metadataId: options.metadataId }] : []),
  ];

  const offers = await prisma.priceOffer.findMany({
    where: offerScopes.length === 1 ? offerScopes[0] : { OR: offerScopes },
    orderBy: { observedAt: "desc" },
    take: 24,
  });
  if (offers.length === 0) return null;

  const sourceOffers = toPriceObservations(offers);
  const itemNames = (options.itemNames ?? []).filter((name) => name.trim());

  const resolved = resolveItemDisplayPrices(
    shelfType,
    options.shelfName,
    itemNames,
    sourceOffers,
    null,
  );
  const base =
    resolved ??
    withPriceSourceTraits({
      priceNew: null,
      priceUsed: null,
      priceUsedCIB: null,
      priceLastUpdated: offers[0]?.observedAt ?? null,
      priceSources: priceSourcesFromOffers(sourceOffers),
      priceObservations: serializePriceOffers(sourceOffers),
    });
  return withFxPriceEstimated(base, sourceOffers, shelfType);
}

/**
 * Persist price offers that were obtained from a provider call (captured during
 * barcode resolution, or fetched by {@link refreshBarcodePrices}) without losing
 * existing data: offers are *merged* by source+condition, so a provider that
 * didn't answer keeps its previous value. An empty batch (every provider failed)
 * is a no-op that returns whatever is already cached — the cache is never wiped.
 */
export async function persistBarcodePrices(params: {
  cleanedBarcode: string;
  shelfType: string;
  priceOffers: PriceOfferInput[];
  /**
   * Price-source string to store on the cache row. Omit to leave the existing
   * `provider` untouched (e.g. when capturing prices during barcode resolution,
   * where `provider` carries the identification-cache version).
   */
  provider?: string | null;
  /** When set, reject listings that fail the same identity gate as display. */
  itemNames?: string[];
  shelfName?: string | null;
}): Promise<BarcodePricesResult> {
  const {
    cleanedBarcode,
    shelfType,
    priceOffers,
    provider,
    itemNames = [],
    shelfName,
  } = params;

  const incoming = filterPriceOfferInputsForPersist(
    shelfType,
    shelfName,
    itemNames,
    priceOffers.filter(
      (offer) =>
        offer.source &&
        Number.isInteger(offer.priceCents) &&
        offer.priceCents > 0,
    ),
  );

  // Nothing new (e.g. all providers failed): never erase what we already have.
  if (incoming.length === 0) {
    return (
      (await getCachedBarcodePrices(cleanedBarcode, shelfType)) ??
      emptyBarcodePrices()
    );
  }

  const now = new Date();
  const cacheRecord = await prisma.barcodeCache.upsert({
    where: { barcode: cleanedBarcode },
    create: {
      barcode: cleanedBarcode,
      provider: provider ?? "prices",
      shelfType,
    },
    update: {
      ...(provider ? { provider } : {}),
      shelfType,
    },
  });

  const merged = await mergePriceOffers(
    { barcodeCacheId: cacheRecord.id },
    incoming,
  );
  const observations = toPriceObservations(merged);
  const { priceNew, priceUsed, priceUsedCIB } = summarizeObservedPrices(
    shelfType,
    observations,
  );

  await prisma.barcodeCache.update({
    where: { id: cacheRecord.id },
    data: { priceNew, priceUsed, priceUsedCIB, priceLastUpdated: now },
  });

  void recordPriceAffinityFromOffers({
    shelfType,
    printKey: null,
    providerIds: incoming.map((offer) => offer.source),
  });

  await persistProviderExternalLinksForBarcodeItems(cleanedBarcode, merged);

  return withFxPriceEstimated(
    withPriceSourceTraits({
      priceNew,
      priceUsed,
      priceUsedCIB,
      priceLastUpdated: now,
      priceSources: priceSourcesFromOffers(observations, provider),
      priceObservations: serializePriceOffers(observations),
    }),
    observations,
    shelfType,
  );
}

/**
 * Offres gardées d'une autre carte : leur source le reconnaît (ADR-061), ou ne
 * cote pas la langue de l'exemplaire (ADR-067). Un contrôle qui échoue ne désavoue rien.
 */
async function disownedOfferIds(
  scope: { itemId: string; metadataId?: string },
  printKey: string | null | undefined,
  language: string | null | undefined,
): Promise<Set<string>> {
  const disowned = new Set<string>();
  const key = printKey?.trim();
  if (!key) return disowned;
  const stored = await prisma.priceOffer.findMany({
    where: scope,
    select: {
      id: true,
      source: true,
      productName: true,
      sourceUrl: true,
      rawValue: true,
    },
  });
  for (const { id, ...offer } of stored) {
    const providerId = canonicalProviderIdForSource(offer.source);
    const provider = PROVIDER_MODULES.find(
      (module) => module.info.id === providerId,
    );
    try {
      if (
        provider &&
        (!quotesPrintLanguage(provider, key, language) ||
          (await provider.disownsStoredPriceOffer?.(offer, { printKey: key })))
      ) {
        disowned.add(id);
        pricesLog.info(
          `Offre ${offer.source} retirée de ${key}, autre carte : ${offer.sourceUrl ?? "sans adresse"}`,
        );
      }
    } catch (error) {
      pricesLog.warn(`Contrôle d'offre ${offer.source} (${key}) :`, error);
    }
  }
  return disowned;
}

/**
 * Merge price offers onto an item/metadata scope (no barcode cache row).
 */
export async function persistItemPrices(params: {
  itemId: string;
  metadataId?: string | null;
  shelfType: string;
  priceOffers: PriceOfferInput[];
  itemNames?: string[];
  shelfName?: string | null;
}): Promise<BarcodePricesResult> {
  const {
    itemId,
    metadataId,
    shelfType,
    priceOffers,
    itemNames = [],
    shelfName,
  } = params;
  const scope = metadataId ? { itemId, metadataId } : { itemId };

  const item = await prisma.item.findUnique({
    where: { id: itemId },
    select: {
      barcode: true,
      name: true,
      printKey: true,
      language: true,
      shelf: { select: { name: true } },
    },
  });

  const incoming = filterPriceOfferInputsForPersist(
    shelfType,
    shelfName ?? item?.shelf?.name,
    itemNames.length > 0 ? itemNames : [item?.name ?? ""],
    priceOffers.filter(
      (offer) =>
        offer.source &&
        Number.isInteger(offer.priceCents) &&
        offer.priceCents > 0,
    ),
  );

  const disowned = await disownedOfferIds(
    scope,
    item?.printKey,
    item?.language,
  );

  if (incoming.length === 0 && disowned.size === 0) {
    return (
      (await getCachedItemPrices(shelfType, { itemId, metadataId })) ??
      emptyBarcodePrices()
    );
  }

  const merged = await mergePriceOffers(scope, incoming, disowned);
  const observations = toPriceObservations(merged);
  const { priceNew, priceUsed, priceUsedCIB } = summarizeObservedPrices(
    shelfType,
    observations,
  );
  const now = new Date();

  void recordPriceAffinityFromOffers({
    shelfType,
    printKey: item?.printKey,
    providerIds: incoming.map((offer) => offer.source),
  });

  if (metadataId) {
    await persistProviderExternalLinksForMetadata(metadataId, {
      itemBarcode: item?.barcode,
      itemTitle: item?.name,
      itemTitles: itemNames.length > 0 ? itemNames : undefined,
      shelfType,
      priceOffers: merged,
    });
  }

  return withFxPriceEstimated(
    withPriceSourceTraits({
      priceNew,
      priceUsed,
      priceUsedCIB,
      priceLastUpdated: now,
      priceSources: priceSourcesFromOffers(observations),
      priceObservations: serializePriceOffers(observations),
    }),
    observations,
    shelfType,
  );
}

/**
 * Query the price providers for a barcode and merge the result into the cache.
 * Heavy (paid third-party calls) — callers should prefer {@link getCachedBarcodePrices}
 * and only refresh when the cache is missing or stale.
 */
export async function refreshBarcodePrices(
  input: RefreshBarcodePricesInput,
): Promise<BarcodePricesResult> {
  const {
    cleanedBarcode,
    shelfType,
    shelfName,
    primaryName,
    extraNames = [],
    acceptanceNames,
    extraBarcodes = [],
    platformKey,
    releaseDate,
    externalIds,
    providerProductUrls = [],
    printKey,
    language,
  } = input;

  const cached = await prisma.barcodeCache.findUnique({
    where: { barcode: cleanedBarcode },
    include: { rawNames: true },
  });

  pricesLog.debug(
    `Fetching fresh prices for barcode ${cleanedBarcode} (shelf type: ${shelfType})`,
  );

  const rawNamesList = cached?.rawNames?.map((rn) => rn.value) || [];
  const match = buildMatchContext({
    shelfType,
    shelfName,
    primaryTitle: primaryName,
    titles: [...extraNames, primaryName, ...rawNamesList],
    acceptanceTitles: acceptanceNames?.length ? acceptanceNames : [primaryName],
    barcodes: [cleanedBarcode, ...extraBarcodes],
    platformKey,
    releaseDate,
    externalIds,
    providerProductUrls,
    regionHints: rawNamesList,
    printKey: printKey?.trim() || externalIds?.printKey?.trim() || null,
    language,
  });
  const priceOffers = await collectRefreshBarcodePriceOffers(
    toBarcodePriceRefreshContext(match, {
      expandSearchQueries: true,
      signal: input.signal,
    }),
  );

  const persistNames = Array.from(
    new Set(
      [primaryName, ...extraNames, ...(acceptanceNames ?? []), ...rawNamesList]
        .map((name) => name.trim())
        .filter(Boolean),
    ),
  );

  return persistBarcodePrices({
    cleanedBarcode,
    shelfType,
    shelfName,
    itemNames: persistNames,
    priceOffers,
    provider: priceProviderTokenFromOffers(shelfType, priceOffers),
  });
}

/**
 * Query marketplace price providers by title when no barcode is available.
 */
export async function refreshItemPrices(
  input: RefreshItemPricesInput,
): Promise<BarcodePricesResult> {
  const {
    shelfType,
    shelfName,
    primaryName,
    extraNames = [],
    acceptanceNames,
    extraBarcodes = [],
    platformKey,
    releaseDate,
    externalIds,
    itemId,
    metadataId,
    providerProductUrls = [],
    printKey,
    language,
  } = input;

  pricesLog.debug(
    `Fetching title-based prices for item ${itemId} (shelf type: ${shelfType})`,
  );

  const match = buildMatchContext({
    shelfType,
    shelfName,
    primaryTitle: primaryName,
    titles: [...extraNames, primaryName],
    acceptanceTitles: acceptanceNames?.length ? acceptanceNames : [primaryName],
    barcodes: extraBarcodes,
    platformKey,
    releaseDate,
    externalIds,
    providerProductUrls,
    printKey: printKey?.trim() || externalIds?.printKey?.trim() || null,
    language,
  });
  const priceOffers = await collectRefreshBarcodePriceOffers(
    toBarcodePriceRefreshContext(match, {
      expandSearchQueries: true,
      signal: input.signal,
    }),
  );

  const persistNames = Array.from(
    new Set(
      [primaryName, ...extraNames, ...(acceptanceNames ?? [])]
        .map((name) => name.trim())
        .filter(Boolean),
    ),
  );

  return persistItemPrices({
    itemId,
    metadataId,
    shelfType,
    shelfName,
    itemNames: persistNames,
    priceOffers,
  });
}

export {
  finalizeGamePriceProviders,
  getPriceCacheLifetimeMs,
  isPriceCacheFresh,
  shouldRefreshPriceCache,
  shouldReturnCachedPrices,
} from "@/core/commerce/pricing/cachePolicy";
export {
  filterObservationsByOutlierTrim,
  filterUsedPricesAboveNew,
  trimPriceOutlierCents,
} from "@/core/commerce/pricing/outlierTrim";
