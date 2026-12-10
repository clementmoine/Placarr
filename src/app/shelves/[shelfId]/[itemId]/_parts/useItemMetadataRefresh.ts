"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { useMutation, type QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import {
  isItemMetadataBusy,
  isItemMetadataRefreshing,
} from "@/core/collect/enrichment";
import {
  invalidateItemQueries,
  patchCachedItem,
  syncItemQueries,
} from "@/core/collect/queryCache";
import { useRefetchItemWhenMetadataIdle } from "@/core/collect/useRefetchItemWhenMetadataIdle";
import type { Item, Shelf } from "@/generated/prisma/browser";
import {
  cancelBackgroundJob,
  upsertBackgroundJobInCache,
} from "@/lib/api/backgroundJobs";
import { refreshItemMetadata } from "@/lib/api/items";
import { useLocale } from "@/lib/client/providers/LocaleProvider";
import { createLog } from "@/lib/log";
import type { ItemWithMetadata } from "@/types/items";

import { metadataRefreshNeed } from "./metadataRefreshNeed";

const metadataLog = createLog("Metadata");

type UseItemMetadataRefreshArgs = {
  queryClient: QueryClient;
  shelfId: Shelf["id"];
  itemId: Item["id"];
  item: ItemWithMetadata | undefined;
  shelf: { name?: string | null; type?: string | null } | undefined;
  /** Compte authentifié, non invité, autorisé à modifier l'objet. */
  canRefresh: boolean;
  isFetched: boolean;
  isPending: boolean;
  isPlaceholderData: boolean;
};

/**
 * Le rafraîchissement de la fiche : lancement (manuel ou automatique quand la
 * fiche est incomplète ou périmée), réinitialisation, annulation, et le toast
 * de fin une fois le travail de fond terminé.
 */
export function useItemMetadataRefresh({
  queryClient,
  shelfId,
  itemId,
  item,
  shelf,
  canRefresh,
  isFetched,
  isPending,
  isPlaceholderData,
}: UseItemMetadataRefreshArgs) {
  const { t } = useLocale();
  // Garde « une seule tentative » : jamais rendu → ref, pas un state (évite
  // un setState synchrone dans l'effect de refresh).
  const autoMetadataRefreshAttemptedRef = useRef(false);
  const isMetadataBusy = isItemMetadataBusy(item);
  const hasNoMetadata =
    Boolean(item?.barcode) &&
    !item?.metadataId &&
    !item?.metadata &&
    !isMetadataBusy;
  const wasMetadataRefreshingRef = useRef(false);
  const cancelledMetadataRefreshRef = useRef(false);
  const metadataRefreshToastArmedRef = useRef(false);

  useRefetchItemWhenMetadataIdle(queryClient, item, shelfId);

  useEffect(() => {
    const refreshing = isItemMetadataRefreshing(item);
    let idleTimer: ReturnType<typeof setTimeout> | null = null;

    if (
      metadataRefreshToastArmedRef.current &&
      wasMetadataRefreshingRef.current &&
      !refreshing
    ) {
      if (cancelledMetadataRefreshRef.current) {
        metadataRefreshToastArmedRef.current = false;
        cancelledMetadataRefreshRef.current = false;
      } else {
        // Debounce: a concurrent GET can briefly clear the optimistic stamp
        // before the API/worker persists it — don't toast on that flicker.
        idleTimer = setTimeout(() => {
          if (
            !metadataRefreshToastArmedRef.current ||
            cancelledMetadataRefreshRef.current ||
            isItemMetadataRefreshing(
              queryClient.getQueryData<ItemWithMetadata>([
                "shelf",
                shelfId,
                "items",
                itemId,
              ]),
            )
          ) {
            cancelledMetadataRefreshRef.current = false;
            return;
          }
          toast.success(t("items.refreshMetadataSuccess"));
          metadataRefreshToastArmedRef.current = false;
          cancelledMetadataRefreshRef.current = false;
        }, 750);
      }
    }

    wasMetadataRefreshingRef.current = refreshing;

    return () => {
      if (idleTimer) clearTimeout(idleTimer);
    };
  }, [item?.metadataRefreshStartedAt, item, itemId, queryClient, shelfId, t]);

  const { mutate: refreshMetadata, isPending: isRefreshingMetadata } =
    useMutation({
      mutationFn: (variables?: { reset?: boolean }) =>
        refreshItemMetadata(itemId, shelfId, null, {
          reset: variables?.reset,
        }),
      onMutate: () => {
        metadataRefreshToastArmedRef.current = true;
        cancelledMetadataRefreshRef.current = false;
        const startedAt = new Date().toISOString();
        if (item?.id) {
          patchCachedItem(queryClient, {
            id: item.id,
            shelfId: item.shelfId ?? shelfId,
            metadataRefreshStartedAt: startedAt,
          });
          const shelf = item.shelf;
          if (shelf?.id && shelf.name && shelf.type) {
            upsertBackgroundJobInCache(queryClient, {
              id: item.id,
              name: item.name,
              slug: item.slug ?? "",
              kind: "metadataRefresh",
              startedAt,
              cancellable: true,
              shelf: {
                id: shelf.id,
                name: shelf.name,
                slug: shelf.slug ?? "",
                type: shelf.type,
              },
            });
          }
        }
        // Don't invalidate backgroundJobs here — a refetch can wipe the
        // optimistic job before the API has enqueued it.
      },
      onSuccess: (response) => {
        const actualShelfId = item?.shelfId;

        void queryClient.invalidateQueries({ queryKey: ["backgroundJobs"] });

        if (response.item) {
          void syncItemQueries(queryClient, response.item, [
            shelfId,
            actualShelfId,
          ]);
          return;
        }

        if (response.metadataRefreshStartedAt && item?.id) {
          patchCachedItem(queryClient, {
            id: item.id,
            shelfId: actualShelfId || shelfId,
            metadataRefreshStartedAt: response.metadataRefreshStartedAt,
          });
        }

        if (response.metadata) {
          patchCachedItem(queryClient, {
            id: itemId,
            shelfId: actualShelfId || shelfId,
            metadata: response.metadata,
          });
        }

        void invalidateItemQueries(queryClient, itemId, [
          shelfId,
          actualShelfId,
        ]);
      },
      onError: (error) => {
        metadataLog.warn("Refresh failed:", error);
        metadataRefreshToastArmedRef.current = false;
        if (item?.id) {
          patchCachedItem(queryClient, {
            id: item.id,
            shelfId: item.shelfId ?? shelfId,
            metadataRefreshStartedAt: null,
          });
        }
        void queryClient.invalidateQueries({ queryKey: ["backgroundJobs"] });
      },
    });

  const handleRefreshMetadata = useCallback(() => {
    refreshMetadata(undefined, {
      onError: () => {
        toast.error(t("items.refreshMetadataFailed"));
      },
    });
  }, [refreshMetadata, t]);

  /** Réinitialiser la fiche : refaire la recherche sans rien reprendre. */
  const handleResetMetadata = useCallback(() => {
    refreshMetadata(
      { reset: true },
      {
        onError: () => {
          toast.error(t("items.refreshMetadataFailed"));
        },
      },
    );
  }, [refreshMetadata, t]);

  const {
    mutate: cancelMetadataRefresh,
    isPending: isCancellingMetadataRefresh,
  } = useMutation({
    mutationFn: () => cancelBackgroundJob(item!.id),
    onMutate: () => {
      cancelledMetadataRefreshRef.current = true;
      metadataRefreshToastArmedRef.current = false;
      if (item?.id) {
        patchCachedItem(queryClient, {
          id: item.id,
          shelfId: item.shelfId ?? shelfId,
          metadataRefreshStartedAt: null,
        });
      }
    },
    onSuccess: () => {
      void invalidateItemQueries(queryClient, item!.id, [
        shelfId,
        item?.shelfId,
      ]);
      void queryClient.invalidateQueries({ queryKey: ["backgroundJobs"] });
      toast.success(t("items.cancelMetadataRefreshSuccess"));
    },
    onError: () => {
      cancelledMetadataRefreshRef.current = false;
      toast.error(t("items.cancelMetadataRefreshFailed"));
    },
  });

  const handleCancelMetadataRefresh = useCallback(() => {
    if (!item?.id) return;
    cancelMetadataRefresh();
  }, [cancelMetadataRefresh, item?.id]);

  const isMetadataRefreshing =
    isItemMetadataRefreshing(item) || isRefreshingMetadata;
  const isEnrichingOnly = isMetadataBusy && !isMetadataRefreshing;

  // Le memo reste PUR (`metadataRefreshNeed`) ; Date.now() est évalué dans
  // l'effect, pas pendant le render (règle react-hooks/purity).
  const refreshNeed = useMemo(
    () => metadataRefreshNeed(item, shelf, canRefresh),
    [canRefresh, item, shelf],
  );

  useEffect(() => {
    autoMetadataRefreshAttemptedRef.current = false;
  }, [itemId]);

  useEffect(() => {
    const shouldAutoRefreshMetadata =
      refreshNeed.needsRefresh ||
      (refreshNeed.staleAfterMs !== null &&
        Date.now() > refreshNeed.staleAfterMs);
    if (
      item?.id !== itemId ||
      !isFetched ||
      isPlaceholderData ||
      !shouldAutoRefreshMetadata ||
      autoMetadataRefreshAttemptedRef.current ||
      isPending
    ) {
      return;
    }

    autoMetadataRefreshAttemptedRef.current = true;
    refreshMetadata(undefined);
  }, [
    isFetched,
    isPending,
    isPlaceholderData,
    item?.id,
    itemId,
    refreshMetadata,
    refreshNeed,
  ]);

  return {
    isMetadataBusy,
    hasNoMetadata,
    isRefreshingMetadata,
    isMetadataRefreshing,
    isEnrichingOnly,
    isCancellingMetadataRefresh,
    handleRefreshMetadata,
    handleResetMetadata,
    handleCancelMetadataRefresh,
  };
}
