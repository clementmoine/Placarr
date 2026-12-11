"use client";

import { cn } from "@/lib/shared/utils";
import { FACE_IMAGE_FIELDS } from "@/core/collect/itemFaces";
import { ShelfTypeIcon } from "@/components/ShelfTypeIcon";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
export const rawLog = createLog();

export function ShelfIcon({
  type,
  className,
}: {
  type: string;
  className?: string;
}) {
  return (
    <ShelfTypeIcon type={type} className={cn("size-4 shrink-0", className)} />
  );
}

/** Images de galerie (pas de masque foil ni d'audio) proposables en dos / tranche. */
export const BOX_FACE_GALLERY_TYPES = new Set([
  "cover",
  "image",
  "artwork",
  "background",
  "screenshot",
]);

/** Champs d'image des faces de l'édition (Dos, Tranche, Tranche haute, Dessus). */
export const SIDE_IMAGE_FIELDS = FACE_IMAGE_FIELDS;
export type SideImageTab = keyof typeof SIDE_IMAGE_FIELDS;
export type MediaImageField =
  "imageUrl" | "backgroundImageUrl" | (typeof SIDE_IMAGE_FIELDS)[SideImageTab];

/** Rôle du dérivé de recadrage (`/api/images/crop`), un par champ. */
export const CROP_ROLE_BY_FIELD: Record<MediaImageField, string> = {
  imageUrl: "cover",
  backgroundImageUrl: "background",
  backImageUrl: "back",
  spineImageUrl: "spine",
  topImageUrl: "top",
  endImageUrl: "carttop",
};

export function attachmentTraitsOf(attachment: unknown) {
  const traits = attachment as
    | {
        isFullWrapCoverSource?: boolean;
        isGameMediaGallerySource?: boolean;
        isMusicGallerySource?: boolean;
        providerImageScoreAdjustment?: number;
        platformKey?: string | null;
        coverProvenance?: string | null;
        providerLabel?: string | null;
        gridStyleCoverLabelsSource?: boolean;
        flatCoverScansSource?: boolean;
      }
    | null
    | undefined;
  return {
    isFullWrapCoverSource: traits?.isFullWrapCoverSource,
    isGameMediaGallerySource: traits?.isGameMediaGallerySource,
    isMusicGallerySource: traits?.isMusicGallerySource,
    providerImageScoreAdjustment: traits?.providerImageScoreAdjustment,
    platformKey: traits?.platformKey,
    coverProvenance: traits?.coverProvenance,
    providerLabel: traits?.providerLabel,
    gridStyleCoverLabelsSource: traits?.gridStyleCoverLabelsSource,
    flatCoverScansSource: traits?.flatCoverScansSource,
  };
}

export interface GameMatch {
  name: string;
  suggestions: string[];
  coverUrl?: string | null;
}

/** Réponse de `/api/barcode` lue par la fiche (résultat final). */
export type BarcodeApiPayload = {
  displayName?: string;
  cleanName?: string;
  matches?: GameMatch[];
  suggestions?: string[];
  rawNames?: string[];
  platformKey?: string;
  shelfType?: string;
  mediaFormat?: string | null;
  [key: string]: unknown;
};
