import { readFile } from "node:fs/promises";
import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";

import { shelfArtFilePath } from "@/core/catalog/shelfArtFiles";
import { requireAdmin } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth instanceof NextResponse) return auth;

  const id = req.nextUrl.searchParams.get("id") ?? "";
  const original = req.nextUrl.searchParams.get("original") === "1";
  const file = shelfArtFilePath(id, original ? "originals" : "previews");
  if (!file) return new NextResponse(null, { status: 400 });

  try {
    const image = await readFile(file);
    const format = original
      ? (await sharp(image).metadata()).format
      : undefined;
    const extension = format === "jpeg" ? "jpg" : (format ?? "img");
    return new NextResponse(new Uint8Array(image), {
      headers: {
        "Content-Type": original ? "application/octet-stream" : "image/webp",
        "Cache-Control": "private, max-age=86400",
        "X-Content-Type-Options": "nosniff",
        ...(original
          ? {
              "Content-Disposition": `attachment; filename="${id}.${extension}"`,
            }
          : {}),
      },
    });
  } catch {
    return new NextResponse(null, {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
