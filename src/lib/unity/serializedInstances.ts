/**
 * Ce que les scènes et prefabs d'un client Unity disent réellement : les
 * réglages sérialisés de ses scripts, et la mise en page des rectangles
 * d'interface qui accueillent une carte.
 *
 * Côté serveur seulement (lit les fichiers du client posé sous `data/`).
 * Un joueur Unity n'embarque pas d'arbre de types : les objets natifs
 * (`Transform`, `Canvas`, `Camera`) sont lus par position, avec les décalages
 * de la génération de moteur vérifiée ci-dessous.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { loadSerializedAssets } from "@/lib/unity/apkAssets";

import {
  readSerializedFields,
  type SerializedField,
  type SerializedValue,
  type SerializedVariants,
} from "./managedConstants";
import {
  cardView,
  type CardView,
  type RectNode,
  type Vec2,
} from "./sceneLayout";

/** Une vue de carte du client : où sa caméra voit la carte. */
export type CardContext = {
  file: string;
  /** Canevas racine, rectangle de la carte et caméra, par leur nom d'objet. */
  canvas: string;
  rect: string;
  camera: string;
  fovDeg: number;
  /** Rotation monde de la caméra, quaternion `(x, y, z, w)`. */
  cameraRotation: number[];
  view: CardView;
};

const GAME_OBJECT = 1;
const CAMERA = 20;
const MONO_BEHAVIOUR = 114;
const MONO_SCRIPT = 115;
const CANVAS = 223;
const RECT_TRANSFORM = 224;

/** Mode « caméra » d'un canevas : il remplit la vue à la distance du plan. */
const SCREEN_SPACE_CAMERA = 1;
/** Mode « tenir dans le parent » d'un ajusteur de ratio. */
const FIT_IN_PARENT = 3;

/**
 * Décalages des objets natifs, relevés sur un joueur Unity 6000.3 et vérifiés
 * par leurs voisins (ouverture 16, capteur 36×24, plans 0,3 et 1000). Une
 * autre génération de moteur doit être revérifiée avant d'être ajoutée.
 */
const NATIVE_LAYOUT = {
  revisionPrefix: "6000.",
  transform: { rotation: 12, position: 28, scale: 40, childCount: 52 },
  canvas: { renderMode: 16, camera: 24 },
  camera: { fieldOfView: 124, orthographic: 128 },
} as const;

/** Fichiers sérialisés d'un joueur Unity qui portent scènes et prefabs. */
const SCENE_FILE = /^(level\d+|sharedassets\d+\.assets|resources\.assets)$/;
const SCRIPT_FILE = "globalgamemanagers.assets";

type RawObject = { classID: number; pathID: bigint | number | string };
type RawFile = {
  objects: RawObject[];
  getObjectUsingTreeJSON(object: unknown): unknown;
};

/** Ce qu'il faut pour reconnaître et mesurer un rectangle de carte. */
export type CardRectQuery = {
  /** Scripts qui placent une carte dans leur rectangle. */
  classes: ReadonlySet<string>;
  /** Largeur et hauteur de référence de la carte, en unités d'objet. */
  cardSize: Vec2;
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

async function openFile(
  file: string,
): Promise<{ files: RawFile[]; revision: string }> {
  try {
    const manager = (await loadSerializedAssets(readFileSync(file))) as
      { assetFiles?: RawFile[]; unityRevision?: unknown } | undefined;
    return {
      files: manager?.assetFiles ?? [],
      revision: String(manager?.unityRevision ?? ""),
    };
  } catch {
    return { files: [], revision: "" };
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

/** Accès par identifiant aux objets d'un fichier, octets lus à la demande. */
function indexFile(file: RawFile) {
  const byId = new Map<string, RawObject>();
  for (const object of file.objects) byId.set(String(object.pathID), object);
  const cache = new Map<string, Uint8Array | null>();
  const bytesOf = (id: string): Uint8Array | null => {
    if (!cache.has(id)) {
      const object = byId.get(id);
      cache.set(id, object ? rawBytes(file, object) : null);
    }
    return cache.get(id) ?? null;
  };
  const view = (bytes: Uint8Array) =>
    new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  /** Identifiant porté par une référence d'objet à ce décalage. */
  const pointer = (bytes: Uint8Array, offset: number) =>
    String(view(bytes).getBigInt64(offset + 4, true));
  const gameObject = (id: string) => {
    const bytes = bytesOf(id);
    if (!bytes || byId.get(id)?.classID !== GAME_OBJECT) return null;
    const data = view(bytes);
    const count = data.getInt32(0, true);
    if (count < 0 || 4 + count * 12 + 8 > bytes.length) return null;
    const components: string[] = [];
    for (let i = 0; i < count; i++) components.push(pointer(bytes, 4 + i * 12));
    const nameAt = 4 + count * 12 + 4;
    const length = data.getInt32(nameAt, true);
    return {
      components,
      name: new TextDecoder().decode(
        bytes.subarray(nameAt + 4, nameAt + 4 + length),
      ),
    };
  };
  return { byId, bytesOf, view, pointer, gameObject };
}

type FileIndex = ReturnType<typeof indexFile>;

/** Un `Transform` ou `RectTransform` brut. */
function readTransform(index: FileIndex, id: string) {
  const bytes = index.bytesOf(id);
  const classID = index.byId.get(id)?.classID;
  if (!bytes || bytes.length < 68) return null;
  const data = index.view(bytes);
  const layout = NATIVE_LAYOUT.transform;
  const float = (offset: number) => data.getFloat32(offset, true);
  const children = data.getInt32(layout.childCount, true);
  const fatherAt = layout.childCount + 4 + children * 12;
  if (children < 0 || fatherAt + 12 > bytes.length) return null;
  const rect = fatherAt + 12;
  const pair = (offset: number): Vec2 => [float(offset), float(offset + 4)];
  return {
    gameObject: index.pointer(bytes, 0),
    father: index.pointer(bytes, fatherAt),
    rotation: [0, 1, 2, 3].map((i) => float(layout.rotation + i * 4)),
    z: float(layout.position + 8),
    scale: pair(layout.scale),
    rect:
      classID === RECT_TRANSFORM && rect + 40 <= bytes.length
        ? {
            anchorMin: pair(rect),
            anchorMax: pair(rect + 8),
            anchoredPosition: pair(rect + 16),
            sizeDelta: pair(rect + 24),
            pivot: pair(rect + 32),
          }
        : null,
  };
}

/** Produit de quaternions `(x, y, z, w)`. */
function multiply(a: readonly number[], b: readonly number[]): number[] {
  return [
    a[3]! * b[0]! + a[0]! * b[3]! + a[1]! * b[2]! - a[2]! * b[1]!,
    a[3]! * b[1]! - a[0]! * b[2]! + a[1]! * b[3]! + a[2]! * b[0]!,
    a[3]! * b[2]! + a[0]! * b[1]! - a[1]! * b[0]! + a[2]! * b[3]!,
    a[3]! * b[3]! - a[0]! * b[0]! - a[1]! * b[1]! - a[2]! * b[2]!,
  ];
}

/** Rotation monde d'un objet : celle de ses parents, composée. */
function worldRotation(index: FileIndex, transformId: string): number[] {
  let rotation = [0, 0, 0, 1];
  let current = transformId;
  for (let guard = 0; guard < 32 && current !== "0"; guard++) {
    const transform = readTransform(index, current);
    if (!transform) break;
    rotation = multiply(transform.rotation, rotation);
    current = transform.father;
  }
  return rotation;
}

/**
 * Lit en une passe les réglages distincts des scripts demandés et, si une
 * requête de rectangle de carte est donnée, la vue de chaque rectangle.
 */
export async function readClientScenes(
  dataDir: string,
  layouts: ReadonlyMap<string, readonly SerializedField[]>,
  cardRects: CardRectQuery | null,
): Promise<{
  serialized: Record<string, SerializedVariants>;
  contexts: CardContext[];
}> {
  const serialized: Record<string, SerializedVariants> = {};
  const contexts: CardContext[] = [];
  if (layouts.size === 0 && !cardRects) return { serialized, contexts };

  // Identifiant du script → nom de classe (le nom ouvre l'objet MonoScript).
  const classOf = new Map<string, string>();
  const scripts = await openFile(path.join(dataDir, SCRIPT_FILE));
  for (const file of scripts.files) {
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
      if (layouts.has(name) || cardRects?.classes.has(name)) {
        classOf.set(String(object.pathID), name);
      }
    }
  }
  if (classOf.size === 0) return { serialized, contexts };
  const nativeKnown = scripts.revision.startsWith(NATIVE_LAYOUT.revisionPrefix);

  let names: string[];
  try {
    names = readdirSync(dataDir);
  } catch {
    return { serialized, contexts };
  }
  type Variant = { values: Record<string, SerializedValue>; count: number };
  const seen = new Map<string, Map<string, Variant>>();

  for (const name of names.filter((entry) => SCENE_FILE.test(entry))) {
    for (const file of (await openFile(path.join(dataDir, name))).files) {
      const index = indexFile(file);
      /** Classe du script d'un `MonoBehaviour`, et ses champs s'ils sont connus. */
      const script = (id: string) => {
        if (index.byId.get(id)?.classID !== MONO_BEHAVIOUR) return null;
        const bytes = index.bytesOf(id);
        if (!bytes || bytes.length < 32) return null;
        const className = classOf.get(index.pointer(bytes, 16));
        if (!className) return null;
        const layout = layouts.get(className);
        return {
          className,
          values: layout ? readSerializedFields(bytes, layout) : {},
          gameObject: index.pointer(bytes, 0),
        };
      };

      for (const object of file.objects) {
        if (object.classID !== MONO_BEHAVIOUR) continue;
        const id = String(object.pathID);
        const found = script(id);
        if (!found) continue;
        if (layouts.has(found.className) && !isUiHelper(found.className)) {
          const key = JSON.stringify(found.values);
          const variants = seen.get(found.className) ?? new Map();
          const entry = variants.get(key) ?? { values: found.values, count: 0 };
          entry.count += 1;
          variants.set(key, entry);
          seen.set(found.className, variants);
        }
        if (cardRects?.classes.has(found.className) && nativeKnown) {
          const context = cardContext(
            index,
            script,
            found.gameObject,
            cardRects.cardSize,
            name,
          );
          if (context) contexts.push(context);
        }
      }
    }
  }

  for (const [className, variants] of seen) {
    const list = [...variants.values()].sort((a, b) => b.count - a.count);
    serialized[className] = {
      instances: list.reduce((sum, entry) => sum + entry.count, 0),
      variants: list,
    };
  }
  return { serialized, contexts };
}

/** Scripts d'interface standard d'Unity, lus pour la mise en page seulement. */
export const UI_SCALER = "CanvasScaler";
export const UI_ASPECT_FITTER = "AspectRatioFitter";

function isUiHelper(className: string): boolean {
  return className === UI_SCALER || className === UI_ASPECT_FITTER;
}

type ScriptReader = (id: string) => {
  className: string;
  values: Record<string, SerializedValue>;
  gameObject: string;
} | null;

/** La vue d'un rectangle de carte : chaîne de rectangles, canevas, caméra. */
function cardContext(
  index: FileIndex,
  script: ScriptReader,
  gameObjectId: string,
  cardSize: Vec2,
  file: string,
): CardContext | null {
  const chain: RectNode[] = [];
  let current = index.gameObject(gameObjectId)?.components[0] ?? "0";
  for (let guard = 0; guard < 48 && current !== "0"; guard++) {
    const transform = readTransform(index, current);
    if (!transform) return null;
    const owner = index.gameObject(transform.gameObject);
    if (!owner) return null;

    let canvasBytes: Uint8Array | null = null;
    let reference: Vec2 | null = null;
    let aspect: number | null = null;
    for (const component of owner.components.slice(1)) {
      if (index.byId.get(component)?.classID === CANVAS) {
        canvasBytes = index.bytesOf(component);
        continue;
      }
      const found = script(component);
      if (!found) continue;
      const values = found.values;
      if (found.className === UI_SCALER) {
        const size = values.m_ReferenceResolution;
        if (Array.isArray(size)) reference = [size[0]!, size[1]!];
      } else if (
        found.className === UI_ASPECT_FITTER &&
        values.m_AspectMode === FIT_IN_PARENT &&
        typeof values.m_AspectRatio === "number"
      ) {
        aspect = values.m_AspectRatio;
      }
    }

    // Canevas racine : il porte l'échelle de référence et sa caméra.
    if (canvasBytes && reference) {
      const data = index.view(canvasBytes);
      if (
        data.getInt32(NATIVE_LAYOUT.canvas.renderMode, true) !==
        SCREEN_SPACE_CAMERA
      ) {
        return null;
      }
      const cameraId = String(
        data.getBigInt64(NATIVE_LAYOUT.canvas.camera, true),
      );
      const camera = index.bytesOf(cameraId);
      if (!camera || index.byId.get(cameraId)?.classID !== CAMERA) return null;
      if (camera[NATIVE_LAYOUT.camera.orthographic] !== 0) return null;
      const fovDeg = index
        .view(camera)
        .getFloat32(NATIVE_LAYOUT.camera.fieldOfView, true);
      const cameraObject = index.gameObject(index.pointer(camera, 0));
      const view = cardView({ canvas: reference, chain, fovDeg, cardSize });
      if (!view || !cameraObject) return null;
      return {
        file,
        canvas: owner.name,
        rect: chain[chain.length - 1]?.name ?? owner.name,
        camera: cameraObject.name,
        fovDeg,
        cameraRotation: worldRotation(index, cameraObject.components[0]!),
        view,
      };
    }

    if (!transform.rect) return null;
    chain.unshift({
      name: owner.name,
      ...transform.rect,
      scale: transform.scale,
      z: transform.z,
      fitInParentAspect: aspect,
    });
    current = transform.father;
  }
  return null;
}
