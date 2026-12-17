/**
 * Stream a file under a data root for ``/uploads`` and ``/foil``.
 * Never buffers the whole body (WebGL packs are multi‑GB).
 *
 * When the caller sends `Accept-Encoding: gzip` / `br`, compressible
 * payloads (JSON, f16 shards, ONNX, wasm, …) are compressed on the fly.
 * Images are left alone — already entropy-coded.
 */
import {
  createReadStream,
  existsSync,
  openSync,
  readSync,
  closeSync,
  statSync,
  type Stats,
} from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import {
  createBrotliCompress,
  createGzip,
  constants as zlibConstants,
} from "node:zlib";
import { NextResponse } from "next/server";

const MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  // Les faces venues de Lorcast n'existent qu'en AVIF.
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".css": "text/css; charset=utf-8",
  ".frag": "text/plain; charset=utf-8",
  ".vert": "text/plain; charset=utf-8",
  ".glsl": "text/plain; charset=utf-8",
  ".astc": "application/octet-stream",
  ".bin": "application/octet-stream",
  ".f16": "application/octet-stream",
  ".f32": "application/octet-stream",
  ".onnx": "application/octet-stream",
  ".wasm": "application/wasm",
  ".mjs": "text/javascript; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

/** Already entropy-coded — gzip/br would only burn CPU. */
const SKIP_COMPRESS_EXT = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".avif",
  ".gif",
  ".astc",
]);

export type TransferEncoding = "br" | "gzip";

/** Magic-byte sniff — harvests often save PNG/JPEG under a `.webp` name. */
export function sniffImageContentType(filePath: string): string | null {
  let fd: number | null = null;
  try {
    fd = openSync(filePath, "r");
    const buf = Buffer.alloc(12);
    const n = readSync(fd, buf, 0, 12, 0);
    if (n < 3) return null;
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e)
      return "image/png";
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)
      return "image/jpeg";
    if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46)
      return "image/gif";
    if (
      n >= 12 &&
      buf.toString("ascii", 0, 4) === "RIFF" &&
      buf.toString("ascii", 8, 12) === "WEBP"
    ) {
      return "image/webp";
    }
    if (buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x00 && n >= 8) {
      const brand = buf.toString("ascii", 4, 8);
      if (brand === "ftyp") return "image/avif";
    }
    return null;
  } catch {
    return null;
  } finally {
    if (fd != null) closeSync(fd);
  }
}

function contentType(filePath: string): string {
  const sniffed = sniffImageContentType(filePath);
  if (sniffed) return sniffed;
  return (
    MIME[path.extname(filePath).toLowerCase()] ?? "application/octet-stream"
  );
}

/** Resolve ``segments`` under ``root``; null if missing or escapes root. */
export function resolveUnderRoot(
  root: string,
  segments: string[] | undefined,
): string | null {
  if (!segments?.length) return null;
  if (segments.some((s) => s === ".." || s === "." || s.includes("\0"))) {
    return null;
  }
  const rootResolved = path.resolve(root);
  const filePath = path.resolve(rootResolved, ...segments);
  if (
    filePath !== rootResolved &&
    !filePath.startsWith(rootResolved + path.sep)
  ) {
    return null;
  }
  if (!existsSync(filePath) || !statSync(filePath).isFile()) return null;
  return filePath;
}

/**
 * How long a caller may keep a copy without asking again.
 *
 * `immutable` is a promise that the bytes behind this URL will never change —
 * only content-addressed names (upload hashes, versioned pack assets) can keep
 * it. Anything the app rewrites under a stable name must say `revalidate`, or
 * the browser is entitled to show last week's file forever.
 */
export type FileCachePolicy = "immutable" | "revalidate";

const CACHE_CONTROL: Record<FileCachePolicy, string> = {
  immutable: "public, max-age=31536000, immutable",
  revalidate: "public, max-age=0, must-revalidate",
};

/** Size + mtime: enough to notice a rewrite, cheap enough to compute per request. */
function entityTag(stat: Stats): string {
  return `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
}

/** Whether the copy the caller already holds is still the one on disk. */
function isStillFresh(
  request: Request | undefined,
  etag: string,
  mtimeMs: number,
): boolean {
  if (!request) return false;
  const ifNoneMatch = request.headers.get("if-none-match");
  if (ifNoneMatch) {
    return ifNoneMatch
      .split(",")
      .map((candidate) => candidate.trim().replace(/^W\//, ""))
      .some((candidate) => candidate === etag || candidate === "*");
  }
  const ifModifiedSince = request.headers.get("if-modified-since");
  if (!ifModifiedSince) return false;
  const since = Date.parse(ifModifiedSince);
  // HTTP dates have second precision, so compare on whole seconds.
  return Number.isFinite(since) && Math.floor(mtimeMs / 1000) * 1000 <= since;
}

/**
 * Prefer brotli, then gzip, from `Accept-Encoding`. Ignores q=0 and
 * identity-only clients.
 */
export function negotiateTransferEncoding(
  acceptEncoding: string | null | undefined,
): TransferEncoding | null {
  if (!acceptEncoding) return null;
  const lower = acceptEncoding.toLowerCase();
  // Crude but enough: browsers send `gzip, deflate, br` / `br;q=1.0, gzip;q=0.8`.
  const wants = (token: string): boolean => {
    const re = new RegExp(
      `(?:^|,)\\s*${token}\\s*(?:;\\s*q\\s*=\\s*([0-9.]+))?`,
      "i",
    );
    const m = re.exec(lower);
    if (!m) return false;
    if (m[1] !== undefined && Number(m[1]) === 0) return false;
    return true;
  };
  if (wants("br")) return "br";
  if (wants("gzip")) return "gzip";
  return null;
}

export function shouldCompressFile(filePath: string): boolean {
  const ext = path.extname(filePath).toLowerCase();
  if (SKIP_COMPRESS_EXT.has(ext)) return false;
  // Sniffed images under a wrong extension (harvest `.webp` that is JPEG).
  const sniffed = sniffImageContentType(filePath);
  if (sniffed) return false;
  return true;
}

export function streamFileResponse(
  filePath: string,
  options: {
    request?: Request;
    cache?: FileCachePolicy;
    /** Extra response headers (e.g. print-face owned/borrowed). */
    headers?: Record<string, string>;
    /**
     * Force / forbid on-the-fly compression. Default: negotiate from the
     * request when the file type is compressible.
     */
    compress?: boolean;
  } = {},
): NextResponse {
  const stat = statSync(filePath);
  const baseEtag = entityTag(stat);
  const encoding =
    options.compress === false
      ? null
      : options.compress === true ||
          (options.compress !== false &&
            options.request &&
            shouldCompressFile(filePath))
        ? negotiateTransferEncoding(
            options.request?.headers.get("accept-encoding"),
          )
        : null;
  const etag = encoding ? baseEtag.replace(/"$/, `-${encoding}"`) : baseEtag;

  const headers: Record<string, string> = {
    "Content-Type": contentType(filePath),
    "Cache-Control": CACHE_CONTROL[options.cache ?? "immutable"],
    ETag: etag,
    "Last-Modified": new Date(stat.mtimeMs).toUTCString(),
    ...(options.headers ?? {}),
  };
  if (shouldCompressFile(filePath)) {
    headers.Vary = mergeVary(headers.Vary, "Accept-Encoding");
  }

  // A revalidating caller pays one conditional request and gets an empty 304
  // back; without the validators above it would re-download the whole file.
  // Accept either the encoded or identity ETag so old caches still 304.
  if (
    isStillFresh(options.request, etag, stat.mtimeMs) ||
    (encoding && isStillFresh(options.request, baseEtag, stat.mtimeMs))
  ) {
    return new NextResponse(null, { status: 304, headers });
  }

  const fileStream = createReadStream(filePath);
  if (!encoding) {
    const body = Readable.toWeb(fileStream) as ReadableStream;
    return new NextResponse(body, {
      status: 200,
      headers: { ...headers, "Content-Length": String(stat.size) },
    });
  }

  const compressed =
    encoding === "br"
      ? fileStream.pipe(
          createBrotliCompress({
            params: {
              [zlibConstants.BROTLI_PARAM_QUALITY]: 5,
            },
          }),
        )
      : fileStream.pipe(createGzip({ level: 6 }));
  headers["Content-Encoding"] = encoding;
  // Chunked — compressed length is unknown up front.
  const body = Readable.toWeb(compressed) as ReadableStream;
  return new NextResponse(body, { status: 200, headers });
}

function mergeVary(existing: string | undefined, token: string): string {
  if (!existing?.trim()) return token;
  const parts = existing.split(",").map((p) => p.trim().toLowerCase());
  if (parts.includes(token.toLowerCase())) return existing;
  return `${existing}, ${token}`;
}
