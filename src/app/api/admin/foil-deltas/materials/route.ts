import { readdirSync, statSync } from "node:fs";
import path from "node:path";

import { NextResponse } from "next/server";

import {
  openSharedBundles,
  readClientMaterials,
  type ClientMaterial,
  type SharedBundles,
} from "@/app/admin/foil-deltas/_engine/clientMaterials";
import { clientSceneRecipe } from "@/app/admin/foil-deltas/_engine/clientScenes";
import { findFile } from "@/app/admin/foil-deltas/_engine/stagingFiles";
import { listEffectPacks } from "@/effects";
import { requireAdmin } from "@/lib/auth";
import { createTtlCache } from "@/lib/cache";
import { packStagingDir } from "@/lib/packPaths";

const TTL_MS = 10 * 60 * 1000;
/** Index des bundles partagés : les ouvrir prend des secondes. */
const sharedCache = createTtlCache<SharedBundles>({ ttlMs: TTL_MS, max: 4 });
const materialsCache = createTtlCache<{
  bundles: string[];
  materials: ClientMaterial[];
}>({ ttlMs: TTL_MS, max: 64 });

/**
 * Les matériaux que le client livre pour la carte d'une face, lus en entier
 * dans le ou les bundles de cette carte.
 */
export async function GET(req: Request) {
  const auth = await requireAdmin();
  if (auth instanceof NextResponse) return auth;

  const params = new URL(req.url).searchParams;
  const packId = params.get("pack") ?? "";
  const face = params.get("face") ?? "";
  const pack = listEffectPacks().find((entry) => entry.id === packId);
  const recipe = clientSceneRecipe(packId);
  const source = recipe?.cardMaterials;
  const card = source?.cardOfFace(face) ?? null;
  if (!pack || !recipe?.fragmentSource || !source || !card) {
    return NextResponse.json({ bundles: [], materials: [] });
  }
  const dataPack = pack.assetBase.replace(/^\/assets\//, "");
  const anchor = findFile(
    packStagingDir(dataPack),
    recipe.fragmentSource.bundle,
  );
  if (!anchor) {
    return NextResponse.json({ error: "bundles absents" }, { status: 404 });
  }
  const dir = path.dirname(anchor);
  const stamp = statSync(anchor).mtimeMs;
  const key = `${dir}:${stamp}:${card.set}/${card.folder}`;
  const cached = materialsCache.get(key);
  if (cached) return NextResponse.json(cached);

  const sharedKey = `${dir}:${stamp}`;
  let shared = sharedCache.get(sharedKey);
  if (!shared) {
    shared = openSharedBundles(dir, source.sharedBundles);
    sharedCache.set(sharedKey, shared);
  }

  const bundles = readdirSync(dir)
    .filter((file) => {
      const of = source.cardOfBundle(file);
      return of?.set === card.set && of.folder === card.folder;
    })
    .sort();
  const materials = bundles.flatMap((bundle) => {
    try {
      return readClientMaterials(dir, bundle, shared);
    } catch {
      return [];
    }
  });
  const result = { bundles, materials };
  materialsCache.set(key, result);
  return NextResponse.json(result);
}
