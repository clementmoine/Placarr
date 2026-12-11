import { isAllowedNextImageRemoteUrl } from "@/core/enrich/media/nextImageRemoteGuard";
import { createTtlCache, type TtlCache } from "@/lib/cache";

/**
 * Caches bornés (audit du 11 décembre) : ils gardaient chaque texture décodée
 * pour toujours, et la mémoire d'un onglet qui parcourt beaucoup de cartes
 * brillantes grossissait sans limite (cf. plantages iOS,
 * docs/scan_mobile_memoire.md). Une entrée évincée est seulement lâchée, pas
 * fermée : un rendu peut encore tenir son image.
 */
export const FOIL_IMAGE_CACHE_MAX = 48;
const FOIL_CACHE_TTL_MS = 30 * 60 * 1000;

const fragmentCache = createTtlCache<Promise<string>>({
  ttlMs: FOIL_CACHE_TTL_MS,
  max: 256,
});
const imageCache = createTtlCache<Promise<ImageBitmap>>({
  ttlMs: FOIL_CACHE_TTL_MS,
  max: FOIL_IMAGE_CACHE_MAX,
});
const bufferCache = createTtlCache<Promise<ArrayBuffer>>({
  ttlMs: FOIL_CACHE_TTL_MS,
  max: 32,
});

/**
 * Garde la promesse, échec compris : un shader ou une texture introuvable
 * n'est pas redemandé à chaque image. La borne et la durée de vie font qu'un
 * échec finit tout de même par être réessayé.
 */
function remember<V>(
  cache: TtlCache<Promise<V>>,
  key: string,
  pending: Promise<V>,
): Promise<V> {
  cache.set(key, pending);
  return pending;
}

let fragmentFetches = 0;
let imageFetches = 0;
let bufferFetches = 0;

export function fetchFragmentSource(url: string): Promise<string> {
  let cached = fragmentCache.get(url);
  if (!cached) {
    fragmentFetches += 1;
    // `no-store`: dumps are rewritten on disk during extract; a sticky HTTP
    // cache kept orphan `#endif` blobs after a re-extract and broke WebGL.
    cached = remember(
      fragmentCache,
      url,
      fetch(url, { cache: "no-store" }).then((response) => {
        if (!response.ok) throw new Error(`shader ${url}: ${response.status}`);
        return response.text();
      }),
    );
  }
  return cached;
}

/**
 * Decoded images, one fetch per URL however many layers sample it.
 *
 * `flipY` at decode, not at upload: `UNPACK_FLIP_Y_WEBGL` is unreliable for
 * `ImageBitmap` sources, and Unity's UV origin is bottom-left where the
 * browser decodes top-left — without the flip every effect is upside down.
 *
 * `colorSpaceConversion: "none"`: keep authored bytes. The browser's default
 * conversion pulls JPEGs into display space and washes foil vs the phone;
 * Linear materials then upload flagged plates as SRGB8 for GPU decode.
 *
 * Absolute `https://` URLs that CDNs block from anonymous `fetch` (CORS) are
 * rewritten through `/_next/image` when the host is allowlisted — same-origin
 * for WebGL, server-side fetch for the bytes.
 */
/** Next.js only allows configured `images.qualities` (default: 75). */
const FOIL_NEXT_IMAGE_QUALITY = "75";

export function foilTextureRequestUrl(url: string): string {
  if (!/^https:\/\//i.test(url)) return url;
  if (!isAllowedNextImageRemoteUrl(url)) return url;
  const params = new URLSearchParams({
    url,
    w: "1080",
    q: FOIL_NEXT_IMAGE_QUALITY,
  });
  return `/_next/image?${params.toString()}`;
}

export function fetchImageBitmap(url: string): Promise<ImageBitmap> {
  const requestUrl = foilTextureRequestUrl(url);
  let cached = imageCache.get(requestUrl);
  if (!cached) {
    imageFetches += 1;
    cached = remember(
      imageCache,
      requestUrl,
      fetch(requestUrl)
        .then((response) => {
          if (!response.ok) {
            throw new Error(`texture ${requestUrl}: ${response.status}`);
          }
          return response.blob();
        })
        .then((blob) =>
          createImageBitmap(blob, {
            imageOrientation: "flipY",
            colorSpaceConversion: "none",
          }),
        ),
    );
  }
  return cached;
}

export function fetchArrayBuffer(url: string): Promise<ArrayBuffer> {
  let cached = bufferCache.get(url);
  if (!cached) {
    bufferFetches += 1;
    cached = remember(
      bufferCache,
      url,
      fetch(url).then((response) => {
        if (!response.ok) throw new Error(`buffer ${url}: ${response.status}`);
        return response.arrayBuffer();
      }),
    );
  }
  return cached;
}

export function __foilCacheStats(): {
  fragmentFetches: number;
  imageFetches: number;
  bufferFetches: number;
} {
  return { fragmentFetches, imageFetches, bufferFetches };
}

export function __resetFoilCachesForTests(): void {
  fragmentCache.clear();
  imageCache.clear();
  bufferCache.clear();
  fragmentFetches = 0;
  imageFetches = 0;
  bufferFetches = 0;
}
