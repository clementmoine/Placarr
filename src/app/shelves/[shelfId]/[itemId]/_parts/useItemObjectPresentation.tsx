"use client";

import { useCallback, useMemo, useState } from "react";
import { getShelf } from "@/lib/api/shelves";
import { getItem, storeItemFaceFingerprint } from "@/lib/api/items";
import { readImageDHash } from "@/lib/client/imagePixels";
import type { CartridgeFaceFingerprint } from "@/core/enrich/media/resolveBoxFaces";
import {
  itemFaceFingerprint,
  withItemFaceFingerprint,
} from "@/core/collect/itemFaces";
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
  canPersistFaces,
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
  /** L'utilisateur peut modifier l'objet : l'empreinte lue est enregistrée (E7). */
  canPersistFaces: boolean;
}) {
  const [disc3dFailed, setDisc3dFailed] = useState(false);
  const [box3dFailed, setBox3dFailed] = useState(false);
  const [book3dFailed, setBook3dFailed] = useState(false);
  const preferredCoverRegion = regionOrderForUiLocale(locale)[0] ?? null;
  // Empreinte de la face lue sur l'image affichée : apparie la tranche quand
  // l'attachement de la face n'a pas été mesuré au stockage. Enregistrée sur
  // l'objet (`Item.faces`, E7) ; la valeur lue sert en attendant.
  const [readFaceFingerprint, setReadFaceFingerprint] =
    useState<CartridgeFaceFingerprint | null>(null);
  const presentedItem = useMemo(
    () =>
      item && readFaceFingerprint
        ? {
            ...item,
            faces: withItemFaceFingerprint(
              item.faces,
              "front",
              readFaceFingerprint,
            ),
          }
        : item,
    [item, readFaceFingerprint],
  );
  const foilMasked = Boolean(variantView.foilMaskUrl);
  /** Support et faces : la description de l'objet (ADR-048), seule source. */
  const description = useMemo(
    () =>
      describeObject({
        item: presentedItem,
        shelf,
        coverImage,
        variantImageUrl: variantView.imageUrl,
        preferredRegion: preferredCoverRegion,
        foilMasked,
        finish: variantView.finish ?? item?.variant ?? null,
        sealedBag: Boolean(printVariant?.sealedBag),
      }),
    [
      variantView.finish,
      item?.variant,
      printVariant?.sealedBag,
      presentedItem,
      shelf,
      coverImage,
      variantView.imageUrl,
      preferredCoverRegion,
      foilMasked,
    ],
  );
  const { faces, isLooseGame } = description;
  const failedRenders = useMemo(
    () => ({ disc: disc3dFailed, box: box3dFailed, book: book3dFailed }),
    [disc3dFailed, box3dFailed, book3dFailed],
  );
  const onRenderFailed = useCallback((render: keyof typeof failedRenders) => {
    if (render === "disc") setDisc3dFailed(true);
    else if (render === "box") setBox3dFailed(true);
    else setBook3dFailed(true);
  }, []);
  /** Support réellement dessiné sur la fiche (rendus en erreur retirés). */
  const support = presentedSupport(description, failedRenders);
  const cartridgeFaceUrl =
    description.support === "cartridge" ? faces.front.url : null;
  const discFaceUrl = description.support === "disc" ? faces.front.url : null;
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
  /** Empreinte de la face affichée : enregistrée, sinon lue sur l'image. */
  const cartridgeFaceFingerprint = itemFaceFingerprint(
    presentedItem?.faces,
    "front",
    cartridgeFaceUrl,
  );
  const itemId = item?.id ?? null;
  const storedFaces = item?.faces;
  const onCartridgeFaceLoad = useCallback(
    (image: HTMLImageElement) => {
      if (!cartridgeFaceUrl) return;
      const stored = itemFaceFingerprint(
        storedFaces,
        "front",
        cartridgeFaceUrl,
      );
      if (stored) return;
      const hash = readImageDHash(image);
      if (!hash) return;
      const fingerprint = { url: cartridgeFaceUrl, hash };
      setReadFaceFingerprint(fingerprint);
      if (canPersistFaces && itemId) {
        void storeItemFaceFingerprint(itemId, fingerprint).catch(() => {
          // L'empreinte lue reste en mémoire : la tranche s'apparie quand même.
        });
      }
    },
    [canPersistFaces, cartridgeFaceUrl, itemId, storedFaces],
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
    support !== "case" &&
    support !== "book" &&
    support !== "disc" &&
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
    cartridgeFaceFingerprint,
    coverEdgeColors,
    description,
    failedRenders,
    foilMaskUrl,
    heroArtworkUrl,
    isLooseGame,
    measureCoverEdges,
    onCartridgeFaceLoad,
    onRenderFailed,
    resolvedVariant,
    secondVarnishMaskUrl,
    support,
    varnishMaskUrl,
  };
}
