import { isBarcodePlaceholderItemName } from "@/core/collect/placeholderName";
import { isMetadataTitleAligned } from "@/core/enrich/titleMatching";

import {
  hasCatalogReferenceListingNoise,
  pickBestCatalogDisplayTitle,
} from "./displayScore";
import { METADATA_TITLE_ALIGN_FLOOR } from "@/core/enrich/titles/identityThresholds";
import { normalizeApostrophes } from "@/lib/text/fold";

export function shouldRefineCatalogDisplayTitle(
  title: string,
  barcode?: string | null,
): boolean {
  const trimmed = title.trim();
  if (!trimmed) return false;

  return (
    hasCatalogReferenceListingNoise(trimmed) ||
    isBarcodePlaceholderItemName(trimmed, barcode)
  );
}

export function refineCatalogDisplayTitle(
  preliminaryTitle: string,
  candidates: Array<string | null | undefined>,
  barcode?: string | null,
): string {
  const trimmed = normalizeApostrophes(preliminaryTitle).trim();
  if (!trimmed) return preliminaryTitle;

  if (!shouldRefineCatalogDisplayTitle(trimmed, barcode)) {
    return trimmed;
  }

  const resolvedBarcode = barcode ?? trimmed;
  const isBarcodePlaceholder = isBarcodePlaceholderItemName(
    trimmed,
    resolvedBarcode,
  );
  // Retailer SKU noise on the preliminary title (e.g. "… FR KikiGagne?SKU")
  // must not require alignment against clean aliases — the noise tokens fail
  // series-suffix / fragment gates even when the editorial core matches.
  const hasListingNoise = hasCatalogReferenceListingNoise(trimmed);

  const nonEmpty = candidates.filter((candidate): candidate is string =>
    Boolean(candidate?.trim()),
  );
  const filtered =
    isBarcodePlaceholder || hasListingNoise
      ? nonEmpty.filter(
          (candidate) =>
            !isBarcodePlaceholderItemName(candidate, resolvedBarcode) &&
            !hasCatalogReferenceListingNoise(candidate),
        )
      : nonEmpty.filter(
          (candidate) =>
            isMetadataTitleAligned(
              { title: candidate },
              [trimmed],
              METADATA_TITLE_ALIGN_FLOOR,
            ) ||
            isMetadataTitleAligned(
              { title: trimmed },
              [candidate],
              METADATA_TITLE_ALIGN_FLOOR,
            ),
        );

  return pickBestCatalogDisplayTitle(filtered) ?? trimmed;
}

export function resolveMetadataDisplayTitle(
  metadata: {
    title?: string | null;
    aliases?: string[] | null;
    regionalTitles?: Array<{ text: string }> | null;
  },
  barcode?: string | null,
): string | undefined {
  const preliminary = metadata.title?.trim();
  if (!preliminary) return undefined;

  const candidates = [
    preliminary,
    ...(metadata.aliases || []),
    ...(metadata.regionalTitles || []).map((entry) => entry.text),
  ];

  return refineCatalogDisplayTitle(preliminary, candidates, barcode);
}
