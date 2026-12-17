/**
 * Les matériaux qu'un client Unity livre pour une carte, lus en entier dans
 * son bundle : mots-clés, flottants, couleurs, et chaque texture liée avec le
 * bundle qui la porte.
 *
 * Côté serveur seulement. Aucun nom de jeu : le bundle de la carte, les
 * bundles partagés et le dossier où chercher viennent de l'appelant.
 */

import { readFileSync } from "node:fs";
import path from "node:path";

import {
  iterClassTreeEntries,
  loadUnityFs,
  type LoadedUnityFs,
} from "@/lib/unity/loadUnityFs";

const MATERIAL = 21;
const TEXTURE_2D = 28;
const CUBEMAP = 89;
const TEXTURE_2D_ARRAY = 187;

/** Une texture liée par un matériau, et où la trouver. */
export type ClientTextureRef = {
  name: string;
  /** Fichier du bundle qui la porte. */
  bundle: string;
  kind: "2d" | "array" | "cube";
  srgb: boolean;
  width: number;
  height: number;
  mips: number;
  /** `repeat` ou `clamp`, tel que réglé sur la texture. */
  wrap: "repeat" | "clamp";
  /** `TextureFormat` d'Unity. */
  format: number;
};

export type ClientMaterial = {
  name: string;
  keywords: string[];
  floats: Record<string, number>;
  colors: Record<string, number[]>;
  /** Par propriété : la texture liée, ou `null` si le lien n'est pas résolu. */
  textures: Record<string, ClientTextureRef | null>;
};

type Pointer = { m_FileID?: number; m_PathID?: bigint | number | string };

type TextureIndex = Map<string, ClientTextureRef>;

/** Nom d'archive d'un bundle, celui que citent les références externes. */
function archiveName(loaded: LoadedUnityFs): string | null {
  for (const key of loaded.resourceBlobs.keys()) {
    const match = /^(CAB-[0-9a-f]+)$/i.exec(key);
    if (match) return match[1]!.toLowerCase();
  }
  return null;
}

function indexTextures(loaded: LoadedUnityFs, bundle: string): TextureIndex {
  const index: TextureIndex = new Map();
  const kinds = [
    [TEXTURE_2D, "2d"],
    [TEXTURE_2D_ARRAY, "array"],
    [CUBEMAP, "cube"],
  ] as const;
  for (const [classId, kind] of kinds) {
    let entries: ReturnType<typeof iterClassTreeEntries>;
    try {
      entries = iterClassTreeEntries(loaded, classId);
    } catch {
      continue;
    }
    for (const { tree, pathId } of entries) {
      if (!pathId) continue;
      const texture = tree as {
        m_Name?: string;
        m_Width?: number;
        m_Height?: number;
        m_MipCount?: number;
        m_ColorSpace?: number;
        m_TextureFormat?: number;
        m_TextureSettings?: { m_WrapU?: number };
      };
      if (!texture.m_Name) continue;
      index.set(pathId, {
        name: texture.m_Name,
        bundle,
        kind,
        srgb: Number(texture.m_ColorSpace ?? 0) === 1,
        width: Number(texture.m_Width ?? 0),
        height: Number(texture.m_Height ?? 0),
        mips: Number(texture.m_MipCount ?? 1),
        wrap: texture.m_TextureSettings?.m_WrapU === 1 ? "clamp" : "repeat",
        format: Number(texture.m_TextureFormat ?? 0),
      });
    }
  }
  return index;
}

/** Bundles partagés, indexés par leur nom d'archive. */
export type SharedBundles = Map<string, TextureIndex>;

export function openSharedBundles(
  dir: string,
  files: readonly string[],
): SharedBundles {
  const shared: SharedBundles = new Map();
  for (const file of files) {
    let loaded: LoadedUnityFs;
    try {
      loaded = loadUnityFs(readFileSync(path.join(dir, file)));
    } catch {
      continue;
    }
    const archive = archiveName(loaded);
    if (archive) shared.set(archive, indexTextures(loaded, file));
  }
  return shared;
}

/** Tableau de paires `[clé, valeur]` d'Unity → entrées. */
function pairs(raw: unknown): [string, unknown][] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is [string, unknown] =>
      Array.isArray(item) && typeof item[0] === "string",
  );
}

/** Tous les matériaux d'un bundle de carte, textures résolues. */
export function readClientMaterials(
  dir: string,
  bundle: string,
  shared: SharedBundles,
): ClientMaterial[] {
  const loaded = loadUnityFs(readFileSync(path.join(dir, bundle)));
  const own = indexTextures(loaded, bundle);
  const externals = (
    (loaded.assetFiles[0] as { externals?: { path?: string }[] } | undefined)
      ?.externals ?? []
  ).map((external) => {
    const match = /(CAB-[0-9a-f]+)$/i.exec(external.path ?? "");
    return match ? match[1]!.toLowerCase() : null;
  });

  const resolve = (pointer: Pointer | undefined): ClientTextureRef | null => {
    const id = String(pointer?.m_PathID ?? "0");
    if (id === "0") return null;
    const file = Number(pointer?.m_FileID ?? 0);
    if (file === 0) return own.get(id) ?? null;
    const archive = externals[file - 1];
    return (archive && shared.get(archive)?.get(id)) || null;
  };

  const out: ClientMaterial[] = [];
  for (const { tree } of iterClassTreeEntries(loaded, MATERIAL)) {
    const material = tree as {
      m_Name?: string;
      m_ValidKeywords?: string[];
      m_SavedProperties?: {
        m_Floats?: unknown;
        m_Colors?: unknown;
        m_TexEnvs?: unknown;
      };
    };
    const saved = material.m_SavedProperties;
    if (!material.m_Name || !saved) continue;
    const textures: Record<string, ClientTextureRef | null> = {};
    for (const [slot, env] of pairs(saved.m_TexEnvs)) {
      const pointer = (env as { m_Texture?: Pointer }).m_Texture;
      if (String(pointer?.m_PathID ?? "0") === "0") continue;
      textures[slot] = resolve(pointer);
    }
    out.push({
      name: material.m_Name,
      keywords: [...(material.m_ValidKeywords ?? [])],
      floats: Object.fromEntries(
        pairs(saved.m_Floats).map(([key, value]) => [key, Number(value)]),
      ),
      colors: Object.fromEntries(
        pairs(saved.m_Colors).map(([key, value]) => {
          const color = value as {
            r?: number;
            g?: number;
            b?: number;
            a?: number;
          };
          return [
            key,
            [color.r ?? 0, color.g ?? 0, color.b ?? 0, color.a ?? 0],
          ];
        }),
      ),
      textures,
    });
  }
  return out;
}
