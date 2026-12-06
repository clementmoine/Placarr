/**
 * Image partagée par des objets différents (ADR-042).
 *
 * Une couverture dont un jumeau visuel (empreinte perceptuelle proche) est la
 * couverture d'un autre objet au titre incompatible — autre numéro, autre
 * série — n'est la couverture d'aucun des deux : image générique d'une source,
 * photo de lot, couverture d'un autre livre envoyée par un utilisateur. Elle
 * est marquée et ne devient jamais couverture. Les cartes (identité `printKey`) en sont exclues : leurs
 * réimpressions partagent légitimement la même illustration.
 */
import type { ScoredAttachmentInput } from "@/core/enrich/media/attachmentDisplayTypes";
import {
  coverConsensusAgreeingUrls,
  hammingDistance,
  PERCEPTUAL_DUPLICATE_MAX_DISTANCE,
} from "@/core/enrich/media/coverConsensus";
import { normalizeAttachmentSource } from "@/core/enrich/media/attachmentDisplayScoring";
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

type GuardedAttachment = ScoredAttachmentInput & {
  perceptualHash?: string | null;
  sharedWith?: string | null;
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

/**
 * Marque (`sharedWith` = nom de l'autre objet) chaque couverture dont la même
 * image est la couverture d'un objet au titre incompatible. L'image reste dans
 * la galerie, jamais choisie comme couverture : elle demeure la preuve que les
 * autres objets retrouvent à leur relance. Sans jumeau, la marque s'efface.
 * Une couverture sur laquelle deux sources de l'objet s'accordent est la
 * sienne : c'est l'autre objet qui porte une image étrangère.
 */
export function markCoversSharedWithOtherItems<T extends GuardedAttachment>(
  attachments: readonly T[],
  twins: readonly SharedImageTwin[],
  context: { itemName: string; shelfType: string },
): (T & { sharedWith: string | null })[] {
  const agreed = coverConsensusAgreeingUrls(attachments);
  return attachments.map((attachment) => {
    if (attachment.type !== "cover" || agreed.has(attachment.url)) {
      return { ...attachment, sharedWith: null };
    }
    if (normalizeAttachmentSource(attachment.source) === "user") {
      return { ...attachment, sharedWith: null };
    }
    const hash = attachment.perceptualHash;
    const twin = twins.find(
      (candidate) =>
        ((hash != null &&
          candidate.hash != null &&
          hammingDistance(candidate.hash, hash) <=
            PERCEPTUAL_DUPLICATE_MAX_DISTANCE) ||
          (candidate.url != null && candidate.url === attachment.url)) &&
        itemsConflict(context.itemName, candidate.itemName, context.shelfType),
    );
    return { ...attachment, sharedWith: twin?.itemName ?? null };
  });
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
