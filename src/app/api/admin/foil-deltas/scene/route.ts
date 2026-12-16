import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { NextResponse } from "next/server";

import {
  clientSceneRecipe,
  type SceneDump,
} from "@/app/admin/foil-deltas/_engine/clientScenes";
import {
  blockConstants,
  fieldInitialiser,
  globalConstants,
  readManagedAssembly,
} from "@/app/admin/foil-deltas/_engine/managedConstants";
import { loadUvRectFromJson } from "@/core/render/unity/cardCrop";
import { listEffectPacks } from "@/effects";
import { requireAdmin } from "@/lib/auth";
import { readJsonFileIfExists } from "@/lib/fs/jsonFile";
import { foilPackDir, packStagingDir } from "@/lib/packPaths";

/** Dossiers `Managed` d'un client posé sous staging (profondeur bornée). */
function managedDirs(root: string, depth = 6): string[] {
  let names: string[];
  try {
    names = readdirSync(root);
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const name of names) {
    const full = path.join(root, name);
    let isDir = false;
    try {
      isDir = statSync(full).isDirectory();
    } catch {
      continue;
    }
    if (!isDir) continue;
    if (name === "Managed") out.push(full);
    else if (depth > 0) out.push(...managedDirs(full, depth - 1));
  }
  return out;
}

/** Uniformes scalaires et vectoriels que déclarent les fragments du pack. */
function declaredValueUniforms(shadersDir: string): string[] {
  const names = new Set<string>();
  let files: string[];
  try {
    files = readdirSync(shadersDir);
  } catch {
    return [];
  }
  for (const file of files) {
    if (!file.endsWith(".frag")) continue;
    const source = readFileSync(path.join(shadersDir, file), "utf8");
    for (const match of source.matchAll(
      /uniform\s+(?:\w+\s+)?(?:float|vec[234])\s+(\w+)/g,
    )) {
      names.add(match[1]!);
    }
  }
  return [...names];
}

/**
 * Scène d'un client, relue à chaque appel dans ce que la Sync a posé :
 * rectangle d'UV du mesh (dump) et constantes du code managé (staging).
 */
export async function GET(req: Request) {
  const auth = await requireAdmin();
  if (auth instanceof NextResponse) return auth;

  const packId = new URL(req.url).searchParams.get("pack") ?? "";
  const pack = listEffectPacks().find((entry) => entry.id === packId);
  const recipe = clientSceneRecipe(packId);
  if (!pack || !recipe) {
    return NextResponse.json(
      { error: pack ? "pas de recette de scène" : "pack inconnu" },
      { status: 404 },
    );
  }
  const dataPack = pack.assetBase.replace(/^\/assets\//, "");
  const foilDir = foilPackDir(dataPack);

  const quad = recipe.uvRectFile
    ? readJsonFileIfExists<{ uvRect?: unknown; aspect?: number }>(
        path.join(foilDir, recipe.uvRectFile),
      )
    : null;

  const uniforms = declaredValueUniforms(path.join(foilDir, "shaders"));
  const dump: SceneDump = {
    uvRect: loadUvRectFromJson(quad),
    aspect: typeof quad?.aspect === "number" ? quad.aspect : null,
    managed: "absent",
    block: [],
    globals: [],
    tilt: null,
  };

  for (const dir of managedDirs(packStagingDir(dataPack))) {
    for (const file of readdirSync(dir)) {
      if (!file.endsWith(".dll")) continue;
      const bytes = new Uint8Array(readFileSync(path.join(dir, file)));
      const assembly = readManagedAssembly(bytes);
      if (!assembly) continue;
      dump.managed = "read";
      const block = blockConstants(assembly, uniforms);
      if (block.length > dump.block.length) dump.block = block;
      dump.globals.push(...globalConstants(assembly, uniforms));
      if (recipe.tiltFields && !dump.tilt) {
        const { limit, depth } = recipe.tiltFields;
        const limitValue = fieldInitialiser(assembly, limit, depth);
        const depthValue = fieldInitialiser(assembly, depth, limit);
        if (limitValue && depthValue) {
          dump.tilt = {
            limit: limitValue.value,
            depth: depthValue.value,
            source: limitValue.source.replace(/ \(.*$/, ""),
          };
        }
      }
    }
  }

  return NextResponse.json(dump);
}
