/**
 * Cubemaps qu'un shader impose à tous ses matériaux. Le lien échantillonneur →
 * cubemap est celui du shader (`m_NonModifiableTextures`) : aucun nom ici.
 */

import { decodeBc1Rgba } from "./bcn";
import {
  iterClassTreeEntries,
  resolveResourceBlob,
  type LoadedUnityFs,
} from "./loadUnityFs";
import { SHADER_CLASS_ID } from "./shader";

const CUBEMAP_CLASS_ID = 89;
/** `TextureFormat.DXT1` d'Unity : blocs de 4×4 pixels sur 8 octets. */
const DXT1 = 10;

type Pointer = { m_FileID?: number; m_PathID?: bigint | number | string };

export type ShaderCubemap = {
  /** Nom de l'objet dans le bundle. */
  name: string;
  srgb: boolean;
  /** Côté du premier niveau livré, son rang, et le nombre de niveaux. */
  size: number;
  baseLevel: number;
  levels: number;
  /** `taille, premier niveau, niveaux` (u32), puis six faces RGBA par niveau. */
  payload: Uint8Array;
};

function dxt1Bytes(edge: number): number {
  return Math.ceil(edge / 4) * Math.ceil(edge / 4) * 8;
}

/** Échantillonneurs du shader dont la texture imposée est dans ce bundle. */
function ownedTextures(
  loaded: LoadedUnityFs,
  shaderName: string,
): Map<string, string> {
  const owned = new Map<string, string>();
  for (const { tree } of iterClassTreeEntries(loaded, SHADER_CLASS_ID)) {
    const shader = tree as {
      m_ParsedForm?: { m_Name?: string };
      m_NonModifiableTextures?: [string, Pointer][];
    };
    if (shader.m_ParsedForm?.m_Name !== shaderName) continue;
    for (const [sampler, pointer] of shader.m_NonModifiableTextures ?? []) {
      if (Number(pointer.m_FileID ?? 0) !== 0) continue;
      owned.set(sampler, String(pointer.m_PathID ?? ""));
    }
  }
  return owned;
}

function encodeCube(
  loaded: LoadedUnityFs,
  tree: unknown,
  from: number,
): ShaderCubemap | null {
  const cube = tree as {
    m_Name?: string;
    m_Width?: number;
    m_TextureFormat?: number;
    m_MipCount?: number;
    m_ColorSpace?: number;
    m_StreamData?: { offset?: bigint | number; size?: number; path?: string };
  };
  const size = Number(cube.m_Width ?? 0);
  const mips = Number(cube.m_MipCount ?? 0);
  const stream = cube.m_StreamData;
  // Seul le format lu dans les clients est décodé ici.
  if (cube.m_TextureFormat !== DXT1 || !stream?.path || from >= mips) {
    return null;
  }
  const blob = resolveResourceBlob(loaded, stream.path);
  if (!blob) return null;
  const start = Number(stream.offset ?? 0);
  const data = blob.subarray(start, start + Number(stream.size ?? 0));
  const edgeOf = (level: number) => Math.max(1, size >> level);
  const offsets = [0];
  for (let level = 0; level < mips; level++) {
    offsets.push(offsets[level]! + dxt1Bytes(edgeOf(level)));
  }
  const faceBytes = offsets[mips]!;
  if (data.length < faceBytes * 6) return null;

  const chunks: Uint8Array[] = [
    new Uint8Array(new Uint32Array([edgeOf(from), from, mips - from]).buffer),
  ];
  for (let level = from; level < mips; level++) {
    for (let face = 0; face < 6; face++) {
      const at = face * faceBytes;
      chunks.push(
        decodeBc1Rgba(
          data.subarray(at + offsets[level]!, at + offsets[level + 1]!),
          edgeOf(level),
          edgeOf(level),
        ),
      );
    }
  }
  const payload = new Uint8Array(
    chunks.reduce((sum, chunk) => sum + chunk.length, 0),
  );
  let cursor = 0;
  for (const chunk of chunks) {
    payload.set(chunk, cursor);
    cursor += chunk.length;
  }
  return {
    name: String(cube.m_Name ?? ""),
    srgb: Number(cube.m_ColorSpace ?? 0) === 1,
    size: edgeOf(from),
    baseLevel: from,
    levels: mips - from,
    payload,
  };
}

/** Par échantillonneur, son cubemap à partir du niveau que `from` demande. */
export function readShaderCubemaps(
  loaded: LoadedUnityFs,
  shaderName: string,
  from: (sampler: string) => number,
): Map<string, ShaderCubemap> {
  const owned = ownedTextures(loaded, shaderName);
  const out = new Map<string, ShaderCubemap>();
  for (const { tree, pathId } of iterClassTreeEntries(
    loaded,
    CUBEMAP_CLASS_ID,
  )) {
    for (const [sampler, target] of owned) {
      if (!pathId || target !== pathId) continue;
      const cube = encodeCube(loaded, tree, from(sampler));
      if (cube) out.set(sampler, cube);
    }
  }
  return out;
}
