"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { useCollectionEventsConnected } from "@/core/collect/CollectionEventsProvider";
import {
  metadataBusyRefetchInterval,
  preserveActiveMetadataRefreshStamp,
} from "@/core/collect/enrichment";
import {
  patchCachedItem,
  shelfListItemMissingAttachments,
} from "@/core/collect/queryCache";
import type { Item, Shelf } from "@/generated/prisma/browser";
import {
  getItem,
  getItemContainment,
  getItemSealedContainment,
  getItemTrades,
} from "@/lib/api/items";
import { getShelf } from "@/lib/api/shelves";
import { itemPath, itemSlugLookupVariants } from "@/lib/routing/slugs";
import type { ItemWithMetadata } from "@/types/items";
import type { ShelfWithItems } from "@/types/shelves";

/**
 * Les lectures de la fiche objet : l'étagère, l'objet (sondé tant qu'il
 * s'enrichit), ce qui le contient et ses échanges. Recale aussi l'adresse sur
 * le slug canonique et pousse les prix lus dans la grille de l'étagère.
 */
export function useItemDetailQueries(shelfId: Shelf["id"], itemId: Item["id"]) {
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data: shelf } = useQuery({
    queryKey: ["shelf", shelfId],
    queryFn: () => getShelf(shelfId),
  });

  const collectionEventsConnected = useCollectionEventsConnected();
  const {
    data: item,
    isPending,
    error: itemError,
    isFetched,
    isPlaceholderData,
    refetch: refetchItem,
  } = useQuery({
    queryKey: ["shelf", shelfId, "items", itemId],
    queryFn: async () => {
      const fetched = await getItem(itemId, shelfId);
      const previous = queryClient.getQueryData<ItemWithMetadata>([
        "shelf",
        shelfId,
        "items",
        itemId,
      ]);
      return preserveActiveMetadataRefreshStamp(fetched, previous);
    },
    initialData: () => {
      const slugVariants = new Set(itemSlugLookupVariants(itemId));
      const cached = queryClient
        .getQueryData<ShelfWithItems>(["shelf", shelfId])
        ?.items?.find(
          (i) => i.id === itemId || (i.slug ? slugVariants.has(i.slug) : false),
        ) as ItemWithMetadata | undefined;
      if (!cached) return undefined;
      // Instant cover/title from the grid, but never treat shelf cache as a
      // complete metadata payload (attachments are omitted on list routes).
      if (shelfListItemMissingAttachments(cached)) return undefined;
      return cached;
    },
    // Shelf snapshots omit attachment galleries — refetch the full item
    // immediately on detail mount instead of inheriting the 60s staleTime.
    initialDataUpdatedAt: 0,
    staleTime: 0,
    refetchOnMount: "always",
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.queryKey[3] === itemId ? previousData : undefined,
    // Metadata is enriched in the background after an item is added, so poll
    // while this item is still being enriched (no metadataId yet) — survives a
    // page refresh since the state is derived from the persisted item.
    refetchInterval: (query) =>
      metadataBusyRefetchInterval(
        query.state.data ? [query.state.data] : null,
        collectionEventsConnected,
      ),
    refetchIntervalInBackground: true,
  });

  const { data: sealedContainment } = useQuery({
    queryKey: ["shelf", shelfId, "items", item?.id, "sealed-containment"],
    queryFn: () => getItemSealedContainment(shelfId, item!.id),
    enabled: Boolean(item?.id && item.printKey),
    staleTime: 60_000,
  });
  const includedInSources = sealedContainment?.sources ?? [];

  const { data: itemContainment } = useQuery({
    queryKey: ["shelf", shelfId, "items", item?.id, "containment"],
    queryFn: () => getItemContainment(item!.id, { shelfId }),
    enabled: Boolean(
      item?.id &&
      (item.kind === "sealed" || item.kind === "card" || item.printKey),
    ),
    staleTime: 15_000,
  });

  const { data: itemTrades } = useQuery({
    queryKey: ["itemTrades", shelfId, item?.id],
    queryFn: () => getItemTrades(item!.id, shelfId),
    enabled: Boolean(item?.id),
    staleTime: 15_000,
  });
  const tradeCounterpartName =
    itemTrades?.links?.[0]?.counterpart.name?.trim() || null;

  // Collector-code bookmarks (`/tfc-2`) resolve after title adoption — rewrite
  // the address bar to the canonical catalog slug once the item is known.
  useEffect(() => {
    if (!item?.id || !item.slug || !shelf) return;
    if (itemId === item.id || itemId === item.slug) return;
    router.replace(itemPath(shelf, item));
  }, [item, itemId, router, shelf]);

  useEffect(() => {
    if (!item?.id) return;
    if (
      item.priceNew == null &&
      item.priceUsed == null &&
      item.priceUsedCIB == null
    ) {
      return;
    }
    patchCachedItem(queryClient, {
      id: item.id,
      shelfId: item.shelfId ?? shelfId,
      priceNew: item.priceNew ?? null,
      priceUsed: item.priceUsed ?? null,
      priceUsedCIB: item.priceUsedCIB ?? null,
      priceLastUpdated: item.priceLastUpdated ?? null,
    });
    void queryClient.invalidateQueries({
      predicate: (query) =>
        query.queryKey[0] === "shelf" &&
        (query.queryKey[1] === shelfId || query.queryKey[1] === item.shelfId),
    });
  }, [
    item?.id,
    item?.shelfId,
    item?.priceNew,
    item?.priceUsed,
    item?.priceUsedCIB,
    item?.priceLastUpdated,
    queryClient,
    shelfId,
  ]);

  return {
    queryClient,
    shelf,
    item,
    isPending,
    itemError,
    isFetched,
    isPlaceholderData,
    refetchItem,
    includedInSources,
    itemContainment,
    itemTrades,
    tradeCounterpartName,
  };
}
