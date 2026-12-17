/**
 * Shaders de carte d'un client mobile, lus sans filtre de nom.
 *
 * L'extraction du produit ne garde que les shaders dont le nom contient un
 * mot attendu : un finish au nom nouveau n'est pas extrait. Le critère des
 * données est ailleurs : un shader de carte est compilé en deux variantes de
 * défilement (au repos et incliné). Ce module lit tous les shaders qui les
 * ont, leurs matériaux et leurs textures.
 *
 * Côté serveur seulement. Aucun nom de jeu : les mots-clés de défilement et
 * les rôles viennent de l'appelant.
 */

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import sharp from "sharp";
import type { AssetManager } from "unityfs-js";

import { toWebgl2Fragment } from "@/core/render/unity/webglFragment";
import {
  resolveAssetManager,
  resolveBlobFromMap,
  resourceBlobsFromAssetManager,
} from "@/lib/unity/loadUnityFs";
import {
  blobEntryGlsl,
  iterParsedShaders,
  variantMap,
} from "@/lib/unity/lorcanaShader";
import { decompressPlatformBlobs } from "@/lib/unity/shader";
import { variantKey } from "@/lib/unity/variantKey";

export type ScrollKeywords = {
  tilt: string;
  time: string;
  /** Paquet Node qui décode les blocs compressés du client. */
  decoderPackage: string;
};

/** Un matériau du client, et les fragments de ses deux variantes. */
export type ScrollMaterial = {
  name: string;
  graph: string;
  keywords: string[];
  /** Fragment incliné et fragment au repos, par leur nom de fichier. */
  fragment: string | null;
  fragmentTime: string | null;
  floats: Record<string, number>;
  colors: Record<string, number[]>;
  textures: Record<
    string,
    {
      name: string;
      wrap: "repeat" | "clamp";
      filter: "point" | "bilinear" | "trilinear";
      mipmaps: boolean;
    }
  >;
};

export type ScrollClient = {
  /** Nom de fichier du fragment → source GLSL. */
  fragments: Map<string, string>;
  materials: ScrollMaterial[];
  texturePng(name: string): Promise<Buffer | null>;
};

type ParsedShader = ReturnType<typeof iterParsedShaders>[number];

/** Version du moteur écrite dans l'en-tête d'un bundle UnityFS. */
function unityRevision(bytes: Uint8Array): string | undefined {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 64));
  return /\d{4}\.\d+\.\d+[a-z]\d+/.exec(head)?.[0];
}

/** La variante dont les mots-clés contiennent ceux demandés, la plus courte. */
function resolveVariant(
  variants: ReadonlyMap<string, string>,
  keywords: string[],
): string | null {
  const key = variantKey(keywords);
  const exact = variants.get(key);
  if (exact) return exact;
  const wanted = key ? key.split("__") : [];
  let best: { size: number; file: string } | null = null;
  for (const [have, file] of variants) {
    const parts = new Set(have ? have.split("__") : []);
    if (!wanted.every((part) => parts.has(part))) continue;
    if (!best || parts.size < best.size) best = { size: parts.size, file };
  }
  return best?.file ?? null;
}

export async function openScrollClient(
  bundlePath: string,
  scroll: ScrollKeywords,
): Promise<ScrollClient> {
  const bytes = readFileSync(bundlePath);
  const manager: AssetManager = await resolveAssetManager(bytes, {
    enableTypeTree: false,
    unityRevision: unityRevision(bytes),
  });
  const resourceBlobs = resourceBlobsFromAssetManager(manager);

  const graphOf = new Map<string, string>();
  for (const info of manager.getObjectInfosByClass("Shader")) {
    try {
      const shader = info.object as ParsedShader;
      graphOf.set(String(info.pathID), String(shader.parsedForm?.name ?? ""));
    } catch {
      /* forme de shader illisible */
    }
  }

  const fragments = new Map<string, string>();
  const tiltOf = new Map<string, Map<string, string>>();
  const timeOf = new Map<string, Map<string, string>>();
  for (const shader of iterParsedShaders((className) =>
    manager.getObjectInfosByClass(className),
  )) {
    const form = shader.parsedForm;
    const names = form?.keywordNames ?? [];
    if (!form || !names.includes(scroll.tilt) || !names.includes(scroll.time)) {
      continue;
    }
    const graph = String(form.name ?? "");
    const data = decompressPlatformBlobs(shader)[0]?.data;
    if (!data?.length) continue;
    const leaf = graph.split("/").pop() ?? graph;
    const tilt = new Map<string, string>();
    const time = new Map<string, string>();
    for (const [blobIndex, keywords] of variantMap(form)) {
      if (
        keywords.some(
          (k) => k.startsWith("UNITY_UI_") || k.startsWith("STEREO"),
        )
      ) {
        continue;
      }
      const isTime = keywords.includes(scroll.time);
      if (!isTime && !keywords.includes(scroll.tilt)) continue;
      const glsl = blobEntryGlsl(data, blobIndex);
      // Vertex et fragment partagent l'entrée : seul le fragment nous sert.
      if (!glsl) continue;
      const key = variantKey(keywords);
      const file = `${leaf}${key ? `__${key}` : ""}${isTime ? `__${scroll.time}` : ""}.frag`;
      fragments.set(file, toWebgl2Fragment(glsl, { stripControlChars: false }));
      (isTime ? time : tilt).set(key, file);
    }
    tiltOf.set(graph, tilt);
    timeOf.set(graph, time);
  }

  type Texture = {
    name?: string;
    mipCount?: number;
    textureSettings?: {
      wrapMode?: number;
      filterMode?: number;
    };
  };
  const textureOf = new Map<string, Texture>();
  for (const info of manager.getObjectInfosByClass("Texture2D")) {
    try {
      textureOf.set(String(info.pathID), info.object as Texture);
    } catch {
      /* texture illisible */
    }
  }

  const materials: ScrollMaterial[] = [];
  for (const info of manager.getObjectInfosByClass("Material")) {
    let material: {
      name?: string;
      shader?: { pathID?: bigint | number };
      validKeywords?: string[];
      savedProperties?: {
        texEnvs?: {
          key: string;
          value: { texture?: { pathID?: bigint | number } };
        }[];
        floats?: { key: string; value: number }[];
        colors?: {
          key: string;
          value: { r: number; g: number; b: number; a: number };
        }[];
      };
    };
    try {
      material = info.object as typeof material;
    } catch {
      continue;
    }
    const graph = graphOf.get(String(material.shader?.pathID ?? ""));
    const tilt = graph ? tiltOf.get(graph) : undefined;
    if (!graph || !tilt || !material.name) continue;
    const keywords = [...(material.validKeywords ?? [])];
    const textures: ScrollMaterial["textures"] = {};
    for (const env of material.savedProperties?.texEnvs ?? []) {
      const texture = textureOf.get(String(env.value.texture?.pathID ?? ""));
      if (!texture?.name) continue;
      const settings = texture.textureSettings;
      textures[env.key] = {
        name: texture.name,
        wrap: (settings?.wrapMode ?? 0) === 1 ? "clamp" : "repeat",
        filter:
          (["point", "bilinear", "trilinear"] as const)[
            settings?.filterMode ?? 1
          ] ?? "bilinear",
        mipmaps: (texture.mipCount ?? 1) > 1,
      };
    }
    materials.push({
      name: material.name,
      graph,
      keywords,
      fragment: resolveVariant(tilt, keywords),
      fragmentTime: resolveVariant(timeOf.get(graph) ?? new Map(), keywords),
      floats: Object.fromEntries(
        (material.savedProperties?.floats ?? []).map((f) => [f.key, f.value]),
      ),
      colors: Object.fromEntries(
        (material.savedProperties?.colors ?? []).map((c) => [
          c.key,
          [c.value.r, c.value.g, c.value.b, c.value.a],
        ]),
      ),
      textures,
    });
  }

  return {
    fragments,
    materials,
    async texturePng(name: string) {
      for (const info of manager.getObjectInfosByClass("Texture2D")) {
        if (String(info.name ?? "") !== name) continue;
        const decoded = decodeTexture(
          info.object,
          scroll.decoderPackage,
          resourceBlobs,
        );
        if (!decoded) return null;
        return sharp(decoded.rgba, {
          raw: { width: decoded.width, height: decoded.height, channels: 4 },
        })
          .png()
          .toBuffer();
      }
      return null;
    },
  };
}

type BlockDecoder = {
  decodeAstc(
    data: Uint8Array,
    width: number,
    height: number,
    blockWidth: number,
    blockHeight: number,
  ): Uint8Array;
};

type ClientTexture = {
  width?: number;
  height?: number;
  /** Nom du format, tel que le moteur le nomme (`ASTC_RGB_6x6`…). */
  textureFormat?: string | number;
  data?: Uint8Array;
  streamData?: { path?: string; offset?: number | bigint; size?: number };
  _streamData?: { path?: string; offset?: number | bigint; size?: number };
};

/** Côté d'un bloc ASTC, lu dans le nom du format. */
export function astcBlockOf(format: unknown): number | null {
  const match = /^ASTC_[A-Z]+_(\d+)x\1$/.exec(String(format ?? ""));
  return match ? Number(match[1]) : null;
}

/**
 * Décode une texture ASTC du client, haut de l'image en première ligne.
 *
 * Le décodeur est chargé par Node lui-même, sous un nom que l'empaqueteur du
 * serveur ne suit pas : empaqueté, son binaire n'est plus trouvé. C'est le
 * même décodeur que la chaîne commune (`lib/unity/texture2d`), qui rend du
 * BGRA retourné.
 */
function decodeTexture(
  object: unknown,
  decoderPackage: string,
  resourceBlobs: ReadonlyMap<string, Uint8Array>,
): { rgba: Buffer; width: number; height: number } | null {
  const texture = object as ClientTexture;
  const block = astcBlockOf(texture.textureFormat);
  const width = Number(texture.width ?? 0);
  const height = Number(texture.height ?? 0);
  if (block == null || width <= 0 || height <= 0) return null;
  const stream = texture._streamData ?? texture.streamData;
  const blob = stream?.path
    ? resolveBlobFromMap(resourceBlobs, String(stream.path))
    : null;
  const offset = Number(stream?.offset ?? 0);
  const payload = texture.data?.byteLength
    ? texture.data
    : blob && stream?.size
      ? blob.subarray(offset, offset + stream.size)
      : null;
  if (!payload?.byteLength) return null;
  const native = createRequire(path.join(process.cwd(), "package.json"));
  const decoder = native(decoderPackage) as BlockDecoder;
  const bgra = decoder.decodeAstc(payload, width, height, block, block);
  const rgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    const from = (height - 1 - y) * width * 4;
    const to = y * width * 4;
    for (let x = 0; x < width * 4; x += 4) {
      rgba[to + x] = bgra[from + x + 2]!;
      rgba[to + x + 1] = bgra[from + x + 1]!;
      rgba[to + x + 2] = bgra[from + x]!;
      rgba[to + x + 3] = bgra[from + x + 3]!;
    }
  }
  return { rgba, width, height };
}
