/**
 * Finitions Shine et Royal de Master Duel, reprises du paquet du jeu : shaders,
 * matériaux, textures et lumière, tels que le client les livre. Rien n'est
 * réglé ici. La Sync pose le paquet dans `staging/apks/` (`ensureClient`) ; sans
 * lui, le kit déjà écrit reste en place.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import path from "node:path";

import type { FoilMaterial } from "@/core/render/foil/types";
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { writeFileAtomic } from "@/lib/fs/writeFileAtomic";
import { writeLosslessRgbaWebp } from "@/lib/media/losslessWebp";
import {
  resolveAssetManager,
  resourceBlobsFromAssetManager,
} from "@/lib/unity/loadUnityFs";
import { iterParsedShaders } from "@/lib/unity/lorcanaShader";
import {
  extractShaderFragFromTree,
  type ShaderTypeTree,
} from "@/lib/unity/shader";
import {
  buildShaderPropsFile,
  readTextureSettings,
} from "@/lib/unity/shaderProps";
import { rgbaFromTexture2DObject } from "@/lib/unity/texture2d";

import { buildMasterDuelScene, readClientLights } from "./masterDuelScene";

/** À changer quand l'extraction change : tout est relu. */
const KIT_VERSION = 1;
const BUNDLE = "assets/bin/Data/datapack.unity3d";
const MAX_BUNDLE_BYTES = 512 * 1024 * 1024;
/** Matériaux du client repris, chacun avec le shader du même nom. */
const FINISHES = ["ShineStyle", "RoyalStyle"] as const;
const SHADER_PREFIX = "Shader Graphs/";
const TEXTURE_DIR = "masterduel";

/**
 * Ce que le client pose sur chaque carte à l'exécution : sa face, et le
 * détourage de l'illustration quand elle déborde du cadre.
 */
const CARD_ROLES: FoilMaterial["textures"] = {
  _MainTex: { role: "art", wrap: "clamp" },
  _CardExtensionMask: { role: "foilMask", wrap: "clamp" },
};

/** Matériau du kit, sans la scène ni les défauts, rangés à part. */
export type KitMaterial = Pick<
  FoilMaterial,
  "graph" | "keywords" | "fragment" | "textures" | "floats" | "colors"
>;
export type MasterDuelManifest = {
  version: number;
  /** Empreinte des données du jeu lues : une nouvelle version la change. */
  client: string;
  materials: Record<string, KitMaterial>;
};

type Entry<T> = { key: string; value: T };
type ClientMaterial = {
  name?: string;
  shader?: { pathID?: bigint | number };
  savedProperties?: {
    texEnvs?: Entry<{ texture?: { pathID?: bigint | number } }>[];
    floats?: Entry<number>[];
    colors?: Entry<{ r: number; g: number; b: number; a: number }>[];
  };
};
export type ClientTexture = { file: string; object: unknown };

const single = (value: number) => Number(value.toPrecision(7));

/** Fiche d'un matériau : seulement les propriétés que son fragment lit. */
export function kitMaterial(
  material: ClientMaterial,
  shader: { graph: string; fragment: string; source: string },
  textureOf: (pathId: string) => ClientTexture | null,
): { material: KitMaterial; textures: ClientTexture[] } {
  const read = (key: string) =>
    new RegExp(`\\b${key}\\b`).test(shader.source.replaceAll(/^#.*$/gm, ""));
  const saved = material.savedProperties;
  const used: ClientTexture[] = [];
  const textures: KitMaterial["textures"] = {};
  for (const { key, value } of saved?.texEnvs ?? []) {
    if (!read(key) || CARD_ROLES[key]) continue;
    const texture = textureOf(String(value.texture?.pathID ?? 0));
    // Slot laissé vide par le client : le défaut du shader s'applique.
    if (!texture) continue;
    used.push(texture);
    textures[key] = {
      file: texture.file,
      ...readTextureSettings(texture.object),
    };
  }
  for (const [slot, binding] of Object.entries(CARD_ROLES)) {
    if (read(slot)) textures[slot] = binding;
  }
  return {
    textures: used,
    material: {
      graph: shader.graph,
      keywords: [],
      fragment: shader.fragment,
      textures,
      floats: Object.fromEntries(
        (saved?.floats ?? [])
          .filter(({ key }) => read(key))
          .map(({ key, value }) => [key, single(value)]),
      ),
      colors: Object.fromEntries(
        (saved?.colors ?? [])
          .filter(({ key }) => read(key))
          .map(({ key, value: { r, g, b, a } }) => [
            key,
            [r, g, b, a].map(single),
          ]),
      ),
    },
  };
}

/**
 * CRC des données du jeu dans cet APK, `null` s'il ne les porte pas. Les dates
 * ne disent rien : un APK garde celle, fixe, de sa fabrication.
 */
function bundleCrc(apk: string): string | null {
  try {
    const listing = execFileSync("unzip", ["-v", apk, BUNDLE], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return /\b([0-9a-f]{8})\s+assets\//.exec(listing)?.[1] ?? null;
  } catch {
    return null;
  }
}

/** Version d'Unity, écrite en clair dans l'en-tête du fichier. */
export function unityRevisionOf(bytes: Buffer): string | null {
  return (
    /\0(\d{4}\.\d+\.\d+[abfp]\d+)\0/.exec(
      bytes.subarray(0, 128).toString("latin1"),
    )?.[1] ?? null
  );
}

/** Kit complet sur disque, tiré de ces données (ou d'un paquet disparu). */
function isFresh(foilDir: string, client: string | null): boolean {
  const manifest = readJsonFileIfExists<MasterDuelManifest>(
    path.join(foilDir, "manifest.json"),
  );
  if (manifest?.version !== KIT_VERSION) return false;
  if (client && manifest.client !== client) return false;
  const outputs = Object.values(manifest.materials).flatMap((material) => [
    path.join("shaders", material.fragment),
    ...Object.values(material.textures).flatMap(({ file }) =>
      file ? [path.join("textures", file)] : [],
    ),
  ]);
  return ["scene.json", "shaderProps.json", ...outputs].every((file) =>
    existsSync(path.join(foilDir, file)),
  );
}

export type KitRun = {
  status: "written" | "up-to-date" | "no-client";
  materials: string[];
  textures: number;
};

export async function syncMasterDuelKit(opts: {
  apksDir: string;
  foilDir: string;
}): Promise<KitRun> {
  const { apksDir, foilDir } = opts;
  const idle = (status: "up-to-date" | "no-client"): KitRun => ({
    status,
    materials: [],
    textures: 0,
  });
  const apks = existsSync(apksDir)
    ? readdirSync(apksDir)
        .filter((name) => name.toLowerCase().endsWith(".apk"))
        .sort()
        .map((name) => path.join(apksDir, name))
    : [];
  const source = apks
    .map((apk) => ({ apk, client: bundleCrc(apk) }))
    .find(({ client }) => client);
  if (isFresh(foilDir, source?.client ?? null)) return idle("up-to-date");
  if (!source?.client) return idle("no-client");
  const bytes = execFileSync("unzip", ["-p", source.apk, BUNDLE], {
    maxBuffer: MAX_BUNDLE_BYTES,
  });
  const unityRevision = unityRevisionOf(bytes);
  if (!unityRevision) throw new Error("version d'Unity illisible");

  const file = path.basename(BUNDLE);
  const am = await resolveAssetManager(bytes, {
    enableTypeTree: false,
    unityRevision,
  });
  const resourceBlobs = resourceBlobsFromAssetManager(am);
  const infos = (type: string) =>
    am.getObjectInfosByClass(type) as unknown as {
      pathID: bigint | number;
      object?: unknown;
    }[];

  const shaders = iterParsedShaders((type) => am.getObjectInfosByClass(type));
  const fragmentOf = (finish: string) => {
    const graph = `${SHADER_PREFIX}${finish}3D`;
    const shader = shaders.find((row) => row.parsedForm?.name === graph);
    const source =
      shader && extractShaderFragFromTree(shader as ShaderTypeTree)?.frag;
    return source ? { graph, fragment: `${finish}3D.frag`, source } : null;
  };
  const texturesById = new Map(
    infos("Texture2D").map((info) => [String(info.pathID), info]),
  );
  const textureOf = (pathId: string): ClientTexture | null => {
    const object = texturesById.get(pathId)?.object as
      { name?: string } | undefined;
    return object?.name
      ? { object, file: `${TEXTURE_DIR}/${object.name.toLowerCase()}.webp` }
      : null;
  };

  const materials: MasterDuelManifest["materials"] = {};
  const textures = new Map<string, unknown>();
  const sources = new Map<string, string>();
  for (const { object } of infos("Material")) {
    const client = object as ClientMaterial | undefined;
    const finish = FINISHES.find((name) => name === client?.name);
    const shader = finish && fragmentOf(finish);
    if (!client || !finish || !shader) continue;
    const kit = kitMaterial(client, shader, textureOf);
    materials[finish] = kit.material;
    sources.set(shader.fragment, shader.source);
    for (const texture of kit.textures) {
      const known = textures.get(texture.file);
      if (known && known !== texture.object) {
        throw new Error(`deux textures nommées ${texture.file}`);
      }
      textures.set(texture.file, texture.object);
    }
  }
  const lost = FINISHES.filter((name) => !materials[name]);
  if (lost.length) throw new Error(`absent du client : ${lost.join(", ")}`);

  mkdirSync(path.join(foilDir, "shaders"), { recursive: true });
  mkdirSync(path.join(foilDir, "textures", TEXTURE_DIR), { recursive: true });
  for (const [name, source] of sources) {
    writeFileAtomic(path.join(foilDir, "shaders", name), source);
  }
  for (const [name, object] of textures) {
    const decoded = await rgbaFromTexture2DObject(
      object as Parameters<typeof rgbaFromTexture2DObject>[0],
      name,
      { resourceBlobs },
    );
    if (!decoded) throw new Error(`texture illisible : ${name}`);
    await writeLosslessRgbaWebp(
      decoded.rgba,
      decoded.width,
      decoded.height,
      path.join(foilDir, "textures", name),
    );
  }
  const graphs = new Set(Object.values(materials).map(({ graph }) => graph));
  writeJsonFile(
    path.join(foilDir, "shaderProps.json"),
    buildShaderPropsFile(shaders, file, (name) => graphs.has(name)),
  );
  writeJsonFile(
    path.join(foilDir, "scene.json"),
    buildMasterDuelScene(readClientLights(am), file),
  );
  // En dernier : il dit que tout le reste est là.
  writeJsonFile(path.join(foilDir, "manifest.json"), {
    version: KIT_VERSION,
    client: source.client,
    materials,
  } satisfies MasterDuelManifest);
  return {
    status: "written",
    materials: Object.keys(materials),
    textures: textures.size,
  };
}
