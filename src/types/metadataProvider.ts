import type { AttachmentType } from "@/generated/prisma/browser";

import type { FieldEvidenceInput } from "@/core/enrich/evidence";
import type { MetadataObservation } from "@/types/metadataObservation";

export interface MetadataAttachment {
  type: AttachmentType;
  title?: string;
  duration?: number;
  url: string;
  role?: string;
  source?: string;
  /**
   * Factual source context of a cover image (catalog / listing_photo /
   * user_photo). Unlike the trait flags below this IS persisted: it is derived
   * from the provider's original image URL, which is rewritten to a local path on
   * download, so it cannot be recomputed on load. See
   * `@/core/enrich/media/coverProvenance`.
   */
  coverProvenance?: string;
  /**
   * Platform this cover belongs to, derived from the provider's original image URL
   * (ScreenScraper `systemeid`, hdjv `/PS3/` path, …). Persisted like
   * `coverProvenance` because localization rewrites the URL and drops the signal.
   * See `@/core/enrich/media/attachmentDisplayScore`.
   */
  platformKey?: string;
  /**
   * Image metrics measured once at enrichment (sharp) and persisted, so the
   * read-time cover ranking can sort by resolution + exposure without
   * re-decoding files. See `@/core/enrich/media/attachmentDisplayScore`.
   */
  width?: number;
  height?: number;
  meanLuminance?: number;
  darkPixelRatio?: number;
  /**
   * Public proof URL for this image (dump page, Wayback, official CDN).
   * Persisted on `Attachment.sourceUrl` — Affiche chips link here.
   */
  sourceUrl?: string | null;
  /**
   * Face/cover kind stamped at ingest (`dump` / `corrected` / `reconstructed`…).
   * Ranking reads this — never re-parses the basename. See `faceArtMeta`.
   */
  artKind?: string | null;
  /** Dig knows this art carries SAMPLE/DEMO/site overlay watermark. */
  watermarked?: boolean | null;
  /**
   * dHash 64 bits (chaîne binaire) de l'image locale, posé au stockage et
   * persisté : accord visuel des sources (ADR-042).
   */
  perceptualHash?: string | null;
  /** Autre objet qui porte la même couverture : jamais couverture (ADR-042). */
  sharedWith?: string | null;
  /**
   * Provider-derived display fields, computed from `source` server-side so the
   * client-safe scorer/label formatter can read them. Not persisted (recomputed
   * on load). See `@/core/catalog/sourceTraits`.
   */
  isFullWrapCoverSource?: boolean;
  isGameMediaGallerySource?: boolean;
  isMusicGallerySource?: boolean;
  isCanonicalCoverSource?: boolean;
  /** Retail catalog titles may differ from the product title; filter on shelf. */
  retailCatalogImageTitlesSource?: boolean;
  /** Catalog/database cover rows carry a resolved product title. */
  catalogCoverTitlesSource?: boolean;
  providerImageScoreAdjustment?: number;
  providerLabel?: string;
  /**
   * Contributor sources when several providers share this image URL.
   * Display-only (recomputed on load / ranking).
   */
  sourceNames?: string[];
}

export interface MetadataFact {
  kind: string;
  label: string;
  value: string;
  url?: string;
  unit?: string;
  source?: string;
  sourceNames?: string[];
  confidence?: number;
  priority?: number;
  /**
   * Provider-derived display fields, computed from `source`/`label` server-side so
   * the client can filter facts without importing the registry. Not persisted
   * (recomputed on load). See `@/core/catalog/sourceTraits`.
   */
  isBoardGameRatingSource?: boolean;
  isPcSpecificFact?: boolean;
  isDigitalStorefrontSource?: boolean;
  isHowLongToBeatSource?: boolean;
  providerLabel?: string;
}

export interface MetadataResult {
  title?: string;
  platformKey?: string;
  barcode?: string | null;
  authors?: { name: string; imageUrl?: string | null }[];
  publishers?: { name: string; imageUrl?: string | null }[];
  duration?: number;
  pageCount?: number;
  tracksCount?: number;
  description?: string;
  releaseDate?: string;
  imageUrl?: string;
  /** Computed wide hero/background image (quality-ranked), distinct from the cover. */
  heroImageUrl?: string;
  attachments?: MetadataAttachment[];
  aliases?: string[];
  regionalTitles?: { region?: string; text: string }[];
  /**
   * Record ids keyed by provider id, plus cross-provider namespaces like
   * `imdb`. Deliberately an index signature: enumerating the providers here
   * added nothing (the signature already accepted any key) and made core
   * carry a list to update on every new provider.
   */
  externalIds?: {
    imdb?: string | null;
    [key: string]: string | null | undefined;
  };
  facts?: MetadataFact[];
  observations?: MetadataObservation[];
  observationSchemaVersion?: string;
  fieldEvidence?: FieldEvidenceInput[];
  lastFetched?: string;
}
