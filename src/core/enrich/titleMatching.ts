/**
 * Title matching facade — implementation lives in titles/* leaves.
 * Public import path `@/core/enrich/titleMatching` stays stable.
 */

export {
  collectCanonicalFallbackNames,
  orderFallbackNamesForLocale,
  buildGameMetadataFallbackNames,
  buildRequestedTitleFallbackVariants,
  buildMetadataAlignmentNames,
  buildGameMetadataSearchQueries,
  buildHardwareMetadataSearchQueries,
} from "@/core/enrich/titles/metadataSearchQueries";

export { catalogEditionIdentityMismatch } from "@/core/enrich/titles/editionIdentity";

export { gameProductIdentityMismatch } from "@/core/enrich/titles/variantIdentity";

export { catalogAttachmentTitleConflicts } from "@/core/enrich/titles/attachmentTitleConflicts";

export {
  catalogLabelSimilarity,
  metadataTitleSimilarity,
} from "@/core/enrich/titles/titleSimilarity";

export {
  franchiseLeadTokens,
  franchiseLeadTokensConflict,
} from "@/core/enrich/titles/franchiseLead";

export {
  isMetadataTitleAligned,
  isGenericTitleFragment,
  shouldRecheckMetadataMatch,
  findBetterMetadataMatch,
  metadataTitleMatchScore,
  descriptionMatchesRequestedTitle,
  hasUnrequestedVariantMarker,
  hasUnrequestedSeriesSuffixToken,
  BARCODE_CONFIRMED_TITLE_FLOOR,
  METADATA_TITLE_ALIGN_FLOOR,
} from "@/core/enrich/titles/metadataTitleAlign";

export { distinctiveTokenCoverage } from "@/core/enrich/titles/catalogTitleTokens";
export { attachmentTitleMediaTypeConflicts } from "@/core/enrich/titles/attachmentMediaTypeConflicts";
export { albumSpecificDistinctiveTokens } from "@/core/enrich/titles/albumSubtitleConflicts";
export {
  extractBaseTitleVariant,
  isGameEditionVariant,
} from "@/core/enrich/titles/gameEditionVariant";
export { franchiseSequelNumbersConflict } from "@/core/enrich/titles/franchiseSequel";
export { supplementGameEditionMetadata } from "@/core/enrich/titles/gameEditionSupplement";
