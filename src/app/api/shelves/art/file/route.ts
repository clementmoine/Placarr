import { readFile } from "node:fs/promises";
import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";

import { shelfArtFilePath } from "@/core/catalog/shelfArtFiles";
import { shelfArtOriginFor } from "@/core/catalog/shelfArtOrigins";
import { remoteImageRequestHeaders } from "@/core/enrich/media/remoteProxy";
import { requireOwner } from "@/lib/auth";
import { httpGet } from "@/lib/http/httpClient";

export async function GET(req: NextRequest) {
  const auth = await requireOwner();
  if (auth instanceof NextResponse) return auth;
  if (auth.user.role === "guest")
    return new NextResponse(null, { status: 403 });

  const remote = req.nextUrl.searchParams.get("url");
  if (remote !== null) return importRemoteLogo(remote, req.signal);

  const id = req.nextUrl.searchParams.get("id") ?? "";
  const preview = req.nextUrl.searchParams.get("preview") === "1";
  const file = shelfArtFilePath(id, preview ? "previews" : "originals");
  if (!file) return new NextResponse(null, { status: 400 });

  try {
    const input = await readFile(file);
    const image = preview
      ? input
      : await sharp(input, { limitInputPixels: 32_000_000 })
          .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
          .webp({ lossless: true })
          .toBuffer();
    return new NextResponse(new Uint8Array(image), {
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": "private, max-age=86400",
      },
    });
  } catch {
    return new NextResponse(null, { status: 404 });
  }
}

async function importRemoteLogo(rawUrl: string, signal: AbortSignal) {
  const allowed = shelfArtOriginFor(rawUrl);
  if (!allowed) return new NextResponse(null, { status: 400 });
  const { url, origin } = allowed;
  try {
    const { data } = await httpGet<ArrayBuffer>(url.href, {
      responseType: "arraybuffer",
      headers: remoteImageRequestHeaders(url.href),
      minIntervalMs: origin.minIntervalMs,
      maxRedirects: 0,
      maxContentLength: 20 * 1024 * 1024,
      challengeFallback: false,
      timeout: 12_000,
      signal,
    });
    const image = await sharp(Buffer.from(data), {
      limitInputPixels: 32_000_000,
    })
      .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
      .webp({ lossless: true })
      .toBuffer();
    return new NextResponse(new Uint8Array(image), {
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return new NextResponse(null, { status: 404 });
  }
}
