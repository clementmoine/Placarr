"use client";

import { useMemo } from "react";

import {
  detailPriceChipIsObserved,
  estimationFactDuplicatesPriceChip,
  getItemValueEstimate,
} from "@/core/collect/value";
import { formatCatalogEstimateObservationRange } from "@/core/commerce/pricing/catalogEstimateDisplay";
import { parseMetadataFactsJson } from "@/core/enrich/factsJson";
import {
  extractProviderLinkFacts,
  filterRedundantDisplayFacts,
  isStoryDisplayFact,
} from "@/core/enrich/facts/displayFacts";
import {
  consolidateGeneralFacts,
  consolidatePlayerFacts,
  type DetailFact,
} from "@/core/enrich/facts/playerFacts";
import type { ItemPrices } from "@/lib/api/items";
import type { usePrintVariant } from "@/lib/client/hooks/usePrintVariant";
import { useLocale } from "@/lib/client/providers/LocaleProvider";
import { formatEuroCents } from "@/lib/money/formatEuros";
import type { ItemWithMetadata } from "@/types/items";

import {
  buildAverageRatingFact,
  consolidateAgeRatingFacts,
  formatDurationSeconds,
  formatRuntimeMinutes,
  isDetailTableFact,
  isNtscLikeGameShelf,
  isPcLikeGameShelf,
  isPrimaryInfoFact,
  localizeDisplayFact,
  normalizeDisplayFacts,
  priceObservationConditions,
  sortDetailFacts,
} from "./itemDetailFacts";

/**
 * Ce que la fiche affiche de l'objet : ses prix et la valeur de cet
 * exemplaire, la puce de prix et ses sources, les faits rangés par place
 * (bandeau, tableau, « le saviez-vous »), les liens vers les sources et les
 * pistes audio.
 */
export function useItemDetailFacts(
  item: ItemWithMetadata | undefined,
  shelf: { name?: string | null; type?: string | null } | undefined,
  printVariant: ReturnType<typeof usePrintVariant>,
) {
  const { t, locale } = useLocale();
  const prices = useMemo<ItemPrices | null>(() => {
    if (!item?.id) return null;
    if (
      item.priceNew == null &&
      item.priceFoil == null &&
      item.priceUsed == null &&
      item.priceUsedCIB == null &&
      item.priceEstimated == null &&
      item.priceEstimatedFoil == null &&
      !item.priceObservations?.length
    ) {
      return null;
    }
    return {
      priceNew: item.priceNew ?? null,
      priceFoil: item.priceFoil ?? null,
      priceUsed: item.priceUsed ?? null,
      priceUsedCIB: item.priceUsedCIB ?? null,
      priceEstimated: item.priceEstimated ?? null,
      priceEstimatedFoil: item.priceEstimatedFoil ?? null,
      priceLastUpdated: item.priceLastUpdated ?? null,
      priceSources: item.priceSources,
      priceSourceDisplayNames: item.priceSourceDisplayNames,
      isReferencePriceOnly: item.isReferencePriceOnly,
      priceObservations: item.priceObservations,
    };
  }, [item]);

  const copyValue = useMemo(() => {
    if (!prices) return null;
    if (shelf?.type !== "tcg" && !item?.condition) return null;
    return getItemValueEstimate({
      condition: item?.condition,
      shelfType: shelf?.type,
      variant: item?.variant,
      plainFinishes: printVariant?.plainFinishes,
      priceNew: prices.priceNew,
      priceFoil: prices.priceFoil,
      priceUsed: prices.priceUsed,
      priceUsedCIB: prices.priceUsedCIB,
      priceEstimated: prices.priceEstimated,
      priceEstimatedFoil: prices.priceEstimatedFoil,
    });
  }, [prices, item, shelf?.type, printVariant?.plainFinishes]);

  const formattedCopyValue = useMemo(() => {
    if (copyValue === null) return null;
    const amount = formatEuroCents(copyValue.cents, locale);
    return copyValue.isEstimate ? `~${amount}` : amount;
  }, [copyValue, locale]);

  const priceSourceSummary = useMemo(() => {
    const conditions = priceObservationConditions(
      item?.condition,
      shelf?.type,
      prices,
      {
        variant: item?.variant,
        plainFinishes: printVariant?.plainFinishes,
      },
    );
    const observations = prices?.priceObservations || [];
    const marketObservations = observations.filter(
      (observation) =>
        observation.condition && conditions.includes(observation.condition),
    );
    // A cote has no `new`/`foil` row. Attribute the chip to the estimate
    // observations so it stays one source, not an unlabeled "prix constaté".
    const relevantObservations =
      marketObservations.length > 0 || !copyValue?.isEstimate
        ? marketObservations
        : observations.filter(
            (observation) => observation.condition === "estimated",
          );
    // Only sources that actually feed the grade shown — not every offer on the
    // item (avoids attributing NetGamesRetro retail to a PriceCharting link).
    const sources = Array.from(
      new Set(
        relevantObservations
          .map((observation) => observation.source)
          .filter(Boolean),
      ),
    );

    const soleSource = sources[0];
    const stampedReferenceOnly =
      soleSource &&
      relevantObservations.find(
        (observation) => observation.source === soleSource,
      )?.isReferencePriceSource;

    const sourceDisplayNames = sources.map((source) => {
      const fromObservation = relevantObservations.find(
        (observation) => observation.source === source,
      )?.sourceDisplayLabel;
      if (fromObservation) return fromObservation;
      const index = (prices?.priceSources || []).indexOf(source);
      if (index >= 0 && prices?.priceSourceDisplayNames?.[index]) {
        return prices.priceSourceDisplayNames[index]!;
      }
      return source;
    });

    const sourceUrls = Array.from(
      new Set(
        relevantObservations
          .map((observation) => observation.sourceUrl?.trim())
          .filter((url): url is string => Boolean(url)),
      ),
    );

    return {
      count: sources.length,
      sources,
      sourceDisplayNames,
      /** Prefer the contributing offer URL; never invent a PriceCharting link. */
      sourceUrl: sourceUrls.length === 1 ? sourceUrls[0] : null,
      isReferencePriceOnly:
        sources.length === 1 &&
        (Boolean(stampedReferenceOnly) ||
          (prices?.isReferencePriceOnly ?? false)),
    };
  }, [
    copyValue?.isEstimate,
    item?.condition,
    item?.variant,
    prices,
    shelf?.type,
    printVariant?.plainFinishes,
  ]);

  const { usefulFacts, providerLinkFacts } = useMemo(() => {
    const facts: DetailFact[] = [];
    const metadata = item?.metadata;
    const sourceFacts = parseMetadataFactsJson<DetailFact>(metadata?.facts);

    if (shelf?.type === "movies") {
      const runtime = formatRuntimeMinutes(metadata?.duration);
      if (runtime) {
        facts.push({
          kind: "duration",
          label: t("items.info.duration"),
          value: runtime,
          priority: 95,
        });
      }
    }

    if (shelf?.type === "musics") {
      const duration = formatDurationSeconds(metadata?.duration);
      if (duration) {
        facts.push({
          kind: "duration",
          label: t("items.info.duration"),
          value: duration,
          priority: 95,
        });
      }
      if (metadata?.tracksCount) {
        facts.push({
          kind: "tracks",
          label: t("items.info.tracks"),
          value: String(metadata.tracksCount),
          priority: 92,
        });
      }
    }

    if (shelf?.type === "books" && metadata?.pageCount) {
      facts.push({
        kind: "pages",
        label: t("items.info.pages"),
        value: String(metadata.pageCount),
        priority: 95,
      });
    }

    const normalizedFacts = consolidateGeneralFacts(
      consolidatePlayerFacts(
        consolidateAgeRatingFacts(
          normalizeDisplayFacts(sourceFacts, {
            includeEsrbAgeRatings:
              shelf?.type !== "games" || isNtscLikeGameShelf(shelf?.name),
            includePcFacts:
              shelf?.type === "games" && isPcLikeGameShelf(shelf?.name),
          }),
        ),
      ),
    );
    const providerLinks = extractProviderLinkFacts(normalizedFacts);
    const displayFacts = filterRedundantDisplayFacts(normalizedFacts);
    const averageRating = buildAverageRatingFact(normalizedFacts, t, locale);
    facts.push(
      ...displayFacts
        .filter((fact) => fact.kind !== "rating")
        .map((fact) =>
          localizeDisplayFact(fact, t, {
            compactVideoGamePlayers: shelf?.type === "games",
          }),
        )
        .filter((fact): fact is DetailFact => Boolean(fact)),
    );
    if (averageRating) {
      facts.push(averageRating);
    }

    const seen = new Set<string>();
    const sortedFacts = facts
      .filter((fact) => fact.label && fact.value)
      .filter((fact) => {
        const key = `${fact.kind}:${fact.label}:${fact.value}`.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .sort(sortDetailFacts);

    return {
      usefulFacts: sortedFacts,
      providerLinkFacts: providerLinks,
    };
  }, [item?.metadata, locale, shelf?.name, shelf?.type, t]);
  const catalogEstimateDisplay = useMemo(() => {
    const estimateObservation = prices?.priceObservations?.find(
      (observation) =>
        observation.condition === "estimated" &&
        (observation.catalogEstimateMinCents != null ||
          observation.catalogEstimateMaxCents != null ||
          observation.catalogEstimateDisplayValue),
    );
    if (!estimateObservation) return null;
    return formatCatalogEstimateObservationRange(estimateObservation, locale);
  }, [locale, prices?.priceObservations]);

  const primaryInfoFacts = useMemo(() => {
    const facts: DetailFact[] = [];
    const priceDisplayValue = formattedCopyValue ?? catalogEstimateDisplay;
    const priceChipIsEstimate =
      !detailPriceChipIsObserved({
        hasAmount: Boolean(formattedCopyValue),
        isEstimate: copyValue?.isEstimate === true,
        isReferencePriceOnly: priceSourceSummary.isReferencePriceOnly,
      }) && Boolean(priceDisplayValue);

    if (priceDisplayValue) {
      const priceLabel = priceChipIsEstimate
        ? t("items.info.estimatedValue")
        : t("items.info.observedPrice");
      facts.push({
        kind: "estimated-value",
        label: priceLabel,
        value: priceDisplayValue,
        url: priceSourceSummary.sourceUrl ?? undefined,
        sourceCount: priceSourceSummary.count,
        sourceNames: priceSourceSummary.sourceDisplayNames,
        priority: 110,
      });
    }
    facts.push(
      ...usefulFacts.filter(
        (fact) =>
          isPrimaryInfoFact(fact) &&
          !estimationFactDuplicatesPriceChip(fact, priceChipIsEstimate),
      ),
    );
    return facts.sort(sortDetailFacts);
  }, [
    catalogEstimateDisplay,
    copyValue?.isEstimate,
    formattedCopyValue,
    priceSourceSummary.count,
    priceSourceSummary.isReferencePriceOnly,
    priceSourceSummary.sourceDisplayNames,
    priceSourceSummary.sourceUrl,
    t,
    usefulFacts,
  ]);

  const detailTableFacts = useMemo(
    () => usefulFacts.filter(isDetailTableFact).sort(sortDetailFacts),
    [usefulFacts],
  );

  const storyFacts = useMemo(
    () => usefulFacts.filter(isStoryDisplayFact).sort(sortDetailFacts),
    [usefulFacts],
  );

  const audioTracks = useMemo(() => {
    const attachments = (item?.metadata?.attachments || []) as Array<{
      type?: string;
      title?: string | null;
      duration?: number | null;
    }>;
    return attachments
      .filter((attachment) => attachment.type === "audio" && attachment.title)
      .slice(0, 24);
  }, [item?.metadata]);

  return {
    prices,
    formattedCopyValue,
    catalogEstimateDisplay,
    primaryInfoFacts,
    providerLinkFacts,
    detailTableFacts,
    storyFacts,
    audioTracks,
  };
}
