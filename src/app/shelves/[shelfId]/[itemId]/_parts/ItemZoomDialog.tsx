"use client";

import type { ItemWithMetadata } from "@/types/items";
import type { useArtFaceOrientation } from "@/lib/client/hooks/useArtFaceOrientation";

import { X } from "lucide-react";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

import { useLocale } from "@/lib/client/providers/LocaleProvider";
import { RemoteImage } from "@/components/RemoteImage";
import { PhysicalObject } from "@/components/PhysicalObject";
import { isSealedFinish } from "@/core/render/sealedBag";
import { urlsReferToSameLocalizedImage } from "@/core/enrich/media/coverUrl";
import {
  usePrintVariant,
  variantRendering,
} from "@/lib/client/hooks/usePrintVariant";
import { cardFaceRadius } from "@/components/OrientedMediaFrame";

import type { useItemObjectPresentation } from "./useItemObjectPresentation";
type Presentation = ReturnType<typeof useItemObjectPresentation>;

/**
 * Le zoom plein écran : l'objet en 3D, la carte (face, dos, reflets) ou une
 * image de la galerie.
 */
export function ItemZoomDialog({
  item,
  zoomImageUrl,
  caseViewerOpen,
  objectHasModel,
  closeZoom,
  coverImage,
  coverOrientedAspect,
  displayQuarterTurns,
  itemDisplayName,
  variantView,
  printVariant,
  objectDescription,
  cardBackUrl,
  failedRenders,
  foilMaskUrl,
  heroArtworkUrl,
  varnishMaskUrl,
  secondVarnishMaskUrl,
}: ItemZoomDialogProps) {
  const { t } = useLocale();
  return (
    <>
      {/* Lightbox Zoom Dialog */}
      <Dialog
        open={!!zoomImageUrl || (caseViewerOpen && objectHasModel)}
        onOpenChange={(open) => {
          if (!open) closeZoom();
        }}
      >
        {/* Transparent: the blur alone separates the card from the page, and a
            black plate fought the holographic sheen it was meant to showcase. */}
        {/*
          Full-viewport shell, not a shrink-wrapped box: clicking the dimmed
          edge must close. Radix's content owns `pointer-events: auto` inline and
          used to swallow those clicks before they reached the overlay — so the
          shell itself is the dismiss target, and the card stops propagation.
        */}
        <DialogContent
          showClose={false}
          onClick={closeZoom}
          className="fixed inset-0 top-0 left-0 flex h-dvh w-screen max-w-none translate-x-0 translate-y-0 items-center justify-center rounded-none border-none bg-transparent p-0 shadow-none sm:max-w-none"
        >
          <DialogTitle className="sr-only">Zoom Image</DialogTitle>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              closeZoom();
            }}
            aria-label={t("common.close")}
            className="absolute top-4 right-4 z-50 rounded-full bg-black/60 p-2 text-white opacity-90 shadow-md backdrop-blur-sm transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-white/40"
          >
            <X className="size-4" />
          </button>
          {caseViewerOpen && objectHasModel && (
            <PhysicalObject
              description={objectDescription}
              mode="zoom"
              alt={itemDisplayName ?? ""}
              failed={failedRenders}
              pageCount={item?.metadata?.pageCount ?? null}
            />
          )}
          {zoomImageUrl &&
            /* Fullscreen is where a foil card is worth looking at, so the
               holographic layers belong here above all — but only for the
               cover itself: zooming a gallery image shows that image. */
            /* A card is a physical object whether or not its print is foil, so
               the whole treatment — the card shape, the perspective, the lean,
               and the turn when a back is known — hangs on it being a card,
               not on it shimmering. `printKey` is what makes it one. */
            (item?.printKey &&
            urlsReferToSameLocalizedImage(
              zoomImageUrl,
              /* Live catalogue face (`/prints/…`) often beats a stale
                 `item.imageUrl` (`/cards/…/art.*`). Zoom opens on
                 heroArtworkUrl — compare to that, or Face·Dos never mounts. */
              heroArtworkUrl ?? coverImage ?? "",
            ) ? (
              /**
               * Sized from its *width*, so the card can never be wider than
               * the screen.
               *
               * Driven from the height (`h-[80vh] aspect-[5/7]`) it was 464px
               * wide inside a 375px iPhone — 44px off each edge, corners and
               * card number cut away. Deriving the height from the width
               * instead keeps the 5:7 exact at every size: the width takes
               * whichever is smaller, the room on screen or what 80dvh of
               * height would allow.
               *
               * Measured against the **viewport**, not the parent. `min(100%,
               * …)` looks tidier and is circular: this dialog is shrink-to-fit,
               * so its width comes from its content while the content's came
               * from its width — the same card measured 480px wide one moment
               * and 331px the next.
               *
               * `dvh`, not `vh`: on iOS `vh` measures the viewport with the
               * URL bar hidden, so 80vh is taller than what can actually be
               * seen and the card slid under the browser chrome. The `2rem`
               * is padding on both sides.
               *
               * The height budget is spent through the *same* oriented ratio
               * the box is given, so a sideways print (or a shelf format that
               * is not 5:7 at all) cannot drift from it.
               */
              <PhysicalObject
                description={objectDescription}
                mode="zoom"
                alt={itemDisplayName ?? ""}
                flatZoom={{
                  frame: {
                    // The card's own corner, quoted against this (oriented)
                    // box. FlippableCard clips to the same shape; this is what
                    // its `rounded-[inherit]` chain starts from.
                    borderRadius: cardFaceRadius(displayQuarterTurns),
                    aspectRatio: coverOrientedAspect,
                    width: `min(calc(100vw - 2rem), calc(80dvh * ${coverOrientedAspect}))`,
                  },
                  flippable: {
                    backUrl: cardBackUrl,
                    backAlt: `${itemDisplayName ?? ""} — dos`,
                    sealedBag:
                      isSealedFinish(variantView.finish ?? item?.variant) ||
                      Boolean(printVariant?.sealedBag),
                    flipLabel: t("items.flipCard"),
                    tiltPromptLabel: t("items.tiltPrompt"),
                    faceQuarterTurns: displayQuarterTurns,
                    orientedAspect: coverOrientedAspect,
                    faceTabLabel: t("items.cardFace"),
                    backTabLabel: t("items.cardBack"),
                  },
                  rotator: {
                    faceQuarterTurns: displayQuarterTurns,
                    orientedAspect: coverOrientedAspect,
                  },
                  foil: {
                    effectPack: variantView.effectPackId,
                    printKey: item?.printKey,
                    title: itemDisplayName,
                    imageUrl: variantView.imageUrl ?? zoomImageUrl,
                    alt: "Zoom",
                    finish: variantView.finish,
                    sealedBag: printVariant?.sealedBag,
                    materialName: variantView.materialName,
                    varnishType: variantView.varnishType,
                    cssSheet: variantView.sheet,
                    cssFinishShaderId: variantView.shader?.id ?? null,
                    cssVarnishShaderId: variantView.varnish?.id ?? null,
                    lenticularGrid: variantView.lenticularGrid,
                    lenticularCropProfile: variantView.lenticularCropProfile,
                    scanCrop: variantView.scanCrop,
                    faceQuarterTurns: displayQuarterTurns,
                    /* Pointer still tips the wrapper so the back turns with
                       it. Device tilt does not: the plane stays square and
                       only the light on this surface follows the phone. */
                    tilt: false,
                    trackPointer: true,
                    /* The mirrored masks were cut for the hero's framing. They
                       only fit here if this is the same file — zooming the
                       uncropped original of a cropped cover is not. */
                    maskUrl:
                      (variantView.imageUrl ?? zoomImageUrl) === heroArtworkUrl
                        ? foilMaskUrl
                        : variantView.foilMaskUrl,
                    varnishMaskUrl:
                      (variantView.imageUrl ?? zoomImageUrl) === heroArtworkUrl
                        ? varnishMaskUrl
                        : variantView.varnishMaskUrl,
                    varnishColor: variantView.varnishColor,
                    secondVarnishMaskUrl,
                    secondVarnishColor: variantView.secondVarnishColor,
                  },
                }}
              />
            ) : (
              <div onClick={(event) => event.stopPropagation()}>
                <RemoteImage
                  src={zoomImageUrl}
                  alt="Zoom"
                  width={1920}
                  height={1920}
                  // `dvh` for the same reason as the card branch above: on iOS
                  // `vh` measures the viewport with the URL bar hidden, so a
                  // tall gallery image ran under the browser chrome.
                  className="max-w-full max-h-[80dvh] w-auto h-auto object-contain rounded-lg shadow-2xl transition-transform duration-300 animate-zoom-in"
                />
              </div>
            ))}
        </DialogContent>
      </Dialog>
    </>
  );
}

type ItemZoomDialogProps = {
  item: ItemWithMetadata | undefined;
  zoomImageUrl: string | null;
  caseViewerOpen: boolean;
  objectHasModel: boolean;
  closeZoom: () => void;
  coverImage: string | null;
  coverOrientedAspect: string;
  displayQuarterTurns: ReturnType<
    typeof useArtFaceOrientation
  >["faceQuarterTurns"];
  itemDisplayName: string | undefined;
  variantView: ReturnType<typeof variantRendering>;
  printVariant: ReturnType<typeof usePrintVariant>;
  objectDescription: Presentation["description"];
} & Pick<
  Presentation,
  | "cardBackUrl"
  | "failedRenders"
  | "foilMaskUrl"
  | "heroArtworkUrl"
  | "varnishMaskUrl"
  | "secondVarnishMaskUrl"
>;
