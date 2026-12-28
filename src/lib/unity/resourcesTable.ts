/**
 * Ressources nommées d'une application Unity (`Resources.Load`).
 *
 * `globalgamemanagers` porte la table chemin → objet. Le chemin dit ce que le
 * nom de la texture ne dit pas, la langue par exemple (`images_en/cards/…`).
 * L'objet est dans un fichier sérialisé voisin, ses pixels dans son `.resS`.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { loadSerializedAssets } from "./apkAssets";
import { classIdOf, pathIdOf } from "./loadUnityFs";
import { rgbaFromTexture2DObject } from "./texture2d";

const RESOURCE_MANAGER_CLASS = 147;
const TEXTURE2D_CLASS = 28;
/** `unityfs-js` ne rend rien sur un fichier plus petit : on le complète. */
const MIN_FILE_BYTES = 8_192;
/** Taille du fichier dans l'en-tête sérialisé (version 22 et suivantes). */
const HEADER_FILE_SIZE_OFFSET = 24;

export type UnityResource = {
  /** Chemin en minuscules, sans extension : `images_en/cards/op01-001`. */
  path: string;
  /** Fichier sérialisé, à côté de `globalgamemanagers`. */
  file: string;
  pathId: string;
};

export type UnityPixels = { rgba: Buffer; width: number; height: number };

type SerializedFile = {
  objects: readonly { offset: bigint | number; size: number }[];
  externals: readonly { path: string }[];
  reader: { seek: (offset: number) => void; read: (n: number) => Uint8Array };
};

type SerializedManager = { primaryAssetFile?: SerializedFile | null };

/** Table `m_Container` : nombre, puis (chemin, fichier, objet) à la suite. */
export function parseResourceContainer(
  raw: Buffer,
  externals: readonly string[],
): UnityResource[] {
  const out: UnityResource[] = [];
  let at = 4;
  for (let left = raw.readInt32LE(0); left > 0; left -= 1) {
    const length = raw.readInt32LE(at);
    at += 4;
    const name = raw.toString("utf8", at, at + length);
    at = (at + length + 3) & ~3;
    // Le rang 0 désigne le fichier lui-même, les suivants ses références.
    const file = externals[raw.readInt32LE(at) - 1];
    const pathId = String(raw.readBigInt64LE(at + 4));
    at += 12;
    if (file) out.push({ path: name, file, pathId });
  }
  return out;
}

export async function readUnityResources(
  dataDir: string,
): Promise<UnityResource[]> {
  const manager = (await loadSerializedAssets(
    readFileSync(path.join(dataDir, "globalgamemanagers")),
  )) as unknown as SerializedManager;
  const file = manager.primaryAssetFile;
  const table = file?.objects.find(
    (object) => classIdOf(object) === RESOURCE_MANAGER_CLASS,
  );
  if (!file || !table) return [];
  file.reader.seek(Number(table.offset));
  return parseResourceContainer(
    Buffer.from(file.reader.read(table.size)),
    file.externals.map((external) => external.path),
  );
}

/** Complète un petit fichier par des zéros, taille d'en-tête comprise. */
export function padSerializedFile(bytes: Buffer): Buffer {
  if (bytes.byteLength >= MIN_FILE_BYTES) return bytes;
  const padded = Buffer.alloc(MIN_FILE_BYTES);
  bytes.copy(padded);
  padded.writeBigInt64BE(BigInt(MIN_FILE_BYTES), HEADER_FILE_SIZE_OFFSET);
  return padded;
}

/** Pixels d'une ressource ; `null` si ce n'est pas une texture lisible. */
export async function decodeUnityResource(
  dataDir: string,
  resource: UnityResource,
): Promise<UnityPixels | null> {
  const file = path.join(dataDir, resource.file);
  if (!existsSync(file)) return null;
  const manager = (await loadSerializedAssets(
    padSerializedFile(readFileSync(file)),
  )) as unknown as {
    getObjectInfosByClass: (name: string) => readonly { object?: unknown }[];
  };
  const info = manager
    .getObjectInfosByClass("Texture2D")
    .find((row) => pathIdOf(row) === resource.pathId);
  if (!info || classIdOf(info) !== TEXTURE2D_CLASS || !info.object) return null;
  const stream = `${resource.file}.resS`;
  const resourceBlobs = new Map<string, Uint8Array>();
  if (existsSync(path.join(dataDir, stream))) {
    resourceBlobs.set(stream, readFileSync(path.join(dataDir, stream)));
  }
  return rgbaFromTexture2DObject(
    info.object as Parameters<typeof rgbaFromTexture2DObject>[0],
    resource.path,
    { resourceBlobs },
  );
}
