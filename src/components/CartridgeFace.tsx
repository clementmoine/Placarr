"use client";

import { useState, type SyntheticEvent } from "react";

import { RemoteImage } from "@/components/RemoteImage";
import { UnavailableVisual } from "@/components/UnavailableVisual";
import type { CartridgeFaceFit } from "@/core/enrich/media/resolveBoxFaces";
import {
  CARTRIDGE_LABEL_CLIP_PATH,
  cartridgeLabelCrop,
  cartridgeShape,
} from "@/core/render/cartridgeGeometry";
import {
  cartridgeModelSpec,
  type LabelShape,
} from "@/core/render/cartridgeModels";

import { cropImagePlacement } from "@/core/render/cropPlacement";
import type { LabelCrop } from "@/core/render/cartridgeLabelCrop";
import { cn } from "@/lib/shared/utils";

/** Contour CSS de l'autocollant, le même que sur le modèle 3D. */
const LABEL_CLIP_PATHS: Record<LabelShape, string | undefined> = {
  rect: undefined,
  notched: CARTRIDGE_LABEL_CLIP_PATH,
  round: "circle(50%)",
};

type LabelProps = {
  /** `null` : pas d'image de l'étiquette, visuel « indisponible » à sa place. */
  src: string | null;
  alt: string;
  /** `label` : étiquette seule ; `photo` : cartouche entière, recadrée. */
  fit?: CartridgeFaceFit | null;
  platformKey?: string | null;
  priority?: boolean;
  sizes?: string;
  onLoad?: (event: SyntheticEvent<HTMLImageElement>) => void;
  onError?: () => void;
};

/**
 * L'autocollant d'une cartouche : la fenêtre d'étiquette de la plateforme,
 * découpée comme l'autocollant, avec l'image cadrée dessus. Posé sur la face
 * d'une coque (tuile 2D, repli CSS du modèle 3D).
 */
export function CartridgeLabel({
  src,
  alt,
  fit,
  platformKey,
  priority,
  sizes,
  onLoad,
  onError,
}: LabelProps) {
  const { labelWindow, labelRadius } = cartridgeShape(platformKey);
  // Contour de l'autocollant du modèle : coin coupé (DS / 3DS), rond (UMD).
  const labelShape = cartridgeModelSpec(platformKey)?.labelShape ?? "rect";
  const [crop, setCrop] = useState<{ src: string; crop: LabelCrop } | null>(
    null,
  );
  const placement = cropImagePlacement(
    crop?.src === src ? crop.crop : { left: 0, top: 0, width: 1, height: 1 },
  );
  return (
    <span
      className="absolute overflow-hidden bg-zinc-900"
      style={{
        left: `${labelWindow.left * 100}%`,
        top: `${labelWindow.top * 100}%`,
        width: `${labelWindow.width * 100}%`,
        height: `${labelWindow.height * 100}%`,
        clipPath: LABEL_CLIP_PATHS[labelShape],
        borderRadius: labelRadius,
      }}
    >
      {src ? (
        <span className="absolute block" style={placement}>
          <RemoteImage
            src={src}
            alt={alt}
            fill
            priority={priority}
            sizes={sizes}
            className="select-none object-fill"
            onLoad={(event) => {
              const image = event.currentTarget;
              setCrop({
                src,
                crop: cartridgeLabelCrop(image, fit ?? "photo", platformKey),
              });
              onLoad?.(event);
            }}
            onError={onError}
          />
        </span>
      ) : (
        <UnavailableVisual />
      )}
    </span>
  );
}

/**
 * Face 2D d'une cartouche — coque de la plateforme et son étiquette — pour
 * l'étagère : même forme et même cadrage que la cartouche 3D de la fiche.
 * Remplit le cadre qui la contient sans le dépasser, quel que soit le format.
 */
export function CartridgeFace({
  className,
  ...label
}: LabelProps & { className?: string }) {
  const shape = cartridgeShape(label.platformKey);
  return (
    <span
      className={cn(
        "relative flex h-full w-full items-center justify-center [container-type:size]",
        className,
      )}
    >
      <span
        className="relative block bg-zinc-800 shadow-[inset_0_0_0_2px_#52525b,0_6px_14px_rgba(0,0,0,0.35)]"
        style={{
          aspectRatio: shape.aspect,
          // Largeur = la plus petite entre celle du cadre et celle que donne
          // sa hauteur au rapport de la coque (« a / b » → × a / b).
          width: `min(100cqw, calc(100cqh * ${shape.aspect}))`,
          borderRadius: shape.radius,
        }}
      >
        <CartridgeLabel {...label} />
      </span>
    </span>
  );
}
