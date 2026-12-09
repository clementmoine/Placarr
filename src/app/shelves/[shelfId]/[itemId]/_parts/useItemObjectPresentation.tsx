"use client";

import { useCallback, useMemo, useState } from "react";
import { getShelf } from "@/lib/api/shelves";
import { getItem } from "@/lib/api/items";
import { readImageDHash } from "@/lib/client/imagePixels";
import type { CartridgeFaceFingerprint } from "@/core/enrich/media/resolveBoxFaces";
import {
  describeObject,
  presentedSupport,
} from "@/core/render/objectPresentation/describeObject";
import { regionOrderForUiLocale } from "@/core/locale/preference";
import {
  resolveDefaultCardBack,
  resolveSharedCardBackSkeleton,
} from "@/core/render/foil";
import { useMirroredCropMask } from "@/lib/client/hooks/useMirroredCropMask";
import { resolveStoredVariant } from "@/core/enrich/variants";
import { useImageEdgeColors } from "@/lib/client/hooks/useImageEdgeColors";
import {
  usePrintVariant,
  variantRendering,
} from "@/lib/client/hooks/usePrintVariant";
import type { Dispatch, SetStateAction } from "react";

type ItemDetail = Awaited<ReturnType<typeof getItem>>;
type ShelfDetail = Awaited<ReturnType<typeof getShelf>>;

/**
 * Présentation de l'objet sur la fiche : quel support dessiner (cartouche,
 * disque, boîtier, livre en 3D, dos de carte), avec quelles faces, quels
 * masques foil et quelle couleur de bord. Même ordre de hooks qu'avant
 * l'extraction : la page l'appelle à la même place.
 */
export function useItemObjectPresentation({
  item,
  shelf,
  locale,
  coverImage,
  printVariant,
  variantView,
  caseViewerOpen,
  setCaseViewerOpen,
  setCoverImageFit,
}: {
  item: ItemDetail | undefined;
  shelf: ShelfDetail | undefined;
  locale: string;
  coverImage: string | null;
  printVariant: ReturnType<typeof usePrintVariant>;
  variantView: ReturnType<typeof variantRendering>;
  caseViewerOpen: boolean;
  setCaseViewerOpen: Dispatch<SetStateAction<boolean>>;
  setCoverImageFit: Dispatch<SetStateAction<"cover" | "contain">>;
}) {
  const [disc3dFailed, setDisc3dFailed] = useState(false);
  const [box3dFailed, setBox3dFailed] = useState(false);
  const [book3dFailed, setBook3dFailed] = useState(false);
  const preferredCoverRegion = regionOrderForUiLocale(locale)[0] ?? null;
  // Empreinte de la face lue sur l'image affichée : apparie la tranche quand
  // l'attachement de la face n'a pas été mesuré au stockage.
  const [cartridgeFaceFingerprint, setCartridgeFaceFingerprint] =
    useState<CartridgeFaceFingerprint | null>(null);
  const foilMasked = Boolean(variantView.foilMaskUrl);
  /** Support et faces : la description de l'objet (ADR-048), seule source. */
  const description = useMemo(
    () =>
      describeObject({
        item,
        shelf,
        coverImage,
        preferredRegion: preferredCoverRegion,
        foilMasked,
        cartridgeFaceFingerprint,
      }),
    [
      item,
      shelf,
      coverImage,
      preferredCoverRegion,
      foilMasked,
      cartridgeFaceFingerprint,
    ],
  );
  const { faces, platformKey: itemPlatformKey, isLooseGame } = description;
  const support = presentedSupport(description, {
    box: box3dFailed,
    book: book3dFailed,
  });
  const showCartridge3d = support === "cartridge";
  const showDisc3d = support === "disc";
  const showBook3d = support === "book";
  const showCaseBox = support === "case";
  const cartridgeFaceUrl = showCartridge3d ? faces.front.url : null;
  const cartridgeEndUrl = showCartridge3d ? (faces.end?.url ?? null) : null;
  const cartridgeEndIsLabel = description.cartridge.endIsLabel;
  const cartridgeFit = description.cartridge.fit;
  const cartridgePlatformKey = description.cartridge.platformKey;
  const discFaceUrl = description.support === "disc" ? faces.front.url : null;
  const opticalKind = description.opticalKind;
  /** Faces du boîtier ou du livre, gardées quand leur rendu échoue (clé de reprise). */
  const caseFaces =
    (description.support === "case" || description.support === "book") &&
    faces.front.url &&
    faces.back?.url
      ? {
          front: faces.front.url,
          back: faces.back.url,
          spine: faces.spine?.url ?? null,
        }
      : null;
  const onCartridgeFaceLoad = useCallback(
    (image: HTMLImageElement) => {
      if (!cartridgeFaceUrl) return;
      const hash = readImageDHash(image);
      if (hash) setCartridgeFaceFingerprint({ url: cartridgeFaceUrl, hash });
    },
    [cartridgeFaceUrl],
  );

  const [prevBoxFaceKey, setPrevBoxFaceKey] = useState<string | null>(null);
  const boxFaceKey = caseFaces
    ? `${caseFaces.front}|${caseFaces.back}|${caseFaces.spine ?? ""}`
    : null;
  if (prevBoxFaceKey !== boxFaceKey) {
    setPrevBoxFaceKey(boxFaceKey);
    if (box3dFailed) setBox3dFailed(false);
    if (caseViewerOpen) setCaseViewerOpen(false);
  }

  const [prevDiscFaceUrl, setPrevDiscFaceUrl] = useState<string | null>(null);
  if (prevDiscFaceUrl !== discFaceUrl) {
    setPrevDiscFaceUrl(discFaceUrl);
    if (disc3dFailed) setDisc3dFailed(false);
  }

  const cardBack = resolveDefaultCardBack({
    printCardBackUrl: printVariant?.cardBackUrl,
    printKey: item?.printKey,
    setCode: printVariant?.setCode,
    effectPackId: variantView.effectPackId ?? printVariant?.effectPack ?? null,
  });
  const cardBackUrl = cardBack?.url ?? null;
  const cardBackSkeletonUrl = resolveSharedCardBackSkeleton({
    printCardBackUrl: printVariant?.cardBackUrl,
    printKey: item?.printKey,
    setCode: printVariant?.setCode,
    effectPackId: variantView.effectPackId ?? printVariant?.effectPack ?? null,
  });
  /**
   * Masks follow the artwork's own framing. Cropping the card left them cut for
   * the full print, so `object-contain` letterboxed the two differently and the
   * shimmer sat off the foil areas.
   */
  const heroArtworkUrl = variantView.imageUrl ?? coverImage;
  const foilMaskUrl = useMirroredCropMask(
    heroArtworkUrl,
    variantView.foilMaskUrl,
  );
  const varnishMaskUrl = useMirroredCropMask(
    heroArtworkUrl,
    variantView.varnishMaskUrl,
  );
  const secondVarnishMaskUrl = useMirroredCropMask(
    heroArtworkUrl,
    variantView.secondVarnishMaskUrl,
  );
  /**
   * Shown on the fiche only once the provider still offers it. A variant the
   * catalogue has dropped is not a fact worth stating.
   */
  const resolvedVariant = resolveStoredVariant(
    item?.variant,
    printVariant?.finishes,
  );

  /**
   * Colours of the two cover edges that border the empty space. A contained
   * cover leaves bands on one axis; filled with the artwork's own edge colours
   * they read as the image continuing, rather than as a plate it sits on.
   */
  const {
    colors: coverEdgeColors,
    measure: measureCoverEdges,
    reset: resetCoverEdgeColors,
  } = useImageEdgeColors();
  /*
    Le dos de carte n'attend derrière que sur un cadre sans autre fond : la
    bordure peinte aux couleurs de la cover l'emporte, et boîte / disque /
    pochette ont leur propre rendu.
  */
  const cardBackBehind =
    !(coverEdgeColors && !variantView.foilMaskUrl) &&
    !showCaseBox &&
    !showBook3d &&
    !showDisc3d &&
    !isLooseGame;

  // Réinitialisation quand la cover change — ajustée pendant le render.
  const [prevCoverImage, setPrevCoverImage] = useState(coverImage);
  if (prevCoverImage !== coverImage) {
    setPrevCoverImage(coverImage);
    setCoverImageFit("contain");
    if (book3dFailed) setBook3dFailed(false);
    resetCoverEdgeColors();
  }

  return {
    cardBackBehind,
    cardBackSkeletonUrl,
    cardBackUrl,
    cartridgeEndIsLabel,
    cartridgeEndUrl,
    cartridgeFaceFingerprint,
    cartridgeFaceUrl,
    cartridgeFit,
    cartridgePlatformKey,
    caseFaces,
    coverEdgeColors,
    disc3dFailed,
    discFaceUrl,
    foilMaskUrl,
    heroArtworkUrl,
    isLooseGame,
    itemPlatformKey,
    measureCoverEdges,
    onCartridgeFaceLoad,
    opticalKind,
    resolvedVariant,
    secondVarnishMaskUrl,
    setBook3dFailed,
    setBox3dFailed,
    setDisc3dFailed,
    showBook3d,
    showCartridge3d,
    showCaseBox,
    showDisc3d,
    varnishMaskUrl,
  };
}
