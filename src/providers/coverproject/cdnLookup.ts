import { detectPlatformKey } from "@/core/identify/query";
import { getCoverProjectPlatformSpecs } from "@/core/identify/platforms/platforms";
import { remoteAssetExists } from "@/lib/http/assetExists";
import { foldDiacritics } from "@/lib/text/fold";
import { CHROME_USER_AGENT } from "@/lib/http/userAgents";

const CDN_BASE = "https://coverproject.sfo2.cdn.digitaloceanspaces.com";
const CDN_REFERER = "https://www.thecoverproject.net/";

const REGION_SUFFIXES = ["", "_us", "_eu", "_pal", "_jp", "_wor", "_ntsc"];
/**
 * Le CDN ne sert que des `_thumb` : sur les 43 jaquettes trouvées en base, le
 * `_cover` (essayé en premier) n'a jamais existé — deux fois plus d'essais pour
 * rien.
 */
const IMAGE_SUFFIX = "thumb";
/** Essais lancés ensemble ; le premier trouvé dans l'ordre l'emporte. */
const CDN_PROBE_BATCH = 4;

export function slugCoverProjectTitle(value: string): string {
  return foldDiacritics(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .trim();
}

export function stripLeadingArticles(value: string): string {
  return value
    .replace(/\b(the|a|an|le|la|les|l')\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function resolveCoverProjectPlatformKey(
  name: string,
  platformName: string,
): string | null {
  return (
    detectPlatformKey(platformName) ||
    detectPlatformKey(name) ||
    detectPlatformKey(`${name} ${platformName}`)
  );
}

export function buildCoverProjectCdnCandidates(
  name: string,
  platformName: string,
): string[] {
  const platformKey = resolveCoverProjectPlatformKey(name, platformName);
  const specs = getCoverProjectPlatformSpecs(platformKey);
  if (specs.length === 0) return [];

  const titleSlugs = Array.from(
    new Set(
      [name, stripLeadingArticles(name)]
        .map(slugCoverProjectTitle)
        .filter(Boolean),
    ),
  );

  const urls: string[] = [];
  const seen = new Set<string>();

  for (const spec of specs) {
    for (const titleSlug of titleSlugs) {
      for (const region of REGION_SUFFIXES) {
        const fileName = `${spec.prefix}${titleSlug}${region}_${IMAGE_SUFFIX}.jpg`;
        const url = `${CDN_BASE}/${spec.folder}/${fileName}`;
        if (seen.has(url)) continue;
        seen.add(url);
        urls.push(url);
      }
    }
  }

  return urls;
}

function cdnAssetExists(url: string): Promise<boolean> {
  return remoteAssetExists(url, {
    headers: {
      "User-Agent": CHROME_USER_AGENT,
      Referer: CDN_REFERER,
      Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
    },
    timeoutMs: 8000,
  });
}

export async function fetchCoverFromCoverProjectCdn(
  name: string,
  platformName: string,
): Promise<string | null> {
  const candidates = buildCoverProjectCdnCandidates(name, platformName);
  for (let start = 0; start < candidates.length; start += CDN_PROBE_BATCH) {
    const batch = candidates.slice(start, start + CDN_PROBE_BATCH);
    const found = await Promise.all(batch.map(cdnAssetExists));
    const index = found.indexOf(true);
    if (index >= 0) return batch[index];
  }
  return null;
}
