/**
 * Attachment display scoring facade — implementation in focused media leaves.
 */
export type {
  AttachmentImageMetrics,
  ScoredAttachmentInput,
  AttachmentDisplayScoreOptions,
  AttachmentDisplayScoreDetails,
} from "@/core/enrich/media/attachmentDisplayTypes";
export {
  isDiscOrSupportCoverCandidate,
  isDiscCoverAttachment,
  deriveAttachmentPlatformKeyFromUrl,
  isAttachmentCoverPlatformMismatch,
  coverListHasShelfPlatformSignal,
  coverListHasShelfCompatibleBoxCover,
  isCoverAmbiguousForShelfPlatform,
  shouldSuppressCoverOnPlatformShelf,
  shouldShowCoverAttachmentOnShelf,
} from "@/core/enrich/media/attachmentPlatformGate";
export {
  explainAttachmentScoreForDisplay,
  scoreAttachmentForDisplay,
  rankAttachmentsForDisplay,
  pickBestDisplayImageUrl,
  pickBestBackgroundFromAttachments,
} from "@/core/enrich/media/attachmentDisplayScoring";
export {
  isWeakDisplayCoverPin,
  coverLocaleRankForAttachment,
  rankCoversForDisplay,
  pickBestCoverFromAttachments,
  resolveStoredMetadataCoverUrl,
  rankCoverGalleryAttachments,
  reorderAttachmentsCoverFirst,
} from "@/core/enrich/media/coverDisplayRank";
