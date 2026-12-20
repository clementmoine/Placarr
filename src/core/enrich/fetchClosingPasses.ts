import { isMetadataProviderQuotaBlocked } from "@/core/enrich/selection";
import { resolveProviderWithTimeout } from "@/core/enrich/providerQueue";
import { recordContributionsFromMergedMetadata } from "@/core/enrich/providerRuntimeStats";
import { runWithConcurrency } from "@/lib/async";
import { cleanCode } from "@/core/identify/query";
import {
  buildGameMetadataFallbackNames,
  isMetadataTitleAligned,
  shouldRecheckMetadataMatch,
  findBetterMetadataMatch,
} from "@/core/enrich/titleMatching";
import { withCrossEditionAliases } from "@/core/enrich/search/crossEditionAliases";
import { aliasesExcludingTitle } from "@/core/enrich/aliases";
import type { MetadataResult } from "@/types/metadataProvider";
import { throwIfAborted } from "@/lib/http/abort";
import type { MetadataAdapterContext } from "@/types/providerModule";
import {
  withMatchOnAdapterContext,
  withMetadataLookupTitle,
} from "@/core/catalog/matchContext";

import { metadataResultsNeedGalleryEnrichment } from "@/core/enrich/media/galleryEnrichment";
import { metadataPassCapabilitiesIncomplete } from "@/core/enrich/scrapePassGate";
import { resolveProviderDiscoveries } from "@/core/enrich/resolveProviderDiscoveries";
import { foldExternalIds } from "@/core/enrich/sharedExternalIdentity";
import { METADATA_TITLE_ALIGN_FLOOR } from "@/core/enrich/titles/identityThresholds";

import {
  orderMetadataResolveIds,
  type MetadataFetchRun,
} from "@/core/enrich/fetchRun";
import { buildMergedMetadataFromByProvider } from "@/core/enrich/fetchMerge";
import {
  METADATA_RESOLVE_CONCURRENCY,
  alignedProviderResultsForFallback,
  metadataFallbackQueryLimit,
  metadataResultIsPinnedForRecheck,
  resolveWithFallbackNames,
  shouldResolveProviderForGallery,
  shouldSkipMetadataFallbackProvider,
  shouldSkipRateLimitedStageOneFallback,
  stage1HasMetadataCapability,
  supplementGameEditionProviderResults,
} from "@/core/enrich/metadataFetchGating";

export type FinalPassContext = {
  finalAdapterContext: MetadataAdapterContext;
  finalFallbackNames: string[];
  finalExternalIds: Record<string, string | null>;
  finalImdbId: string | null | undefined;
  fallbackProviderIds: string[];
};

/**
 * Passe de repli : les sources capables de chercher et restées sans réponse
 * réessaient avec les noms de repli. Rend le contexte final des passes
 * suivantes.
 */
export async function runFallbackPass(
  run: MetadataFetchRun,
): Promise<FinalPassContext> {
  const {
    name,
    type,
    barcode,
    options,
    resolvedPlatform,
    providers,
    byProvider,
    metadataProviderResolverMap,
    cleanedBarcode,
    lookupQueriesForName,
    passMatchContext,
    adapterContextBase,
    seededActiveResults,
    editionMatchInputs,
    progressive,
    barcodeAlternateNames,
  } = run;
  const alignmentNames = run.shared.alignmentNames;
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

  const finalExternalIds = foldExternalIds(
    options?.existingExternalIds,
    allActive,
  );
  const finalImdbId = finalExternalIds.imdb;
  const finalMatchContributions = editionMatchInputs(allActive);
  const finalAdapterContext = withMatchOnAdapterContext(
    {
      ...adapterContextBase,
      imdbId: finalImdbId,
      externalIds: finalExternalIds,
      fallbackNames: finalFallbackNames,
    },
    passMatchContext({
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

  return {
    finalAdapterContext,
    finalFallbackNames,
    finalExternalIds,
    finalImdbId,
    fallbackProviderIds,
  };
}

/** Recontrôle des correspondances douteuses, puis éditions de jeux. */
export async function runRecheckPasses(
  run: MetadataFetchRun,
  final: FinalPassContext,
): Promise<void> {
  const {
    name,
    type,
    options,
    providers,
    byProvider,
    metadataProviderResolverMap,
    lookupQueriesForName,
  } = run;
  const {
    finalAdapterContext,
    finalFallbackNames,
    finalExternalIds,
    finalImdbId,
  } = final;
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
}

/**
 * Fin du passage : découvertes rejouées, fusion, alias d'autres éditions et
 * code-barres découvert confirmé.
 */
export async function finalizeMetadataFetch(
  run: MetadataFetchRun,
  final: FinalPassContext,
): Promise<MetadataResult | null> {
  const {
    name,
    type,
    barcode,
    options,
    resolvedPlatform,
    providers,
    byProvider,
    lookupMemory,
    cleanedBarcode,
    lookupQueriesForName,
    adapterContextBase,
    progressive,
  } = run;
  const { fallbackProviderIds } = final;
  const alignmentNames = run.shared.alignmentNames;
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
