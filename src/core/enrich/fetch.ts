import type { MediaType } from "@/types/providerRegistry";
import type { MetadataResult } from "@/types/metadataProvider";
import { isMediaType } from "@/core/enrich/selection";
import { CACHED_FICHE_MERGE_KEY } from "@/core/enrich/internalMergeKeys";
import {
  prepareMetadataFetchRun,
  type FetchMetadataOptions,
} from "@/core/enrich/fetchRun";
import {
  runLocalAndApiPass,
  runScrapePass,
  runSecondaryPass,
} from "@/core/enrich/fetchPasses";
import {
  finalizeMetadataFetch,
  runFallbackPass,
  runRecheckPasses,
} from "@/core/enrich/fetchClosingPasses";

export type { FetchMetadataOptions } from "@/core/enrich/fetchRun";

/**
 * Fiche d'un objet par consensus des sources : catalogues locaux et sources
 * API, puis scrape, sources secondaires, repli par noms, recontrôle et fusion.
 * Passes d'ouverture dans `fetchPasses.ts`, de clôture dans
 * `fetchClosingPasses.ts` ; l'état partagé du passage dans `fetchRun.ts`.
 */
export async function fetchMetadata(
  name: string,
  type: MediaType,
  barcode?: string | null,
  platform?: string | null,
  options?: FetchMetadataOptions,
): Promise<MetadataResult | null> {
  const run = await prepareMetadataFetchRun(
    name,
    type,
    barcode,
    platform,
    options,
  );
  await runLocalAndApiPass(run);
  const scrape = await runScrapePass(run);
  await runSecondaryPass(run, scrape);

  const { byProvider, seededActiveResults, storedMetadata } = run;
  const hasAnyResult = Array.from(byProvider.values()).some(
    (res) => res !== null,
  );
  if (!hasAnyResult) {
    // Force-refresh with a complete seed and no pinned scrapes/API pins to hit.
    return seededActiveResults[0] ?? null;
  }

  if (storedMetadata) {
    byProvider.set(CACHED_FICHE_MERGE_KEY, storedMetadata);
  }

  const final = await runFallbackPass(run);
  await runRecheckPasses(run, final);
  return finalizeMetadataFetch(run, final);
}

export async function fetchMetadataByType(
  name: string,
  type: string,
  barcode?: string | null,
  platform?: string | null,
  options?: FetchMetadataOptions,
): Promise<MetadataResult | null> {
  if (!isMediaType(type)) return null;
  return fetchMetadata(name, type, barcode, platform, options);
}

export {
  consoleShelfRejectsWebOnlyGameMetadata,
  shouldFetchMarketplaceListingInStage2,
  shouldSkipRedundantBookScrapeRound,
} from "@/core/enrich/metadataFetchGating";
export {
  mergeMetadata,
  preferRequestedDisplayTitle,
} from "@/core/enrich/merge";
