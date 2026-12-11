"use client";

import { useWatch } from "react-hook-form";
import { useCallback, useMemo } from "react";

import { detectShelfGamePlatformKey } from "@/core/enrich/platform";

import {
  preferLocalDisplayCoverUrl,
  filterMetadataForShelfPlatform,
  backgroundPickerAttachmentsForItem,
} from "@/core/collect/media";
import {
  isEditDerivativeUrl,
  urlsReferToSameLocalizedImage,
} from "@/core/enrich/media/coverUrl";
import {
  getAttachmentGalleryLabels,
  resolveAttachmentDisplayKind,
  type AttachmentDisplayLocale,
} from "@/core/enrich/media/attachmentDisplayLabels";
import { type BoxFaceCandidate } from "@/components/modals/BoxFacePickerTab";
import { getHeroImageLight } from "@/core/collect/mediaDisplay";
import { resolveBoxFaces } from "@/core/enrich/media/resolveBoxFaces";
import {
  editableFaceTabs,
  editingSupport,
} from "@/core/render/objectPresentation/editableFaces";
import { supportHasModel } from "@/core/render/objectPresentation/supports";
import { cartridgeModelSpec } from "@/core/render/cartridgeModels";

import { BOX_FACE_GALLERY_TYPES, attachmentTraitsOf } from "./itemModalShared";
import type { ItemModalBase } from "./itemModalTypes";
import type { useItemModalSetup } from "./useItemModalSetup";
import type { useItemModalSession } from "./useItemModalSession";

type Ctx = ItemModalBase &
  ReturnType<typeof useItemModalSetup> &
  ReturnType<typeof useItemModalSession>;

/** Fonds et faces de l'édition (dos, tranches, dessus) : candidats, choix automatiques, onglets proposés. */
export function useItemModalFaces(ctx: Ctx) {
  const {
    activeShelfForMedia,
    activeShelfType,
    activeTab,
    cropVersion,
    currentShelfId,
    fetchedMetadata,
    form,
    item,
    locale,
    setActiveTab,
    t,
    variantOptions,
    watchedCondition,
  } = ctx;
  const availableBackgrounds = useMemo(() => {
    const metadata = filterMetadataForShelfPlatform(
      item?.metadata || fetchedMetadata,
      activeShelfForMedia,
    );
    if (!metadata) return [];

    const urls = new Set<string>();
    const list: {
      /**
       * The URL the form stores. Never carries a query: what the thumbnail
       * loads is {@link displayUrlFor} of this, applied at render time, and a
       * cache-busting `?v=` reaching `url` would be persisted by a save.
       */
      url: string;
      type: string;
      label: string;
      source?: string | null;
      role?: string | null;
      galleryProvider?: string | null;
      gallerySourceNames?: string[];
      galleryDetail?: string | null;
      proofUrl?: string | null;
      /** Tuile « Meilleure source » (fond automatique). */
      isAppChoice?: boolean;
    }[] = [];

    const displayLocale: AttachmentDisplayLocale =
      locale === "en" ? "en" : "fr";

    backgroundPickerAttachmentsForItem(
      metadata,
      activeShelfForMedia,
      locale,
    ).forEach((a) => {
      if (!a.url || urls.has(a.url)) return;
      urls.add(a.url);
      const gallery = getAttachmentGalleryLabels(
        {
          type: a.type,
          role: a.role,
          title: a.title,
          url: a.url,
          source: a.source,
          providerLabel: a.providerLabel,
          sourceNames: a.sourceNames,
          gridStyleCoverLabelsSource: a.gridStyleCoverLabelsSource,
          flatCoverScansSource: attachmentTraitsOf(a).flatCoverScansSource,
          coverProvenance: attachmentTraitsOf(a).coverProvenance,
          platformKey: (a as { platformKey?: string | null }).platformKey,
        },
        displayLocale,
      );
      list.push({
        url: a.url,
        type: a.type,
        label: gallery.caption,
        source: a.source,
        role: a.role,
        galleryProvider: gallery.provider,
        gallerySourceNames: gallery.sourceNames,
        galleryDetail: gallery.detail,
      });
    });

    return list;
  }, [item?.metadata, fetchedMetadata, locale, activeShelfForMedia]);

  const currentBackgroundUrl = useWatch({
    control: form.control,
    name: "backgroundImageUrl",
  });
  const currentBackImage = useWatch({
    control: form.control,
    name: "backImageUrl",
  });
  const currentSpineImage = useWatch({
    control: form.control,
    name: "spineImageUrl",
  });

  const currentTopImage = useWatch({
    control: form.control,
    name: "topImageUrl",
  });
  const currentEndImage = useWatch({
    control: form.control,
    name: "endImageUrl",
  });
  const sideImageValues = {
    back: currentBackImage,
    spine: currentSpineImage,
    top: currentTopImage,
    end: currentEndImage,
  };
  const sideMetadata = useMemo(
    () =>
      item && currentShelfId === item.shelfId
        ? item.metadata
        : filterMetadataForShelfPlatform(
            item?.metadata ?? fetchedMetadata,
            activeShelfForMedia,
          ),
    [item, currentShelfId, fetchedMetadata, activeShelfForMedia],
  );
  const sidePlatformKey =
    (currentShelfId === item?.shelfId ? sideMetadata?.platformKey : null) ??
    detectShelfGamePlatformKey(activeShelfForMedia?.name) ??
    sideMetadata?.platformKey;

  /**
   * Dos et tranches connus de la fiche, pour les onglets du boîtier. Une carte
   * est plate : elle n'a ni dos de boîte ni tranche, les onglets restent cachés.
   */
  const boxFaceCandidates = useMemo(() => {
    const empty = { back: [], spine: [], top: [], end: [], all: [] } as {
      back: BoxFaceCandidate[];
      spine: BoxFaceCandidate[];
      /** Aucune source ne range de tranche haute : l'utilisateur la dépose. */
      top: BoxFaceCandidate[];
      end: BoxFaceCandidate[];
      /** Toutes les images de la fiche, pour « Tout afficher ». */
      all: BoxFaceCandidate[];
    };
    if (item?.kind === "card") return empty;
    const displayLocale: AttachmentDisplayLocale =
      locale === "en" ? "en" : "fr";
    const seen = new Set<string>();
    for (const a of sideMetadata?.attachments ?? []) {
      if (!a.url || seen.has(a.url)) continue;
      const input = {
        type: a.type,
        role: a.role,
        title: a.title,
        url: a.url,
        source: a.source,
        platformKey: (a as { platformKey?: string | null }).platformKey,
      };
      if (!BOX_FACE_GALLERY_TYPES.has(a.type)) continue;
      const kind = resolveAttachmentDisplayKind(input);
      seen.add(a.url);
      const gallery = getAttachmentGalleryLabels(
        {
          ...input,
          providerLabel: attachmentTraitsOf(a).providerLabel,
          flatCoverScansSource: attachmentTraitsOf(a).flatCoverScansSource,
          coverProvenance: attachmentTraitsOf(a).coverProvenance,
        },
        displayLocale,
      );
      const candidate: BoxFaceCandidate = {
        url: a.url,
        label: gallery.caption,
        sourceNames: gallery.sourceNames,
        detail: gallery.detail,
        proofUrl: (a as { sourceUrl?: string | null }).sourceUrl ?? null,
      };
      empty.all.push(candidate);
      if (kind === "back" || kind === "spine") empty[kind].push(candidate);
      if (kind === "cartEnd") empty.end.push(candidate);
    }
    return empty;
  }, [item?.kind, sideMetadata, locale]);

  /** Ce que le boîtier prendrait sans choix de l'utilisateur (« Meilleure source »). */
  const boxFaceAutoUrls = useMemo(() => {
    if (item?.kind === "card") return { back: null, spine: null };
    const faces = resolveBoxFaces(sideMetadata?.attachments ?? [], {
      preferredPlatformKey: sidePlatformKey,
    });
    return { back: faces.back ?? null, spine: faces.spine ?? null };
  }, [item?.kind, sideMetadata, sidePlatformKey]);
  /**
   * Onglets Dos / Tranche / Dessus : les faces éditables du support que
   * l'objet présente (registre des supports, ADR-048) — toujours là pour une
   * boîte ou un livre, même vides : c'est là que l'utilisateur dépose la
   * tranche ou le dos qu'aucune source ne fournit.
   */
  const faceTabs = editableFaceTabs({
    shelfType: activeShelfType,
    condition: watchedCondition,
    platformKey: sidePlatformKey,
    isCard: item?.kind === "card",
    known: {
      back: boxFaceCandidates.back.length > 0 || Boolean(currentBackImage),
      spine: boxFaceCandidates.spine.length > 0 || Boolean(currentSpineImage),
    },
    cartridgeHasEndLabel: Boolean(
      cartridgeModelSpec(sidePlatformKey)?.endLabel,
    ),
  });
  const showBackTab = faceTabs.includes("back");
  const showSpineTab = faceTabs.includes("spine");
  /**
   * Édition brillante : offerte pour un objet dessiné en modèle (boîtier,
   * livre, cartouche, disque) dont la source ne donne pas déjà ses finitions.
   */
  const offersShinyEdition =
    item?.kind !== "card" &&
    variantOptions.length <= 1 &&
    supportHasModel(
      editingSupport({
        shelfType: activeShelfType,
        condition: watchedCondition,
        platformKey: sidePlatformKey,
        known: {
          back: boxFaceCandidates.back.length > 0 || Boolean(currentBackImage),
          spine:
            boxFaceCandidates.spine.length > 0 || Boolean(currentSpineImage),
        },
      }),
    );
  const showTopTab = faceTabs.includes("top");
  const showEndTab = faceTabs.includes("end");
  // Revenir à la face si un changement de support masque l’onglet actif.
  if (
    (activeTab === "back" && !showBackTab) ||
    (activeTab === "spine" && !showSpineTab) ||
    (activeTab === "top" && !showTopTab) ||
    (activeTab === "end" && !showEndTab)
  ) {
    setActiveTab("poster");
  }

  /**
   * Re-cropping rewrites the same filename, so the URL alone tells the browser
   * nothing changed and the thumbnail stays stale until a reload. Display only —
   * the form keeps the clean URL, and every comparison goes through
   * `urlsReferToSameLocalizedImage`, which drops the query.
   *
   * Applied to **every** tile, at the point it is rendered. Stamping it only on
   * the row whose URL had just changed meant a crop refreshed the thumbnail
   * exactly once: as soon as one was saved, the stored attachment *was* the
   * `_edited` file, so every later re-crop left the row's URL untouched and the
   * gallery kept showing the first framing.
   */
  const displayUrlFor = useCallback(
    (url: string): string => {
      const mediaForPreview = {
        imageUrl: item?.imageUrl ?? null,
        metadata: item?.metadata ?? fetchedMetadata ?? null,
        shelf: activeShelfForMedia,
      };
      const preview = preferLocalDisplayCoverUrl(url, mediaForPreview);
      return cropVersion && isEditDerivativeUrl(preview)
        ? `${preview}?v=${cropVersion}`
        : preview;
    },
    [
      activeShelfForMedia,
      cropVersion,
      fetchedMetadata,
      item?.imageUrl,
      item?.metadata,
    ],
  );

  /** Le fond que la fiche affiche sans choix de l'utilisateur (image héro). */
  // Même calcul que la fiche (`item.backgroundImageUrl || getHeroImageLight(item)`).
  const itemMetadataForHero = item?.metadata ?? null;
  const itemImageForHero = item?.imageUrl ?? null;
  const autoBackgroundUrl = useMemo(
    () =>
      itemMetadataForHero || itemImageForHero
        ? getHeroImageLight({
            metadata: itemMetadataForHero,
            imageUrl: itemImageForHero,
          })
        : null,
    [itemMetadataForHero, itemImageForHero],
  );

  const finalBackgrounds = useMemo(() => {
    const list: (typeof availableBackgrounds)[number][] = [
      ...availableBackgrounds,
    ];

    if (currentBackgroundUrl && typeof currentBackgroundUrl === "string") {
      /**
       * A crop and the file it came from are one gallery row, not two. Matching
       * on the exact URL made cropping a background add a second, unlabelled
       * tile beside the original instead of re-framing it in place — the same
       * twin-matching the poster tab already does.
       */
      const rowIndex = list.findIndex((img) =>
        urlsReferToSameLocalizedImage(img.url, currentBackgroundUrl),
      );
      if (rowIndex >= 0) {
        if (list[rowIndex]!.url !== currentBackgroundUrl) {
          list[rowIndex] = { ...list[rowIndex]!, url: currentBackgroundUrl };
        }
      } else {
        list.unshift({
          url: currentBackgroundUrl,
          type: "custom",
          label: t("items.editTabs.chooseImage"),
        });
      }
    }

    // « Meilleure source » en tête, comme Face / Dos / Tranche : le choix
    // automatique (valeur vide) a sa tuile, sélectionnée par défaut.
    if (autoBackgroundUrl) {
      list.unshift({
        url: autoBackgroundUrl,
        type: "app-choice",
        label: t("items.editTabs.appChoiceCover"),
        galleryProvider: t("items.editTabs.appChoiceCover"),
        gallerySourceNames: [t("items.editTabs.appChoiceCover")],
        galleryDetail: t("items.editTabs.appChoiceCoverDetail"),
        isAppChoice: true,
      });
    }

    return list;
  }, [availableBackgrounds, autoBackgroundUrl, currentBackgroundUrl, t]);

  return {
    availableBackgrounds,
    currentBackgroundUrl,
    currentBackImage,
    currentSpineImage,
    currentTopImage,
    currentEndImage,
    sideImageValues,
    sideMetadata,
    sidePlatformKey,
    boxFaceCandidates,
    boxFaceAutoUrls,
    faceTabs,
    showBackTab,
    showSpineTab,
    offersShinyEdition,
    showTopTab,
    showEndTab,
    displayUrlFor,
    itemMetadataForHero,
    itemImageForHero,
    autoBackgroundUrl,
    finalBackgrounds,
  };
}
