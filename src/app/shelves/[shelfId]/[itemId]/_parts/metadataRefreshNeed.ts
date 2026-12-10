import { isItemEnriching } from "@/core/collect/enrichment";
import { parseMetadataFactsJson } from "@/core/enrich/factsJson";
import type { DetailFact } from "@/core/enrich/facts/playerFacts";
import {
  hasDetailMetadataAttachments,
  hasGameMediaGalleryAttachment,
  isMissingBookGallery,
  isMissingGameMediaGallery,
  isMissingMusicGallery,
} from "@/core/enrich/media/galleries";

import { isDisplayableAgeRatingFact } from "./itemDetailFacts";

const ENRICHMENT_FEATURE_RELEASE = new Date("2026-06-16T17:30:00.000Z");
const GAME_AGE_RATING_FEATURE_RELEASE = new Date("2026-06-18T08:00:00.000Z");
const HLTB_COMPLETION_FEATURE_RELEASE = new Date("2026-06-19T09:29:04.000Z");
export const METADATA_REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

type RefreshNeedItem = {
  barcode?: string | null;
  metadataId?: string | null;
  createdAt?: string | Date | null;
  metadata?: {
    facts?: unknown;
    attachments?: unknown;
    lastFetched?: string | Date | null;
  } | null;
};

export type MetadataRefreshNeed = {
  /** Une raison indépendante du temps de redemander la fiche. */
  needsRefresh: boolean;
  /** Échéance de fraîcheur (ms epoch), comparée à `Date.now()` par l'appelant. */
  staleAfterMs: number | null;
};

/**
 * Faut-il redemander la fiche de cet objet ? Pure : renvoie les raisons qui ne
 * dépendent pas de l'heure et l'échéance de fraîcheur ; `Date.now()` reste chez
 * l'appelant (règle react-hooks/purity).
 */
export function metadataRefreshNeed(
  item: RefreshNeedItem | null | undefined,
  shelf: { name?: string | null; type?: string | null } | null | undefined,
  canRefresh: boolean,
): MetadataRefreshNeed {
  if (!canRefresh) {
    return { needsRefresh: false, staleAfterMs: null };
  }
  if (!item?.metadataId || !item.metadata) {
    return {
      needsRefresh: isItemEnriching(item) && Boolean(item?.barcode),
      staleAfterMs: null,
    };
  }
  const metadata = item.metadata;
  const facts = parseMetadataFactsJson<DetailFact>(metadata.facts);
  const attachments = Array.isArray(metadata.attachments)
    ? metadata.attachments
    : [];
  const canEvaluateGalleryRefresh = hasDetailMetadataAttachments(metadata);
  const lastFetched = metadata.lastFetched
    ? new Date(metadata.lastFetched)
    : null;
  const hasValidLastFetched =
    !!lastFetched && !Number.isNaN(lastFetched.getTime());
  const isPreEnrichmentMetadata =
    facts.length === 0 &&
    (!hasValidLastFetched || lastFetched < ENRICHMENT_FEATURE_RELEASE);
  const isBeforeCurrentEnrichment =
    !hasValidLastFetched || lastFetched < ENRICHMENT_FEATURE_RELEASE;
  const hasHowLongToBeat = facts.some(
    (fact) =>
      ["duration", "completion-time", "time-to-beat"].includes(fact.kind) &&
      fact.isHowLongToBeatSource,
  );
  const hasHowLongToBeatCompletion = facts.some(
    (fact) =>
      (fact.kind === "completion-time" ||
        (fact.kind === "time-to-beat" &&
          fact.label.toLowerCase().includes("compl"))) &&
      fact.isHowLongToBeatSource,
  );
  const hasGameMediaGallery = hasGameMediaGalleryAttachment(attachments);
  const hasRating = facts.some((fact) => fact.kind === "rating");
  const hasDisplayableAgeRating = facts.some((fact) =>
    isDisplayableAgeRatingFact(fact, shelf?.name),
  );
  const isBeforeGameAgeRatingEnrichment =
    !hasValidLastFetched || lastFetched < GAME_AGE_RATING_FEATURE_RELEASE;
  const isBeforeHltbCompletionEnrichment =
    !hasValidLastFetched || lastFetched < HLTB_COMPLETION_FEATURE_RELEASE;
  const isMissingGameEnrichment =
    canEvaluateGalleryRefresh &&
    shelf?.type === "games" &&
    isBeforeCurrentEnrichment &&
    (!hasHowLongToBeat || !hasGameMediaGallery || !hasRating);
  const isMissingGameAgeRating =
    shelf?.type === "games" &&
    isBeforeGameAgeRatingEnrichment &&
    !hasDisplayableAgeRating;
  const isMissingHltbCompletion =
    shelf?.type === "games" &&
    isBeforeHltbCompletionEnrichment &&
    hasHowLongToBeat &&
    !hasHowLongToBeatCompletion;
  const isMissingMusicGalleryRefresh =
    canEvaluateGalleryRefresh &&
    shelf?.type === "musics" &&
    isMissingMusicGallery("musics", item?.barcode, attachments);
  const isMissingBookGalleryRefresh =
    canEvaluateGalleryRefresh &&
    shelf?.type === "books" &&
    isMissingBookGallery("books", item?.barcode, attachments);
  const isMissingGameGalleryRefresh =
    canEvaluateGalleryRefresh &&
    shelf?.type === "games" &&
    isMissingGameMediaGallery("games", item?.barcode, attachments);
  return {
    needsRefresh:
      isPreEnrichmentMetadata ||
      isMissingGameEnrichment ||
      isMissingGameAgeRating ||
      isMissingHltbCompletion ||
      isMissingMusicGalleryRefresh ||
      isMissingBookGalleryRefresh ||
      isMissingGameGalleryRefresh,
    staleAfterMs: hasValidLastFetched
      ? lastFetched.getTime() + METADATA_REFRESH_TTL_MS
      : null,
  };
}
