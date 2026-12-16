import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { NextResponse } from "next/server";

import {
  clientSceneRecipe,
  normalizedTextureName,
  type SceneDump,
} from "@/app/admin/foil-deltas/_engine/clientScenes";
import {
  blockConstants,
  fieldInitialiser,
  globalConstants,
  overridingFields,
  readManagedAssembly,
  staticInitialiser,
  type SerializedField,
} from "@/app/admin/foil-deltas/_engine/managedConstants";
import {
  readClientScenes,
  sceneFilesStamp,
  UI_ASPECT_FITTER,
  UI_SCALER,
} from "@/app/admin/foil-deltas/_engine/serializedInstances";
import { loadUvRectFromJson } from "@/core/render/unity/cardCrop";
import { listEffectPacks } from "@/effects";
import { requireAdmin } from "@/lib/auth";
import { createTtlCache } from "@/lib/cache";
import { readJsonFileIfExists } from "@/lib/fs/jsonFile";
import { foilPackDir, packStagingDir } from "@/lib/packPaths";
import { iterClassTrees, loadUnityFs } from "@/lib/unity/loadUnityFs";

const TEXTURE_2D_CLASS_ID = 28;

/** Premier fichier de ce nom sous un dossier (profondeur bornée). */
function findFile(root: string, name: string, depth = 12): string | null {
  let entries: string[];
  try {
    entries = readdirSync(root);
  } catch {
    return null;
  }
  if (entries.includes(name)) return path.join(root, name);
  if (depth === 0) return null;
  for (const entry of entries) {
    const full = path.join(root, entry);
    let isDir = false;
    try {
      isDir = statSync(full).isDirectory();
    } catch {
      continue;
    }
    if (!isDir) continue;
    const found = findFile(full, name, depth - 1);
    if (found) return found;
  }
  return null;
}

/** Scènes déjà lues : ouvrir tous les fichiers d'un client prend des secondes. */
const sceneCache = createTtlCache<SceneDump>({ ttlMs: 10 * 60 * 1000, max: 8 });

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

  const managed = managedDirs(packStagingDir(dataPack));
  const cacheKey = `${packId}|${(recipe.linearColorSpace?.textureBundles ?? []).join(",")}|${managed
    .map((dir) => sceneFilesStamp(path.dirname(dir)))
    .join("|")}`;
  const cached = sceneCache.get(cacheKey);
  if (cached) return NextResponse.json(cached);

  const uniforms = declaredValueUniforms(path.join(foilDir, "shaders"));
  const dump: SceneDump = {
    uvRect: loadUvRectFromJson(quad),
    aspect: typeof quad?.aspect === "number" ? quad.aspect : null,
    managed: "absent",
    block: [],
    globals: [],
    tilt: null,
    overrides: [],
    serialized: {},
    contexts: [],
    textureSrgb: {},
  };

  // Drapeau sRGB de chaque texture, lu dans les bundles du client.
  for (const bundle of recipe.linearColorSpace?.textureBundles ?? []) {
    const file = findFile(packStagingDir(dataPack), bundle);
    if (!file) continue;
    const loaded = loadUnityFs(readFileSync(file));
    for (const tree of iterClassTrees(loaded, TEXTURE_2D_CLASS_ID)) {
      const texture = tree as { m_Name?: string; m_ColorSpace?: number };
      if (!texture.m_Name) continue;
      dump.textureSrgb[normalizedTextureName(texture.m_Name)] =
        Number(texture.m_ColorSpace ?? 0) === 1;
    }
  }

  for (const dir of managed) {
    const layouts = new Map<string, readonly SerializedField[]>();
    const rectClasses = new Set<string>();
    let cardWidth: number | null = null;
    let cardHeight: number | null = null;
    for (const file of readdirSync(dir)) {
      if (!file.endsWith(".dll")) continue;
      const bytes = new Uint8Array(readFileSync(path.join(dir, file)));
      const assembly = readManagedAssembly(bytes);
      if (!assembly) continue;
      dump.managed = "read";
      const block = blockConstants(assembly, uniforms);
      if (block.length > dump.block.length) dump.block = block;
      dump.globals.push(...globalConstants(assembly, uniforms));
      // Scripts d'interface d'Unity : échelle du canevas, ajusteur de ratio.
      for (const helper of [UI_SCALER, UI_ASPECT_FITTER]) {
        const layout = assembly.serializedLayout(helper);
        if (layout && !layouts.has(helper)) layouts.set(helper, layout);
      }
      if (recipe.cardRects) {
        const { baseClass, sizeType, width, height } = recipe.cardRects;
        for (const name of assembly.typesDerivedFrom(baseClass)) {
          rectClasses.add(name);
        }
        cardWidth ??=
          staticInitialiser(assembly, sizeType, width)?.value ?? null;
        cardHeight ??=
          staticInitialiser(assembly, sizeType, height)?.value ?? null;
      }
      for (const override of overridingFields(assembly, uniforms)) {
        dump.overrides.push(override);
        const layout = assembly.serializedLayout(override.type);
        if (layout) layouts.set(override.type, layout);
      }
      if (recipe.tiltFields && !dump.tilt) {
        const { limit, depth } = recipe.tiltFields;
        const limitValue = fieldInitialiser(assembly, limit, depth);
        const depthValue = fieldInitialiser(assembly, depth, limit);
        if (limitValue && depthValue) {
          const type = limitValue.source.replace(/::.*$/, "");
          dump.tilt = {
            limit: limitValue.value,
            depth: depthValue.value,
            source: limitValue.source.replace(/ \(.*$/, ""),
            type,
          };
          const layout = assembly.serializedLayout(type);
          if (layout) layouts.set(type, layout);
        }
      }
    }
    const scenes = await readClientScenes(
      path.dirname(dir),
      layouts,
      cardWidth && cardHeight && rectClasses.size > 0
        ? { classes: rectClasses, cardSize: [cardWidth, cardHeight] }
        : null,
    );
    Object.assign(dump.serialized, scenes.serialized);
    dump.contexts.push(...scenes.contexts);
  }
  dump.contexts.sort((a, b) => b.view.screenFraction - a.view.screenFraction);

  sceneCache.set(cacheKey, dump);
  return NextResponse.json(dump);
}
