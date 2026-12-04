"use client";

/**
 * Sélection multiple d'objets dans une grille (étagère, page Objets) : un seul
 * endroit pour l'état, le clic / Maj+clic, « tout sélectionner », Échap, les
 * modales d'action groupée et le rafraîchissement des listes après coup.
 * L'étagère et la page Objets en avaient chacune une copie qui dérivait.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";

import { invalidateShelfQueries } from "@/core/collect/queryCache";
import { selectionAfterClick } from "@/core/collect/selectionRange";
import { refreshItemsBatch } from "@/lib/api/items";
import { useLocale } from "@/lib/client/providers/LocaleProvider";
import type { ItemWithMetadata } from "@/types/items";

export type BulkModal = "move" | "delete" | "edit";

export function useItemBulkSelection({
  items,
  visibleItemIds,
  sourceShelfId,
  onBeginSelection,
}: {
  /** Objets de la vue (sélectionnés retrouvés ici). */
  items: readonly ItemWithMetadata[];
  /** Ordre visible, pour Maj+clic et « tout sélectionner ». */
  visibleItemIds: readonly string[];
  /** Étagère courante ; absent sur une vue multi-étagères. */
  sourceShelfId?: string;
  onBeginSelection?: () => void;
}) {
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(
    () => new Set(),
  );
  const anchorRef = useRef<string | null>(null);
  const [openModal, setOpenModal] = useState<BulkModal | null>(null);

  const selectedItemIdsArray = useMemo(
    () => Array.from(selectedItemIds),
    [selectedItemIds],
  );
  const selectedItems = useMemo(
    () => items.filter((item) => item.id && selectedItemIds.has(item.id)),
    [items, selectedItemIds],
  );
  /** Étagères d'où viennent les objets sélectionnés. */
  const selectedShelfIds = useMemo(() => {
    const ids = new Set<string>();
    for (const item of selectedItems) if (item.shelfId) ids.add(item.shelfId);
    if (sourceShelfId) ids.add(sourceShelfId);
    return Array.from(ids);
  }, [selectedItems, sourceShelfId]);

  const exitSelectionMode = useCallback(() => {
    setSelectionMode(false);
    setSelectedItemIds(new Set());
    anchorRef.current = null;
    setOpenModal(null);
  }, []);

  // Échap = la croix de la barre de sélection.
  useEffect(() => {
    if (!selectionMode) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") exitSelectionMode();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectionMode, exitSelectionMode]);

  // Lu au clic : `beginSelection` reste le même d'un rechargement à l'autre,
  // et les tuiles mémoïsées ne se re-rendent pas toutes à chaque poll.
  const visibleItemIdsRef = useRef(visibleItemIds);
  useLayoutEffect(() => {
    visibleItemIdsRef.current = visibleItemIds;
  }, [visibleItemIds]);

  /** Entrée unique : (re)passe en sélection, bascule ou ajoute une plage. */
  const beginSelection = useCallback(
    (itemId: string, options?: { shiftKey?: boolean }) => {
      onBeginSelection?.();
      setSelectionMode(true);
      setSelectedItemIds((current) => {
        const next = selectionAfterClick(
          current,
          anchorRef.current,
          itemId,
          visibleItemIdsRef.current,
          options?.shiftKey,
        );
        anchorRef.current = next.anchorId;
        return next.selected;
      });
    },
    [onBeginSelection],
  );

  const allVisibleSelected =
    visibleItemIds.length > 0 && selectedItemIds.size >= visibleItemIds.length;
  const toggleSelectAll = useCallback(() => {
    setSelectedItemIds(
      allVisibleSelected ? new Set() : new Set(visibleItemIds),
    );
  }, [allVisibleSelected, visibleItemIds]);

  /** Listes à recharger après une action groupée. */
  const invalidateAfterBulk = useCallback(
    (shelfIds: readonly string[]) => {
      void invalidateShelfQueries(queryClient, [...shelfIds]);
      for (const key of ["shelves", "collectionItems", "searchItems"]) {
        queryClient.invalidateQueries({ queryKey: [key] });
      }
    },
    [queryClient],
  );

  const onBulkSuccess = useCallback(
    (result: { sourceShelfIds: string[]; targetShelfId?: string }) => {
      exitSelectionMode();
      invalidateAfterBulk([
        ...result.sourceShelfIds,
        ...(result.targetShelfId ? [result.targetShelfId] : []),
      ]);
    },
    [exitSelectionMode, invalidateAfterBulk],
  );

  const { mutate: refreshMutation, isPending: isRefreshing } = useMutation({
    mutationFn: refreshItemsBatch,
    onSuccess: (result) => {
      toast.success(
        t("items.bulkRefresh.success").replace("{count}", String(result.count)),
      );
      invalidateAfterBulk(selectedShelfIds);
    },
    onError: () => {
      toast.error(t("items.bulkRefresh.failed"));
    },
  });
  const refreshSelected = useCallback(() => {
    if (selectedItemIdsArray.length === 0) return;
    refreshMutation({
      itemIds: selectedItemIdsArray,
      ...(sourceShelfId ? { sourceShelfId } : {}),
    });
  }, [refreshMutation, selectedItemIdsArray, sourceShelfId]);

  return {
    selectionMode,
    selectedItemIds,
    selectedItemIdsArray,
    selectedItems,
    selectedShelfIds,
    sourceShelfId,
    beginSelection,
    allVisibleSelected,
    toggleSelectAll,
    exitSelectionMode,
    openModal,
    setOpenModal,
    onBulkSuccess,
    refreshSelected,
    isRefreshing,
  };
}

export type ItemBulkSelection = ReturnType<typeof useItemBulkSelection>;
