"use client";

import { useMemo } from "react";

import { parseMetadataFactsJson } from "@/core/enrich/factsJson";
import { FRANCHISE_FACT_KIND } from "@/core/enrich/facts/franchiseFact";
import type { DetailFact } from "@/core/enrich/facts/playerFacts";
import { seriesSiblings } from "@/core/enrich/titles/series";
import { usesPrintSearch } from "@/lib/printSearchTypes";
import type { ItemWithMetadata } from "@/types/items";
import type { ShelfWithItems } from "@/types/shelves";

/**
 * Les voisins de l'objet sur son étagère, chacun rangé une seule fois dans son
 * groupe le plus parlant : même série, même franchise, puis le reste.
 */
export function useItemShelfGroups(
  shelf: ShelfWithItems | undefined,
  item: ItemWithMetadata | undefined,
) {
  // Other volumes in the same series — consensus-gated (≥2 distinct volumes), so a
  // lone numbered title never renders a phantom series. seriesBaseKey strips the
  // marker + number, so padded shelf names and the unpadded detail name align.
  const resolvedItemId = item?.id;

  const seriesVolumes = useMemo(() => {
    // Volume consensus is a books concept — collector codes like `TFC#001`
    // look like "Tome #001" and would invent a phantom series on TCG shelves.
    if (usesPrintSearch(shelf?.type)) return [];
    if (!shelf?.items || !item || !resolvedItemId) return [];
    const seriesTitle = item.storedName ?? item.name ?? "";
    const entries = (shelf.items as unknown as ItemWithMetadata[]).map(
      (shelfItem) => ({
        ...shelfItem,
        title: shelfItem.storedName ?? shelfItem.name ?? "",
      }),
    );
    return seriesSiblings(seriesTitle, entries).filter(
      (entry) => entry.id !== resolvedItemId,
    );
    // `shelf` whole: the compiler tracks the object, not the `.items` read.
  }, [shelf, item, resolvedItemId]);

  // Franchise grouping comes only from the provider-sourced franchise fact, never
  // from title heuristics.
  const franchiseName = useMemo(
    () =>
      parseMetadataFactsJson<DetailFact>(item?.metadata?.facts)
        .find((fact) => fact.kind === FRANCHISE_FACT_KIND)
        ?.value?.trim() || null,
    [item?.metadata?.facts],
  );

  const franchiseItems = useMemo(() => {
    if (!shelf?.items || !franchiseName || !resolvedItemId) return [];
    const target = franchiseName.toLowerCase();
    const seriesIds = new Set(seriesVolumes.map((entry) => entry.id));
    return (shelf.items as unknown as ItemWithMetadata[]).filter(
      (shelfItem) => {
        if (shelfItem.id === resolvedItemId || seriesIds.has(shelfItem.id)) {
          return false;
        }
        return parseMetadataFactsJson<DetailFact>(
          shelfItem.metadata?.facts,
        ).some(
          (fact) =>
            fact.kind === FRANCHISE_FACT_KIND &&
            fact.value?.trim().toLowerCase() === target,
        );
      },
    );
  }, [shelf, franchiseName, seriesVolumes, resolvedItemId]);

  // Generic "other items" excludes the more specific groups above, so each sibling
  // shows up once in its most meaningful section.
  const otherItems = useMemo(() => {
    if (!shelf?.items || !resolvedItemId) return [];
    const grouped = new Set<string>([
      ...seriesVolumes.map((entry) => entry.id),
      ...franchiseItems.map((entry) => entry.id),
    ]);
    return (shelf.items as unknown as ItemWithMetadata[]).filter(
      (shelfItem) =>
        shelfItem.id !== resolvedItemId && !grouped.has(shelfItem.id),
    );
  }, [shelf, resolvedItemId, seriesVolumes, franchiseItems]);

  return { seriesVolumes, franchiseName, franchiseItems, otherItems };
}
