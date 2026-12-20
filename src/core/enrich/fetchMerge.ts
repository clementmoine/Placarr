import type { MediaType, ProviderInfo } from "@/types/providerRegistry";
import { isPcLikeGamePlatform } from "@/core/enrich/selection";
import { recordContributionsFromMergedMetadata } from "@/core/enrich/providerRuntimeStats";
import { normalizeProductBarcode } from "@/core/identify/normalize";
import {
  isMetadataTitleAligned,
  isGenericTitleFragment,
} from "@/core/enrich/titleMatching";
import {
  areDisplayTitlesSameProduct,
  requestedTitleCoversCurrentTitle,
} from "@/core/enrich/titles/displayScore";
import { preferredMetadataLanguagesFromShelfName } from "@/core/enrich/shelfContentLocale";
import { shelfQualifiedTitles } from "@/core/enrich/titles/shelfQualifiedTitle";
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
import { CACHED_FICHE_MERGE_KEY } from "@/core/enrich/internalMergeKeys";
import type { MetadataResult } from "@/types/metadataProvider";
import { inferTextLanguage } from "@/core/locale/preference";
import { listingLooksLikeMerchAccessory } from "@/core/identify/titleUtils";

import { metadataHasDisplayImage } from "@/core/enrich/media/displayImage";
import { barcodeCandidateFact } from "@/core/collect/barcodeCandidates";
import { METADATA_TITLE_ALIGN_FLOOR } from "@/core/enrich/titles/identityThresholds";

import {
  consoleShelfRejectsWebOnlyGameMetadata,
  isMetadataPlatformCompatible,
  mergeInputWithTrait,
  metadataHasBarcode,
  normalizeMetadataPlatformKey,
} from "@/core/enrich/metadataFetchGating";
import {
  mergeMetadata,
  preferRequestedDisplayTitle,
} from "@/core/enrich/merge";
import { createLog } from "@/lib/log";

const metadataFetchLog = createLog("MetadataFetch");

export function createProgressiveMergePersister(input: {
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

export async function buildMergedMetadataFromByProvider(input: {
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
