import { readFileSync, statSync } from "node:fs";

import { NextResponse } from "next/server";

import { clientSceneRecipe } from "@/app/admin/foil-deltas/_engine/clientScenes";
import { listEffectPacks } from "@/effects";
import { findFile } from "@/app/admin/foil-deltas/_engine/stagingFiles";
import { requireAdmin } from "@/lib/auth";
import { createTtlCache } from "@/lib/cache";
import { packStagingDir } from "@/lib/packPaths";
import { readShaderCubemaps } from "@/lib/unity/cubemap";
import { loadUnityFs } from "@/lib/unity/loadUnityFs";

const cubeCache = createTtlCache<Uint8Array>({ ttlMs: 10 * 60 * 1000, max: 8 });

/**
 * Faces d'un cubemap que le shader impose à tous ses matériaux, à partir
 * d'un niveau de mip : `taille, premier niveau, nombre de niveaux` (trois
 * entiers), puis pour chaque niveau six faces RGBA.
 *
 * Le lien échantillonneur → cubemap est celui du shader
 * (`m_NonModifiableTextures`), pas un nom écrit ici.
 */
export async function GET(req: Request) {
  const auth = await requireAdmin();
  if (auth instanceof NextResponse) return auth;

  const params = new URL(req.url).searchParams;
  const packId = params.get("pack") ?? "";
  const sampler = params.get("sampler") ?? "";
  const from = Math.max(0, Number(params.get("from") ?? 0) | 0);
  const pack = listEffectPacks().find((entry) => entry.id === packId);
  const source = clientSceneRecipe(packId)?.fragmentSource;
  if (!pack || !source) {
    return NextResponse.json({ error: "pack sans source" }, { status: 404 });
  }
  const dataPack = pack.assetBase.replace(/^\/assets\//, "");
  const bundlePath = findFile(packStagingDir(dataPack), source.bundle);
  if (!bundlePath) {
    return NextResponse.json({ error: "bundle absent" }, { status: 404 });
  }
  const stat = statSync(bundlePath);
  const cacheKey = `${bundlePath}:${stat.mtimeMs}:${sampler}:${from}`;
  let payload = cubeCache.get(cacheKey) ?? null;

  try {
    if (!payload) {
      payload =
        readShaderCubemaps(
          loadUnityFs(readFileSync(bundlePath)),
          source.shader,
          () => from,
        ).get(sampler)?.payload ?? null;
      if (payload) cubeCache.set(cacheKey, payload);
    }
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
  if (!payload) {
    return NextResponse.json({ error: "cubemap introuvable" }, { status: 404 });
  }
  return new NextResponse(Buffer.from(payload), {
    headers: { "content-type": "application/octet-stream" },
  });
}
