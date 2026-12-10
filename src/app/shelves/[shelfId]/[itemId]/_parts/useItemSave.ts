"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { useMutation, type QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import {
  invalidateItemQueries,
  syncItemQueries,
} from "@/core/collect/queryCache";
import type { Item, Prisma, Shelf } from "@/generated/prisma/browser";
import { removeItemMediaImage, saveItem } from "@/lib/api/items";
import { useLocale } from "@/lib/client/providers/LocaleProvider";
import { itemMovedToAnotherShelf, itemPath } from "@/lib/routing/slugs";
import type { ItemWithMetadata } from "@/types/items";

/**
 * Les écritures de la fiche objet : l'enregistrement du formulaire (qui suit
 * l'objet s'il change d'étagère) et le retrait d'une image de la galerie.
 */
export function useItemSave(
  queryClient: QueryClient,
  shelfId: Shelf["id"],
  itemId: Item["id"],
  item: ItemWithMetadata | undefined,
) {
  const router = useRouter();
  const { t } = useLocale();
  const { mutate } = useMutation<
    Item,
    Error,
    | Prisma.ItemCreateInput
    | (Prisma.ItemUpdateInput & {
        refreshMetadata?: boolean;
        lookupQuery?: string;
        currentShelfId?: string | null;
      })
  >({
    mutationFn: saveItem,
    onSuccess: (item: Item) => {
      const actualShelfId = item.shelfId;
      void syncItemQueries(queryClient, item, [shelfId, actualShelfId]);
    },
    onError: () => {
      toast.error(t("items.saveFailed"));
    },
  });

  const {
    mutate: removeGalleryImage,
    isPending: isRemovingGalleryImage,
    variables: removingGalleryImageUrl,
  } = useMutation({
    mutationFn: (url: string) =>
      removeItemMediaImage(item!.id, url, item?.shelfId || shelfId),
    onSuccess: (response) => {
      if (response.item) {
        void syncItemQueries(queryClient, response.item, [
          shelfId,
          item?.shelfId,
        ]);
      } else {
        void invalidateItemQueries(queryClient, item!.id, [
          shelfId,
          item?.shelfId,
        ]);
      }
      toast.success(t("items.editTabs.removeImageSuccess"));
    },
    onError: () => {
      toast.error(t("items.editTabs.removeImageFailed"));
    },
  });

  const handleModalSubmit = useCallback(
    async (itemData: Prisma.ItemUpdateInput | Prisma.ItemCreateInput) => {
      return new Promise<void>((resolve, reject) => {
        mutate(
          {
            ...itemData,
            id: itemId,
            currentShelfId: item?.shelfId || shelfId,
          },
          {
            onSuccess: (savedItem) => {
              if (itemMovedToAnotherShelf(item?.shelfId, savedItem.shelfId)) {
                router.replace(
                  itemPath(
                    (savedItem as ItemWithMetadata).shelf || {
                      id: savedItem.shelfId,
                    },
                    savedItem,
                  ),
                );
              }
              resolve();
            },
            onError: (error) => reject(error),
          },
        );
      });
    },
    [item?.shelfId, itemId, mutate, router, shelfId],
  );

  return {
    handleModalSubmit,
    removeGalleryImage,
    isRemovingGalleryImage,
    removingGalleryImageUrl,
  };
}
