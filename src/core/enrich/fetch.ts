import type { MediaType, ProviderInfo } from "@/types/providerRegistry";
import {
  isMediaType,
  isPcLikeGamePlatform,
  isMetadataProviderQuotaBlocked,
  metadataCandidatesForType,
} from "@/core/enrich/selection";
import {
  resolveMetadataProvidersInOrder,
  resolveProviderWithTimeout,
  type ResolveMetadataProvidersOptions,
} from "@/core/enrich/providerQueue";
import {
  orderProviderIdsForResolve,
  recordContributionsFromMergedMetadata,
} from "@/core/enrich/providerRuntimeStats";
import { runWithConcurrency } from "@/lib/async";
import { metadataProviderResolverMap as registeredMetadataAdapters } from "@/core/catalog/bootstrap";
import { loadBarcodeAlternateNames } from "@/core/identify/alternateNames";
import { cleanCode } from "@/core/identify/query";
import { normalizeProductBarcode } from "@/core/identify/normalize";
import {
  buildGameMetadataFallbackNames,
  buildGameMetadataSearchQueries,
  buildHardwareMetadataSearchQueries,
  isMetadataTitleAligned,
  isGenericTitleFragment,
  shouldRecheckMetadataMatch,
  findBetterMetadataMatch,
} from "@/core/enrich/titleMatching";
import {
  areDisplayTitlesSameProduct,
  requestedTitleCoversCurrentTitle,
} from "@/core/enrich/titles/displayScore";
import { preferredMetadataLanguagesFromShelfName } from "@/core/enrich/shelfContentLocale";
import { buildBookMetadataSearchQueries } from "@/core/enrich/search/bookSearch";
import { shelfQualifiedTitles } from "@/core/enrich/titles/shelfQualifiedTitle";
import { withCrossEditionAliases } from "@/core/enrich/search/crossEditionAliases";
import { aliasesExcludingTitle } from "@/core/enrich/aliases";
import {
  dedupeFieldEvidence,
  dedupeFacts,
  metadataFieldEvidence,
} from "@/core/enrich/facts";
import {
  dedupeProviderExternalLinkFacts,
  externalLinkFactsFromFieldEvidence,
} from "@/core/enrich/providerExternalLinks";
import {
  CACHED_FICHE_MERGE_KEY,
  metadataForCachedFicheMerge,
} from "@/core/enrich/internalMergeKeys";
import type { MetadataResult } from "@/types/metadataProvider";
import { buildBoardGameMetadataSearchQueries } from "@/core/enrich/boardGame";
import { buildPriceSearchQueries } from "@/core/commerce/pricing/searchQueries";
import { resolveGameMetadataPlatform } from "@/core/enrich/platform";
import { inferTextLanguage } from "@/core/locale/preference";
import { detectVideoGamePlatformKey } from "@/core/identify/platforms/platforms";
import { throwIfAborted } from "@/lib/http/abort";
import { listingLooksLikeMerchAccessory } from "@/core/identify/titleUtils";
import type {
  MetadataAdapterContext,
  RomChecksums,
} from "@/types/providerModule";
import {
  buildMatchContext,
  matchInputsFromMetadataResults,
  withMatchOnAdapterContext,
  withMetadataLookupTitle,
} from "@/core/catalog/matchContext";

import { metadataHasDisplayImage } from "@/core/enrich/media/displayImage";
import { metadataResultsNeedGalleryEnrichment } from "@/core/enrich/media/galleryEnrichment";
import {
  apiProvidersForMetadataPass,
  preferPinnedProviderIds,
  scrapeProvidersForMetadataPass,
  shouldRunScrapeMetadataPass,
  metadataPassCapabilitiesIncomplete,
} from "@/core/enrich/scrapePassGate";
import { normalizeRomChecksums } from "@/core/enrich/romChecksums";
import { learnedLookupTitles } from "@/core/enrich/learnedLookupTitles";
import { createProviderLookupMemory } from "@/core/enrich/providerLookupMemory";
import { resolveProviderDiscoveries } from "@/core/enrich/resolveProviderDiscoveries";
import { barcodeCandidateFact } from "@/core/collect/barcodeCandidates";
import {
  newSharedExternalIds,
  sharesExternalIdentity,
} from "@/core/enrich/sharedExternalIdentity";
import { corroboratedExtendedTitles } from "@/core/enrich/titles/corroboratedTitles";
import { METADATA_TITLE_ALIGN_FLOOR } from "@/core/enrich/titles/identityThresholds";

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
function orderMetadataResolveIds(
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

function createProgressiveMergePersister(input: {
  type: MediaType;
  name: string;
  barcode?: string | null;
  cleanedBarcode: string;
  resolvedPlatform?: string | null;
  shelfName?: string | null;
  providers: ProviderInfo[];
  getAlignmentNames: () => string[];
  onProgressive?: (partial: MetadataResult) => Promise<void>;
  storedMetadata?: MetadataResult;
}): {
  persistFromByProvider: (
    byProvider: Map<string, MetadataResult | null>,
    checkpoint?: boolean,
  ) => Promise<void>;
} {
  let lastImageUrl = "";
  let lastSnapshot: string | undefined;
  let chain: Promise<void> = Promise.resolve();

  const persistFromByProvider = async (
    byProvider: Map<string, MetadataResult | null>,
    checkpoint = false,
  ) => {
    if (!input.onProgressive) return;

    const run = async () => {
      if (!Array.from(byProvider.values()).some(Boolean)) return;

      // Preserve the saved fiche in partial writes as well as in the final merge.
      const inputs = new Map(byProvider);
      if (input.storedMetadata) {
        inputs.set(CACHED_FICHE_MERGE_KEY, input.storedMetadata);
      }
      const merged = await buildMergedMetadataFromByProvider({
        type: input.type,
        name: input.name,
        barcode: input.barcode,
        cleanedBarcode: input.cleanedBarcode,
        resolvedPlatform: input.resolvedPlatform,
        shelfName: input.shelfName,
        byProvider: inputs,
        providers: input.providers,
        alignmentNames: input.getAlignmentNames(),
      });
      if (!merged) return;

      const imageUrl = merged.imageUrl?.trim() || "";
      const improvedCover = Boolean(imageUrl) && imageUrl !== lastImageUrl;
      if (lastSnapshot !== undefined && !improvedCover && !checkpoint) return;

      // Phase boundaries can add facts, media or text with the same cover.
      // Compare the display payload to avoid writing unchanged snapshots.
      const snapshot = JSON.stringify([
        merged.title,
        merged.description,
        imageUrl,
        merged.heroImageUrl,
        merged.releaseDate,
        merged.aliases,
        merged.authors,
        merged.publishers,
        merged.attachments,
        merged.facts,
        merged.pageCount,
        merged.duration,
        merged.tracksCount,
        merged.externalIds,
      ]);
      if (snapshot === lastSnapshot) return;

      try {
        await input.onProgressive?.(merged);
        lastSnapshot = snapshot;
        lastImageUrl = imageUrl;
        recordContributionsFromMergedMetadata(merged, input.type);
      } catch (error) {
        metadataFetchLog.warn(
          "Progressive mid-batch store failed; continuing",
          error,
        );
      }
    };

    chain = chain.then(run, run);
    await chain;
  };

  return { persistFromByProvider };
}

export async function fetchMetadata(
  name: string,
  type: MediaType,
  barcode?: string | null,
  platform?: string | null,
  options?: FetchMetadataOptions,
): Promise<MetadataResult | null> {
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
  const lookupQueries =
    type === "boardgames"
      ? buildBoardGameMetadataSearchQueries(name, options?.shelfName)
      : type === "books"
        ? buildBookMetadataSearchQueries(name, options?.shelfName)
        : type === "movies" || type === "musics"
          ? buildPriceSearchQueries([name.trim()], options?.shelfName)
          : type === "games"
            ? buildGameMetadataSearchQueries(
                name,
                resolvedPlatform,
                options?.shelfName,
              )
            : type === "hardware"
              ? buildHardwareMetadataSearchQueries(name)
              : [name.trim()].filter(Boolean);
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
    buildMatchContext({
      shelfType: type,
      shelfName: options?.shelfName,
      primaryTitle: name,
      printKey: options?.printKey,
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

  let alignmentNames = metadataAlignmentNames(name, []);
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
    getAlignmentNames: () => alignmentNames,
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

  if (apiProvidersToResolve.length > 0) {
    throwIfAborted(options?.signal);
    /*
      Passe 0 : les catalogues locaux (`supplyMode: local_catalog`, sans
      réseau) d'abord. Ce qu'ils savent de l'objet — titre canonique, titres
      régionaux, alias — entre dans le MatchContext avant que les sources API
      ne cherchent : un titre demandé en français ne départage pas, à lui seul,
      les noms anglais d'une même série.
    */
    const resolveIds = (ids: string[]) =>
      orderMetadataResolveIds(
        metadataProvidersReadyToResolve(ids),
        type,
        options,
      );
    const localIds = apiProvidersToResolve
      .filter((p) => p.supplyMode === "local_catalog")
      .map((p) => p.id);
    const remoteIds = apiProvidersToResolve
      .filter((p) => p.supplyMode !== "local_catalog")
      .map((p) => p.id);

    let remoteContext = adapterContextBase;
    if (localIds.length > 0) {
      const localResults = await resolveMetadataProvidersInOrder(
        resolveIds(localIds),
        adapterContextBase,
        metadataProviderResolverMap,
        resolvePassOptions,
      );
      const localActive: MetadataResult[] = [];
      for (const [id, res] of localResults.entries()) {
        if (res) byProvider.set(id, res);
        if (res) localActive.push(res);
      }
      // Seul un catalogue local qui a trouvé l'objet demandé enseigne quelque
      // chose aux sources en ligne : le premier épisode d'une série renvoyé
      // pour sa suite ne doit pas devenir leur requête ni leur contexte.
      const requestNames = metadataAlignmentNames(name, barcodeAlternateNames);
      const isRequestAligned = (res: MetadataResult) =>
        isMetadataTitleAligned(res, requestNames, METADATA_TITLE_ALIGN_FLOOR, {
          shelfType: type,
        });
      let localAligned = localActive.filter(isRequestAligned);
      const learnedContext = (aligned: MetadataResult[]) => {
        const learned = editionMatchInputs(aligned);
        return withMatchOnAdapterContext(
          {
            ...adapterContextBase,
            // Après les requêtes tirées du nom : le titre canonique et le titre
            // de la région préférée que le catalogue local connaît.
            lookupQueries: [
              ...lookupQueries,
              ...learnedLookupTitles(aligned, lookupQueries),
            ],
          },
          buildMatchContext({
            shelfType: type,
            shelfName: options?.shelfName,
            primaryTitle: name,
            printKey: options?.printKey,
            titles: [...lookupQueries, ...(learned.titles ?? [])],
            barcodes: [barcode, ...(learned.barcodes ?? [])],
            platformKey: resolvedPlatform ?? learned.platformKey,
            releaseDate: learned.releaseDate,
            externalIds: {
              ...(options?.existingExternalIds ?? {}),
              ...(learned.externalIds ?? {}),
            },
          }),
        );
      };
      if (localAligned.length > 0) {
        remoteContext = learnedContext(localAligned);
      }
      /*
        Les catalogues locaux s'enseignent aussi entre eux, sans coût réseau :
        le code produit ou le titre qu'un catalogue connaît (titre français →
        code produit) permet à un autre de trouver la même sortie sous son
        nom à lui. Retenu s'il est aligné sur la demande ou s'il partage un
        identifiant avec un résultat aligné (même code produit = même objet).
      */
      for (let round = 0; round < 2 && localAligned.length > 0; round++) {
        const silentLocalIds = localIds.filter((id) => !byProvider.get(id));
        if (silentLocalIds.length === 0) break;
        const chained = await resolveMetadataProvidersInOrder(
          resolveIds(silentLocalIds),
          remoteContext,
          metadataProviderResolverMap,
          { mediaType: type },
        );
        const newlyAligned: MetadataResult[] = [];
        for (const [id, res] of chained.entries()) {
          if (!res) continue;
          if (
            isRequestAligned(res) ||
            sharesExternalIdentity(res, localAligned)
          ) {
            byProvider.set(id, res);
            newlyAligned.push(res);
          }
        }
        if (newlyAligned.length === 0) break;
        learnedObjectTitles.push(
          ...learnedLookupTitles(newlyAligned, [
            ...lookupQueries,
            ...learnedObjectTitles,
          ]),
        );
        localAligned = [...localAligned, ...newlyAligned];
        remoteContext = learnedContext(localAligned);
        await progressive.persistFromByProvider(byProvider, true);
      }
      throwIfAborted(options?.signal);
    }

    if (remoteIds.length > 0) {
      const apiResults = await resolveMetadataProvidersInOrder(
        resolveIds(remoteIds),
        remoteContext,
        metadataProviderResolverMap,
        resolvePassOptions,
      );
      for (const [id, res] of apiResults.entries()) {
        if (res) byProvider.set(id, res);
      }

      /*
        Relance des sources muettes : ce qu'une source a appris de l'objet
        (titre canonique d'un jeu demandé sous son nom français) est redonné
        à celles qui n'ont rien trouvé avec le nom saisi. Seulement des
        résultats alignés sur le titre demandé, seulement des titres nouveaux.
      */
      const triedQueries = remoteContext.lookupQueries ?? lookupQueries;
      // Un titre complet que plusieurs sources donnent à l'identique est un
      // nom connu de l'objet dès ici (« Alexandra Ledermann 2 : Mon Aventure
      // au Haras ») : sans lui, la source qui le porte n'est pas retenue et
      // son titre mondial n'est jamais appris.
      const retryAlignmentNames = metadataAlignmentNames(name, [
        ...barcodeAlternateNames,
        ...corroboratedExtendedTitles(
          name,
          Array.from(byProvider.entries()).map(([providerId, res]) => ({
            providerId,
            title: res?.title,
          })),
        ),
      ]);
      // Catalogues locaux compris : un résultat local qui n'était pas aligné
      // sur le nom saisi (titre avec sous-titre) peut l'être sur le titre
      // complet corroboré, et enseigne alors son code produit.
      const acceptedRemoteEntries = Array.from(byProvider.entries()).filter(
        (entry): entry is [string, MetadataResult] =>
          Boolean(entry[1]?.title?.trim()) &&
          isMetadataTitleAligned(
            entry[1]!,
            retryAlignmentNames,
            METADATA_TITLE_ALIGN_FLOOR,
            {
              shelfType: type,
            },
          ),
      );
      const acceptedRemote = acceptedRemoteEntries.map(([, res]) => res);
      // Un identifiant partagé appris (code produit…) vaut un titre appris :
      // un catalogue qui cherche par code trouve la sortie exacte.
      const knownExternalIds = {
        ...(remoteContext.externalIds ?? {}),
        ...(remoteContext.match?.externalIds ?? {}),
      };
      const learnedSharedIds = acceptedRemoteEntries.some(
        ([providerId, res]) =>
          newSharedExternalIds(providerId, res, knownExternalIds).length > 0,
      );
      const learnedFromRemote = learnedLookupTitles(
        acceptedRemote.filter(
          (result) => !isOtherLanguageEdition(result, name),
        ),
        triedQueries,
      );
      learnedObjectTitles.push(...learnedFromRemote);
      // Catalogues locaux compris : ils ne connaissent souvent l'objet que
      // sous son titre canonique (« Flash Focus » pour « Gym des Yeux »).
      // Un identifiant appris seul ne relance que les catalogues locaux
      // (immédiats) ; un titre appris relance aussi les sources en ligne.
      const silentIds = (
        learnedFromRemote.length > 0
          ? [...localIds, ...remoteIds]
          : learnedSharedIds
            ? localIds
            : []
      ).filter((id) => !byProvider.get(id));
      if (silentIds.length > 0) {
        throwIfAborted(options?.signal);
        const learnedMatch = editionMatchInputs(acceptedRemote);
        const retryContext = withMatchOnAdapterContext(
          {
            ...remoteContext,
            lookupQueries: [...triedQueries, ...learnedFromRemote],
          },
          buildMatchContext({
            shelfType: type,
            shelfName: options?.shelfName,
            primaryTitle: name,
            printKey: options?.printKey,
            titles: [
              ...(remoteContext.match?.titles ?? lookupQueries),
              ...(learnedMatch.titles ?? []),
            ],
            barcodes: [
              barcode,
              ...(remoteContext.match?.barcodes ?? []),
              ...(learnedMatch.barcodes ?? []),
            ],
            platformKey:
              remoteContext.match?.platformKey ??
              resolvedPlatform ??
              learnedMatch.platformKey,
            releaseDate: learnedMatch.releaseDate,
            externalIds: {
              ...(remoteContext.externalIds ?? {}),
              ...(learnedMatch.externalIds ?? {}),
            },
          }),
        );
        const retryResults = await resolveMetadataProvidersInOrder(
          resolveIds(silentIds),
          retryContext,
          metadataProviderResolverMap,
          resolvePassOptions,
        );
        for (const [id, res] of retryResults.entries()) {
          if (res) byProvider.set(id, res);
        }
      }
    }
  }

  let stage1Active = [
    ...seededActiveResults,
    ...(Array.from(byProvider.values()).filter(Boolean) as MetadataResult[]),
  ];

  if (!cleanedBarcode && stage1Active.length > 0) {
    // Seules les sources de cette passe découvrent un ISBN : celui de la fiche
    // en cache n'a jamais été confirmé (sinon ce serait le code de l'objet),
    // et le relancer reconduirait sans fin une mauvaise édition.
    await bootstrapBookProvidersWithDiscoveredIsbn(
      type,
      name,
      Array.from(byProvider.values()).filter(
        (result): result is MetadataResult => Boolean(result),
      ),
      byProvider,
      adapterContextBase,
      resolvePassOptions,
      metadataProviderResolverMap,
    );
    stage1Active = [
      ...seededActiveResults,
      ...(Array.from(byProvider.values()).filter(Boolean) as MetadataResult[]),
    ];
  }

  // Un titre complet que plusieurs sources donnent à l'identique vaut un nom
  // connu de l'objet, comme ceux du code-barres (voir corroboratedTitles).
  const corroboratedTitles = corroboratedExtendedTitles(
    name,
    Array.from(byProvider.entries()).map(([providerId, res]) => ({
      providerId,
      title: res?.title,
    })),
  );
  alignmentNames = metadataAlignmentNames(name, [
    ...barcodeAlternateNames,
    ...corroboratedTitles,
    ...learnedObjectTitles,
  ]);

  await progressive.persistFromByProvider(byProvider, true);

  const scrapeCandidateIds = [
    ...scrapeCanonicalProviders,
    ...secondaryProviders.filter((p) => p.auth.kind === "scrape"),
  ].map((p) => p.id);

  const scrapePassOptions = {
    type,
    activeResults: stage1Active,
    existingScrapeProviderIds: options?.existingScrapeProviderIds,
    candidateScrapeProviderIds: scrapeCandidateIds,
    discoverAllEligibleProviders: options?.discoverAllEligibleProviders,
    hasCapability: stage1HasMetadataCapability,
    lightRefresh: options?.lightRefresh,
  };
  const scrapeIdsAllowed = new Set(
    scrapeProvidersForMetadataPass(scrapePassOptions),
  );
  const runScrapePass = shouldRunScrapeMetadataPass(scrapePassOptions);

  // API pass (TMDB) may have just minted imdb — forward it to scrapes that
  // resolve by IMDb id (LDDb) before Stage-2 secondaries.
  const apiExternalIds: Record<string, string | null> = {
    ...(adapterContextBase.externalIds ?? {}),
  };
  for (const result of byProvider.values()) {
    if (!result?.externalIds) continue;
    for (const [key, value] of Object.entries(result.externalIds)) {
      if (value && !apiExternalIds[key]) apiExternalIds[key] = value;
    }
  }
  /*
    La passe scrape (navigateur anti-bot, la plus chère) cherche avec ce que
    l'on sait déjà de l'objet : les titres et codes-barres des seuls résultats
    alignés sur la demande. Une saisie fautive (« Caleba's ») trouvée par une
    source API sous son vrai titre ne coûte plus une recherche à vide.
  */
  const alignedStage1 = Array.from(byProvider.values()).filter(
    (res): res is MetadataResult =>
      Boolean(res?.title?.trim()) &&
      isMetadataTitleAligned(res!, alignmentNames, METADATA_TITLE_ALIGN_FLOOR, {
        shelfType: type,
      }),
  );
  const alignedStage1Match = editionMatchInputs(alignedStage1);
  const scrapeLookupQueries = [
    ...lookupQueries,
    ...learnedLookupTitles(
      alignedStage1.filter((result) => !isOtherLanguageEdition(result, name)),
      lookupQueries,
    ),
  ];
  const scrapeAdapterContext = withMatchOnAdapterContext(
    {
      ...adapterContextBase,
      lookupQueries: scrapeLookupQueries,
      imdbId: apiExternalIds.imdb ?? adapterContextBase.imdbId,
      externalIds: apiExternalIds,
    },
    buildMatchContext({
      shelfType: type,
      shelfName: options?.shelfName,
      primaryTitle: name,
      printKey: options?.printKey,
      titles: [...scrapeLookupQueries, ...(alignedStage1Match.titles ?? [])],
      barcodes: [barcode, ...(alignedStage1Match.barcodes ?? [])],
      platformKey: resolvedPlatform ?? alignedStage1Match.platformKey,
      releaseDate: alignedStage1Match.releaseDate,
      externalIds: apiExternalIds,
    }),
  );

  if (runScrapePass && scrapeCanonicalProviders.length > 0) {
    throwIfAborted(options?.signal);
    const activeSoFar = Array.from(byProvider.values()).filter(
      Boolean,
    ) as MetadataResult[];
    const toResolve = scrapeCanonicalProviders.filter(
      (p) =>
        scrapeIdsAllowed.has(p.id) &&
        !shouldSkipRedundantBookScrapeRound(
          type,
          p,
          activeSoFar,
          options?.isBackground,
        ),
    );
    const orderedIds = orderMetadataResolveIds(
      toResolve.map((p) => p.id),
      type,
      options,
    );
    if (orderedIds.length > 0) {
      const scrapeResults = await resolveMetadataProvidersInOrder(
        metadataProvidersReadyToResolve(orderedIds),
        scrapeAdapterContext,
        metadataProviderResolverMap,
        resolvePassOptions,
      );
      for (const [id, res] of scrapeResults.entries()) {
        if (res) byProvider.set(id, res);
      }
      await progressive.persistFromByProvider(byProvider, true);
    }
  }

  stage1Active = [
    ...seededActiveResults,
    ...(Array.from(byProvider.values()).filter(Boolean) as MetadataResult[]),
  ];

  // 2. Build accumulated context from Stage 1 results
  const stage1FallbackNames = buildGameMetadataFallbackNames(
    name,
    barcodeAlternateNames,
    alignedProviderResultsForFallback(
      byProvider,
      providers,
      alignmentNames,
      type,
    ),
  );

  const stage1ExternalIds: Record<string, string | null> = {
    ...(options?.existingExternalIds ?? {}),
  };
  for (const s of stage1Active) {
    if (s.externalIds) {
      for (const [key, value] of Object.entries(s.externalIds)) {
        if (value && !stage1ExternalIds[key]) {
          stage1ExternalIds[key] = value;
        }
      }
    }
  }
  const imdbId = stage1ExternalIds.imdb;
  const stage1MatchContributions = editionMatchInputs(stage1Active);
  const stage1LookupQueries = [
    ...scrapeLookupQueries,
    ...learnedLookupTitles(
      Array.from(byProvider.values()).filter(
        (result): result is MetadataResult =>
          Boolean(
            result &&
            !isOtherLanguageEdition(result, name) &&
            isMetadataTitleAligned(
              result,
              alignmentNames,
              METADATA_TITLE_ALIGN_FLOOR,
              { shelfType: type },
            ),
          ),
      ),
      scrapeLookupQueries,
    ),
  ];
  const stage1AdapterContext = withMatchOnAdapterContext(
    {
      ...adapterContextBase,
      lookupQueries: stage1LookupQueries,
      imdbId,
      externalIds: stage1ExternalIds,
      fallbackNames: stage1FallbackNames,
    },
    buildMatchContext({
      shelfType: type,
      shelfName: options?.shelfName,
      primaryTitle: name,
      printKey: options?.printKey,
      titles: [
        name,
        ...stage1FallbackNames,
        ...(stage1MatchContributions.titles ?? []),
      ],
      barcodes: [barcode, ...(stage1MatchContributions.barcodes ?? [])],
      platformKey: stage1MatchContributions.platformKey ?? resolvedPlatform,
      releaseDate: stage1MatchContributions.releaseDate,
      externalIds: stage1ExternalIds,
    }),
  );

  // 3. Stage 2: Resolve secondary providers concurrently with Stage 1 context
  if (secondaryProviders.length > 0) {
    throwIfAborted(options?.signal);
    const stage1Results = [
      ...seededActiveResults,
      ...Array.from(byProvider.values()),
    ];
    const stage1ActiveResults = stage1Results.filter(
      Boolean,
    ) as MetadataResult[];
    const stage1NeedsGallery = metadataResultsNeedGalleryEnrichment(
      type,
      stage1ActiveResults,
      cleanedBarcode,
    );
    const stage1CapabilitiesIncomplete = metadataPassCapabilitiesIncomplete({
      type,
      activeResults: stage1ActiveResults,
      hasCapability: stage1HasMetadataCapability,
    });

    const toResolve = secondaryProviders.filter((p) => {
      if (isMetadataProviderQuotaBlocked(p.id)) return false;
      if (options?.discoverAllEligibleProviders) return true;
      if (
        shouldFetchGameGallerySourceInStage2(
          type,
          p,
          stage1NeedsGallery,
          stage1ActiveResults,
          byProvider.get(p.id) ?? null,
          cleanedBarcode,
          options?.shelfName,
        )
      ) {
        return true;
      }
      if (
        shouldFetchMarketplaceListingInStage2(
          type,
          p,
          byProvider.get(p.id) ?? null,
          stage1ActiveResults,
        )
      ) {
        return true;
      }
      if (
        stage1NeedsGallery &&
        shouldResolveProviderForGallery(
          type,
          p,
          byProvider.get(p.id) ?? null,
          stage1ActiveResults,
          cleanedBarcode,
        )
      ) {
        return true;
      }
      // Seed/Tier0+1 already complete — do not wake non-scrape secondaries.
      if (p.auth.kind !== "scrape") {
        if (!stage1CapabilitiesIncomplete) return false;
        return true;
      }
      if (!scrapeIdsAllowed.has(p.id)) return false;
      if (
        shouldSkipRedundantBookScrapeRound(
          type,
          p,
          stage1ActiveResults,
          options?.isBackground,
        )
      ) {
        return false;
      }
      if (
        shouldSkipRedundantGameScrapeRound(
          type,
          p,
          stage1ActiveResults,
          stage1NeedsGallery,
          options?.shelfName,
          cleanedBarcode,
        )
      ) {
        return false;
      }
      const caps = metadataCapabilitiesOf(p);
      return caps.some(
        (cap) => !stage1HasMetadataCapability(stage1Results, cap),
      );
    });

    if (toResolve.length > 0) {
      const secondaryResults = await resolveMetadataProvidersInOrder(
        orderMetadataResolveIds(
          toResolve.map((p) => p.id),
          type,
          options,
        ),
        stage1AdapterContext,
        metadataProviderResolverMap,
        resolvePassOptions,
      );
      for (const [id, res] of secondaryResults.entries()) {
        if (res) byProvider.set(id, res);
      }
      await progressive.persistFromByProvider(byProvider, true);
    }
  }

  const hasAnyResult = Array.from(byProvider.values()).some(
    (res) => res !== null,
  );
  if (!hasAnyResult) {
    // Force-refresh with a complete seed and no pinned scrapes/API pins to hit.
    return seededActiveResults[0] ?? null;
  }

  if (storedMetadata) {
    byProvider.set(CACHED_FICHE_MERGE_KEY, storedMetadata);
  }

  // 4. Build final canonical fallback names from all successful queries
  const allActive = [
    ...seededActiveResults,
    ...(Array.from(byProvider.values()).filter(Boolean) as MetadataResult[]),
  ];
  const finalFallbackNames = buildGameMetadataFallbackNames(
    name,
    barcodeAlternateNames,
    alignedProviderResultsForFallback(
      byProvider,
      providers,
      alignmentNames,
      type,
    ),
  );

  const finalExternalIds: Record<string, string | null> = {
    ...(options?.existingExternalIds ?? {}),
  };
  for (const s of allActive) {
    if (s.externalIds) {
      for (const [key, value] of Object.entries(s.externalIds)) {
        if (value && !finalExternalIds[key]) {
          finalExternalIds[key] = value;
        }
      }
    }
  }
  const finalImdbId = finalExternalIds.imdb;
  const finalMatchContributions = editionMatchInputs(allActive);
  const finalAdapterContext = withMatchOnAdapterContext(
    {
      ...adapterContextBase,
      imdbId: finalImdbId,
      externalIds: finalExternalIds,
      fallbackNames: finalFallbackNames,
    },
    buildMatchContext({
      shelfType: type,
      shelfName: options?.shelfName,
      primaryTitle: name,
      printKey: options?.printKey,
      titles: [
        name,
        ...finalFallbackNames,
        ...(finalMatchContributions.titles ?? []),
      ],
      barcodes: [barcode, ...(finalMatchContributions.barcodes ?? [])],
      platformKey: finalMatchContributions.platformKey ?? resolvedPlatform,
      releaseDate: finalMatchContributions.releaseDate,
      externalIds: finalExternalIds,
    }),
  );

  // 5. Fallback Pass: retry missing search-capable providers using fallback
  // names. Gating (which providers to run) is decided once against the
  // post-stage-2 snapshot; the providers themselves are independent, so they run
  // concurrently and their results are applied in registry order to keep the
  // downstream merge deterministic regardless of completion order.
  const fallbackSnapshot = [
    ...seededActiveResults,
    ...(Array.from(byProvider.values()).filter(Boolean) as MetadataResult[]),
  ];
  const fallbackNeedsGallery = metadataResultsNeedGalleryEnrichment(
    type,
    fallbackSnapshot,
    cleanedBarcode,
  );
  const fallbackCapabilitiesIncomplete = metadataPassCapabilitiesIncomplete({
    type,
    activeResults: fallbackSnapshot,
    hasCapability: stage1HasMetadataCapability,
  });

  const fallbackProviderIds = providers
    .filter((providerInfo) => {
      if (!providerInfo.capabilities.includes("identify")) return false;
      if (isMetadataProviderQuotaBlocked(providerInfo.id)) return false;
      if (!metadataProviderResolverMap.get(providerInfo.id)) return false;

      const existing = byProvider.get(providerInfo.id);
      if (
        shouldSkipRateLimitedStageOneFallback(
          providerInfo,
          existing,
          type,
          fallbackSnapshot,
          cleanedBarcode,
        )
      ) {
        return false;
      }
      if (
        existing &&
        !shouldResolveProviderForGallery(
          type,
          providerInfo,
          existing,
          fallbackSnapshot,
          cleanedBarcode,
        )
      ) {
        return false;
      }

      if (
        shouldSkipMetadataFallbackProvider(
          type,
          providerInfo,
          existing,
          fallbackSnapshot,
          fallbackNeedsGallery,
          options?.shelfName,
          cleanedBarcode,
          options?.isBackground,
        )
      ) {
        return false;
      }

      // Seed already complete — skip seeker fallbacks (gallery path above still runs).
      if (
        !fallbackCapabilitiesIncomplete &&
        !fallbackNeedsGallery &&
        providerInfo.auth.kind !== "scrape"
      ) {
        return false;
      }

      return true;
    })
    .map((providerInfo) => providerInfo.id);

  // adapter.resolve already routes through the per-provider queue
  // (wrapMetadataProviderAdapter). Do NOT wrap it again in
  // runQueuedMetadataProviderCall: on a concurrency-1 provider queue the outer
  // task would hold the only slot while awaiting the inner task, which can never
  // start — a re-entrant deadlock that hangs the request.
  //
  // Comme les autres passes, celle-ci publie chaque réponse dès qu'elle arrive
  // (instantané, l'état partagé n'est commis qu'en fin de passe) : un job coupé
  // par son budget en cours de passe garde ce que les sources rapides ont
  // trouvé.
  const fallbackCompleted = new Map<string, MetadataResult>();
  const fallbackResults = await runWithConcurrency(
    orderMetadataResolveIds(fallbackProviderIds, type, options),
    METADATA_RESOLVE_CONCURRENCY,
    async (providerId) => {
      throwIfAborted(options?.signal);
      const providerInfo = providers.find((p) => p.id === providerId);
      const adapter = metadataProviderResolverMap.get(providerId);
      if (!providerInfo || !adapter) return { providerId, resolved: null };

      // Même délai souple que les autres passes, pour toute la suite de noms
      // de la source : une source lente ou sourde au signal ne tient plus le
      // job (un index parcouru page à page le tenait 125 s).
      const resolved = await resolveProviderWithTimeout(
        {
          id: providerId,
          resolve: (guarded) =>
            resolveWithFallbackNames(
              finalFallbackNames,
              (fallbackName) =>
                adapter.resolve(
                  withMetadataLookupTitle(
                    { ...finalAdapterContext, signal: guarded.signal },
                    fallbackName,
                    lookupQueriesForName(fallbackName),
                  ),
                ),
              {
                limit: metadataFallbackQueryLimit(providerInfo, cleanedBarcode),
                validate: (candidate, fallbackName) =>
                  isMetadataTitleAligned(
                    candidate,
                    providerInfo.requiresTitleAlignment
                      ? [name, ...barcodeAlternateNames]
                      : [name, fallbackName, ...finalFallbackNames],
                    METADATA_TITLE_ALIGN_FLOOR,
                    { shelfType: type },
                  ),
              },
            ),
        },
        finalAdapterContext,
        type,
      );

      if (resolved) {
        fallbackCompleted.set(providerId, resolved);
        const snapshot = new Map(byProvider);
        for (const [id, value] of fallbackCompleted) snapshot.set(id, value);
        await progressive.persistFromByProvider(snapshot);
      }

      return { providerId, resolved };
    },
  );

  for (const { providerId, resolved } of fallbackResults) {
    if (resolved) byProvider.set(providerId, resolved);
  }

  await progressive.persistFromByProvider(byProvider, true);

  const recheckResults = await runWithConcurrency(
    providers.filter((p) => p.metadataMatchRecheck).map((p) => p.id),
    METADATA_RESOLVE_CONCURRENCY,
    async (providerId) => {
      throwIfAborted(options?.signal);
      const current = byProvider.get(providerId);
      if (
        !current ||
        isMetadataProviderQuotaBlocked(providerId) ||
        metadataResultIsPinnedForRecheck(current) ||
        !shouldRecheckMetadataMatch(name, current, finalFallbackNames)
      ) {
        return { providerId, improved: null };
      }
      const adapter = metadataProviderResolverMap.get(providerId);
      if (!adapter) return { providerId, improved: null };
      const improved = await findBetterMetadataMatch(
        name,
        current,
        finalFallbackNames,
        (fallbackName) =>
          adapter.resolve(
            withMetadataLookupTitle(
              finalAdapterContext,
              fallbackName,
              lookupQueriesForName(fallbackName),
            ),
          ),
      );
      return { providerId, improved };
    },
  );

  for (const { providerId, improved } of recheckResults) {
    if (improved) byProvider.set(providerId, improved);
  }

  if (type === "games") {
    throwIfAborted(options?.signal);
    await supplementGameEditionProviderResults(
      name,
      byProvider,
      providers,
      finalAdapterContext,
      lookupQueriesForName,
      metadataProviderResolverMap,
      {
        imdbId: finalImdbId,
        externalIds: finalExternalIds,
        fallbackNames: finalFallbackNames,
        signal: options?.signal,
        shelfType: type,
      },
    );
  }

  // Use discoveries made by the last provider pass before closing this job.
  // Search hints from another edition stay soft until a result is validated.
  const mergeCurrentResults = (effectiveBarcode?: string | null) =>
    buildMergedMetadataFromByProvider({
      type,
      name,
      barcode: effectiveBarcode,
      cleanedBarcode: cleanCode(effectiveBarcode),
      resolvedPlatform,
      shelfName: options?.shelfName,
      byProvider,
      providers,
      alignmentNames,
    });
  const eligibleProviderIds = new Set([
    ...lookupMemory.history.keys(),
    ...fallbackProviderIds,
  ]);
  let extraAliases: string[] = [];
  const replayDiscoveries = (base: MetadataAdapterContext) =>
    resolveProviderDiscoveries({
      base,
      type,
      providers,
      eligibleProviderIds,
      byProvider,
      memory: lookupMemory,
      names: alignmentNames,
      newlyConfirmedBarcode: Boolean(
        cleanCode(base.barcode) && !cleanedBarcode,
      ),
      suggestedAliases: extraAliases,
      lookupQueriesForName,
      concurrency: METADATA_RESOLVE_CONCURRENCY,
      onRound: () => progressive.persistFromByProvider(byProvider, true),
    });

  await replayDiscoveries(adapterContextBase);
  let merged = await mergeCurrentResults(barcode);
  if (merged) {
    const withAliases = await withCrossEditionAliases(
      merged,
      type,
      options?.signal,
    );
    extraAliases =
      withAliases.aliases?.filter(
        (alias) => !merged?.aliases?.includes(alias),
      ) ?? [];
    if (extraAliases.length) {
      await replayDiscoveries(adapterContextBase);
      merged = await mergeCurrentResults(barcode);
    }
  }
  if (!cleanedBarcode && merged && options?.confirmDiscoveredBarcode) {
    throwIfAborted(options.signal);
    await progressive.persistFromByProvider(byProvider, true);
    const confirmedBarcode = await options.confirmDiscoveredBarcode(merged);
    if (confirmedBarcode) {
      await replayDiscoveries({
        ...adapterContextBase,
        barcode: confirmedBarcode,
      });
      merged = await mergeCurrentResults(confirmedBarcode);
    }
  }
  if (merged && extraAliases.length) {
    merged = {
      ...merged,
      aliases: aliasesExcludingTitle(
        merged.title ?? "",
        ...(merged.aliases ?? []),
        ...extraAliases,
      ),
    };
  }
  recordContributionsFromMergedMetadata(merged, type);
  return merged;
}

async function buildMergedMetadataFromByProvider(input: {
  type: MediaType;
  name: string;
  barcode?: string | null;
  cleanedBarcode: string;
  resolvedPlatform?: string | null;
  shelfName?: string | null;
  byProvider: Map<string, MetadataResult | null>;
  providers: ProviderInfo[];
  alignmentNames: string[];
}): Promise<MetadataResult | null> {
  const {
    type,
    name,
    barcode,
    cleanedBarcode,
    resolvedPlatform,
    shelfName,
    byProvider,
    providers,
    alignmentNames,
  } = input;
  // Le nom d'étagère (série « Unlock! », format « Blu-ray ») que la recherche
  // envoie aux sources : une source qui titre ainsi désigne le même objet.
  // Jugés seuls, en repli (`alternateNames`), jamais mêlés à la demande.
  const shelfQualifiedNames = shelfQualifiedTitles(name, shelfName);

  const preferredBookLanguages =
    type === "books"
      ? preferredMetadataLanguagesFromShelfName(shelfName)
      : null;
  const alignedMergeInputs = Array.from(byProvider.entries()).flatMap(
    ([providerId, metadata]) => {
      if (!metadata) return [];
      if (
        metadata.title?.trim() &&
        listingLooksLikeMerchAccessory(metadata.title, { shelfType: type }) &&
        !listingLooksLikeMerchAccessory(name, { shelfType: type })
      ) {
        return [];
      }
      if (
        !isMetadataPlatformCompatible(type, metadata, resolvedPlatform, {
          allowMissingPlatformKey:
            providerId === CACHED_FICHE_MERGE_KEY ||
            providers.find((p) => p.id === providerId)
              ?.platformAgnosticMetadata === true,
        })
      ) {
        // Never leak foreign-console covers/facts onto a platform shelf.
        return [];
      }
      if (preferredBookLanguages && metadata.description?.trim()) {
        const descriptionLanguage = inferTextLanguage(metadata.description);
        if (
          descriptionLanguage !== "unknown" &&
          !preferredBookLanguages.includes(descriptionLanguage)
        ) {
          return [];
        }
      }
      // Name-searched retailers can return a different sequel/edition; validate
      // title alignment for games and hardware before merging any provider payload.
      // Un film cherché par son seul titre aussi : les catalogues de films
      // rendent le premier résultat d'une recherche plein texte (« Corpse
      // Bride » → « The Corpse Vanishes », « Fruits Basket 01 » → « Prelude »).
      // Avec un code-barres, la source a confirmé l'édition : son titre peut
      // différer du nom saisi sans désigner un autre film.
      const titleSearchedMovie = type === "movies" && !cleanedBarcode;
      if (
        (type === "games" || type === "hardware" || titleSearchedMovie) &&
        metadata.title?.trim()
      ) {
        if (
          !isMetadataTitleAligned(
            metadata,
            alignmentNames,
            METADATA_TITLE_ALIGN_FLOOR,
            {
              shelfType: type,
              alternateNames: shelfQualifiedNames,
            },
          ) ||
          isGenericTitleFragment(metadata.title, alignmentNames)
        ) {
          return [];
        }
      } else if (
        providerId !== CACHED_FICHE_MERGE_KEY &&
        providers.find((p) => p.id === providerId)?.requiresTitleAlignment
      ) {
        if (
          !isMetadataTitleAligned(
            metadata,
            alignmentNames,
            METADATA_TITLE_ALIGN_FLOOR,
            {
              shelfType: type,
              alternateNames: shelfQualifiedNames,
            },
          ) ||
          isGenericTitleFragment(metadata.title, alignmentNames)
        ) {
          return [];
        }
      }
      if (
        type === "games" &&
        consoleShelfRejectsWebOnlyGameMetadata(
          metadata,
          normalizeMetadataPlatformKey(resolvedPlatform),
        )
      ) {
        return [];
      }
      return [{ providerId, metadata }];
    },
  );

  const hasNameOnlyBarcodeAnchor =
    !cleanedBarcode &&
    alignedMergeInputs.some(({ metadata }) => metadataHasBarcode(metadata));
  const mergeInputs = alignedMergeInputs.filter(({ providerId, metadata }) => {
    if (!hasNameOnlyBarcodeAnchor || type !== "books") return true;
    const providerInfo = providers.find((p) => p.id === providerId);
    if (!providerInfo?.nameDatabase) return true;

    // A broad name-only book database hit with neither barcode nor image is too
    // weak to merge once another provider has found an edition-level anchor.
    // This keeps exact-title false positives (common manga/collection names)
    // from adding unrelated authors/publishers while preserving them as a
    // fallback when no stronger provider resolved the item.
    return metadataHasBarcode(metadata) || metadataHasDisplayImage(metadata);
  });

  if (mergeInputs.length === 0) {
    return null;
  }

  const merged = mergeMetadata(type, mergeInputs, {
    includePcSources: isPcLikeGamePlatform(resolvedPlatform),
    requestedPlatformKey: resolvedPlatform,
    requestedTitle: name,
    itemBarcode: cleanedBarcode || barcode,
    galleryAlignmentNames: alignmentNames,
    galleryAlternateNames: shelfQualifiedNames,
  });

  let finalMerged = merged;
  if (type === "games") {
    const catalogMetadata = mergeInputWithTrait(
      mergeInputs,
      providers,
      "catalogDisplayTitleFallback",
    );
    const catalogTitle = catalogMetadata?.title;
    if (
      catalogTitle &&
      isMetadataTitleAligned(
        { title: catalogTitle },
        alignmentNames,
        METADATA_TITLE_ALIGN_FLOOR,
        {
          shelfType: type,
        },
      )
    ) {
      if (!merged.title?.trim()) {
        finalMerged = { ...merged, title: catalogTitle };
      } else if (
        !isMetadataTitleAligned(
          merged,
          alignmentNames,
          METADATA_TITLE_ALIGN_FLOOR,
          {
            shelfType: type,
          },
        )
      ) {
        const aliases = aliasesExcludingTitle(
          catalogTitle,
          merged.title,
          ...(merged.aliases || []),
        );
        finalMerged = {
          ...merged,
          title: catalogTitle,
          aliases,
        };
      }
    }
  }

  // 7. Generate fieldEvidence dynamically
  const fieldEvidence = dedupeFieldEvidence(
    mergeInputs.flatMap(({ providerId, metadata }) => {
      const providerInfo = providers.find((p) => p.id === providerId);
      const label = providerInfo?.label || providerId;
      return metadataFieldEvidence(label, metadata);
    }),
  );

  const catalogMetadata = mergeInputWithTrait(
    mergeInputs,
    providers,
    "catalogDisplayTitleFallback",
  );
  const catalogTitleEvidence =
    catalogMetadata?.title && finalMerged.title === catalogMetadata.title
      ? metadataFieldEvidence(
          providers.find((p) => p.catalogDisplayTitleFallback)?.label ||
            "Catalog",
          { title: catalogMetadata.title },
        )
      : [];

  const aggregatedFieldEvidence = dedupeFieldEvidence([
    ...fieldEvidence,
    ...catalogTitleEvidence,
  ]);
  const factsWithProviderLinks = dedupeProviderExternalLinkFacts(
    dedupeFacts([
      ...(finalMerged.facts ?? []),
      ...externalLinkFactsFromFieldEvidence(
        aggregatedFieldEvidence,
        finalMerged.facts ?? [],
      ),
      // Objet sans code-barres : chaque code qu'une source retenue donne pour
      // ce jeu est un candidat (voir core/collect/barcodeFill), y compris
      // quand les sources se contredisent — c'est ce qui bloque un mauvais
      // choix.
      ...(cleanedBarcode
        ? []
        : mergeInputs.flatMap(({ providerId, metadata }) => {
            const code = normalizeProductBarcode(metadata.barcode);
            return code
              ? [barcodeCandidateFact({ barcode: code, source: providerId })]
              : [];
          })),
    ]) ?? [],
  );

  const mergedWithEvidence: MetadataResult = {
    ...finalMerged,
    facts:
      factsWithProviderLinks.length > 0
        ? factsWithProviderLinks
        : finalMerged.facts,
    fieldEvidence: dedupeFieldEvidence([
      ...aggregatedFieldEvidence,
      ...metadataFieldEvidence("MergedEngine", finalMerged, {
        confidence: 0.8,
        priority: 200,
      }),
    ]),
  };

  const catalogMetadataForTitle = mergeInputWithTrait(
    mergeInputs,
    providers,
    "catalogDisplayTitleFallback",
  );
  const catalogTitleForTitle = catalogMetadataForTitle?.title;
  if (
    catalogTitleForTitle &&
    finalMerged.title === catalogTitleForTitle &&
    areDisplayTitlesSameProduct(catalogTitleForTitle, name) &&
    !requestedTitleCoversCurrentTitle(name, catalogTitleForTitle)
  ) {
    const requestedTitle = name.trim();
    const aliases = aliasesExcludingTitle(
      catalogTitleForTitle,
      requestedTitle,
      ...(mergedWithEvidence.aliases || []),
    );
    return {
      ...mergedWithEvidence,
      aliases,
    };
  }

  return preferRequestedDisplayTitle(mergedWithEvidence, name, {
    shelfType: type,
  });
}

export async function fetchMetadataByType(
  name: string,
  type: string,
  barcode?: string | null,
  platform?: string | null,
  options?: FetchMetadataOptions,
): Promise<MetadataResult | null> {
  if (!isMediaType(type)) return null;
  return fetchMetadata(name, type, barcode, platform, options);
}

import {
  METADATA_RESOLVE_CONCURRENCY,
  alignedProviderResultsForFallback,
  bootstrapBookProvidersWithDiscoveredIsbn,
  consoleShelfRejectsWebOnlyGameMetadata,
  isMetadataPlatformCompatible,
  isOtherLanguageEdition,
  mergeInputWithTrait,
  metadataAlignmentNames,
  metadataCapabilitiesOf,
  metadataFallbackQueryLimit,
  metadataHasBarcode,
  metadataProvidersReadyToResolve,
  metadataResultIsPinnedForRecheck,
  normalizeMetadataPlatformKey,
  resolveWithFallbackNames,
  shouldFetchGameGallerySourceInStage2,
  shouldFetchMarketplaceListingInStage2,
  shouldResolveProviderForGallery,
  shouldSkipMetadataFallbackProvider,
  shouldSkipRateLimitedStageOneFallback,
  shouldSkipRedundantBookScrapeRound,
  shouldSkipRedundantGameScrapeRound,
  stage1HasMetadataCapability,
  supplementGameEditionProviderResults,
} from "@/core/enrich/metadataFetchGating";
import {
  mergeMetadata,
  preferRequestedDisplayTitle,
} from "@/core/enrich/merge";
import { createLog } from "@/lib/log";

const metadataFetchLog = createLog("MetadataFetch");

export {
  METADATA_RESOLVE_CONCURRENCY,
  alignedProviderResultsForFallback,
  bootstrapBookProvidersWithDiscoveredIsbn,
  consoleShelfRejectsWebOnlyGameMetadata,
  isMetadataPlatformCompatible,
  mergeInputWithTrait,
  metadataAlignmentNames,
  metadataCapabilitiesOf,
  metadataFallbackQueryLimit,
  metadataHasBarcode,
  metadataProvidersReadyToResolve,
  metadataResultIsPinnedForRecheck,
  normalizeMetadataPlatformKey,
  resolveWithFallbackNames,
  shouldFetchGameGallerySourceInStage2,
  shouldFetchMarketplaceListingInStage2,
  shouldResolveProviderForGallery,
  shouldSkipMetadataFallbackProvider,
  shouldSkipRateLimitedStageOneFallback,
  shouldSkipRedundantBookScrapeRound,
  shouldSkipRedundantGameScrapeRound,
  stage1HasMetadataCapability,
  supplementGameEditionProviderResults,
} from "@/core/enrich/metadataFetchGating";
export {
  mergeMetadata,
  preferRequestedDisplayTitle,
  pickBestMetadataTitle,
  pickBestMetadataFactsFromObservations,
  orderResultsByObservationStrength,
  pickBestMetadataObservationTitle,
  pickBestMetadataObservationImageUrl,
  type ProviderMetadataInput,
} from "@/core/enrich/merge";
export { preferredMetadataLanguagesFromShelfName } from "@/core/enrich/shelfContentLocale";
export { buildBookMetadataSearchQueries } from "@/core/enrich/search/bookSearch";
export { withCrossEditionAliases } from "@/core/enrich/search/crossEditionAliases";
