"use client";

import { toast } from "sonner";
import { useCallback, useEffect, useState } from "react";

import { removeItemMediaImage } from "@/lib/api/items";
import { isAbortError } from "@/lib/http/abort";

import { urlsReferToSameLocalizedImage } from "@/core/enrich/media/coverUrl";
import { syncItemQueries } from "@/core/collect/queryCache";
import { filterAttachmentsRemovingUrl } from "@/core/collect/removeItemMediaImage.shared";

import { rawLog, SIDE_IMAGE_FIELDS, MediaImageField } from "./itemModalShared";
import type { ItemModalBase } from "./itemModalTypes";
import type { useItemModalSetup } from "./useItemModalSetup";
import type { useItemModalSession } from "./useItemModalSession";
import type { useItemModalFaces } from "./useItemModalFaces";
import type { useItemModalCovers } from "./useItemModalCovers";
import type { useItemModalSubmit } from "./useItemModalSubmit";

type Ctx = ItemModalBase &
  ReturnType<typeof useItemModalSetup> &
  ReturnType<typeof useItemModalSession> &
  ReturnType<typeof useItemModalFaces> &
  ReturnType<typeof useItemModalCovers> &
  ReturnType<typeof useItemModalSubmit>;

/** Retrait d'une image, fermeture, initialisation à l'ouverture. */
export function useItemModalLifecycle(ctx: Ctx) {
  const {
    activeShelf,
    activeShelfType,
    currentShelfId,
    fetchMetadataPreview,
    fetchMetadataPreviewRef,
    fetchedMetadata,
    form,
    handleBarcodeChangeRef,
    isFetchingMetadata,
    isOpen,
    item,
    itemId,
    lastInitializedShelfIdRef,
    prefilledPreviewRequestRef,
    prefilledValues,
    queryClient,
    reset,
    sessionState,
    setFetchedMetadata,
    setUserPickedCoverUrl,
    shelfId,
    t,
    userPickedCoverUrl,
  } = ctx;
  const [removingMediaUrl, setRemovingMediaUrl] = useState<string | null>(null);

  const handleRemoveMediaImage = useCallback(
    async (url: string, field: MediaImageField = "imageUrl") => {
      const target = url.trim();
      if (!target || removingMediaUrl) return;
      setRemovingMediaUrl(target);

      const clearLocalSelection = (nextCover: string | null) => {
        const current = form.getValues(field);
        if (
          typeof current === "string" &&
          urlsReferToSameLocalizedImage(current, target)
        ) {
          form.setValue(field, field === "imageUrl" ? nextCover : null, {
            shouldDirty: true,
          });
        }
        if (
          userPickedCoverUrl &&
          urlsReferToSameLocalizedImage(userPickedCoverUrl, target)
        ) {
          setUserPickedCoverUrl(nextCover);
        }
      };

      try {
        if (!itemId) {
          setFetchedMetadata((previous) => {
            if (!previous) return previous;
            const attachments = filterAttachmentsRemovingUrl(
              previous.attachments ?? [],
              target,
            );
            const nextImageUrl =
              previous.imageUrl &&
              urlsReferToSameLocalizedImage(previous.imageUrl, target)
                ? (attachments.find((attachment) =>
                    ["cover", "artwork", "image"].includes(attachment.type),
                  )?.url ?? null)
                : (previous.imageUrl ?? null);
            clearLocalSelection(nextImageUrl);
            return {
              ...previous,
              attachments,
              imageUrl: nextImageUrl ?? undefined,
            };
          });
          toast.success(t("items.editTabs.removeImageSuccess"));
          return;
        }

        const response = await removeItemMediaImage(itemId, target, shelfId);
        if (response.item) {
          await syncItemQueries(queryClient, response.item, [shelfId]);
        }
        if (response.clearedCover || field === "imageUrl") {
          const current = form.getValues("imageUrl");
          if (
            typeof current === "string" &&
            urlsReferToSameLocalizedImage(current, target)
          ) {
            form.setValue("imageUrl", response.nextImageUrl, {
              shouldDirty: true,
            });
          }
        }
        // Un dos / une tranche choisis sur l'image retirée reviennent en auto.
        for (const boxField of Object.values(SIDE_IMAGE_FIELDS)) {
          const current = form.getValues(boxField);
          if (
            typeof current === "string" &&
            urlsReferToSameLocalizedImage(current, target)
          ) {
            form.setValue(boxField, null, { shouldDirty: true });
          }
        }
        if (response.clearedBackground || field === "backgroundImageUrl") {
          const current = form.getValues("backgroundImageUrl");
          if (
            typeof current === "string" &&
            urlsReferToSameLocalizedImage(current, target)
          ) {
            form.setValue(
              "backgroundImageUrl",
              response.nextBackgroundImageUrl,
              { shouldDirty: true },
            );
          }
        }
        if (
          userPickedCoverUrl &&
          urlsReferToSameLocalizedImage(userPickedCoverUrl, target)
        ) {
          setUserPickedCoverUrl(response.nextImageUrl);
        }
        setFetchedMetadata((previous) => {
          if (!previous) return previous;
          return {
            ...previous,
            attachments: filterAttachmentsRemovingUrl(
              previous.attachments ?? [],
              target,
            ),
            imageUrl:
              previous.imageUrl &&
              urlsReferToSameLocalizedImage(previous.imageUrl, target)
                ? (response.nextImageUrl ?? undefined)
                : previous.imageUrl,
          };
        });
        toast.success(t("items.editTabs.removeImageSuccess"));
      } catch (error) {
        if (!isAbortError(error)) {
          rawLog.error("Error removing media image:", error);
          toast.error(t("items.editTabs.removeImageFailed"));
        }
      } finally {
        setRemovingMediaUrl(null);
      }
    },
    [
      setFetchedMetadata,
      setUserPickedCoverUrl,
      form,
      itemId,
      queryClient,
      removingMediaUrl,
      shelfId,
      t,
      userPickedCoverUrl,
    ],
  );

  useEffect(() => {
    if (!sessionState) return;

    reset(sessionState.init.formValues);
    lastInitializedShelfIdRef.current =
      sessionState.init.lastInitializedShelfId;

    const asyncInit = sessionState.init.asyncInit;
    if (!asyncInit) return;

    void Promise.resolve().then(() => {
      if (asyncInit.kind === "barcode") {
        return handleBarcodeChangeRef.current(asyncInit.barcode);
      }
      fetchMetadataPreviewRef.current(asyncInit.name, "");
    });
    // Bootstrap only when the modal session identity changes. Do not depend on
    // fetchMetadataPreview / handleBarcodeChange — those recreate when the
    // selected shelf type changes and would reset shelfId mid-edit.
  }, [
    fetchMetadataPreviewRef,
    handleBarcodeChangeRef,
    lastInitializedShelfIdRef,
    sessionState,
    reset,
  ]);

  // Re-fetch metadata preview when shelf/platform changes.
  useEffect(() => {
    if (!isOpen || !sessionState?.key || !lastInitializedShelfIdRef.current)
      return;
    if (currentShelfId !== lastInitializedShelfIdRef.current) {
      lastInitializedShelfIdRef.current = currentShelfId;
      const name = form.getValues("name");
      const barcode = form.getValues("barcode") || "";
      if (name) {
        fetchMetadataPreview(name, barcode, true);
      }
    }
  }, [
    lastInitializedShelfIdRef,
    currentShelfId,
    isOpen,
    sessionState?.key,
    fetchMetadataPreview,
    form,
  ]);

  // Barcode-prefilled items can initialize before shelves are loaded. Once the
  // shelf type/platform is known, fetch the full metadata image set.
  useEffect(() => {
    if (
      !isOpen ||
      item ||
      !activeShelfType ||
      fetchedMetadata ||
      isFetchingMetadata
    ) {
      return;
    }

    const name = form.getValues("name") || prefilledValues?.name || "";
    const barcode = form.getValues("barcode") || prefilledValues?.barcode || "";
    if (!name.trim()) return;

    const requestKey = [
      activeShelfType,
      activeShelf?.name || "",
      name.trim().toLowerCase(),
      barcode.trim(),
    ].join("|");

    if (prefilledPreviewRequestRef.current === requestKey) return;
    prefilledPreviewRequestRef.current = requestKey;
    fetchMetadataPreview(name, barcode, false);
  }, [
    prefilledPreviewRequestRef,
    activeShelf?.name,
    activeShelfType,
    fetchedMetadata,
    fetchMetadataPreview,
    form,
    isFetchingMetadata,
    isOpen,
    item,
    prefilledValues?.barcode,
    prefilledValues?.name,
  ]);

  return {
    removingMediaUrl,
    setRemovingMediaUrl,
    handleRemoveMediaImage,
  };
}
