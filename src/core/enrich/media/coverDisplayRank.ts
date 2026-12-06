import {
  isCoverCandidateKind,
  isGameMediumKind,
  isPhysicalNonCoverKind,
  isPromoFlyerKind,
  parsePrintLanguageCodeFromRole,
  parsePrintLanguageCodeFromUrl,
  resolveAttachmentDisplayKind,
} from "@/core/enrich/media/attachmentDisplayLabels";
import {
  coverProvenanceRank,
  isListingPhotoCoverProvenance,
  resolveCoverProvenance,
} from "@/core/enrich/media/coverProvenance";
import { faceArtKindQuality } from "@/core/enrich/media/faceArtMeta";
import { isCoverEligibleAttachmentType } from "@/core/enrich/media/coverUrl";
import {
  isCoverResolutionAcceptable,
  shortestImageEdge,
} from "@/core/enrich/media/coverResolution";
import { regionRank } from "@/core/locale/preference";
import {
  attachmentSemantics,
  type AttachmentDisplayScoreOptions,
  type AttachmentImageMetrics,
  type ScoredAttachmentInput,
} from "@/core/enrich/media/attachmentDisplayTypes";
import {
  platformMatchRank,
  platformMismatchRank,
} from "@/core/enrich/media/attachmentPlatformGate";
import { coverConsensusOutlierUrls } from "@/core/enrich/media/coverConsensus";
import {
  crossSourceConsensusBonus,
  mergeRolesByRegion,
  normalizeAttachmentSource,
  preferredDisplaySource,
  rankAttachmentsForDisplay,
  rememberAttachmentSource,
  scoreAttachmentForDisplay,
} from "@/core/enrich/media/attachmentDisplayScoring";

export function coverDisplayTypeRank(
  semantics: ReturnType<typeof attachmentSemantics>,
  attachment: ScoredAttachmentInput,
  options?: AttachmentDisplayScoreOptions,
): number {
  if (options?.preferDiscCover && isGameMediumKind(semantics.kind)) {
    return 0;
  }
  if (options?.preferSystemOnlyCover) {
    const title = (attachment.title || "").toLowerCase();
    if (/\bsystem\s*only\b/.test(title) || /^loose$/.test(title.trim())) {
      return 0;
    }
    if (/\bconsole\b/.test(title) && !/\bbox\b/.test(title)) {
      return 1;
    }
  }
  const isFrontCover =
    isCoverCandidateKind(semantics.kind) &&
    !isPhysicalNonCoverKind(semantics.kind);
  if (!isFrontCover) {
    return 5;
  }
  // Box fronts rank after disc art when showing a loose copy.
  if (options?.preferDiscCover || options?.preferSystemOnlyCover) {
    if (semantics.kind === "cover3d") return 3;
    if (attachment.isFullWrapCoverSource === true) return 4;
    if (semantics.kind === "face" || semantics.kind === "cover") return 2;
    return 3;
  }
  if (semantics.kind === "grid") return 3;
  if (semantics.kind === "grid3d") return 4;
  if (semantics.kind === "cover3d") return 1;
  if (attachment.isFullWrapCoverSource === true) return 2;
  // TCG card face shares the front-cover tier (never below a box jaquette).
  if (semantics.kind === "face" || semantics.kind === "cover") return 0;
  return 3;
}

/** Marketplace listing photos rank after every regional catalog cover. */
export const MARKETPLACE_COVER_LOCALE_PENALTY = 100;

export function isMarketplaceCoverRole(role?: string | null): boolean {
  const normalized = (role || "").toLowerCase().trim();
  return (
    normalized === "marketplace" ||
    normalized === "marketplace_offer" ||
    normalized.startsWith("3d-marketplace")
  );
}

/**
 * Weak display cover for metadata-pin demotion: marketplace *role*,
 * `coverProvenance: listing_photo`, or a promo flyer/annonce (never the card
 * face). Prefer the provenance signal when providers stamp seller photos with a
 * domain role (`naruto-face-ebay`, …).
 */
export function isWeakDisplayCoverPin(attachment: {
  type?: string | null;
  role?: string | null;
  title?: string | null;
  url?: string | null;
  coverProvenance?: string | null;
}): boolean {
  if (
    isMarketplaceCoverRole(attachment.role) ||
    isListingPhotoCoverProvenance(attachment.coverProvenance)
  ) {
    return true;
  }
  return isPromoFlyerKind(
    resolveAttachmentDisplayKind({
      type: attachment.type || "cover",
      role: attachment.role,
      title: attachment.title,
      url: attachment.url,
    }),
  );
}

/**
 * Copy-language tier width: larger than any region rank + marketplace penalty,
 * so the copy's own printing language outranks every region/marketplace signal.
 */
const COPY_LANGUAGE_TIER = 1000;

/**
 * 0 = the attachment is printed in the copy's language, 1 = neutral (no copy
 * language, or the attachment declares none), 2 = another known language.
 * Language comes from the attachment's own role / URL (`…-face-fr-…`,
 * `/cards/fr/…`), never from a source list.
 */
export function copyLanguageTier(
  role?: string | null,
  url?: string | null,
  options?: AttachmentDisplayScoreOptions,
): number {
  const wanted = options?.copyLanguage?.trim().toLowerCase().split(/[-_]/)[0];
  if (!wanted) return 1;
  const printed =
    parsePrintLanguageCodeFromRole(role) ?? parsePrintLanguageCodeFromUrl(url);
  if (!printed) return 1;
  return printed === wanted ? 0 : 2;
}

/**
 * Locale/region tier for cover ranking. The copy's printing language comes
 * first (see {@link copyLanguageTier}); then regional tags (fr, eu, …) beat
 * marketplace roles and unknown regions — quality (score) is compared only
 * within the same locale tier (see `compareCoverDisplayRank`).
 */
export function coverLocaleRank(
  semantics: ReturnType<typeof attachmentSemantics>,
  role?: string | null,
  options?: AttachmentDisplayScoreOptions,
  url?: string | null,
): number {
  const languageTier =
    copyLanguageTier(role, url, options) * COPY_LANGUAGE_TIER;
  const base = regionRank(semantics.region, options);
  if (isMarketplaceCoverRole(role)) {
    return languageTier + base + MARKETPLACE_COVER_LOCALE_PENALTY;
  }
  return languageTier + base;
}

/** Locale tier for a gallery row — used when deciding whether to keep a metadata pin. */
export function coverLocaleRankForAttachment(
  attachment: ScoredAttachmentInput,
  options?: AttachmentDisplayScoreOptions,
): number {
  return coverLocaleRank(
    attachmentSemantics(attachment),
    attachment.role,
    options,
    attachment.url,
  );
}

export function compareCoverDisplayRank<
  T extends {
    platformMismatchRank: number;
    typeRank: number;
    consensusRank: number;
    localeRankValue: number;
    platformMatchRank: number;
    provenanceRank: number;
    watermarkRank: number;
    shortestEdge: number;
    score: number;
    index: number;
  },
>(a: T, b: T): number {
  return (
    a.platformMismatchRank - b.platformMismatchRank ||
    a.typeRank - b.typeRank ||
    a.consensusRank - b.consensusRank ||
    a.platformMatchRank - b.platformMatchRank ||
    a.localeRankValue - b.localeRankValue ||
    a.provenanceRank - b.provenanceRank ||
    a.watermarkRank - b.watermarkRank ||
    b.score - a.score ||
    b.shortestEdge - a.shortestEdge ||
    a.index - b.index
  );
}

export function rankCoversForDisplay<T extends ScoredAttachmentInput>(
  attachments: T[],
  imageMetricsByUrl?: Map<string, AttachmentImageMetrics | null>,
  options?: AttachmentDisplayScoreOptions,
): T[] {
  // Couvertures qui s'écartent de l'accord visuel des sources (ADR-042).
  const consensusOutliers = coverConsensusOutlierUrls(attachments);
  const scored = attachments.map((attachment, index) => {
    const semantics = attachmentSemantics(attachment);
    const typeRank = coverDisplayTypeRank(semantics, attachment, options);

    const metrics = imageMetricsByUrl?.get(attachment.url);
    return {
      attachment,
      index,
      typeRank,
      // Image qu'un objet incompatible porte aussi : jamais avant une autre.
      consensusRank: attachment.sharedWith
        ? 2
        : consensusOutliers.has(attachment.url)
          ? 1
          : 0,
      platformMismatchRank: platformMismatchRank(
        attachment,
        options?.requestedPlatformKey,
      ),
      platformMatchRank: platformMatchRank(
        attachment,
        options?.requestedPlatformKey,
      ),
      localeRankValue: coverLocaleRank(
        semantics,
        attachment.role,
        options,
        attachment.url,
      ),
      provenanceRank: coverProvenanceRank(
        resolveCoverProvenance({
          provenance: attachment.coverProvenance,
        }),
      ),
      watermarkRank: attachment.watermarked === true ? 1 : 0,
      shortestEdge: shortestImageEdge(metrics),
      score:
        scoreAttachmentForDisplay(attachment, metrics, options) +
        (faceArtKindQuality(attachment.artKind) - 50),
    };
  });

  const bestByUrl = new Map<
    string,
    {
      attachment: T;
      score: number;
      index: number;
      typeRank: number;
      consensusRank: number;
      platformMismatchRank: number;
      platformMatchRank: number;
      localeRankValue: number;
      provenanceRank: number;
      watermarkRank: number;
      shortestEdge: number;
      sources: Set<string>;
      sourceLabels: Set<string>;
    }
  >();

  for (const entry of scored) {
    if (!entry.attachment.url) continue;
    const source = normalizeAttachmentSource(entry.attachment.source);
    const existing = bestByUrl.get(entry.attachment.url);
    if (!existing) {
      const sources = new Set<string>();
      const sourceLabels = new Set<string>();
      rememberAttachmentSource(
        { sources, sourceLabels },
        entry.attachment,
        source,
      );
      bestByUrl.set(entry.attachment.url, {
        ...entry,
        sources,
        sourceLabels,
      });
    } else {
      const mergedRole = mergeRolesByRegion(
        existing.attachment.role,
        entry.attachment.role,
        options,
      );

      const preferIncomingProvider =
        normalizeAttachmentSource(existing.attachment.source) === "user" &&
        source != null &&
        source !== "user";
      const keepExisting =
        !preferIncomingProvider && compareCoverDisplayRank(existing, entry) < 0;
      rememberAttachmentSource(existing, entry.attachment, source);

      const winner = keepExisting ? existing.attachment : entry.attachment;
      const mergedAttachment: T = {
        ...winner,
        role: mergedRole,
        source: preferredDisplaySource(
          winner.source,
          entry.attachment.source,
          existing.attachment.source,
        ),
        title:
          winner.title ||
          existing.attachment.title ||
          entry.attachment.title ||
          null,
        providerLabel:
          winner.providerLabel ||
          entry.attachment.providerLabel ||
          existing.attachment.providerLabel ||
          null,
      };

      bestByUrl.set(entry.attachment.url, {
        attachment: mergedAttachment,
        sources: existing.sources,
        sourceLabels: existing.sourceLabels,
        score: keepExisting ? existing.score : entry.score,
        index: keepExisting ? existing.index : entry.index,
        typeRank: keepExisting ? existing.typeRank : entry.typeRank,
        consensusRank: keepExisting
          ? existing.consensusRank
          : entry.consensusRank,
        platformMismatchRank: keepExisting
          ? existing.platformMismatchRank
          : entry.platformMismatchRank,
        platformMatchRank: keepExisting
          ? existing.platformMatchRank
          : entry.platformMatchRank,
        localeRankValue: keepExisting
          ? existing.localeRankValue
          : entry.localeRankValue,
        provenanceRank: keepExisting
          ? existing.provenanceRank
          : entry.provenanceRank,
        watermarkRank: keepExisting
          ? existing.watermarkRank
          : entry.watermarkRank,
        shortestEdge: keepExisting ? existing.shortestEdge : entry.shortestEdge,
      });
    }
  }

  return Array.from(bestByUrl.values())
    .map((entry) => {
      const sourceNames =
        entry.sourceLabels.size > 1
          ? Array.from(entry.sourceLabels)
          : entry.attachment.sourceNames;
      const attachment =
        sourceNames && sourceNames !== entry.attachment.sourceNames
          ? { ...entry.attachment, sourceNames }
          : entry.attachment;
      return {
        ...entry,
        attachment,
        score: entry.score + crossSourceConsensusBonus(entry.sources.size),
      };
    })
    .sort(compareCoverDisplayRank)
    .map((entry) => entry.attachment);
}

export function pickBestAcceptableCoverFromAttachments<
  T extends ScoredAttachmentInput,
>(
  attachments: T[],
  imageMetricsByUrl?: Map<string, AttachmentImageMetrics | null>,
  options?: AttachmentDisplayScoreOptions,
): string | null {
  const candidates = rankCoverGalleryAttachments(
    attachments,
    imageMetricsByUrl,
    options,
  );
  let best: { url: string; score: number; edge: number } | null = null;

  for (const attachment of candidates) {
    if (!attachment.url) continue;
    const metrics = imageMetricsByUrl?.get(attachment.url) ?? null;
    if (!isCoverResolutionAcceptable(metrics)) continue;

    const semantics = attachmentSemantics(attachment);
    if (isPhysicalNonCoverKind(semantics.kind)) {
      if (!(options?.preferDiscCover && isGameMediumKind(semantics.kind)))
        continue;
    } else if (
      !isCoverCandidateKind(semantics.kind) &&
      attachment.type !== "image" &&
      attachment.type !== "artwork"
    ) {
      continue;
    }

    const score = scoreAttachmentForDisplay(attachment, metrics, options);
    const edge = shortestImageEdge(metrics);
    if (
      !best ||
      score > best.score ||
      (score === best.score && edge > best.edge)
    ) {
      best = { url: attachment.url, score, edge };
    }
  }

  return best?.url ?? null;
}

export function pickBestCoverFromAttachments<T extends ScoredAttachmentInput>(
  attachments: T[],
  imageMetricsByUrl?: Map<string, AttachmentImageMetrics | null>,
  options?: AttachmentDisplayScoreOptions,
): string | null {
  const ranked = rankCoverGalleryAttachments(
    attachments,
    imageMetricsByUrl,
    options,
  );
  const preferred = ranked[0] ?? null;
  const preferredMetrics = preferred?.url
    ? (imageMetricsByUrl?.get(preferred.url) ?? null)
    : null;

  if (
    preferred?.url &&
    isCoverEligibleAttachmentType(preferred.type) &&
    isCoverResolutionAcceptable(preferredMetrics)
  ) {
    return preferred.url;
  }

  const acceptable = pickBestAcceptableCoverFromAttachments(
    attachments,
    imageMetricsByUrl,
    options,
  );
  if (acceptable) return acceptable;

  const fallback = ranked.find(
    (attachment) =>
      attachment.url && isCoverEligibleAttachmentType(attachment.type),
  );
  return fallback?.url ?? null;
}

/**
 * Pick the metadata default cover after scoring. A remote regional catalog
 * cover (Booknode FR, …) is kept even when a localized marketplace photo exists
 * in /uploads/.
 */
export function resolveStoredMetadataCoverUrl(
  scoredImageUrl: string | null,
  coverAttachments: ScoredAttachmentInput[],
  imageMetricsByUrl?: Map<string, AttachmentImageMetrics | null>,
  options?: AttachmentDisplayScoreOptions,
): string | null {
  if (!scoredImageUrl) return null;
  if (scoredImageUrl.startsWith("/uploads/")) return scoredImageUrl;

  const scoredAttachment = coverAttachments.find(
    (attachment) => attachment.url === scoredImageUrl,
  );
  if (scoredAttachment && !isWeakDisplayCoverPin(scoredAttachment)) {
    return scoredImageUrl;
  }

  const localized = coverAttachments.filter((attachment) =>
    attachment.url?.startsWith("/uploads/"),
  );
  if (localized.length === 0) return scoredImageUrl;

  return (
    pickBestCoverFromAttachments(localized, imageMetricsByUrl, options) ??
    scoredImageUrl
  );
}

/**
 * Score alone buries sleeve backs under a long TMDB poster tail (−320). Affiche
 * should still surface them: park each back right after the last front of the
 * same region (else after the whole front block).
 */
export function placeSleeveBacksAfterMatchingFronts<
  T extends ScoredAttachmentInput,
>(ranked: T[]): T[] {
  const fronts: T[] = [];
  const backs: T[] = [];
  for (const attachment of ranked) {
    if (attachmentSemantics(attachment).kind === "back") {
      backs.push(attachment);
    } else {
      fronts.push(attachment);
    }
  }
  if (backs.length === 0) return ranked;

  const remaining = [...backs];
  const result: T[] = [];

  for (let index = 0; index < fronts.length; index++) {
    const front = fronts[index]!;
    result.push(front);
    const region = attachmentSemantics(front).region;
    const nextRegion =
      index + 1 < fronts.length
        ? attachmentSemantics(fronts[index + 1]!).region
        : null;
    if (!region || region === nextRegion) continue;

    const matching: T[] = [];
    const kept: T[] = [];
    for (const back of remaining) {
      if (attachmentSemantics(back).region === region) matching.push(back);
      else kept.push(back);
    }
    remaining.length = 0;
    remaining.push(...kept);
    result.push(...matching);
  }

  // Preserve score order among leftovers (e.g. back with no matching front).
  return [...result, ...remaining];
}

/** Shared cover ordering for the default picker and gallery UIs. */
export function rankCoverGalleryAttachments<T extends ScoredAttachmentInput>(
  attachments: T[],
  imageMetricsByUrl?: Map<string, AttachmentImageMetrics | null>,
  options?: AttachmentDisplayScoreOptions,
): T[] {
  const coverCandidates: T[] = [];
  const galleryExtras: T[] = [];

  for (const attachment of attachments) {
    if (!attachment.url) continue;
    const semantics = attachmentSemantics(attachment);
    // Disc / support art belongs in the cover tab (picker + gallery). Default
    // ranking still puts box fronts first; preferDiscCover promotes discs.
    if (isGameMediumKind(semantics.kind)) {
      coverCandidates.push(attachment);
      continue;
    }
    // Sleeve backs (LDDb, LaunchBox, …) belong in Affiche too — scored low so
    // they trail fronts, but selectable / labeled "Dos · …".
    if (semantics.kind === "back") {
      coverCandidates.push(attachment);
      continue;
    }
    // Hardware loose: System Only / console shots compete as cover candidates.
    if (options?.preferSystemOnlyCover) {
      const title = (attachment.title || "").toLowerCase();
      if (
        /\bsystem\s*only\b/.test(title) ||
        /^loose$/.test(title.trim()) ||
        (/\bconsole\b/.test(title) && !/\bbox\b/.test(title))
      ) {
        coverCandidates.push(attachment);
        continue;
      }
    }
    if (isPhysicalNonCoverKind(semantics.kind)) continue; // spine
    if (isCoverCandidateKind(semantics.kind)) {
      coverCandidates.push(attachment);
      continue;
    }
    galleryExtras.push(attachment);
  }

  if (coverCandidates.length > 0) {
    return [
      ...placeSleeveBacksAfterMatchingFronts(
        rankCoversForDisplay(coverCandidates, imageMetricsByUrl, options),
      ),
      ...rankAttachmentsForDisplay(galleryExtras, imageMetricsByUrl, options),
    ];
  }

  return rankAttachmentsForDisplay(attachments, imageMetricsByUrl, options);
}

export const COVER_ATTACHMENT_TYPES = new Set(["cover", "artwork", "image"]);

/** Persist/read cover attachments in the same quality order used for imageUrl. */
export function reorderAttachmentsCoverFirst<T extends ScoredAttachmentInput>(
  attachments: T[],
  imageMetricsByUrl?: Map<string, AttachmentImageMetrics | null>,
  options?: AttachmentDisplayScoreOptions,
): T[] {
  const covers = attachments.filter((attachment) =>
    COVER_ATTACHMENT_TYPES.has(attachment.type),
  );
  const nonCovers = attachments.filter(
    (attachment) => !COVER_ATTACHMENT_TYPES.has(attachment.type),
  );
  if (covers.length === 0) return attachments;

  // Cover-picker ranking omits box backs / spines (and used to omit discs).
  // Re-append anything dropped so persist matches merge's trailing recovery —
  // otherwise LaunchBox disc/back/spine never reach Prisma Attachment rows.
  const rankedCovers = rankCoverGalleryAttachments(
    covers,
    imageMetricsByUrl,
    options,
  );
  const rankedUrls = new Set(
    rankedCovers.map((attachment) => attachment.url).filter(Boolean),
  );
  const omittedFromRanking = covers.filter(
    (attachment) => attachment.url && !rankedUrls.has(attachment.url),
  );
  return [...rankedCovers, ...omittedFromRanking, ...nonCovers];
}
