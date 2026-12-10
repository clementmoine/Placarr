import type { MetadataAttachment } from "@/types/metadataProvider";
import { imageRole, type ImageFace } from "@/core/enrich/media/imageRoles";

/** Dossiers `/media/<Dossier>/` de Bédéthèque → face de l'album. */
const MEDIA_FOLDER_FACES: Record<string, ImageFace> = {
  couvertures: "front",
  versos: "back",
  planches: "page",
};

/** Les fiches Bédéthèque sont celles des éditions françaises. */
const BEDETHEQUE_REGION = "fr";

export function bedethequeMediaImage(
  folder: string,
): Pick<MetadataAttachment, "type" | "role"> {
  const face = MEDIA_FOLDER_FACES[folder.trim().toLowerCase()];
  if (!face) return { type: "image", role: BEDETHEQUE_REGION };
  return {
    type: face === "front" ? "cover" : "image",
    role: imageRole(face, BEDETHEQUE_REGION),
  };
}
