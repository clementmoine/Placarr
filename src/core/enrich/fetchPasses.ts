import { isMetadataProviderQuotaBlocked } from "@/core/enrich/selection";
import { resolveMetadataProvidersInOrder } from "@/core/enrich/providerQueue";
import {
  buildGameMetadataFallbackNames,
  isMetadataTitleAligned,
} from "@/core/enrich/titleMatching";
import type { MetadataResult } from "@/types/metadataProvider";
import { throwIfAborted } from "@/lib/http/abort";
import { withMatchOnAdapterContext } from "@/core/catalog/matchContext";

import { metadataResultsNeedGalleryEnrichment } from "@/core/enrich/media/galleryEnrichment";
import {
  scrapeProvidersForMetadataPass,
  shouldRunScrapeMetadataPass,
  metadataPassCapabilitiesIncomplete,
} from "@/core/enrich/scrapePassGate";
import { learnedLookupTitles } from "@/core/enrich/learnedLookupTitles";
import {
  foldExternalIds,
  newSharedExternalIds,
  sharesExternalIdentity,
} from "@/core/enrich/sharedExternalIdentity";
import { corroboratedExtendedTitles } from "@/core/enrich/titles/corroboratedTitles";
import { METADATA_TITLE_ALIGN_FLOOR } from "@/core/enrich/titles/identityThresholds";

import {
  orderMetadataResolveIds,
  type MetadataFetchRun,
} from "@/core/enrich/fetchRun";
import {
  alignedProviderResultsForFallback,
  bootstrapBookProvidersWithDiscoveredIsbn,
  isOtherLanguageEdition,
  metadataAlignmentNames,
  metadataCapabilitiesOf,
  metadataProvidersReadyToResolve,
  shouldFetchGameGallerySourceInStage2,
  shouldFetchMarketplaceListingInStage2,
  shouldResolveProviderForGallery,
  shouldSkipRedundantBookScrapeRound,
  shouldSkipRedundantGameScrapeRound,
  stage1HasMetadataCapability,
} from "@/core/enrich/metadataFetchGating";

export type ScrapePassOutcome = {
  scrapeLookupQueries: string[];
  scrapeIdsAllowed: Set<string>;
};

/**
 * Passe 0 et passe 1 : catalogues locaux, puis sources API, puis relance des
 * sources muettes avec ce que les autres ont appris de l'objet.
 */
export async function runLocalAndApiPass(run: MetadataFetchRun): Promise<void> {
  const {
    name,
    type,
    barcode,
    options,
    resolvedPlatform,
    byProvider,
    metadataProviderResolverMap,
    lookupQueries,
    passMatchContext,
    adapterContextBase,
    editionMatchInputs,
    learnedObjectTitles,
    progressive,
    resolvePassOptions,
    apiProvidersToResolve,
    barcodeAlternateNames,
  } = run;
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
          passMatchContext({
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
          passMatchContext({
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
}

/**
 * Passe scrape (navigateur anti-bot, la plus chère), précédée de l'amorce des
 * livres par un ISBN découvert et du calcul des noms d'alignement.
 */
export async function runScrapePass(
  run: MetadataFetchRun,
): Promise<ScrapePassOutcome> {
  const {
    name,
    type,
    barcode,
    options,
    resolvedPlatform,
    secondaryProviders,
    byProvider,
    metadataProviderResolverMap,
    cleanedBarcode,
    lookupQueries,
    passMatchContext,
    adapterContextBase,
    scrapeCanonicalProviders,
    seededActiveResults,
    editionMatchInputs,
    learnedObjectTitles,
    progressive,
    resolvePassOptions,
    barcodeAlternateNames,
  } = run;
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
  run.shared.alignmentNames = metadataAlignmentNames(name, [
    ...barcodeAlternateNames,
    ...corroboratedTitles,
    ...learnedObjectTitles,
  ]);
  const alignmentNames = run.shared.alignmentNames;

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
  const apiExternalIds = foldExternalIds(
    adapterContextBase.externalIds,
    byProvider.values(),
  );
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
    passMatchContext({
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

  return { scrapeLookupQueries, scrapeIdsAllowed };
}

/** Étape 2 : sources secondaires, avec le contexte appris à l'étape 1. */
export async function runSecondaryPass(
  run: MetadataFetchRun,
  scrape: ScrapePassOutcome,
): Promise<void> {
  const {
    name,
    type,
    barcode,
    options,
    resolvedPlatform,
    providers,
    secondaryProviders,
    byProvider,
    metadataProviderResolverMap,
    cleanedBarcode,
    passMatchContext,
    adapterContextBase,
    seededActiveResults,
    editionMatchInputs,
    progressive,
    resolvePassOptions,
    barcodeAlternateNames,
  } = run;
  const { scrapeLookupQueries, scrapeIdsAllowed } = scrape;
  const alignmentNames = run.shared.alignmentNames;
  const stage1Active = [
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

  const stage1ExternalIds = foldExternalIds(
    options?.existingExternalIds,
    stage1Active,
  );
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
    passMatchContext({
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
}
