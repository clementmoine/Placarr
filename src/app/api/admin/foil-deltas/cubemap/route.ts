import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { NextResponse } from "next/server";

import { clientSceneRecipe } from "@/app/admin/foil-deltas/_engine/clientScenes";
import { listEffectPacks } from "@/effects";
import { requireAdmin } from "@/lib/auth";
import { createTtlCache } from "@/lib/cache";
import { packStagingDir } from "@/lib/packPaths";
import { decodeBc1Rgba } from "@/lib/unity/bcn";
import {
  iterClassTreeEntries,
  loadUnityFs,
  resolveResourceBlob,
} from "@/lib/unity/loadUnityFs";
import { SHADER_CLASS_ID } from "@/lib/unity/shader";

const CUBEMAP_CLASS_ID = 89;
/** `TextureFormat.DXT1` d'Unity : blocs de 4×4 pixels sur 8 octets. */
const DXT1 = 10;

function dxt1Bytes(edge: number): number {
  return Math.ceil(edge / 4) * Math.ceil(edge / 4) * 8;
}

const cubeCache = createTtlCache<Uint8Array>({ ttlMs: 10 * 60 * 1000, max: 8 });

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

type Pointer = { m_PathID?: bigint | number | string };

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
      const loaded = loadUnityFs(readFileSync(bundlePath));
      let target: string | null = null;
      for (const { tree } of iterClassTreeEntries(loaded, SHADER_CLASS_ID)) {
        const shader = tree as {
          m_ParsedForm?: { m_Name?: string };
          m_NonModifiableTextures?: [string, Pointer][];
        };
        if (shader.m_ParsedForm?.m_Name !== source.shader) continue;
        const entry = shader.m_NonModifiableTextures?.find(
          ([name]) => name === sampler,
        );
        target = entry ? String(entry[1].m_PathID ?? "") : null;
      }
      for (const { tree, pathId } of iterClassTreeEntries(
        loaded,
        CUBEMAP_CLASS_ID,
      )) {
        if (!target || pathId !== target) continue;
        const cube = tree as {
          m_Width?: number;
          m_TextureFormat?: number;
          m_MipCount?: number;
          m_StreamData?: {
            offset?: bigint | number;
            size?: number;
            path?: string;
          };
        };
        const size = Number(cube.m_Width ?? 0);
        const mips = Number(cube.m_MipCount ?? 0);
        const stream = cube.m_StreamData;
        // Seul le format lu dans ce client est décodé ici.
        if (cube.m_TextureFormat !== DXT1 || !stream?.path) break;
        const blob = resolveResourceBlob(loaded, stream.path);
        if (!blob || from >= mips) break;
        const data = blob.subarray(
          Number(stream.offset ?? 0),
          Number(stream.offset ?? 0) + Number(stream.size ?? 0),
        );
        const levelBytes = (level: number) =>
          dxt1Bytes(Math.max(1, size >> level));
        let faceBytes = 0;
        for (let level = 0; level < mips; level++)
          faceBytes += levelBytes(level);
        if (data.length < faceBytes * 6) break;

        const chunks: Uint8Array[] = [];
        for (let level = from; level < mips; level++) {
          const edge = Math.max(1, size >> level);
          let offset = 0;
          for (let before = 0; before < level; before++) {
            offset += levelBytes(before);
          }
          for (let face = 0; face < 6; face++) {
            const start = face * faceBytes + offset;
            chunks.push(
              decodeBc1Rgba(
                data.subarray(start, start + levelBytes(level)),
                edge,
                edge,
              ),
            );
          }
        }
        const header = new Uint32Array([
          Math.max(1, size >> from),
          from,
          mips - from,
        ]);
        const total = chunks.reduce((sum, chunk) => sum + chunk.length, 12);
        payload = new Uint8Array(total);
        payload.set(new Uint8Array(header.buffer), 0);
        let cursor = 12;
        for (const chunk of chunks) {
          payload.set(chunk, cursor);
          cursor += chunk.length;
        }
        cubeCache.set(cacheKey, payload);
      }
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
