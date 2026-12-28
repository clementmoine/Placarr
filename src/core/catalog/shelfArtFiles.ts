import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import sharp, { type Sharp } from "sharp";

import { writeFileAtomic } from "@/lib/fs/writeFileAtomic";
import { httpGet } from "@/lib/http/httpClient";
import { knownProbeAbsence, noteProbeOutcome } from "@/lib/http/probeAbsences";
import { dataRoot } from "@/lib/runtimeData";
import type { ShelfArtSuggestion } from "@/types/providerModule";

import type { shelfArtOriginFor } from "./shelfArtOrigins";
import { createLog } from "@/lib/log";

const shelfArtLog = createLog("Shelf art");

const FILE_KEY = /^[a-f0-9]{64}$/;
const DOWNLOAD_BATCH_SIZE = 4;
/**
 * Un logo peut être très grand sans être lourd : un SVG de 7 ko déclare
 * 10 883 × 5 096. La limite n'écarte que les images démesurées.
 */
const MAX_PIXELS = 100_000_000;
type Artwork = Pick<ShelfArtSuggestion, "url" | "previewUrl">;

function normalizedUrl(rawUrl: string): string {
  return URL.parse(rawUrl)?.href ?? rawUrl;
}

export function shelfArtFileKey(rawUrl: string): string {
  return createHash("sha256").update(normalizedUrl(rawUrl)).digest("hex");
}

/**
 * Visuel que sa source n'a plus (404) ou sert dans un fichier illisible,
 * constaté depuis moins de 30 jours : le redemander n'y changerait rien.
 */
export function shelfArtKnownMissing(rawUrl: string): boolean {
  return knownProbeAbsence(normalizedUrl(rawUrl));
}

/** Ouvre un visuel d'étagère : la même limite de taille partout. */
export function openShelfArt(input: Buffer): Sharp {
  return sharp(input, { limitInputPixels: MAX_PIXELS });
}

export function shelfArtFilePath(
  key: string,
  kind: "previews" | "originals",
): string | null {
  if (!FILE_KEY.test(key)) return null;
  return path.join(
    dataRoot(),
    "shelf-art",
    kind,
    `${key}${kind === "previews" ? ".webp" : ".img"}`,
  );
}

/** Adresse interne qui importe une image affichée directement depuis son CDN. */
export function shelfArtImportUrl(url: string): string {
  return `/api/shelves/art/file?url=${encodeURIComponent(url)}`;
}

function thumbnailFor(buffer: Buffer): Promise<Buffer> {
  return openShelfArt(buffer)
    .resize({
      width: 384,
      height: 192,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp()
    .toBuffer();
}

async function cacheArtwork(
  rawUrl: string,
  previewUrls: Set<string>,
  allowDownload: boolean,
  readCache: (url: string) => Buffer | undefined,
  suppliedFile: string | undefined,
  headersFor: (url: string) => Record<string, string>,
  originFor: typeof shelfArtOriginFor,
  signal?: AbortSignal,
): Promise<void> {
  const allowed = originFor(rawUrl);
  if (!allowed) throw new Error("Unexpected shelf artwork URL");
  const { url, origin } = allowed;
  const original = shelfArtFilePath(shelfArtFileKey(url.href), "originals")!;
  const needsDownload = !existsSync(original);
  const previews = [...previewUrls]
    .map((src) => ({
      src,
      file: shelfArtFilePath(shelfArtFileKey(src), "previews")!,
    }))
    .filter(({ file }) => !existsSync(file) || (suppliedFile && needsDownload));
  if (!needsDownload && !previews.length) return;

  let buffer = needsDownload ? readCache(url.href) : readFileSync(original);
  if (suppliedFile && needsDownload) buffer = readFileSync(suppliedFile);
  let downloadError: unknown;
  let servedAsImage = false;
  if (!buffer && allowDownload) {
    try {
      const { data, headers } = await httpGet<ArrayBuffer>(url.href, {
        responseType: "arraybuffer",
        // Un 404 est une réponse : retenu, pas redemandé à chaque Sync.
        probe: true,
        minIntervalMs: origin.minIntervalMs,
        maxRedirects: 0,
        maxContentLength: 20 * 1024 * 1024,
        challengeFallback: false,
        timeout: 12_000,
        signal,
        // Referer déclaré par la source qui sert ce CDN (registre).
        headers: headersFor(url.href),
      });
      buffer = Buffer.from(data);
      servedAsImage = String(headers?.["content-type"]).startsWith("image/");
    } catch (error) {
      downloadError = error;
    }
  }

  if (!buffer) {
    signal?.throwIfAborted();
    for (const { src, file } of previews) {
      const cached = readCache(src);
      if (cached) writeFileAtomic(file, await thumbnailFor(cached));
    }
    throw downloadError ?? new Error("Original unavailable in local cache");
  }

  const thumbnail = await thumbnailFor(buffer).catch((error: unknown) => {
    // Une vraie image, mais illisible : elle le restera. Une page HTML à sa
    // place est une panne du site, à retenter.
    if (servedAsImage) noteProbeOutcome(url.href, true);
    throw error;
  });
  signal?.throwIfAborted();
  if (needsDownload) writeFileAtomic(original, buffer);
  for (const { file } of previews) writeFileAtomic(file, thumbnail);
}

export async function syncShelfArtFiles(
  artwork: readonly Artwork[],
  signal?: AbortSignal,
  suppliedFiles?: ReadonlyMap<string, string>,
): Promise<number> {
  if (!artwork.length) return 0;
  // Chargés à l'appel : le registre importe les providers qui importent ce
  // module (cycle au chargement sinon).
  const { findCachedRemoteImageUpload } =
    await import("@/core/enrich/media/remoteImageDiskCache");
  const { remoteImageRequestHeaders } =
    await import("@/core/enrich/media/remoteProxy");
  const { shelfArtOriginFor } = await import("./shelfArtOrigins");
  const readCache = (url: string) => {
    const cached = findCachedRemoteImageUpload(url);
    const hash = createHash("md5").update(url).digest("hex");
    return cached && path.parse(cached.absolutePath).name === hash
      ? cached.buffer
      : undefined;
  };
  const grouped = new Map<string, Set<string>>();
  for (const { url, previewUrl } of artwork) {
    const previews = grouped.get(url) ?? new Set<string>();
    previews.add(previewUrl || url);
    grouped.set(url, previews);
  }
  const assets = [...grouped];
  let failures = 0;
  let accessDenied = false;
  for (let offset = 0; offset < assets.length; offset += DOWNLOAD_BATCH_SIZE) {
    signal?.throwIfAborted();
    const results = await Promise.allSettled(
      assets
        .slice(offset, offset + DOWNLOAD_BATCH_SIZE)
        .map(([url, previews]) =>
          cacheArtwork(
            url,
            previews,
            !accessDenied && !suppliedFiles,
            readCache,
            suppliedFiles?.get(url),
            remoteImageRequestHeaders,
            shelfArtOriginFor,
            signal,
          ),
        ),
    );
    signal?.throwIfAborted();
    for (const [index, result] of results.entries()) {
      if (result.status === "fulfilled") continue;
      failures++;
      const error = result.reason as
        { message?: string; response?: { status?: number } } | undefined;
      if (error?.response?.status === 403 || error?.response?.status === 429)
        accessDenied = true;
      if (failures <= 5)
        shelfArtLog.warn(
          `Image download failed: ${assets[offset + index][0]}`,
          error?.message,
        );
    }
  }
  return failures;
}
