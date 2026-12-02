import {
  hasUnrequestedVariantMarker,
  isMetadataTitleAligned,
} from "@/core/enrich/titleMatching";
import { volumeNumberFromTitle } from "@/core/enrich/titles/volumeNumber";
import { METADATA_TITLE_ALIGN_FLOOR } from "@/core/enrich/titles/identityThresholds";

export function isCandidateAligned(query: string, title: string): boolean {
  if (hasUnrequestedVariantMarker(query, title)) return false;
  const queryIssue = volumeNumberFromTitle(query);
  const titleIssue = volumeNumberFromTitle(title);
  if (queryIssue && titleIssue && queryIssue !== titleIssue) return false;
  if (isMetadataTitleAligned({ title }, [query], METADATA_TITLE_ALIGN_FLOOR))
    return true;
  const subtitle = title
    .split(/\s*:\s*/)
    .slice(1)
    .join(": ")
    .trim();
  return Boolean(
    subtitle &&
    isMetadataTitleAligned(
      { title: subtitle },
      [query],
      METADATA_TITLE_ALIGN_FLOOR,
    ),
  );
}
