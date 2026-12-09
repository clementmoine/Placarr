import {
  Attachment,
  AttachmentType,
  Author,
  Metadata,
  Publisher,
  Type,
} from "@/generated/prisma/browser";

import { parseMetadataFactsJson } from "@/core/enrich/factsJson";
import { metadataAliases } from "@/core/enrich/aliases";
import { type AttachmentImageMetrics } from "@/core/enrich/media/attachmentDisplayScore";
import { withProviderAttachmentTraits } from "@/core/catalog/sourceTraits";
import { dedupeFacts, normalizeMetadataFacts } from "@/core/enrich/facts";
import { applyConsensus } from "@/core/enrich/consensus";
import type { MetadataFact, MetadataResult } from "@/types/metadataProvider";
import { normalizeApostrophes } from "@/lib/text/fold";

/**
 * Serialization boundary between the app's `MetadataResult` shape and the Prisma
 * `Metadata`/`Attachment` rows. Split out of `storage.ts` so `storeMetadata`
 * reads as an orchestrator. Pure mappers — no I/O.
 */

const mapAuthors = (authors?: MetadataResult["authors"]) =>
  authors && authors.length > 0
    ? {
        connectOrCreate: authors.map((author) => ({
          where: { name: author.name },
          create: { name: author.name, imageUrl: author.imageUrl },
        })),
      }
    : undefined;

const mapPublishers = (publishers?: MetadataResult["publishers"]) =>
  publishers && publishers.length > 0
    ? {
        connectOrCreate: publishers.map((publisher) => ({
          where: { name: publisher.name },
          create: { name: publisher.name, imageUrl: publisher.imageUrl },
        })),
      }
    : undefined;

/**
 * Ordre stable avant tout classement : Postgres rend les pièces jointes dans
 * un ordre libre (aucun `orderBy`), et le classement des faces garde l'ordre
 * reçu entre deux images à égalité. Trié par identifiant (ordre d'insertion),
 * l'étagère et la fiche choisissent la même image, d'une requête à l'autre.
 */
const byAttachmentId = (a: Attachment, b: Attachment) =>
  a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

const mapAttachments = (attachments?: Attachment[]) =>
  attachments?.toSorted(byAttachmentId).map((attachment) =>
    withProviderAttachmentTraits({
      type: attachment.type,
      title: attachment.title ?? undefined,
      duration: attachment.duration ?? undefined,
      url: attachment.url,
      role: attachment.role ?? undefined,
      source: attachment.source ?? undefined,
      coverProvenance: attachment.coverProvenance ?? undefined,
      platformKey: attachment.platformKey ?? undefined,
      // Persisted image metrics → read-time cover ranking (no re-decode on load).
      width: attachment.width ?? undefined,
      height: attachment.height ?? undefined,
      meanLuminance: attachment.meanLuminance ?? undefined,
      darkPixelRatio: attachment.darkPixelRatio ?? undefined,
      sourceUrl: attachment.sourceUrl ?? undefined,
      artKind: attachment.artKind ?? undefined,
      watermarked: attachment.watermarked ?? undefined,
      perceptualHash: attachment.perceptualHash ?? undefined,
      sharedWith: attachment.sharedWith ?? undefined,
    }),
  ) ?? [];

/**
 * Project a scored/ranked attachment down to the columns the `Attachment` table
 * actually has, dropping derived display-only fields (e.g. the provider cover
 * trait flags) so Prisma `create` does not reject unknown args.
 */
export const toAttachmentCreateData = (
  attachment: {
    type: AttachmentType;
    title?: string | null;
    duration?: number | null;
    url: string;
    role?: string | null;
    source?: string | null;
    coverProvenance?: string | null;
    platformKey?: string | null;
    sourceUrl?: string | null;
    artKind?: string | null;
    watermarked?: boolean | null;
    perceptualHash?: string | null;
    sharedWith?: string | null;
  },
  metrics?: AttachmentImageMetrics | null,
) => ({
  type: attachment.type,
  title: attachment.title ?? undefined,
  duration: attachment.duration ?? undefined,
  url: attachment.url,
  role: attachment.role ?? undefined,
  source: attachment.source ?? undefined,
  coverProvenance: attachment.coverProvenance ?? undefined,
  platformKey: attachment.platformKey ?? undefined,
  // Persist display content metrics (trimmed when margins pad the canvas).
  width: metrics?.width ?? null,
  height: metrics?.height ?? null,
  meanLuminance: metrics?.meanLuminance ?? null,
  darkPixelRatio: metrics?.darkPixelRatio ?? null,
  sourceUrl: attachment.sourceUrl ?? undefined,
  artKind: attachment.artKind ?? undefined,
  watermarked: attachment.watermarked ?? undefined,
  perceptualHash: attachment.perceptualHash ?? undefined,
  sharedWith: attachment.sharedWith ?? undefined,
});

export function formatMetadataForStorage(
  metadata: MetadataResult,
  sourceType: Type,
  sourceQuery: string,
) {
  return {
    title: metadata.title == null ? null : normalizeApostrophes(metadata.title),
    authors: mapAuthors(metadata.authors),
    publishers: mapPublishers(metadata.publishers),
    duration: metadata.duration ?? null,
    pageCount: metadata.pageCount ?? null,
    tracksCount: metadata.tracksCount ?? null,
    description: metadata.description ?? null,
    releaseDate: metadata.releaseDate ?? null,
    imageUrl: metadata.imageUrl ?? null,
    aliases: metadata.aliases
      ? JSON.stringify([...new Set(metadata.aliases.map(normalizeApostrophes))])
      : null,
    facts: dedupeFacts(metadata.facts)
      ? JSON.stringify(dedupeFacts(metadata.facts))
      : null,
    sourceType,
    sourceQuery,
    lastFetched: new Date(),
  };
}

export function formatMetadataFromStorage(
  metadata: Metadata & {
    attachments?: Attachment[];
    authors?: Author[];
    publishers?: Publisher[];
  },
): MetadataResult {
  const aliases = [...new Set(metadataAliases(metadata.aliases))];

  const storedFacts = parseMetadataFactsJson(metadata.facts);
  const facts: MetadataFact[] = storedFacts.length
    ? normalizeMetadataFacts(applyConsensus(storedFacts))
    : [];

  return {
    title: metadata.title ? normalizeApostrophes(metadata.title) : undefined,
    authors:
      metadata.authors?.map((author: Author) => ({
        name: author.name,
        imageUrl: author.imageUrl,
      })) || undefined,
    publishers:
      metadata.publishers?.map((publisher: Publisher) => ({
        name: publisher.name,
        imageUrl: publisher.imageUrl,
      })) || undefined,
    duration: metadata.duration || undefined,
    pageCount: metadata.pageCount || undefined,
    tracksCount: metadata.tracksCount || undefined,
    description: metadata.description || undefined,
    releaseDate: metadata.releaseDate || undefined,
    imageUrl: metadata.imageUrl || undefined,
    heroImageUrl: metadata.heroImageUrl || undefined,
    attachments: mapAttachments(metadata.attachments),
    aliases: aliases.length > 0 ? aliases : undefined,
    facts: facts.length > 0 ? facts : undefined,
    lastFetched: metadata.lastFetched
      ? new Date(metadata.lastFetched).toISOString()
      : undefined,
  };
}
