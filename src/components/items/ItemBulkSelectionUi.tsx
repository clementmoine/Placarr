"use client";

/**
 * Barre de sélection (bas d'écran) et modales d'action groupée d'une grille
 * d'objets — étagère comme page Objets. L'état vient de
 * {@link useItemBulkSelection}.
 */
import dynamic from "next/dynamic";
import {
  ArrowRightLeft,
  Loader2,
  Pencil,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import type { ItemBulkSelection } from "@/lib/client/hooks/useItemBulkSelection";
import { useLocale } from "@/lib/client/providers/LocaleProvider";

const BulkMoveModal = dynamic(() =>
  import("@/components/modals/BulkMoveModal").then((m) => m.BulkMoveModal),
);
const BulkDeleteModal = dynamic(() =>
  import("@/components/modals/BulkDeleteModal").then((m) => m.BulkDeleteModal),
);
const BulkEditModal = dynamic(() =>
  import("@/components/modals/BulkEditModal").then((m) => m.BulkEditModal),
);

/** Les trois modales d'action groupée. */
export function ItemBulkModals({
  selection,
}: {
  selection: ItemBulkSelection;
}) {
  const { openModal, setOpenModal, selectedItemIdsArray, sourceShelfId } =
    selection;
  const close = () => setOpenModal(null);
  const source = sourceShelfId ? { sourceShelfId } : {};
  return (
    <>
      <BulkMoveModal
        isOpen={openModal === "move"}
        onClose={close}
        itemIds={selectedItemIdsArray}
        {...source}
        // Vue multi-étagères : on ne propose pas d'y renvoyer les objets.
        excludeShelfIds={selection.selectedShelfIds}
        onSuccess={selection.onBulkSuccess}
      />
      <BulkDeleteModal
        isOpen={openModal === "delete"}
        onClose={close}
        itemIds={selectedItemIdsArray}
        {...source}
        onSuccess={selection.onBulkSuccess}
      />
      <BulkEditModal
        isOpen={openModal === "edit"}
        onClose={close}
        itemIds={selectedItemIdsArray}
        items={selection.selectedItems}
        {...source}
        onSuccess={selection.onBulkSuccess}
      />
    </>
  );
}

/** Barre fixe en bas d'écran tant que la sélection est ouverte. */
export function ItemBulkSelectionBar({
  selection,
}: {
  selection: ItemBulkSelection;
}) {
  const { t } = useLocale();
  const count = selection.selectedItemIds.size;
  if (!selection.selectionMode) return null;
  return (
    <div className="fixed inset-x-0 bottom-0 z-50 border-t border-border/80 bg-background/95 backdrop-blur-md shadow-[0_-8px_30px_-12px_rgba(0,0,0,0.25)] px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto flex max-w-7xl items-center gap-3">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="shrink-0 rounded-full"
          onClick={selection.exitSelectionMode}
          aria-label={t("items.bulkMove.cancelSelection")}
        >
          <X className="size-5" />
        </Button>
        <span className="text-sm font-semibold text-foreground tabular-nums">
          {t("items.bulkMove.selectedCount").replace("{count}", String(count))}
        </span>

        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="rounded-xl px-2.5 sm:px-3"
            onClick={selection.toggleSelectAll}
          >
            {selection.allVisibleSelected
              ? t("items.bulkMove.clearSelection")
              : t("items.bulkMove.selectAll")}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="rounded-xl gap-1.5 px-2.5 sm:px-3"
            disabled={count === 0 || selection.isRefreshing}
            onClick={selection.refreshSelected}
          >
            {selection.isRefreshing ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <RefreshCw className="size-4" />
            )}
            <span className="hidden sm:inline">
              {t("items.bulkRefresh.action")}
            </span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="rounded-xl gap-1.5 px-2.5 sm:px-3"
            disabled={count === 0}
            onClick={() => selection.setOpenModal("edit")}
          >
            <Pencil className="size-4" />
            <span className="hidden sm:inline">
              {t("items.bulkEdit.action")}
            </span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="rounded-xl gap-1.5 px-2.5 sm:px-3 text-destructive hover:text-destructive hover:bg-destructive/10 border-destructive/30"
            disabled={count === 0}
            onClick={() => selection.setOpenModal("delete")}
          >
            <Trash2 className="size-4" />
            <span className="hidden sm:inline">
              {t("items.bulkDelete.action")}
            </span>
          </Button>
          <Button
            type="button"
            size="sm"
            className="rounded-xl gap-1.5 px-3 font-semibold"
            disabled={count === 0}
            onClick={() => selection.setOpenModal("move")}
          >
            <ArrowRightLeft className="size-4" />
            {t("items.bulkMove.moveAction")}
          </Button>
        </div>
      </div>
    </div>
  );
}
