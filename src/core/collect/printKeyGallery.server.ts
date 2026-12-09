/**
 * Server-only printKey gallery filter — uses registry `printGames` so remote
 * HTTPS covers from another TCG (name-substring contamination) are dropped on
 * persist / API preview. Do not import from Client Components.
 */
import {
  getProviderModule,
  providerIdForSourceToken,
} from "@/core/catalog/catalog";
import {
  filterAttachmentsForPrintKey as filterGalleryAttachments,
  filterMetadataForPrintKey as filterGalleryMetadata,
  isPrintGalleryPassthroughSource,
} from "@/core/collect/printKeyGallery";

function attachmentBelongsViaRegistry(
  attachment: { source?: string | null; url?: string | null },
  game: string,
): boolean {
  const raw = attachment.source?.trim();
  if (!raw || isPrintGalleryPassthroughSource(raw)) return true;

  const providerId = providerIdForSourceToken(raw);
  const mdl = getProviderModule(providerId);
  const printGames = mdl?.printGames;
  // Non-print providers (retailers, scans, …) stay — only drop providers that
  // claim a different card game.
  if (!printGames?.length) return true;
  return printGames.some(
    (printGame) => printGame.trim().toLowerCase() === game,
  );
}

export function filterAttachmentsForPrintKey<
  T extends {
    source?: string | null;
    type?: string | null;
    url?: string | null;
  },
>(attachments: readonly T[] | null | undefined, printKey?: string | null): T[] {
  return filterGalleryAttachments(
    attachments,
    printKey,
    attachmentBelongsViaRegistry,
  );
}

export const filterMetadataForPrintKey: typeof filterGalleryMetadata = (
  metadata,
  printKey,
) => filterGalleryMetadata(metadata, printKey, attachmentBelongsViaRegistry);

export { metadataForPrintKeyImagePicker } from "@/core/collect/printKeyGallery";
