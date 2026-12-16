import { readFileSync, statSync } from "node:fs";
import path from "node:path";

import { NextResponse } from "next/server";
import sharp from "sharp";

import { clientSceneRecipe } from "@/app/admin/foil-deltas/_engine/clientScenes";
import { findFile } from "@/app/admin/foil-deltas/_engine/stagingFiles";
import { listEffectPacks } from "@/effects";
import { requireAdmin } from "@/lib/auth";
import { createTtlCache } from "@/lib/cache";
import { packStagingDir } from "@/lib/packPaths";
import { decodeBc1Rgba, decodeBc3Rgba } from "@/lib/unity/bcn";
import {
  iterClassTreeEntries,
  loadUnityFs,
  resolveResourceBlob,
} from "@/lib/unity/loadUnityFs";

const TEXTURE_2D = 28;
/** `TextureFormat` d'Unity pris en charge ici. */
const RGBA32 = 4;
const DXT1 = 10;
const DXT5 = 12;

const pngCache = createTtlCache<Buffer>({ ttlMs: 10 * 60 * 1000, max: 96 });

/** Premier niveau de mip d'une texture, en RGBA, lignes de bas en haut. */
function decodeLevel0(
  data: Uint8Array,
  width: number,
  height: number,
  format: number,
): Uint8Array | null {
  const blocks = Math.ceil(width / 4) * Math.ceil(height / 4);
  if (format === DXT1) {
    return decodeBc1Rgba(data.subarray(0, blocks * 8), width, height);
  }
  if (format === DXT5) {
    return decodeBc3Rgba(data.subarray(0, blocks * 16), width, height);
  }
  if (format === RGBA32) return data.subarray(0, width * height * 4);
  return null;
}

/**
 * Une texture du client, décodée depuis son bundle et servie en PNG sans
 * perte, haut de l'image en première ligne comme les fichiers du pack.
 */
export async function GET(req: Request) {
  const auth = await requireAdmin();
  if (auth instanceof NextResponse) return auth;

  const params = new URL(req.url).searchParams;
  const packId = params.get("pack") ?? "";
  const bundle = path.basename(params.get("bundle") ?? "");
  const name = params.get("name") ?? "";
  const pack = listEffectPacks().find((entry) => entry.id === packId);
  const source = clientSceneRecipe(packId)?.fragmentSource;
  if (!pack || !source || !bundle.endsWith(".bundle")) {
    return NextResponse.json({ error: "requête invalide" }, { status: 400 });
  }
  const dataPack = pack.assetBase.replace(/^\/assets\//, "");
  const anchor = findFile(packStagingDir(dataPack), source.bundle);
  if (!anchor) {
    return NextResponse.json({ error: "bundles absents" }, { status: 404 });
  }
  const file = path.join(path.dirname(anchor), bundle);
  let stamp: number;
  try {
    stamp = statSync(file).mtimeMs;
  } catch {
    return NextResponse.json({ error: "bundle absent" }, { status: 404 });
  }
  const key = `${file}:${stamp}:${name}`;
  let png = pngCache.get(key) ?? null;

  if (!png) {
    const loaded = loadUnityFs(readFileSync(file));
    for (const { tree } of iterClassTreeEntries(loaded, TEXTURE_2D)) {
      const texture = tree as {
        m_Name?: string;
        m_Width?: number;
        m_Height?: number;
        m_TextureFormat?: number;
        m_StreamData?: {
          offset?: bigint | number;
          size?: number;
          path?: string;
        };
        "image data"?: Uint8Array | number[];
      };
      if (texture.m_Name !== name) continue;
      const width = Number(texture.m_Width ?? 0);
      const height = Number(texture.m_Height ?? 0);
      const stream = texture.m_StreamData;
      const blob = stream?.path
        ? resolveResourceBlob(loaded, stream.path)
        : null;
      const data = blob
        ? blob.subarray(
            Number(stream?.offset ?? 0),
            Number(stream?.offset ?? 0) + Number(stream?.size ?? 0),
          )
        : Uint8Array.from(texture["image data"] ?? []);
      const rgba = decodeLevel0(
        data,
        width,
        height,
        Number(texture.m_TextureFormat ?? 0),
      );
      if (!rgba || rgba.length < width * height * 4) break;
      png = await sharp(Buffer.from(rgba), {
        raw: { width, height, channels: 4 },
      })
        .flip()
        .png()
        .toBuffer();
      pngCache.set(key, png);
      break;
    }
  }
  if (!png) {
    return NextResponse.json(
      { error: "texture absente ou format non pris en charge" },
      { status: 404 },
    );
  }
  return new NextResponse(new Uint8Array(png), {
    headers: { "content-type": "image/png" },
  });
}
