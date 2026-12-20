import type { MediaType } from "@/types/providerRegistry";
import {
  isPcLikeGamePlatform,
  metadataCandidatesForType,
} from "@/core/enrich/selection";
import { type ResolveMetadataProvidersOptions } from "@/core/enrich/providerQueue";
import { orderProviderIdsForResolve } from "@/core/enrich/providerRuntimeStats";
import { metadataProviderResolverMap as registeredMetadataAdapters } from "@/core/catalog/bootstrap";
import { loadBarcodeAlternateNames } from "@/core/identify/alternateNames";
import { cleanCode } from "@/core/identify/query";
import {
  buildGameMetadataSearchQueries,
  buildHardwareMetadataSearchQueries,
} from "@/core/enrich/titleMatching";
import { buildBookMetadataSearchQueries } from "@/core/enrich/search/bookSearch";
import { metadataForCachedFicheMerge } from "@/core/enrich/internalMergeKeys";
import type { MetadataResult } from "@/types/metadataProvider";
import { buildBoardGameMetadataSearchQueries } from "@/core/enrich/boardGame";
import { buildPriceSearchQueries } from "@/core/commerce/pricing/searchQueries";
import { resolveGameMetadataPlatform } from "@/core/enrich/platform";
import { detectVideoGamePlatformKey } from "@/core/identify/platforms/platforms";
import { throwIfAborted } from "@/lib/http/abort";
import type { RomChecksums } from "@/types/providerModule";
import {
  buildMatchContext,
  matchInputsFromMetadataResults,
  withMatchOnAdapterContext,
} from "@/core/catalog/matchContext";

import {
  apiProvidersForMetadataPass,
  preferPinnedProviderIds,
} from "@/core/enrich/scrapePassGate";
import { normalizeRomChecksums } from "@/core/enrich/romChecksums";
import { createProviderLookupMemory } from "@/core/enrich/providerLookupMemory";

import { createProgressiveMergePersister } from "@/core/enrich/fetchMerge";
import {
  isOtherLanguageEdition,
  metadataAlignmentNames,
  stage1HasMetadataCapability,
} from "@/core/enrich/metadataFetchGating";

export type FetchMetadataOptions = {
  isBackground?: boolean;
  shelfName?: string | null;
  queuePriority?: "high" | "normal";
  signal?: AbortSignal;
  existingScrapeProviderIds?: readonly string[];
  existingExternalIds?: Record<string, string | null>;
  existingProviderRecordUrls?: Record<string, string>;
  /**
   * Non-scrape providers already on the fiche (fact / attachment sources) that
   * should refresh even when Tier 0+1 capabilities look complete.
   */
  existingFicheProviderIds?: readonly string[];
  /**
   * ROM dump hashes when known (API preview / prior identifier facts).
   * Tier0 dump providers prefer these over title search.
   */
  romChecksums?: RomChecksums;
  /**
   * Prior fiche snapshot (e.g. DB row on force-refresh). Used for capability
   * gating so Tier 0+1 does not blank-slate when identify+cover already exist.
   */
  seededActiveResults?: MetadataResult[];
  /** Manual refresh: discover eligible providers, not only those already pinned. */
  discoverAllEligibleProviders?: boolean;
  /**
   * The stored fiche is already complete and fresh (`isLightRefreshEligible`),
   * so the scrape pass is skipped unless Tier 0+1 leaves a capability gap.
   */
  lightRefresh?: boolean;
  /**
   * Progressive store: called after the API pass and again mid-batch when the
   * merged cover improves or a completed pass adds displayable metadata.
   */
  onApiPassComplete?: (partial: MetadataResult) => Promise<void>;
  confirmDiscoveredBarcode?: (
    metadata: MetadataResult,
  ) => Promise<string | null>;
  /**
   * Print identity for barcode-less objects (cards). Providers that resolve by
   * printing read it instead of falling back to a name search, which cannot
   * tell two prints of the same card apart.
   */
  printKey?: string | null;
  /** Catalogue set of this copy when the printKey is multi-set. */
  setCode?: string | null;
};

function pinnedProviderIdsFromOptions(
  options?: FetchMetadataOptions,
): string[] {
  return [
    ...new Set([
      ...Object.keys(options?.existingExternalIds ?? {}),
      ...Object.keys(options?.existingProviderRecordUrls ?? {}),
      ...(options?.existingFicheProviderIds ?? []),
    ]),
  ];
}

/** Pinned fiche ids first, then dynamic runtime priority — never drops ids. */
export function orderMetadataResolveIds(
  providerIds: readonly string[],
  type: MediaType,
  options?: FetchMetadataOptions,
): string[] {
  const pinned = pinnedProviderIdsFromOptions(options);
  return orderProviderIdsForResolve(
    preferPinnedProviderIds([...providerIds], pinned),
    { mediaType: type, pinnedIds: pinned },
  );
}

/** État d'un passage de `fetchMetadata`, partagé par ses passes. */
export async function prepareMetadataFetchRun(
  name: string,
  type: MediaType,
  barcode?: string | null,
  platform?: string | null,
  options?: FetchMetadataOptions,
) {
  throwIfAborted(options?.signal);
  const resolvedPlatform =
    resolveGameMetadataPlatform(platform, options?.shelfName, type) ??
    (type === "hardware"
      ? (detectVideoGamePlatformKey(name) ?? undefined)
      : undefined);
  const providers = metadataCandidatesForType(type);
  const canonicalProviders = providers.filter((p) => !p.isSecondary);
  const secondaryProviders = providers.filter((p) => p.isSecondary);

  const byProvider = new Map<string, MetadataResult | null>();
  const lookupMemory = createProviderLookupMemory(
    providers.map((provider) => provider.id),
    registeredMetadataAdapters,
  );
  const metadataProviderResolverMap = lookupMemory.adapters;
  const cleanedBarcode = barcode ? cleanCode(barcode) : "";
  const lookupQueriesForName = (queryName: string) =>
    type === "boardgames"
      ? buildBoardGameMetadataSearchQueries(queryName, options?.shelfName)
      : type === "books"
        ? buildBookMetadataSearchQueries(queryName, options?.shelfName)
        : type === "movies" || type === "musics"
          ? buildPriceSearchQueries([queryName.trim()], options?.shelfName)
          : type === "games"
            ? buildGameMetadataSearchQueries(
                queryName,
                resolvedPlatform,
                options?.shelfName,
              )
            : type === "hardware"
              ? buildHardwareMetadataSearchQueries(queryName)
              : [queryName.trim()].filter(Boolean);
  const lookupQueries = lookupQueriesForName(name);
  // Champs communs à chaque contexte de correspondance de ce passage.
  const passMatchContext = (
    fields: Omit<
      Parameters<typeof buildMatchContext>[0],
      "shelfType" | "shelfName" | "primaryTitle" | "printKey"
    >,
  ) =>
    buildMatchContext({
      shelfType: type,
      shelfName: options?.shelfName,
      primaryTitle: name,
      printKey: options?.printKey,
      ...fields,
    });
  const adapterContextBase = withMatchOnAdapterContext(
    {
      type,
      name,
      barcode,
      printKey: options?.printKey,
      setCode: options?.setCode,
      platform: resolvedPlatform,
      shelfName: options?.shelfName,
      lookupQueries,
      // Steam (and other PC storefront adapters) gate on this; mergeMetadata also
      // uses the same flag to keep digital capsules off console shelves.
      includePcSources: isPcLikeGamePlatform(resolvedPlatform),
      isBackground: options?.isBackground,
      queuePriority:
        options?.queuePriority ?? (options?.isBackground ? "normal" : "high"),
      signal: options?.signal,
      // Seed IMDb for scrapes that key off it (LDDb `/search/IMDb/…`, OMDb).
      imdbId: options?.existingExternalIds?.imdb ?? undefined,
      externalIds: options?.existingExternalIds
        ? { ...options.existingExternalIds }
        : undefined,
      providerRecordUrls: options?.existingProviderRecordUrls
        ? { ...options.existingProviderRecordUrls }
        : undefined,
      romChecksums: normalizeRomChecksums(options?.romChecksums),
    },
    passMatchContext({
      titles: lookupQueries,
      barcodes: [barcode],
      platformKey: resolvedPlatform,
      externalIds: options?.existingExternalIds,
    }),
  );

  // 1. Pass 1 — API / key / none. Seed from prior fiche when force-refreshing so
  // we gap-fill instead of blank-slating Tier 0+1. Manual discovery explicitly
  // expands this pass to all eligible providers.
  const apiProviders = canonicalProviders.filter(
    (p) => p.auth.kind !== "scrape",
  );
  const scrapeCanonicalProviders = canonicalProviders.filter(
    (p) => p.auth.kind === "scrape",
  );
  const seededActiveResults = (options?.seededActiveResults ?? []).filter(
    (result) => Boolean(result?.title?.trim() || result?.imageUrl?.trim()),
  );
  /*
    Ce que les résultats apprennent aux autres sources (MatchContext) : une
    édition déclarée dans une autre langue n'est pas l'objet, et le code-barres
    de la fiche en cache n'a jamais été confirmé (sinon ce serait celui de
    l'objet) — le partager relancerait sans fin une mauvaise édition.
  */
  const seededSet = new Set<MetadataResult>(seededActiveResults);
  const storedMetadata = seededActiveResults[0]
    ? metadataForCachedFicheMerge(seededActiveResults[0])
    : undefined;
  const editionMatchInputs = (results: MetadataResult[]) =>
    matchInputsFromMetadataResults(
      results
        .filter((result) => !isOtherLanguageEdition(result, name))
        .map((result) =>
          seededSet.has(result) ? { ...result, barcode: null } : result,
        ),
    );
  const scrapeIdsOf = new Set(
    providers.filter((p) => p.auth.kind === "scrape").map((p) => p.id),
  );
  const pinnedNonScrapeProviderIds = pinnedProviderIdsFromOptions(
    options,
  ).filter((id) => !scrapeIdsOf.has(id));

  // Noms d'alignement : relus par l'écriture progressive, recalculés après la
  // passe des sources API (`runScrapePass`).
  const shared = { alignmentNames: metadataAlignmentNames(name, []) };
  // Titres appris de sources alignées sur la demande (titre canonique, titre
  // mondial) : des noms attestés de l'objet, gardés pour la fusion finale.
  const learnedObjectTitles: string[] = [];
  const progressive = createProgressiveMergePersister({
    type,
    name,
    barcode,
    cleanedBarcode,
    resolvedPlatform,
    shelfName: options?.shelfName,
    providers,
    getAlignmentNames: () => shared.alignmentNames,
    onProgressive: options?.onApiPassComplete,
    storedMetadata,
  });

  const resolvePassOptions: ResolveMetadataProvidersOptions = {
    mediaType: type,
    onProviderResult: options?.onApiPassComplete
      ? async ({ result, byProvider: completed }) => {
          if (!result) return;
          // Progressive writes observe the pass. Only the caller commits its
          // accepted results to the shared state used by later searches.
          const snapshot = new Map(byProvider);
          for (const [id, value] of completed) {
            if (value) snapshot.set(id, value);
          }
          await progressive.persistFromByProvider(snapshot);
        }
      : undefined,
  };

  const apiIdsAllowed = new Set(
    apiProvidersForMetadataPass({
      type,
      activeResults: seededActiveResults,
      candidateApiProviderIds: apiProviders.map((p) => p.id),
      pinnedNonScrapeProviderIds,
      discoverAllEligibleProviders: options?.discoverAllEligibleProviders,
      printKey: options?.printKey,
      hasCapability: stage1HasMetadataCapability,
    }),
  );
  const apiProvidersToResolve = apiProviders.filter((p) =>
    apiIdsAllowed.has(p.id),
  );

  // Noms connus du code-barres scanné : servent à juger l'alignement des
  // résultats (relance des sources muettes, puis fusion).
  const barcodeAlternateNames = cleanedBarcode
    ? await loadBarcodeAlternateNames(cleanedBarcode)
    : [];

  return {
    name,
    type,
    barcode,
    options,
    resolvedPlatform,
    providers,
    canonicalProviders,
    secondaryProviders,
    byProvider,
    lookupMemory,
    metadataProviderResolverMap,
    cleanedBarcode,
    lookupQueriesForName,
    lookupQueries,
    passMatchContext,
    adapterContextBase,
    apiProviders,
    scrapeCanonicalProviders,
    seededActiveResults,
    storedMetadata,
    editionMatchInputs,
    learnedObjectTitles,
    progressive,
    resolvePassOptions,
    apiProvidersToResolve,
    barcodeAlternateNames,
    shared,
  };
}

export type MetadataFetchRun = Awaited<
  ReturnType<typeof prepareMetadataFetchRun>
>;
