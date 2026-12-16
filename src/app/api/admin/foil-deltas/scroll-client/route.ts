import { existsSync, statSync } from "node:fs";
import path from "node:path";

import { NextResponse } from "next/server";

import { clientSceneRecipe } from "@/app/admin/foil-deltas/_engine/clientScenes";
import {
  openScrollClient,
  type ScrollClient,
} from "@/app/admin/foil-deltas/_engine/scrollShaderClient";
import { findFile } from "@/app/admin/foil-deltas/_engine/stagingFiles";
import { listEffectPacks } from "@/effects";
import { requireAdmin } from "@/lib/auth";
import { createTtlCache } from "@/lib/cache";
import { foilPackDir, packStagingDir } from "@/lib/packPaths";

/** Client déjà ouvert : lire le bundle prend des secondes. */
const clientCache = createTtlCache<Promise<ScrollClient>>({
  ttlMs: 10 * 60 * 1000,
  max: 2,
});

/**
 * Ce qu'un client mobile contient et que le pack n'a pas : les matériaux de
 * carte absents du manifeste (`?list`), un fragment (`?fragment=`), une
 * texture décodée (`?texture=`).
 */
export async function GET(req: Request) {
  const auth = await requireAdmin();
  if (auth instanceof NextResponse) return auth;

  const params = new URL(req.url).searchParams;
  const packId = params.get("pack") ?? "";
  const pack = listEffectPacks().find((entry) => entry.id === packId);
  const source = clientSceneRecipe(packId)?.scrollShaders;
  if (!pack || !source) {
    return NextResponse.json({ materials: [] });
  }
  const dataPack = pack.assetBase.replace(/^\/assets\//, "");
  const bundle = findFile(packStagingDir(dataPack), source.bundle);
  if (!bundle) {
    return NextResponse.json({ materials: [], error: "client absent" });
  }
  const key = `${bundle}:${statSync(bundle).mtimeMs}`;
  let opening = clientCache.get(key);
  if (!opening) {
    opening = openScrollClient(bundle, source);
    clientCache.set(key, opening);
  }
  const client = await opening;

  const fragment = params.get("fragment");
  if (fragment) {
    const glsl = client.fragments.get(fragment);
    return glsl
      ? new NextResponse(glsl, {
          headers: { "content-type": "text/plain; charset=utf-8" },
        })
      : NextResponse.json({ error: "fragment absent" }, { status: 404 });
  }

  const texture = params.get("texture");
  if (texture) {
    let png: Buffer | null;
    try {
      png = await client.texturePng(texture);
    } catch (err) {
      return NextResponse.json({ error: String(err) }, { status: 500 });
    }
    return png
      ? new NextResponse(new Uint8Array(png), {
          headers: { "content-type": "image/png" },
        })
      : NextResponse.json({ error: "texture absente" }, { status: 404 });
  }

  const known = new Set(pack.listMaterials());
  const texturesDir = path.join(foilPackDir(dataPack), "textures");
  return NextResponse.json({
    fragments: client.fragments.size,
    materials: client.materials
      .filter((material) => !known.has(material.name))
      .map((material) => ({
        ...material,
        textures: Object.fromEntries(
          Object.entries(material.textures).map(([slot, texture]) => {
            const file = source.packTexture(texture.name);
            return [
              slot,
              {
                ...texture,
                packFile: existsSync(path.join(texturesDir, file))
                  ? file
                  : null,
              },
            ];
          }),
        ),
      })),
  });
}
