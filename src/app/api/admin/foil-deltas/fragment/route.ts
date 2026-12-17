import { readFileSync, statSync } from "node:fs";

import { NextResponse } from "next/server";

import { clientSceneRecipe } from "@/app/admin/foil-deltas/_engine/clientScenes";
import { adaptMetalFragment } from "@/app/admin/foil-deltas/_engine/faithfulFragment";
import { restoreArraySamples } from "@/lib/unity/webglAdapt";
import { toWebgl2Fragment } from "@/core/render/unity/webglFragment";
import { listEffectPacks } from "@/effects";
import { findFile } from "@/app/admin/foil-deltas/_engine/stagingFiles";
import { requireAdmin } from "@/lib/auth";
import { createTtlCache } from "@/lib/cache";
import { packStagingDir } from "@/lib/packPaths";
import { iterClassTrees, loadUnityFs } from "@/lib/unity/loadUnityFs";
import { metalSourcesFromBlob } from "@/lib/unity/metalBlob";
import { translateMetalSource } from "@/lib/unity/metalToGlsl";
import {
  decompressPlatformBlobs,
  SHADER_CLASS_ID,
  type ShaderTypeTree,
} from "@/lib/unity/shader";

/** Fragments déjà retraduits : ouvrir le bundle prend des secondes. */
const fragmentCache = createTtlCache<string>({
  ttlMs: 10 * 60 * 1000,
  max: 32,
});

/**
 * Un fragment du client, retraduit à la demande depuis le bundle posé sous
 * staging, sans les simplifications de l'extraction (tableaux, cubemap,
 * textures au-delà de seize, niveaux de mip).
 */
export async function GET(req: Request) {
  const auth = await requireAdmin();
  if (auth instanceof NextResponse) return auth;

  const params = new URL(req.url).searchParams;
  const packId = params.get("pack") ?? "";
  const file = params.get("file") ?? "";
  const pack = listEffectPacks().find((entry) => entry.id === packId);
  const source = clientSceneRecipe(packId)?.fragmentSource;
  if (!pack || !source) {
    return NextResponse.json(
      { error: "pas de source de fragment pour ce pack" },
      { status: 404 },
    );
  }

  const dataPack = pack.assetBase.replace(/^\/assets\//, "");
  const bundlePath = findFile(packStagingDir(dataPack), source.bundle);
  if (!bundlePath) {
    return NextResponse.json(
      { error: `bundle ${source.bundle} absent de staging` },
      { status: 404 },
    );
  }
  const stat = statSync(bundlePath);
  const cacheKey = `${bundlePath}:${stat.size}:${stat.mtimeMs}:${file}`;
  let glsl = fragmentCache.get(cacheKey) ?? null;

  if (!glsl) {
    const loaded = loadUnityFs(readFileSync(bundlePath));
    for (const tree of iterClassTrees(loaded, SHADER_CLASS_ID)) {
      const shader = tree as ShaderTypeTree;
      if (shader.m_ParsedForm?.m_Name !== source.shader) continue;
      const chunk = decompressPlatformBlobs(shader).find(
        (candidate) => candidate.data.length > 0,
      );
      if (!chunk) break;
      const fragments = metalSourcesFromBlob(chunk.data)
        .filter((program) => program.stage === "fragment")
        .map((program) => program.source);
      const metal = source.selectVariant(fragments, file);
      const translated = metal ? translateMetalSource(metal) : null;
      if (!translated?.glsl || translated.stage !== "fragment") break;
      const raw = toWebgl2Fragment(
        `#ifdef FRAGMENT\n${translated.glsl}\n#endif\n`,
        { stripControlChars: true },
      );
      glsl = adaptMetalFragment(
        restoreArraySamples(raw, metal ?? ""),
        source.varyings,
      );
      fragmentCache.set(cacheKey, glsl);
      break;
    }
  }
  if (!glsl) {
    return NextResponse.json(
      { error: `variante introuvable pour ${file}` },
      { status: 404 },
    );
  }
  return new NextResponse(glsl, {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
