"use client";

import { parseMetadataFactsJson } from "@/core/enrich/factsJson";
import { useCallback, useMemo, useState } from "react";
import { getShelf } from "@/lib/api/shelves";
import { getItem } from "@/lib/api/items";
import { contentObjectForm } from "@/core/schemas/content-types";
import { readImageDHash } from "@/lib/client/imagePixels";
import {
  resolveBoxFaces,
  resolveCartridgeEnd,
  cartridgeEndOverrideIsLabel,
  resolveDiscFace,
  resolveSpinelessCaseFaces,
  type CartridgeFaceFingerprint,
} from "@/core/enrich/media/resolveBoxFaces";
import {
  resolveOpticalDiscKind,
  isLooseDiscShelfPresentation,
} from "@/core/enrich/media/opticalDisc";
import { regionOrderForUiLocale } from "@/core/locale/preference";
import {
  detectVideoGamePlatformKey,
  platformDiscInShell,
  platformRetailMedia,
} from "@/core/identify/platforms/platformList";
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
import { type DetailFact } from "@/core/enrich/facts/playerFacts";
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
  const preferredCoverRegion = regionOrderForUiLocale(locale)[0] ?? null;
  const itemPlatformKey = useMemo(
    () =>
      item?.metadata?.platformKey ??
      detectVideoGamePlatformKey(shelf?.name ?? "") ??
      null,
    [item?.metadata?.platformKey, shelf?.name],
  );
  const isLooseGame = item?.condition === "loose" && shelf?.type === "games";
  const gameMedium = platformRetailMedia(itemPlatformKey);
  const discInShell = platformDiscInShell(itemPlatformKey);
  const discFaceUrl = useMemo(() => {
    if (!item || variantView.foilMaskUrl || item.condition !== "loose")
      return null;
    if (isLooseGame) return item.coverIsDisc ? coverImage : null;
    return resolveDiscFace(item.metadata?.attachments ?? [], {
      preferredRegion: preferredCoverRegion,
      preferredPlatformKey: itemPlatformKey,
      preferredUrl: coverImage,
    });
  }, [
    item,
    isLooseGame,
    coverImage,
    preferredCoverRegion,
    itemPlatformKey,
    variantView.foilMaskUrl,
  ]);
  const cartridgeFaceUrl =
    isLooseGame && item?.coverFaceFit ? coverImage : null;
  // Empreinte de la face lue sur l'image affichée : apparie la tranche quand
  // l'attachement de la face n'a pas été mesuré au stockage.
  const [cartridgeFaceFingerprint, setCartridgeFaceFingerprint] =
    useState<CartridgeFaceFingerprint | null>(null);
  const onCartridgeFaceLoad = useCallback(
    (image: HTMLImageElement) => {
      if (!cartridgeFaceUrl) return;
      const hash = readImageDHash(image);
      if (hash) setCartridgeFaceFingerprint({ url: cartridgeFaceUrl, hash });
    },
    [cartridgeFaceUrl],
  );
  const cartridgeEndUrl = useMemo(
    () =>
      item?.cartTopImageUrl ||
      resolveCartridgeEnd(item?.metadata?.attachments ?? [], {
        faceUrl: cartridgeFaceUrl,
        faceFingerprint: cartridgeFaceFingerprint,
        preferredRegion: preferredCoverRegion,
        preferredPlatformKey: itemPlatformKey,
      }),
    [
      item?.cartTopImageUrl,
      cartridgeFaceUrl,
      cartridgeFaceFingerprint,
      item?.metadata?.attachments,
      preferredCoverRegion,
      itemPlatformKey,
    ],
  );
  const cartridgeEndIsLabel = cartridgeEndOverrideIsLabel(
    item?.metadata?.attachments ?? [],
    item?.cartTopImageUrl,
  );
  const cartridgeFit = item?.coverFaceFit;
  const cartridgePlatformKey = item?.coverCartridgeKey ?? itemPlatformKey;
  const showCartridge3d =
    isLooseGame &&
    (Boolean(cartridgeFaceUrl) ||
      (!coverImage && (gameMedium === "cartridge" || discInShell)));
  const opticalKind = useMemo(() => {
    const facts = parseMetadataFactsJson<DetailFact>(item?.metadata?.facts);
    const mediaFormat =
      facts.find((fact) => fact.kind === "media-format")?.value ?? null;
    return resolveOpticalDiscKind({
      platformKey: itemPlatformKey,
      mediaFormatFact: mediaFormat,
      shelfType: shelf?.type ?? null,
    });
  }, [item?.metadata?.facts, itemPlatformKey, shelf?.type]);
  const showDisc3d =
    !variantView.foilMaskUrl &&
    (isLooseGame
      ? !showCartridge3d &&
        (Boolean(discFaceUrl) || (!coverImage && gameMedium === "optical"))
      : Boolean(discFaceUrl) &&
        !disc3dFailed &&
        isLooseDiscShelfPresentation(
          item?.condition,
          shelf?.type,
          itemPlatformKey,
        ));

  /** Rotatable CSS box when front + back + spine scans exist (games shelves). */
  const [box3dFailed, setBox3dFailed] = useState(false);
  const boxFaces = useMemo(() => {
    if (!item || variantView.foilMaskUrl || isLooseGame || showDisc3d) {
      return { complete: false as const };
    }
    return resolveBoxFaces(item.metadata?.attachments ?? [], {
      fallbackFrontUrl: coverImage,
      displayFrontUrl: shelf?.type === "games" ? coverImage : undefined,
      preferredRegion: preferredCoverRegion,
      preferredPlatformKey: itemPlatformKey,
      backOverrideUrl: item.backImageUrl,
      spineOverrideUrl: item.spineImageUrl,
    });
  }, [
    item,
    coverImage,
    shelf?.type,
    preferredCoverRegion,
    itemPlatformKey,
    variantView.foilMaskUrl,
    showDisc3d,
    isLooseGame,
  ]);
  /** Faces du boîtier 3D ; tranche `null` = plastique nu (aucune source). */
  const caseFaces = useMemo(() => {
    if (boxFaces.complete) return boxFaces;
    if (!item || variantView.foilMaskUrl || isLooseGame || showDisc3d) {
      return null;
    }
    const spineless = resolveSpinelessCaseFaces(boxFaces, {
      preferredFrontUrl: shelf?.type === "games" ? undefined : coverImage,
    });
    return spineless ? { ...spineless, spine: null } : null;
  }, [
    boxFaces,
    item,
    variantView.foilMaskUrl,
    isLooseGame,
    showDisc3d,
    coverImage,
    shelf?.type,
  ]);
  /**
   * Livre 3D quand le type le déclare (ADR-033) : plats, dos et pages, avec
   * la quatrième et le dos des scans s'il y en a.
   */
  const [book3dFailed, setBook3dFailed] = useState(false);
  const showBook3d =
    contentObjectForm(shelf?.type) === "book" &&
    Boolean(coverImage) &&
    !book3dFailed &&
    !variantView.foilMaskUrl &&
    !isLooseGame &&
    !showDisc3d;
  const showCaseBox =
    Boolean(caseFaces) &&
    !box3dFailed &&
    !variantView.foilMaskUrl &&
    !showDisc3d &&
    !showBook3d;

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
