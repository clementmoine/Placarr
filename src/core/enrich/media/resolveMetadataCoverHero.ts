/**
 * Choose stored cover (with crop) and hero image from a prepared gallery.
 */
import {
  shouldSuppressCoverOnPlatformShelf,
  pickBestBackgroundFromAttachments,
  pickBestCoverFromAttachments,
  resolveStoredMetadataCoverUrl,
  type AttachmentImageMetrics,
} from "@/core/enrich/media/attachmentDisplayScore";
import {
  isUrlEligibleDefaultCover,
  urlsReferToSameLocalizedImage,
} from "@/core/enrich/media/coverUrl";
import { isCoverResolutionAcceptable } from "@/core/enrich/media/imageMetrics";
import type { MetadataAttachment } from "@/types/metadataProvider";

export async function resolveMetadataCoverAndHero(input: {
  finalStorableAttachments: MetadataAttachment[];
  attachmentsForRanking: MetadataAttachment[];
  imageMetricsByUrl: Map<string, AttachmentImageMetrics | null>;
  deferImageLocalization: boolean;
  formattedImageUrl?: string | null;
  previousLocalCover: string | null;
  requestedPlatformKey?: string | null;
}): Promise<{
  selectedImageUrl: string | null;
  croppedImageUrl: string | null;
  heroImageUrl: string | null;
  finalStorableAttachments: MetadataAttachment[];
}> {
  const {
    attachmentsForRanking,
    imageMetricsByUrl,
    deferImageLocalization,
    requestedPlatformKey,
  } = input;
  const finalStorableAttachments = input.finalStorableAttachments;
  // Une image que porte aussi un objet incompatible reste en galerie comme
  // preuve, jamais couverture ni fond (ADR-042).
  const ownAttachments = finalStorableAttachments.filter(
    (attachment) => !attachment.sharedWith,
  );
  const isSharedImage = (url: string | null | undefined) =>
    Boolean(url) &&
    finalStorableAttachments.some(
      (attachment) =>
        attachment.sharedWith &&
        urlsReferToSameLocalizedImage(attachment.url, url as string),
    );
  const previousLocalCover = isSharedImage(input.previousLocalCover)
    ? null
    : input.previousLocalCover;
  const formattedMetadata = {
    imageUrl: isSharedImage(input.formattedImageUrl)
      ? null
      : input.formattedImageUrl,
  };

  const canonicalCoverCandidate = ownAttachments.find(
    (attachment) =>
      attachment.isCanonicalCoverSource && attachment.type === "cover",
  );
  const canonicalCover =
    canonicalCoverCandidate &&
    (deferImageLocalization ||
      isCoverResolutionAcceptable(
        imageMetricsByUrl.get(canonicalCoverCandidate.url) ?? null,
      ))
      ? canonicalCoverCandidate
      : undefined;
  const metadataCoverFallback =
    formattedMetadata.imageUrl &&
    isUrlEligibleDefaultCover(
      formattedMetadata.imageUrl,
      finalStorableAttachments,
    )
      ? formattedMetadata.imageUrl
      : null;
  const scoredImageUrl =
    canonicalCover?.url ??
    pickBestCoverFromAttachments(ownAttachments, imageMetricsByUrl, {
      requestedPlatformKey,
    }) ??
    metadataCoverFallback ??
    (previousLocalCover &&
    requestedPlatformKey &&
    shouldSuppressCoverOnPlatformShelf(
      attachmentsForRanking.find(
        (attachment) => attachment.url === previousLocalCover,
      ) ?? { type: "cover", url: previousLocalCover },
      finalStorableAttachments.filter((attachment) =>
        ["cover", "artwork", "image"].includes(attachment.type),
      ),
      requestedPlatformKey,
    )
      ? null
      : previousLocalCover) ??
    null;

  const selectedImageUrl = resolveStoredMetadataCoverUrl(
    scoredImageUrl,
    ownAttachments,
    imageMetricsByUrl,
    { requestedPlatformKey },
  );

  // The cover is stored as the provider served it. Cropping here used to write a
  // derived "_edited" file and repoint the attachment at it, which severed the
  // cover from its provenance and could not be undone — framing belongs to the
  // collector, not to enrichment. See `suggestCropBox` for the assisted flow.

  // Computed wide hero/background: the sharpest landscape image we have (reuses
  // the display scorer + the metrics already gathered above). Null when nothing
  // high-resolution qualifies, so the UI falls back to the legacy heuristic.
  const heroImageUrl = pickBestBackgroundFromAttachments(
    ownAttachments,
    imageMetricsByUrl,
  );

  return {
    selectedImageUrl: selectedImageUrl ?? null,
    // Named for the old crop step; it now carries the cover exactly as chosen.
    croppedImageUrl: selectedImageUrl ?? null,
    heroImageUrl: heroImageUrl ?? null,
    finalStorableAttachments,
  };
}
