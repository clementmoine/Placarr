import type { AttachmentType } from "@/generated/prisma/browser";
import { imageRole } from "@/core/enrich/media/imageRoles";

export interface SSMedia {
  type: string;
  url: string;
  region?: string;
  format?: string;
  size?: string | number;
}

// ScreenScraper lists media it doesn't really have and serves a tiny solid
// "no image" placeholder for them (observed at 2742 bytes, e.g. box-2D-back(jp)
// on jeuid 14825; 1996 and 323 bytes for backs shared, same hash, by dozens of
// games). Real box art is far larger, so a small `size` is a reliable,
// download-free signal to drop these before they reach the gallery or cover
// picker.
const SS_PLACEHOLDER_MAX_SIZE_BYTES = 4096;
// Une tranche est une bande étroite (~1/8 de la surface d'une face) : les
// vraies pèsent dès ~3 Ko (2963 à 3827 octets observés, empreintes uniques).
// Seuil réduit d'autant ; une image vide reste bien en dessous.
const SS_SIDE_PLACEHOLDER_MAX_SIZE_BYTES = 1024;

function isSideMediaType(type: string): boolean {
  return /(^|-)side$/i.test(type);
}

export function isScreenScraperPlaceholderMedia(media: SSMedia): boolean {
  const size = Number(media.size);
  const max = isSideMediaType(media.type)
    ? SS_SIDE_PLACEHOLDER_MAX_SIZE_BYTES
    : SS_PLACEHOLDER_MAX_SIZE_BYTES;
  return Number.isFinite(size) && size > 0 && size < max;
}

/**
 * Paramètres d'identification que l'API ScreenScraper recopie dans les URL de
 * médias qu'elle renvoie. Ils ne doivent jamais être enregistrés ni envoyés au
 * navigateur : le proxy serveur (`screenScraperMediaFetchUrl`) les rajoute au
 * moment de télécharger l'image.
 */
const SCREENSCRAPER_CREDENTIAL_PARAMS = new Set([
  "devid",
  "devpassword",
  "softname",
  "ssid",
  "sspassword",
  "output",
]);

/**
 * Retire les identifiants d'une URL ScreenScraper, sans réencoder les autres
 * paramètres (`media=box-2D(fr)` garde ses parenthèses littérales).
 */
export function stripScreenScraperCredentials(url: string): string {
  if (!/^https?:\/\/[^/?#]*screenscraper\.fr\//i.test(url)) return url;
  const hashIndex = url.indexOf("#");
  const hash = hashIndex >= 0 ? url.slice(hashIndex) : "";
  const withoutHash = hashIndex >= 0 ? url.slice(0, hashIndex) : url;
  const queryIndex = withoutHash.indexOf("?");
  if (queryIndex < 0) return url;
  const base = withoutHash.slice(0, queryIndex);
  const kept = withoutHash
    .slice(queryIndex + 1)
    .split("&")
    .filter((pair) => {
      if (!pair) return false;
      const key = decodeURIComponent(pair.split("=")[0] ?? "").toLowerCase();
      return !SCREENSCRAPER_CREDENTIAL_PARAMS.has(key);
    });
  return `${base}${kept.length > 0 ? `?${kept.join("&")}` : ""}${hash}`;
}

/** Applique `stripScreenScraperCredentials` à toute chaîne d'une valeur. */
export function scrubScreenScraperCredentials<T>(value: T): T {
  if (typeof value === "string") {
    return stripScreenScraperCredentials(value) as T;
  }
  if (Array.isArray(value)) {
    return value.map((entry) => scrubScreenScraperCredentials(entry)) as T;
  }
  if (value && typeof value === "object" && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, entry]) => [
        key,
        scrubScreenScraperCredentials(entry),
      ]),
    ) as T;
  }
  return value;
}

/**
 * Picks the best cover image URL from ScreenScraper medias array.
 * Prefers a true front cover first, then the best region inside that type.
 * This keeps box-2D(eu) above decorative mix images such as mixrbv2(fr).
 */
export function pickSSCover(allMedias: SSMedia[]): string | null {
  const medias = allMedias.filter((m) => !isScreenScraperPlaceholderMedia(m));
  const preferredTypes = ["box-2D", "box-3D"];
  const regionOrder = ["fr", "eu", "wor", "us", "jp"];

  for (const type of preferredTypes) {
    for (const region of regionOrder) {
      const found = medias.find((m) => m.type === type && m.region === region);
      if (found) return stripScreenScraperCredentials(found.url);
    }
  }

  for (const type of preferredTypes) {
    const found = medias.find((m) => m.type === type);
    if (found) return stripScreenScraperCredentials(found.url);
  }

  return null;
}

export type ScreenScraperMediaAttachmentSemantics = {
  type: AttachmentType;
  role?: string;
};

export function screenScraperMediaAttachmentSemantics(media: {
  type?: string | null;
  region?: string | null;
}): ScreenScraperMediaAttachmentSemantics | null {
  const mediaType = media.type || "";
  const region = media.region || undefined;

  if (mediaType === "box-2D") {
    return { type: "cover", role: region || "wor" };
  }
  if (mediaType === "box-3D") {
    return { type: "cover", role: region ? `3d-${region}` : "3d-wor" };
  }
  if (mediaType === "box-2D-back" || mediaType === "box-back") {
    return { type: "image", role: imageRole("back", region) };
  }
  if (mediaType === "box-2D-side" || mediaType === "box-side") {
    return { type: "image", role: imageRole("spine", region) };
  }
  // `support-texture` : l'étiquette seule (impression à plat) ; `support-2D` :
  // photo du support entier. Le rendu 3D cadre l'une et l'autre différemment.
  if (mediaType === "support-texture") {
    return { type: "image", role: imageRole("label", region) };
  }
  if (mediaType === "support-2D") {
    return { type: "image", role: imageRole("disc", region) };
  }
  if (mediaType === "ss") {
    return { type: "screenshot", role: region || "wor" };
  }
  if (mediaType === "sstitle") {
    return { type: "screenshot", role: "title" };
  }
  if (mediaType === "wheel") {
    return { type: "logo" };
  }
  if (mediaType === "fanart") {
    return { type: "background" };
  }
  if (mediaType === "steamgrid") {
    return { type: "artwork" };
  }

  return null;
}

export function parseScreenScraperMediaUrl(url: string): {
  gameId?: number;
  systemId?: number;
  mediaType?: string;
  mediaRegion?: string;
} | null {
  try {
    const parsed = new URL(url);
    if (!parsed.hostname.includes("screenscraper.fr")) return null;
    const gameId = Number(parsed.searchParams.get("jeuid"));
    const systemId = Number(parsed.searchParams.get("systemeid"));
    const media = parsed.searchParams.get("media") || "";
    const mediaMatch = media.match(/^([^()]+)(?:\(([^)]+)\))?$/);
    return {
      gameId: Number.isFinite(gameId) && gameId > 0 ? gameId : undefined,
      systemId:
        Number.isFinite(systemId) && systemId > 0 ? systemId : undefined,
      mediaType: mediaMatch?.[1] || undefined,
      mediaRegion: mediaMatch?.[2] || undefined,
    };
  } catch {
    return null;
  }
}

export function screenScraperAttachmentFromMediaUrl(
  url: string,
):
  (ScreenScraperMediaAttachmentSemantics & { source: "screenscraper" }) | null {
  const parsed = parseScreenScraperMediaUrl(url);
  if (!parsed?.mediaType) return null;

  const semantics = screenScraperMediaAttachmentSemantics({
    type: parsed.mediaType,
    region: parsed.mediaRegion,
  });
  return semantics ? { ...semantics, source: "screenscraper" } : null;
}
