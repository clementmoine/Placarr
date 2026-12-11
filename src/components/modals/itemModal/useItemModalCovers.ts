"use client";

import { useWatch } from "react-hook-form";
import { useCallback, useEffect, useMemo } from "react";

import { sanitizePublicCitationUrl } from "@/core/enrich/citations/publicCitationUrl";
import { detectShelfGamePlatformKey } from "@/core/enrich/platform";

import { type AttachmentType } from "@/generated/prisma/browser";
import {
  mergeCoverAttachmentsForPicker,
  getCoverImage,
  filterMetadataForShelfPlatform,
} from "@/core/collect/media";
import { metadataForPrintKeyImagePicker } from "@/core/collect/printKeyGallery";
import {
  findAttachmentForUrl,
  stripEditSuffixFromUrl,
  urlsReferToSameLocalizedImage,
} from "@/core/enrich/media/coverUrl";
import {
  getAttachmentGalleryLabels,
  kindFitsImageRole,
  resolveAttachmentDisplayKind,
  type AttachmentDisplayLocale,
  type ImageRole,
} from "@/core/enrich/media/attachmentDisplayLabels";
import {
  resolveCartridgeEnd,
  resolveDisplayedShellFace,
} from "@/core/enrich/media/resolveBoxFaces";
import { regionOrderForUiLocale } from "@/core/locale/preference";
import type { MetadataAttachment } from "@/types/metadataProvider";

import { attachmentTraitsOf } from "./itemModalShared";
import type { ItemModalBase } from "./itemModalTypes";
import type { useItemModalSetup } from "./useItemModalSetup";
import type { useItemModalSession } from "./useItemModalSession";
import type { useItemModalFaces } from "./useItemModalFaces";

type Ctx = ItemModalBase &
  ReturnType<typeof useItemModalSetup> &
  ReturnType<typeof useItemModalSession> &
  ReturnType<typeof useItemModalFaces>;

/** Couvertures proposées, choix automatique, pagination des grilles. */
export function useItemModalCovers(ctx: Ctx) {
  const {
    activeShelfForMedia,
    activeShelfType,
    bgPage,
    cartridgeFaceFingerprint,
    currentBackgroundUrl,
    fetchedMetadata,
    finalBackgrounds,
    form,
    isOpen,
    item,
    itemId,
    locale,
    posterPage,
    prefilledValues,
    showAllImages,
    showEndTab,
    sideMetadata,
    sidePlatformKey,
    t,
    userPickedCoverUrl,
    usesSavedCoverContext,
    watchedCondition,
  } = ctx;
  const availableImages = useMemo(() => {
    const printKey = item?.printKey ?? null;
    const rawMetadata = printKey
      ? metadataForPrintKeyImagePicker(
          item?.metadata,
          fetchedMetadata,
          printKey,
        )
      : itemId && item?.metadata
        ? item.metadata
        : (item?.metadata ?? fetchedMetadata);
    const metadata = filterMetadataForShelfPlatform(
      rawMetadata,
      activeShelfForMedia,
    );

    const urls = new Set<string>();
    const attachments: Array<{
      type: AttachmentType;
      url: string;
      platformKey?: string | null;
      source?: string | null;
      role?: string | null;
      title?: string | null;
      isFullWrapCoverSource?: boolean;
      isGameMediaGallerySource?: boolean;
      isMusicGallerySource?: boolean;
      providerImageScoreAdjustment?: number;
      coverProvenance?: string | null;
      providerLabel?: string | null;
      sourceNames?: string[] | null;
      width?: number | null;
      height?: number | null;
      meanLuminance?: number | null;
      darkPixelRatio?: number | null;
      sourceUrl?: string | null;
      artKind?: string | null;
      watermarked?: boolean | null;
    }> = [];

    const displayLocale: AttachmentDisplayLocale =
      locale === "en" ? "en" : "fr";

    const addAttachment = (entry: {
      type: AttachmentType | string;
      url: string;
      platformKey?: string | null;
      source?: string | null;
      role?: string | null;
      title?: string | null;
      isFullWrapCoverSource?: boolean;
      isGameMediaGallerySource?: boolean;
      isMusicGallerySource?: boolean;
      providerImageScoreAdjustment?: number;
      coverProvenance?: string | null;
      providerLabel?: string | null;
      sourceNames?: string[] | null;
      width?: number | null;
      height?: number | null;
      meanLuminance?: number | null;
      darkPixelRatio?: number | null;
      sourceUrl?: string | null;
      artKind?: string | null;
      watermarked?: boolean | null;
    }) => {
      if (!entry.url) return;
      const existingIndex = attachments.findIndex((attachment) =>
        urlsReferToSameLocalizedImage(attachment.url, entry.url),
      );
      if (existingIndex >= 0) {
        const existing = attachments[existingIndex]!;
        // Honor pin (`user`) often shares the provider file URL — upgrade the
        // row so the chip shows Booknode / SensCritique, not "Perso".
        if (
          existing.source === "user" &&
          entry.source &&
          entry.source !== "user"
        ) {
          attachments[existingIndex] = {
            ...existing,
            ...entry,
            type: entry.type as AttachmentType,
            url: entry.url,
          };
        }
        return;
      }
      urls.add(entry.url);
      attachments.push({
        type: entry.type as AttachmentType,
        url: entry.url,
        source: entry.source,
        role: entry.role,
        title: entry.title,
        isFullWrapCoverSource: entry.isFullWrapCoverSource,
        isGameMediaGallerySource: entry.isGameMediaGallerySource,
        isMusicGallerySource: entry.isMusicGallerySource,
        providerImageScoreAdjustment: entry.providerImageScoreAdjustment,
        platformKey: entry.platformKey,
        coverProvenance: entry.coverProvenance,
        providerLabel: entry.providerLabel,
        sourceNames: entry.sourceNames,
        width: entry.width,
        height: entry.height,
        meanLuminance: entry.meanLuminance,
        darkPixelRatio: entry.darkPixelRatio,
        sourceUrl: entry.sourceUrl,
        artKind: entry.artKind,
        watermarked: entry.watermarked,
      });
    };

    // URLs that already exist as real metadata attachments, with their true
    // type/source. The currently-selected cover is almost always one of these;
    // re-injecting it below as a transient "barcode"/"image" entry would give it
    // a different score and rank, so the whole list reordered every time the
    // selection changed. Only inject the scanned/selected cover when it is NOT
    // already a metadata attachment (e.g. a fresh scan not yet in metadata).
    const metadataImageUrls = new Set<string>();
    if (metadata?.imageUrl) metadataImageUrls.add(metadata.imageUrl);
    for (const attachment of metadata?.attachments || []) {
      if (attachment.url) metadataImageUrls.add(attachment.url);
    }

    // The stored cover is cropped to a new "_edited" file, so its URL no longer
    // matches the gallery attachment it was derived from. Index attachments by
    // their crop-normalized URL so the cover still inherits its real provenance
    // (source + region role) instead of looking like an orphan.
    const stripCrop = stripEditSuffixFromUrl;
    const attachmentByNormalizedUrl = new Map<string, MetadataAttachment>();
    for (const attachment of metadata?.attachments || []) {
      if (attachment.url) {
        attachmentByNormalizedUrl.set(stripCrop(attachment.url), attachment);
      }
    }

    // A freshly-scanned cover (prefill, usually a remote URL not yet enriched)
    // is the only thing that should read as "Scan".
    const scannedCover = prefilledValues?.imageUrl;
    if (
      scannedCover &&
      typeof scannedCover === "string" &&
      !metadataImageUrls.has(scannedCover)
    ) {
      addAttachment({
        url: scannedCover,
        type: activeShelfType === "games" ? "image" : "cover",
        source: "barcode",
      });
    }

    // A persisted local cover keeps the provenance of the attachment it was
    // cropped from (so its region badge survives); it falls back to the user's
    // own selection — never "Scan".
    const persistedCover = item?.imageUrl;
    if (
      persistedCover &&
      typeof persistedCover === "string" &&
      persistedCover !== scannedCover &&
      !metadataImageUrls.has(persistedCover)
    ) {
      const matching = attachmentByNormalizedUrl.get(stripCrop(persistedCover));
      addAttachment({
        url: persistedCover,
        type:
          matching?.type || (activeShelfType === "games" ? "image" : "cover"),
        // Provider covers are localized to `/uploads` before metadata lands —
        // do not invent "user"/"Perso" without a real gallery row.
        source: matching?.source || null,
        role: matching?.role,
        title: matching?.title,
        ...attachmentTraitsOf(matching),
      });
    }

    // The current cover is usually a cropped derivative of one gallery image.
    // Once that crop is shown as the cover, its uncropped twin is a redundant
    // duplicate — drop it from the list. (It comes back automatically when the
    // user selects a different cover, since the gallery is rebuilt uncropped.)
    const currentCover = item?.imageUrl;
    const isRedundantTwinOfCover = (url: string) =>
      typeof currentCover === "string" &&
      url !== currentCover &&
      stripCrop(url) === stripCrop(currentCover);

    if (metadata) {
      if (metadata.imageUrl && !isRedundantTwinOfCover(metadata.imageUrl)) {
        const matchingAttachment = metadata.attachments?.find(
          (a) => a.url === metadata.imageUrl,
        );
        addAttachment({
          url: metadata.imageUrl,
          type: "cover",
          source: matchingAttachment?.source || "metadata",
          role: matchingAttachment?.role,
          title: matchingAttachment?.title,
          sourceUrl: matchingAttachment?.sourceUrl,
          artKind: matchingAttachment?.artKind,
          watermarked: matchingAttachment?.watermarked,
          ...attachmentTraitsOf(matchingAttachment),
        });
      }

      for (const attachment of metadata.attachments || []) {
        if (
          attachment.url &&
          ["cover", "artwork", "image"].includes(attachment.type) &&
          !isRedundantTwinOfCover(attachment.url)
        ) {
          addAttachment({
            url: attachment.url,
            type: attachment.type,
            source: attachment.source,
            role: attachment.role,
            title: attachment.title,
            sourceUrl: attachment.sourceUrl,
            artKind: attachment.artKind,
            watermarked: attachment.watermarked,
            ...attachmentTraitsOf(attachment),
          });
        }
      }
    }

    const mediaForCover = {
      imageUrl: item?.imageUrl ?? prefilledValues?.imageUrl ?? null,
      updatedAt: item?.updatedAt,
      coverMode: "auto",
      condition: watchedCondition ?? item?.condition ?? null,
      language: item?.language ?? prefilledValues?.language ?? null,
      metadata,
      shelf: activeShelfForMedia,
    };

    const orderedCovers = mergeCoverAttachmentsForPicker(
      mediaForCover,
      attachments,
      locale,
    );

    // "Par défaut" = same cover as the fiche (local twin preferred over CDN
    // proxy URLs that paint blank Affiche tiles).
    const defaultCoverUrl =
      usesSavedCoverContext && item?.automaticCoverUrl !== undefined
        ? item.automaticCoverUrl
        : getCoverImage(mediaForCover, locale);

    const rows = orderedCovers.map((attachment) => {
      const gallery = getAttachmentGalleryLabels(
        {
          type: attachment.type,
          role: attachment.role,
          title: attachment.title,
          url: attachment.url,
          source: attachment.source,
          providerLabel: attachment.providerLabel,
          sourceNames: attachment.sourceNames,
          gridStyleCoverLabelsSource:
            attachment.gridStyleCoverLabelsSource ??
            attachmentTraitsOf(attachment).gridStyleCoverLabelsSource,
          flatCoverScansSource:
            attachmentTraitsOf(attachment).flatCoverScansSource,
          coverProvenance: attachmentTraitsOf(attachment).coverProvenance,
          platformKey:
            attachment.platformKey ??
            (activeShelfType === "games"
              ? detectShelfGamePlatformKey(activeShelfForMedia?.name)
              : null),
        },
        displayLocale,
      );
      const label =
        attachment.source === "barcode"
          ? t("items.editTabs.scannedImage")
          : gallery.caption;

      return {
        url: attachment.url,
        type: attachment.type,
        label,
        source: attachment.source,
        role: attachment.role,
        galleryProvider: gallery.provider,
        gallerySourceNames: gallery.sourceNames,
        galleryDetail: gallery.detail,
        proofUrl: sanitizePublicCitationUrl(attachment.sourceUrl),
        isAppChoice: false as boolean,
      };
    });

    // Dedicated auto tile (same preview bytes as engine top when dumps exist).
    if (defaultCoverUrl) {
      const proof = sanitizePublicCitationUrl(
        findAttachmentForUrl(orderedCovers, defaultCoverUrl)?.sourceUrl,
      );
      rows.unshift({
        url: defaultCoverUrl,
        type: "cover",
        label: t("items.editTabs.appChoiceCover"),
        source: "app-choice",
        role: "app-choice",
        galleryProvider: null,
        gallerySourceNames: [t("items.editTabs.appChoiceCover")],
        galleryDetail: t("items.editTabs.appChoiceCoverDetail"),
        proofUrl: proof,
        isAppChoice: true,
      });
    }

    return rows;
  }, [
    itemId,
    item,
    prefilledValues?.language,
    fetchedMetadata,
    prefilledValues?.imageUrl,
    activeShelfForMedia,
    activeShelfType,
    watchedCondition,
    usesSavedCoverContext,
    locale,
    t,
  ]);

  const currentImageUrl = useWatch({ control: form.control, name: "imageUrl" });
  const currentCoverMode = useWatch({
    control: form.control,
    name: "coverMode",
  });
  // Checkmark = in-session Affiche pick, else the same cover as the fiche.
  const afficheSelectedCoverUrl = useMemo(() => {
    if (currentImageUrl instanceof File) return null;
    if (userPickedCoverUrl) return userPickedCoverUrl;
    if (usesSavedCoverContext && item?.automaticCoverUrl !== undefined) {
      return currentCoverMode === "auto"
        ? item.automaticCoverUrl
        : item.imageUrl;
    }
    return (
      getCoverImage(
        {
          imageUrl: item?.imageUrl ?? null,
          coverMode: currentCoverMode ?? item?.coverMode ?? null,
          updatedAt: item?.updatedAt,
          condition: watchedCondition ?? item?.condition ?? null,
          language: item?.language ?? prefilledValues?.language ?? null,
          metadata: item?.metadata ?? fetchedMetadata ?? null,
          shelf: activeShelfForMedia,
        },
        locale,
      ) || (typeof currentImageUrl === "string" ? currentImageUrl : null)
    );
  }, [
    activeShelfForMedia,
    currentCoverMode,
    currentImageUrl,
    fetchedMetadata,
    item,
    prefilledValues?.language,
    locale,
    userPickedCoverUrl,
    usesSavedCoverContext,
    watchedCondition,
  ]);
  const automaticCartridgeTopUrl = useMemo(() => {
    if (!showEndTab) return null;
    const attachments = sideMetadata?.attachments ?? [];
    return resolveCartridgeEnd(attachments, {
      faceUrl: resolveDisplayedShellFace(
        attachments,
        afficheSelectedCoverUrl,
        sidePlatformKey,
      ),
      faceFingerprint: cartridgeFaceFingerprint,
      preferredPlatformKey: sidePlatformKey,
      preferredRegion: regionOrderForUiLocale(locale)[0],
    });
  }, [
    afficheSelectedCoverUrl,
    cartridgeFaceFingerprint,
    locale,
    showEndTab,
    sideMetadata,
    sidePlatformKey,
  ]);

  // Keep form.imageUrl aligned with the fiche when the user has not picked
  // a cover in this session (clears enrichment-dirtied SensCritique pins).
  useEffect(() => {
    if (!isOpen || userPickedCoverUrl) return;
    if (currentImageUrl instanceof File) return;
    if (
      typeof afficheSelectedCoverUrl !== "string" ||
      !afficheSelectedCoverUrl
    ) {
      return;
    }
    if (
      typeof currentImageUrl === "string" &&
      urlsReferToSameLocalizedImage(currentImageUrl, afficheSelectedCoverUrl)
    ) {
      return;
    }
    form.setValue("imageUrl", afficheSelectedCoverUrl, { shouldDirty: false });
  }, [
    afficheSelectedCoverUrl,
    currentImageUrl,
    form,
    isOpen,
    userPickedCoverUrl,
  ]);
  // Preview URL for a freshly picked file. Derived from the File rather than
  // pushed through setState from an effect, so choosing an image costs one
  // render instead of two; the effect owns the revoke, and each URL it sees
  // gets its own cleanup when the File changes.
  const pendingUploadPreviewUrl = useMemo(
    () =>
      currentImageUrl instanceof File
        ? URL.createObjectURL(currentImageUrl)
        : null,
    [currentImageUrl],
  );

  useEffect(() => {
    if (!pendingUploadPreviewUrl) return;
    return () => URL.revokeObjectURL(pendingUploadPreviewUrl);
  }, [pendingUploadPreviewUrl]);

  const finalImages = useMemo(() => {
    const printKey = item?.printKey ?? null;
    const rawMetadata = printKey
      ? metadataForPrintKeyImagePicker(
          item?.metadata,
          fetchedMetadata,
          printKey,
        )
      : itemId && item?.metadata
        ? item.metadata
        : (item?.metadata ?? fetchedMetadata);
    const metadata = filterMetadataForShelfPlatform(
      rawMetadata,
      activeShelfForMedia,
    );
    const displayLocale: AttachmentDisplayLocale =
      locale === "en" ? "en" : "fr";
    const list = [...availableImages];

    /**
     * A crop and the file it came from are the same gallery row, so twin-matching
     * treats one as "already there" and the row keeps whichever URL it happened
     * to hold. That row must show the *selected* framing, in both directions:
     * cropping showed no change at all, and reverting kept showing the crop
     * because saving repoints the stored attachment at the cropped file.
     * The row keeps its own provenance — only the URL follows the selection.
     */
    if (
      typeof currentImageUrl === "string" &&
      currentImageUrl.startsWith("/uploads/")
    ) {
      const rowIndex = list.findIndex((img) =>
        urlsReferToSameLocalizedImage(img.url, currentImageUrl),
      );
      if (rowIndex >= 0 && list[rowIndex]!.url !== currentImageUrl) {
        list[rowIndex] = { ...list[rowIndex]!, url: currentImageUrl };
      }
    }

    if (pendingUploadPreviewUrl) {
      list.unshift({
        url: pendingUploadPreviewUrl,
        type: "image",
        label: t("items.editTabs.chooseImage"),
        source: "user",
        role: null,
        galleryProvider: "Perso",
        gallerySourceNames: ["Perso"],
        galleryDetail: null,
        proofUrl: null,
        isAppChoice: false,
      });
      return list;
    }

    if (
      currentImageUrl &&
      typeof currentImageUrl === "string" &&
      !availableImages.some((img) =>
        urlsReferToSameLocalizedImage(img.url, currentImageUrl),
      )
    ) {
      const provenance = findAttachmentForUrl(
        metadata?.attachments || [],
        currentImageUrl,
      );
      const gallery = provenance
        ? getAttachmentGalleryLabels(
            {
              type: provenance.type,
              role: provenance.role,
              title: provenance.title,
              url: provenance.url ?? currentImageUrl,
              source: provenance.source,
              providerLabel: attachmentTraitsOf(provenance).providerLabel,
              gridStyleCoverLabelsSource:
                attachmentTraitsOf(provenance).gridStyleCoverLabelsSource,
              flatCoverScansSource:
                attachmentTraitsOf(provenance).flatCoverScansSource,
              coverProvenance: attachmentTraitsOf(provenance).coverProvenance,
              platformKey: (provenance as { platformKey?: string | null })
                .platformKey,
            },
            displayLocale,
          )
        : getAttachmentGalleryLabels(
            {
              type: "cover",
              url: currentImageUrl,
            },
            displayLocale,
          );

      list.unshift({
        url: currentImageUrl,
        type: provenance?.type ?? "image",
        label: gallery?.caption ?? t("items.editTabs.chooseImage"),
        source: provenance?.source ?? null,
        role: provenance?.role ?? null,
        galleryProvider: gallery?.provider ?? null,
        gallerySourceNames: gallery?.sourceNames ?? [],
        galleryDetail: gallery?.detail ?? null,
        proofUrl: null,
        isAppChoice: false,
      });
    }

    return list;
  }, [
    availableImages,
    currentImageUrl,
    pendingUploadPreviewUrl,
    itemId,
    item,
    fetchedMetadata,
    activeShelfForMedia,
    locale,
    t,
  ]);

  /**
   * Nature de chaque image de la fiche, lue avec tous ses champs (titre,
   * plateforme) : les tuiles n'en portent qu'une partie.
   */
  const imageRoleFits = useCallback(
    (
      img: { url: string; type?: string; isAppChoice?: boolean },
      role: ImageRole,
      selectedUrl: unknown,
    ): boolean => {
      if (img.isAppChoice || img.type === "custom") return true;
      if (
        typeof selectedUrl === "string" &&
        urlsReferToSameLocalizedImage(selectedUrl, img.url)
      ) {
        return true;
      }
      const metadata = filterMetadataForShelfPlatform(
        item?.metadata ?? fetchedMetadata,
        activeShelfForMedia,
      );
      const attachment = findAttachmentForUrl(
        metadata?.attachments ?? [],
        img.url,
      );
      // Image sans provenance (envoi, URL saisie) : c'est un choix, on la garde.
      if (!attachment) return true;
      const kind = resolveAttachmentDisplayKind({
        type: attachment.type,
        role: attachment.role,
        title: attachment.title,
        url: attachment.url,
        source: attachment.source,
        platformKey: (attachment as { platformKey?: string | null })
          .platformKey,
      });
      return kindFitsImageRole(kind, role);
    },
    [item?.metadata, fetchedMetadata, activeShelfForMedia],
  );

  const visiblePosterImages = useMemo(
    () =>
      showAllImages.face
        ? finalImages
        : finalImages.filter((img) =>
            imageRoleFits(img, "face", currentImageUrl),
          ),
    [finalImages, showAllImages.face, imageRoleFits, currentImageUrl],
  );
  const hiddenPosterCount = finalImages.length - visiblePosterImages.length;

  const visibleBackgrounds = useMemo(
    () =>
      showAllImages.background
        ? finalBackgrounds
        : finalBackgrounds.filter((img) =>
            imageRoleFits(img, "background", currentBackgroundUrl),
          ),
    [
      finalBackgrounds,
      showAllImages.background,
      imageRoleFits,
      currentBackgroundUrl,
    ],
  );
  const hiddenBackgroundCount =
    finalBackgrounds.length - visibleBackgrounds.length;
  const totalBgPages = useMemo(
    () => Math.ceil(visibleBackgrounds.length / 12) || 1,
    [visibleBackgrounds.length],
  );
  const currentBgPage = useMemo(
    () => Math.min(bgPage, totalBgPages),
    [bgPage, totalBgPages],
  );

  const totalPosterPages = useMemo(
    () => Math.ceil(visiblePosterImages.length / 12) || 1,
    [visiblePosterImages.length],
  );
  const currentPosterPage = useMemo(
    () => Math.min(posterPage, totalPosterPages),
    [posterPage, totalPosterPages],
  );

  return {
    availableImages,
    currentImageUrl,
    currentCoverMode,
    afficheSelectedCoverUrl,
    automaticCartridgeTopUrl,
    pendingUploadPreviewUrl,
    finalImages,
    imageRoleFits,
    visiblePosterImages,
    hiddenPosterCount,
    visibleBackgrounds,
    hiddenBackgroundCount,
    totalBgPages,
    currentBgPage,
    totalPosterPages,
    currentPosterPage,
  };
}
