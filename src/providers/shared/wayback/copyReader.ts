/**
 * Lecture des octets d'une copie Wayback, et contrôle qu'elle vaut l'original :
 * une capture d'une page de blocage ou d'un fichier vide n'est pas une copie.
 */
import { httpGet } from "@/lib/http/httpClient";
import { scrapeAccessBlocked } from "@/lib/http/scrapeFetch";
import { imageExtFromBytes } from "@/lib/media/imageBytes";

import type { ArchiveKind } from "./archivePolicy";
import { waybackRawUrl } from "./waybackRawUrl";

const READ_TIMEOUT_MS = 60_000;

/** Octets de la copie, tels que le site les a servis. */
export async function readCopyBytes(
  timestamp: string,
  originalUrl: string,
  signal?: AbortSignal,
): Promise<Buffer> {
  const res = await httpGet<ArrayBuffer>(
    waybackRawUrl(timestamp, originalUrl),
    {
      responseType: "arraybuffer",
      timeout: READ_TIMEOUT_MS,
      noDedup: true,
      challengeFallback: false,
      signal,
      validateStatus: (status: number) => status === 200,
    },
  );
  return Buffer.from(res.data);
}

/** Motif pour lequel ces octets ne valent pas l'original, ou `null`. */
export function copyDefect(kind: ArchiveKind, bytes: Buffer): string | null {
  if (bytes.byteLength === 0) return "copie vide";
  if (kind === "image") {
    const head = bytes.subarray(0, 512).toString("latin1");
    return imageExtFromBytes(bytes, { gif: true }) ||
      /ftypavif|^BM|<svg/i.test(head)
      ? null
      : "la copie n'est pas une image";
  }
  if (kind === "pdf") {
    return bytes.subarray(0, 5).toString("latin1") === "%PDF-"
      ? null
      : "la copie n'est pas un PDF";
  }
  if (kind === "page" && scrapeAccessBlocked(200, bytes.toString("utf8"))) {
    return "la copie est une page de blocage";
  }
  return null;
}
