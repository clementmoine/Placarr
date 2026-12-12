/**
 * Scrape plan / ledger helpers (ptcgl.dev-inspired).
 *
 * - Persist CloudFront soft-ban cooldown across runs
 * - Skip stems already logged as CDN-unavailable (honest miss)
 * - Intersect wanted stems with on-disk CDN AssetManifest dumps when present
 * - Single-process lock file for CDN scrape
 */

import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

/*
  Soft-ban state is shared with the other packs that scrape a rate-limiting
  host — see `providers/shared/softban`. Re-exported so this module keeps the
  surface its callers already use.
*/
export {
  recordSoftbanFailure,
  softbanRemainingMs,
} from "@/providers/shared/softban";

import {
  buildCdnCatalogue,
  loadCdnManifestDump,
  type CdnCatalogue,
  type CdnManifestDump,
} from "./cdnManifest";
import { loadCdnCatalogueFromDurable } from "./durableCdnCatalogue";

/**
 * Load union of card-bundle asset names from dumped manifests under
 * ``cacheRoot/cdn-manifests/`` for the requested langs (+ optional bucket).
 */
export function loadCdnManifestDumps(
  cacheRoot: string,
  opts: { langs: readonly string[] },
): CdnManifestDump[] {
  const dir = path.join(cacheRoot, "cdn-manifests");
  if (!existsSync(dir)) return [];
  const langs = new Set(opts.langs.map((l) => l.toLowerCase()));
  let files: string[];
  try {
    files = readdirSync(dir);
  } catch {
    return [];
  }
  const dumps: CdnManifestDump[] = [];
  for (const name of files) {
    if (!name.startsWith("manifest_") || !name.endsWith(".json")) continue;
    const dump = loadCdnManifestDump(path.join(dir, name));
    if (!dump) continue;
    if (!langs.has(dump.locale.toLowerCase())) continue;
    dumps.push(dump);
  }
  return dumps;
}

/**
 * Full catalogue across **every** dumped bucket — the authoritative list of
 * what the CDN serves, plus each bundle's bucket.
 */
export function loadCdnCatalogue(
  cacheRoot: string,
  opts: {
    langs: readonly string[];
    includeThumbnails?: boolean;
    /** When set, durable fallback must match this CDN target fingerprint. */
    fingerprint?: string | null;
  },
): CdnCatalogue {
  const dumps = loadCdnManifestDumps(cacheRoot, opts);
  if (dumps.length) {
    return buildCdnCatalogue(dumps, {
      langs: opts.langs,
      includeThumbnails: opts.includeThumbnails,
    });
  }
  // Staging manifests purged → compact catalogue under pack logs/.
  const packRoot =
    path.basename(cacheRoot) === "staging"
      ? path.dirname(cacheRoot)
      : cacheRoot;
  return loadCdnCatalogueFromDurable(packRoot, opts.fingerprint);
}
