/**
 * Image partagée par des objets différents (ADR-042).
 *
 * Une couverture dont un jumeau visuel (empreinte perceptuelle proche) est la
 * couverture d'un autre objet au titre incompatible — autre numéro, autre
 * série — n'est la couverture d'aucun des deux : image générique d'une source,
 * photo de lot, couverture d'un autre livre envoyée par un utilisateur. Elle
 * quitte la galerie. Les cartes (identité `printKey`) en sont exclues : leurs
 * réimpressions partagent légitimement la même illustration.
 */
import {
  hammingDistance,
  PERCEPTUAL_DUPLICATE_MAX_DISTANCE,
} from "@/core/enrich/media/coverConsensus";
import { normalizeAttachmentSource } from "@/core/enrich/media/attachmentDisplayScoring";
import { urlsReferToSameLocalizedImage } from "@/core/enrich/media/coverUrl";
import {
  isMetadataTitleAligned,
  METADATA_TITLE_ALIGN_FLOOR,
} from "@/core/enrich/titles/metadataTitleAlign";
import { listingVolumeConflictsWithRequest } from "@/core/enrich/titles/volumeNumber";
import { prisma } from "@/lib/db/prisma";

/** Couverture d'un autre objet : même image par empreinte ou par URL. */
export type SharedImageTwin = {
  hash: string | null;
  url?: string | null;
  itemName: string;
};

type GuardedAttachment = {
  type: string;
  url: string;
  source?: string | null;
  perceptualHash?: string | null;
};

function itemsConflict(
  itemName: string,
  otherName: string,
  shelfType: string,
): boolean {
  // Deux numéros nus (« … 102 » / « … 107 ») se ressemblent assez pour que
  // l'alignement les accepte : leur numéro tranche.
  if (listingVolumeConflictsWithRequest(itemName, otherName)) return true;
  return !isMetadataTitleAligned(
    { title: otherName },
    [itemName],
    METADATA_TITLE_ALIGN_FLOOR,
    { shelfType },
  );
}

export function dropCoversSharedWithOtherItems<T extends GuardedAttachment>(
  attachments: readonly T[],
  twins: readonly SharedImageTwin[],
  context: { itemName: string; shelfType: string },
): T[] {
  if (twins.length === 0) return [...attachments];
  return attachments.filter((attachment) => {
    if (attachment.type !== "cover") return true;
    if (normalizeAttachmentSource(attachment.source) === "user") return true;
    const hash = attachment.perceptualHash;
    return !twins.some(
      (twin) =>
        ((hash != null &&
          twin.hash != null &&
          hammingDistance(twin.hash, hash) <=
            PERCEPTUAL_DUPLICATE_MAX_DISTANCE) ||
          (twin.url != null && twin.url === attachment.url)) &&
        itemsConflict(context.itemName, twin.itemName, context.shelfType),
    );
  });
}

/**
 * L'image principale d'une fiche (`imageUrl` de la source) ne ramène pas une
 * couverture que la galerie vient d'écarter.
 */
export function metadataCoverOutsideSharedImages(
  imageUrl: string | null | undefined,
  droppedUrls: readonly string[],
): string | null {
  if (!imageUrl) return null;
  return droppedUrls.some((url) => urlsReferToSameLocalizedImage(url, imageUrl))
    ? null
    : imageUrl;
}

/**
 * Couvertures stockées d'autres objets de même type d'étagère qui sont la même
 * image : empreinte proche (distance de Hamming en SQL) ou URL identique — une
 * image distante jamais téléchargée n'a pas d'empreinte.
 */
export async function findSharedImageTwins(
  covers: { hashes: readonly string[]; urls: readonly string[] },
  context: { itemId: string; metadataId?: string | null; shelfType: string },
): Promise<SharedImageTwin[]> {
  const hashes = Array.from(
    new Set(covers.hashes.filter((hash) => /^[01]{64}$/.test(hash))),
  );
  const urls = Array.from(new Set(covers.urls.filter(Boolean)));
  if (hashes.length === 0 && urls.length === 0) return [];
  return prisma.$queryRaw<SharedImageTwin[]>`
    SELECT DISTINCT a."perceptualHash" AS hash, a.url, i.name AS "itemName"
    FROM "Attachment" a
    JOIN "Item" i ON i."metadataId" = a."metadataId"
    JOIN "Shelf" s ON s.id = i."shelfId"
    WHERE a.type = 'cover'
      AND i.id <> ${context.itemId}
      AND a."metadataId" <> ${context.metadataId ?? ""}
      AND i."printKey" IS NULL
      AND s.type::text = ${context.shelfType}
      AND (
        a.url = ANY(${urls}::text[])
        OR (
          a."perceptualHash" ~ '^[01]{64}$'
          AND EXISTS (
            SELECT 1 FROM unnest(${hashes}::text[]) AS w(hash)
            WHERE bit_count(a."perceptualHash"::bit(64) # w.hash::bit(64)) <= ${PERCEPTUAL_DUPLICATE_MAX_DISTANCE}
          )
        )
      )
  `;
}
