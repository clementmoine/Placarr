/**
 * Valeurs sérialisées des scripts d'un client Unity : ce qu'un prefab ou une
 * scène donne réellement à un champ, quand le constructeur du script ne dit
 * que la valeur par défaut.
 *
 * Côté serveur seulement (lit les fichiers du client posé sous `data/`).
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { loadSerializedAssets } from "@/lib/unity/apkAssets";

import type { SerializedVariants } from "./clientScenes";
import {
  readSerializedFields,
  type SerializedField,
  type SerializedValue,
} from "./managedConstants";

const MONO_BEHAVIOUR = 114;
const MONO_SCRIPT = 115;

/** Fichiers sérialisés d'un joueur Unity qui portent scènes et prefabs. */
const SCENE_FILE = /^(level\d+|sharedassets\d+\.assets|resources\.assets)$/;
const SCRIPT_FILE = "globalgamemanagers.assets";

type RawFile = {
  objects: { classID: number; pathID: bigint | number | string }[];
  getObjectUsingTreeJSON(object: unknown): unknown;
};

/** Octets bruts d'un objet sans arbre de types, ou `null`. */
function rawBytes(file: RawFile, object: unknown): Uint8Array | null {
  let data: unknown;
  try {
    data = file.getObjectUsingTreeJSON(object);
  } catch {
    return null;
  }
  if (data instanceof Uint8Array) return data;
  if (!data || typeof data !== "object") return null;
  const record = data as Record<number, unknown>;
  const length = Object.keys(record).length;
  if (length === 0 || typeof record[0] !== "number") return null;
  const bytes = new Uint8Array(length);
  for (let i = 0; i < length; i++) bytes[i] = record[i] as number;
  return bytes;
}

async function openFile(file: string): Promise<RawFile[]> {
  try {
    const manager = (await loadSerializedAssets(readFileSync(file))) as
      { assetFiles?: RawFile[] } | undefined;
    return manager?.assetFiles ?? [];
  } catch {
    return [];
  }
}

/** Empreinte des fichiers lus : une nouvelle Sync invalide le cache. */
export function sceneFilesStamp(dataDir: string): string {
  let names: string[];
  try {
    names = readdirSync(dataDir);
  } catch {
    return "";
  }
  return names
    .filter((name) => SCENE_FILE.test(name) || name === SCRIPT_FILE)
    .map((name) => {
      const stat = statSync(path.join(dataDir, name));
      return `${name}:${stat.size}:${stat.mtimeMs}`;
    })
    .join("|");
}

/**
 * Pour chaque classe demandée, les réglages distincts de ses instances dans
 * les scènes et prefabs du client.
 */
export async function serializedVariants(
  dataDir: string,
  layouts: ReadonlyMap<string, readonly SerializedField[]>,
): Promise<Record<string, SerializedVariants>> {
  const out: Record<string, SerializedVariants> = {};
  if (layouts.size === 0) return out;

  // Identifiant du script → nom de classe (le nom ouvre l'objet MonoScript).
  const classOf = new Map<string, string>();
  for (const file of await openFile(path.join(dataDir, SCRIPT_FILE))) {
    for (const object of file.objects) {
      if (object.classID !== MONO_SCRIPT) continue;
      const bytes = rawBytes(file, object);
      if (!bytes || bytes.length < 8) continue;
      const length = new DataView(bytes.buffer, bytes.byteOffset).getInt32(
        0,
        true,
      );
      if (length <= 0 || length > bytes.length - 4) continue;
      const name = new TextDecoder().decode(bytes.subarray(4, 4 + length));
      if (layouts.has(name)) classOf.set(String(object.pathID), name);
    }
  }
  if (classOf.size === 0) return out;

  let names: string[];
  try {
    names = readdirSync(dataDir);
  } catch {
    return out;
  }
  const seen = new Map<
    string,
    Map<string, { values: Record<string, SerializedValue>; count: number }>
  >();
  for (const name of names.filter((entry) => SCENE_FILE.test(entry))) {
    for (const file of await openFile(path.join(dataDir, name))) {
      for (const object of file.objects) {
        if (object.classID !== MONO_BEHAVIOUR) continue;
        const bytes = rawBytes(file, object);
        if (!bytes || bytes.length < 32) continue;
        const script = String(
          new DataView(bytes.buffer, bytes.byteOffset).getBigInt64(20, true),
        );
        const className = classOf.get(script);
        if (!className) continue;
        const values = readSerializedFields(bytes, layouts.get(className)!);
        const key = JSON.stringify(values);
        const variants = seen.get(className) ?? new Map();
        const entry = variants.get(key) ?? { values, count: 0 };
        entry.count += 1;
        variants.set(key, entry);
        seen.set(className, variants);
      }
    }
  }
  for (const [className, variants] of seen) {
    const list = [...variants.values()].sort((a, b) => b.count - a.count);
    out[className] = {
      instances: list.reduce((sum, entry) => sum + entry.count, 0),
      variants: list,
    };
  }
  return out;
}
