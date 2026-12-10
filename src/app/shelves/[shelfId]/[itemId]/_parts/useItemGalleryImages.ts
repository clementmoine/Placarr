"use client";

import { useMemo } from "react";

import { getGalleryImagesLight } from "@/core/collect/mediaDisplay";
import {
  getAttachmentGalleryLabels,
  type AttachmentDisplayLocale,
} from "@/core/enrich/media/attachmentDisplayLabels";
import { imageIdentityKey } from "@/core/enrich/media/coverUrl";
import type { ItemWithMetadata } from "@/types/items";

/** La galerie de la fiche : les images de l'objet hors couverture, étiquetées. */
export function useItemGalleryImages(
  item: ItemWithMetadata | undefined,
  coverImage: string | null,
  locale: string,
) {
  return useMemo(() => {
    if (!item) return [];
    const displayLocale: AttachmentDisplayLocale =
      locale === "en" ? "en" : "fr";
    const allImages = getGalleryImagesLight(item);
    // Exclude the cover, including its unedited twin: the cover is a derivative
    // of a gallery image, so its source must not show again. Through the shared
    // helper — a local copy of the rule went stale the moment the suffix moved.
    const coverKey = coverImage ? imageIdentityKey(coverImage) : null;
    return allImages
      .filter(
        (img) =>
          img.url !== coverImage && imageIdentityKey(img.url) !== coverKey,
      )
      .slice(0, 24)
      .map((img) => {
        const gallery = getAttachmentGalleryLabels(
          {
            type: img.type,
            role: img.role,
            title: img.title,
            url: img.url,
            source: img.source,
            providerLabel: img.providerLabel,
            sourceNames: img.sourceNames,
            gridStyleCoverLabelsSource:
              img.gridStyleCoverLabelsSource ?? undefined,
            flatCoverScansSource: img.flatCoverScansSource ?? undefined,
            coverProvenance: img.coverProvenance ?? undefined,
            platformKey: img.platformKey ?? undefined,
          },
          displayLocale,
        );
        return {
          ...img,
          galleryProvider: gallery.provider,
          gallerySourceNames: gallery.sourceNames,
          galleryDetail: gallery.detail,
        };
      });
  }, [item, coverImage, locale]);
}
