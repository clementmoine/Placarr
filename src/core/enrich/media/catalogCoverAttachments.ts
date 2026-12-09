import type { MetadataAttachment } from "@/types/metadataProvider";

export function catalogCoverAttachments(
  url: string | null | undefined,
  evidence: Pick<MetadataAttachment, "title" | "role" | "source" | "sourceUrl">,
): MetadataAttachment[] | undefined {
  return url ? [{ type: "cover", url, ...evidence }] : undefined;
}
