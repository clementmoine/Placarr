/**
 * Catalogue Sync harvest — curated public document URLs →
 * `data/<pack>/documents/{lang}/{kind}/` + index.json.
 *
 * Prefer `localPath` (staging / sources already on disk) over network GET.
 */

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import {
  classifyPackDocument,
  documentRelativePath,
  readPackDocumentsIndex,
  upsertPackDocumentEntry,
  writePackDocumentsIndex,
  type CuratedPackDocument,
  type PackDocumentEntry,
} from "@/lib/admin/packDocuments";
import { isAbortError } from "@/lib/http/abort";
import { httpGet } from "@/lib/http/httpClient";
import { packDataDir, packDocumentsDir } from "@/lib/packPaths";
import { dataRoot } from "@/lib/runtimeData";
import { createLog } from "@/lib/log";
import { readFromArchive } from "@/providers/shared/wayback/archivedCopy";

const documentsLog = createLog("documents");

export type HarvestPackDocumentsResult = {
  packId: string;
  total: number;
  fetched: number;
  skipped: number;
  urlOnly: number;
  failed: number;
  errors: string[];
};

export type HarvestPackDocumentsOpts = {
  packId: string;
  curated: readonly CuratedPackDocument[];
  force?: boolean;
  signal?: AbortSignal;
  /** Injected for tests — defaults to httpGet arraybuffer. */
  fetchBytes?: (url: string, signal?: AbortSignal) => Promise<Buffer>;
};

async function defaultFetchBytes(
  url: string,
  signal?: AbortSignal,
): Promise<Buffer> {
  const res = await httpGet<ArrayBuffer>(url, {
    responseType: "arraybuffer",
    timeout: 120_000,
    signal,
    hostProfile: "scrape",
  });
  return Buffer.from(res.data);
}

function looksLikePdfPath(value: string): boolean {
  return /\.pdf([?#]|$)/i.test(value.trim());
}

/**
 * Reject truncated Wayback / mid-stream dumps.
 * Linearized captures often embed an early `%%EOF` then cut off — require the
 * file to *end* with `%%EOF` (whitespace after OK).
 */
export function isCompletePdfBytes(bytes: Buffer): boolean {
  if (bytes.length < 16) return false;
  if (bytes.subarray(0, 5).toString("latin1") !== "%PDF-") return false;
  let end = bytes.length;
  while (
    end > 0 &&
    (bytes[end - 1] === 0x00 ||
      bytes[end - 1] === 0x09 ||
      bytes[end - 1] === 0x0a ||
      bytes[end - 1] === 0x0d ||
      bytes[end - 1] === 0x20)
  ) {
    end -= 1;
  }
  if (end < 5) return false;
  return bytes.subarray(end - 5, end).equals(Buffer.from("%%EOF"));
}

function shouldDownload(entry: CuratedPackDocument): boolean {
  // Explicit opt-out wins over waybackUrl / localPath ; opt-in explicite :
  // URL sans extension (CDN `/media/<hash>`, proxy) déclarée téléchargeable.
  if (entry.download === false) return false;
  if (entry.download === true) return true;
  if (entry.localPath?.trim()) return true;
  if (entry.waybackUrl?.trim()) return true;
  try {
    const u = new URL(entry.url);
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    if (/brand\.ravensburger-group\.com/i.test(u.hostname)) return false;
    const pathLower = decodeURIComponent(u.pathname).toLowerCase();
    return /\.(pdf|png|jpe?g|webp)$/i.test(pathLower);
  } catch {
    return false;
  }
}

/** Extension d'après les octets (l'URL peut n'en porter aucune, ou mentir). */
function sniffDocumentExt(bytes: Buffer): string | null {
  if (bytes.subarray(0, 4).toString("latin1") === "%PDF") return "pdf";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  if (bytes.subarray(1, 4).toString("latin1") === "PNG") return "png";
  if (
    bytes.subarray(0, 4).toString("latin1") === "RIFF" &&
    bytes.subarray(8, 12).toString("latin1") === "WEBP"
  ) {
    return "webp";
  }
  if (bytes.subarray(0, 3).toString("latin1") === "GIF") return "gif";
  return null;
}

/**
 * Lien de partage d'un fichier public → lien de téléchargement direct. Un
 * lien Google Drive `/file/d/<id>/view` rend la page de la visionneuse, pas
 * le fichier ; `uc?export=download&id=<id>` rend les octets. Autre adresse :
 * inchangée. `sourceUrl` reste le lien de partage (provenance).
 */
function directDownloadUrl(url: string): string {
  const drive = url.match(
    /^https:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)(?:\/|$|\?)/,
  );
  return drive
    ? `https://drive.google.com/uc?export=download&id=${drive[1]}`
    : url;
}

/** Resolve curated localPath under the pack (or `..` within dataRoot). */
export function resolveCuratedLocalPath(
  packId: string,
  localPath: string,
): string | null {
  const cleaned = localPath.replace(/\\/g, "/").trim();
  if (!cleaned || cleaned.startsWith("/") || cleaned.includes("\0"))
    return null;
  const abs = path.resolve(packDataDir(packId), cleaned);
  const root = path.resolve(dataRoot()) + path.sep;
  if (!abs.startsWith(root) && abs !== path.resolve(dataRoot())) return null;
  if (!existsSync(abs)) return null;
  return abs;
}

function classifySourceUrl(entry: CuratedPackDocument): string {
  const url = entry.url.trim();
  if (
    /^https?:\/\//i.test(url) &&
    /\.(pdf|png|jpe?g|webp)([?#]|$)/i.test(url)
  ) {
    return url;
  }
  const base = path.basename(entry.localPath || url);
  return `https://documents.local/${base}`;
}

export async function harvestPackDocuments(
  opts: HarvestPackDocumentsOpts,
): Promise<HarvestPackDocumentsResult> {
  const { packId, curated, force = false, signal } = opts;
  const fetchBytes = opts.fetchBytes ?? defaultFetchBytes;
  const result: HarvestPackDocumentsResult = {
    packId,
    total: curated.length,
    fetched: 0,
    skipped: 0,
    urlOnly: 0,
    failed: 0,
    errors: [],
  };

  let index = readPackDocumentsIndex(packId);

  for (const curatedRow of curated) {
    if (signal?.aborted) throw new Error("documents harvest cancelled");
    const url = curatedRow.url?.trim();
    if (!url) continue;

    const classified = classifyPackDocument(
      classifySourceUrl(curatedRow),
      curatedRow,
    );

    const download = shouldDownload(curatedRow);

    if (!download) {
      const entry: PackDocumentEntry = {
        id: classified.id,
        title: classified.title,
        lang: classified.lang,
        kind: classified.kind,
        sourceUrl: url,
        fetchedAt: null,
        relativePath: null,
        sha256: null,
        bytes: null,
      };
      index = upsertPackDocumentEntry(index, entry);
      result.urlOnly += 1;
      continue;
    }

    let relativePath = documentRelativePath(
      classified.lang,
      classified.kind,
      classified.filename,
    );
    let abs = path.join(packDocumentsDir(packId), relativePath);
    const existing = index.documents.find((d) => d.id === classified.id);

    const expectPdf =
      looksLikePdfPath(classified.filename) ||
      looksLikePdfPath(url) ||
      looksLikePdfPath(curatedRow.localPath ?? "");

    const existingAbs0 = existing?.relativePath
      ? path.join(packDocumentsDir(packId), existing.relativePath)
      : null;
    if (
      !force &&
      existing?.relativePath &&
      existing.sha256 &&
      existingAbs0 &&
      existsSync(existingAbs0)
    ) {
      const onDisk = readFileSync(existingAbs0);
      const storedIsPdf = looksLikePdfPath(existing.relativePath);
      if (!storedIsPdf || isCompletePdfBytes(onDisk)) {
        result.skipped += 1;
        continue;
      }
      // Truncated on-disk PDF — fall through to re-fetch / replace.
    }

    try {
      let bytes: Buffer | null = null;
      const localAbs = curatedRow.localPath
        ? resolveCuratedLocalPath(packId, curatedRow.localPath)
        : null;
      const wayback = curatedRow.waybackUrl?.trim() || "";
      if (localAbs) {
        const localBytes = readFileSync(localAbs);
        if (!expectPdf || isCompletePdfBytes(localBytes)) {
          bytes = localBytes;
        } else if (!wayback) {
          throw new Error(
            `truncated PDF at localPath (${localBytes.byteLength} bytes, missing %%EOF): ${curatedRow.localPath}`,
          );
        }
        // Incomplete staging + waybackUrl → prefer network capture.
      }
      // Fichier local déclaré mais disparu (staging re-dérivable) : on va le
      // chercher à son adresse, sans le prendre pour un PDF s'il n'en est pas.
      const missingLocal =
        curatedRow.localPath && !localAbs && !wayback
          ? curatedRow.localPath
          : null;
      if (!bytes) {
        const fetchUrl = wayback || directDownloadUrl(url);
        try {
          bytes = await fetchBytes(fetchUrl, signal);
        } catch (error) {
          if (isAbortError(error)) throw error;
          // Origine morte : la copie archivée relue, si le registre en a une.
          bytes = (await readFromArchive(url, signal))?.bytes ?? null;
          if (!bytes) throw error;
        }
      }
      const sniffedKind = sniffDocumentExt(bytes);
      if (missingLocal && expectPdf && sniffedKind !== "pdf") {
        throw new Error(
          `localPath missing: ${missingLocal} ; ${url} n'a pas rendu un PDF (${sniffedKind ?? "inconnu"})`,
        );
      }
      if (
        (sniffedKind ? sniffedKind === "pdf" : expectPdf) &&
        !isCompletePdfBytes(bytes)
      ) {
        // Keep bytes for « Ouvrir » — thumbs may still recover via embeds.
        documentsLog.warn(
          `truncated PDF kept (${bytes.byteLength} bytes, no trailing %%EOF): ${relativePath}`,
        );
      }
      const sha256 = createHash("sha256").update(bytes).digest("hex");
      if (
        !force &&
        existing?.sha256 === sha256 &&
        existing.relativePath &&
        existsSync(path.join(packDocumentsDir(packId), existing.relativePath))
      ) {
        const existingAbs = path.join(
          packDocumentsDir(packId),
          existing.relativePath,
        );
        if (!expectPdf || isCompletePdfBytes(readFileSync(existingAbs))) {
          result.skipped += 1;
          continue;
        }
      }
      const sniffed = sniffedKind;
      if (sniffed && !relativePath.toLowerCase().endsWith(`.${sniffed}`)) {
        relativePath = documentRelativePath(
          classified.lang,
          classified.kind,
          classified.filename.replace(/\.[a-z0-9]+$/i, "") + `.${sniffed}`,
        );
        abs = path.join(packDocumentsDir(packId), relativePath);
      }
      mkdirSync(path.dirname(abs), { recursive: true });
      writeFileSync(abs, bytes);
      let thumbRelativePath: string | null = null;
      try {
        const { ensurePackDocumentThumb } =
          await import("@/lib/admin/packDocumentThumbs");
        thumbRelativePath = await ensurePackDocumentThumb({
          packId,
          relativePath,
        });
      } catch {
        /* preview is best-effort — PDF still counts as fetched */
      }
      const entry: PackDocumentEntry = {
        id: classified.id,
        title: classified.title,
        lang: classified.lang,
        kind: classified.kind,
        sourceUrl: url,
        fetchedAt: new Date().toISOString(),
        relativePath,
        thumbRelativePath,
        sha256,
        bytes: bytes.byteLength,
      };
      index = upsertPackDocumentEntry(index, entry);
      result.fetched += 1;
    } catch (error) {
      result.failed += 1;
      const message = error instanceof Error ? error.message : String(error);
      result.errors.push(`${url}: ${message}`);
      const entry: PackDocumentEntry = {
        id: classified.id,
        title: classified.title,
        lang: classified.lang,
        kind: classified.kind,
        sourceUrl: url,
        fetchedAt: null,
        relativePath: existing?.relativePath ?? null,
        sha256: existing?.sha256 ?? null,
        bytes: existing?.bytes ?? null,
      };
      index = upsertPackDocumentEntry(index, entry);
    }
  }

  writePackDocumentsIndex(packId, index);
  return result;
}
