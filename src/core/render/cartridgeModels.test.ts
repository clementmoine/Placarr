import fs from "node:fs";
import path from "node:path";

import { Box3, Matrix3, Mesh, Vector3, type Object3D } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { describe, expect, it } from "vitest";

import { cartridgeShape } from "./cartridgeGeometry";
import {
  cartridgeEndLabelSize,
  cartridgeModelSpec,
  type CartridgeModelSpec,
} from "./cartridgeModels";
import { labelFrame } from "./labelFrame";

const MODELS = path.join(process.cwd(), "public/models/cartridges");
const PLATFORMS = [
  "psp",
  "ds",
  "3ds",
  "switch",
  "switch2",
  "gb",
  "gbc",
  "gba",
  "nes",
  "famicom",
  "snes",
  "snes-us",
  "n64",
  "megadrive",
  "mastersystem",
  "gamegear",
  "atari2600",
  "psvita",
  "neogeo",
];

/**
 * Le GLB sans ses images (Node ne les décode pas) ; un matériau qui avait une
 * texture de base le garde en `userData.textured`.
 */
async function loadGeometry(file: string): Promise<Object3D> {
  const glb = fs.readFileSync(path.join(MODELS, file));
  const jsonLength = glb.readUInt32LE(12);
  const gltf = JSON.parse(glb.subarray(20, 20 + jsonLength).toString());
  delete gltf.images;
  delete gltf.textures;
  delete gltf.samplers;
  delete gltf.extensionsUsed;
  delete gltf.extensionsRequired;
  for (const material of gltf.materials ?? []) {
    const pbr = material.pbrMetallicRoughness ?? {};
    material.extras = { textured: Boolean(pbr.baseColorTexture) };
    for (const key of ["normalTexture", "occlusionTexture", "emissiveTexture"])
      delete material[key];
    delete pbr.baseColorTexture;
    delete pbr.metallicRoughnessTexture;
    delete material.extensions;
  }
  const raw = Buffer.from(JSON.stringify(gltf));
  const json = Buffer.concat([
    raw,
    Buffer.alloc((4 - (raw.length % 4)) % 4, 32),
  ]);
  const rest = glb.subarray(20 + jsonLength);
  const header = Buffer.alloc(20);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(20 + json.length + rest.length, 8);
  header.writeUInt32LE(json.length, 12);
  header.writeUInt32LE(0x4e4f534a, 16);
  const bytes = Buffer.concat([header, json, rest]);
  const { scene } = await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
    "",
  );
  scene.updateMatrixWorld(true);
  return scene;
}

const materialName = (mesh: Mesh) => [mesh.material].flat()[0].name;

/** Proportions de la face et fenêtre de l'étiquette, lues sur le modèle. */
async function measure(spec: CartridgeModelSpec) {
  const scene = await loadGeometry(spec.file);
  const meshes: Mesh[] = [];
  scene.traverse((object) => {
    if (object instanceof Mesh) meshes.push(object);
  });
  const labelled = meshes.filter((mesh) =>
    spec.labelMaterial
      ? materialName(mesh) === spec.labelMaterial
      : [mesh.material].flat()[0].userData.textured,
  );
  const label = spec.labelMaterial ? labelled : labelled.slice(0, 1);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const point = new Vector3();
  for (const mesh of label) {
    const position = mesh.geometry.getAttribute("position");
    const uv = mesh.geometry.getAttribute("uv");
    const index = mesh.geometry.getIndex();
    const base = positions.length / 3;
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      positions.push(point.x, point.y, point.z);
      uvs.push(uv.getX(i), uv.getY(i));
    }
    const count = index ? index.count : position.count;
    for (let i = 0; i < count; i++)
      indices.push(base + (index ? index.getX(i) : i));
  }
  const middle = new Box3().setFromObject(scene).getCenter(new Vector3());
  const frame = labelFrame(
    { positions, uvs, indices },
    spec.label,
    spec.labelTop,
    [middle.x, middle.y, middle.z],
  );
  if (!frame) return null;
  const right = new Vector3(...frame.right);
  const up = new Vector3(...frame.up);
  const normal = new Vector3(...frame.normal);

  // Encombrement de la coque vue de face (sans maillage masqué ni insert).
  const bounds = new Box3();
  for (const mesh of meshes) {
    const name = materialName(mesh);
    if (spec.hide?.includes(name) || name === spec.flattenInsert?.insert)
      continue;
    const position = mesh.geometry.getAttribute("position");
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      bounds.expandByPoint(
        new Vector3(point.dot(right), point.dot(up), point.dot(normal)),
      );
    }
  }

  // Position (droite, haut) en fonction de l'UV, ajustée sur les sommets des
  // triangles de l'étiquette (moindres carrés), pour situer ses coins.
  const rect = spec.label;
  const normalMatrix = new Matrix3();
  const sums = { uu: 0, uv: 0, u: 0, vv: 0, v: 0, n: 0 };
  const targets = [0, 1].map(() => [0, 0, 0]);
  for (let t = 0; t < indices.length; t += 3) {
    const tri = [indices[t], indices[t + 1], indices[t + 2]];
    const [a, b, c] = tri.map(
      (i) =>
        new Vector3(
          positions[i * 3],
          positions[i * 3 + 1],
          positions[i * 3 + 2],
        ),
    );
    const facing = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    const cu = tri.reduce((sum, i) => sum + uvs[i * 2], 0) / 3;
    const cv = tri.reduce((sum, i) => sum + uvs[i * 2 + 1], 0) / 3;
    if (
      facing.dot(normal) < 0.95 ||
      cu < rect.left ||
      cu > rect.left + rect.width ||
      cv < rect.top ||
      cv > rect.top + rect.height
    )
      continue;
    tri.forEach((i, k) => {
      const [u, v] = [uvs[i * 2], uvs[i * 2 + 1]];
      const at = [a, b, c][k];
      sums.uu += u * u;
      sums.uv += u * v;
      sums.u += u;
      sums.vv += v * v;
      sums.v += v;
      sums.n += 1;
      [at.dot(right), at.dot(up)].forEach((value, axis) => {
        targets[axis][0] += u * value;
        targets[axis][1] += v * value;
        targets[axis][2] += value;
      });
    });
  }
  normalMatrix
    .set(
      sums.uu,
      sums.uv,
      sums.u,
      sums.uv,
      sums.vv,
      sums.v,
      sums.u,
      sums.v,
      sums.n,
    )
    .invert();
  const [fitX, fitY] = targets.map((target) => {
    const [a, b, c] = new Vector3(...target)
      .applyMatrix3(normalMatrix)
      .toArray();
    return (u: number, v: number) => a * u + b * v + c;
  });
  const corners = [
    [rect.left, rect.top],
    [rect.left + rect.width, rect.top],
    [rect.left, rect.top + rect.height],
    [rect.left + rect.width, rect.top + rect.height],
  ];
  const xs = corners.map(([u, v]) => fitX(u, v));
  const ys = corners.map(([u, v]) => fitY(u, v));
  const width = bounds.max.x - bounds.min.x;
  const height = bounds.max.y - bounds.min.y;
  return {
    aspect: width / height,
    window: {
      left: (Math.min(...xs) - bounds.min.x) / width,
      top: (bounds.max.y - Math.max(...ys)) / height,
      width: (Math.max(...xs) - Math.min(...xs)) / width,
      height: (Math.max(...ys) - Math.min(...ys)) / height,
    },
  };
}

describe("modèles 3D des cartouches", () => {
  const attribution = fs.readFileSync(
    path.join(MODELS, "ATTRIBUTION.md"),
    "utf8",
  );

  it.each(PLATFORMS)("%s : fichier présent et crédité", (key) => {
    const spec = cartridgeModelSpec(key);
    expect(spec).not.toBeNull();
    expect(fs.existsSync(path.join(MODELS, spec!.file))).toBe(true);
    expect(attribution).toContain(spec!.file);
  });

  it("une plateforme sans modèle garde le repli dessiné", () => {
    expect(cartridgeModelSpec("virtualboy")).toBeNull();
    expect(cartridgeModelSpec(null)).toBeNull();
  });

  // ADR-033 : la tuile de l'étagère a la géométrie du modèle de la fiche.
  it.each(PLATFORMS)(
    "%s : la tuile 2D suit les proportions et l'étiquette du modèle",
    async (key) => {
      const measured = await measure(cartridgeModelSpec(key)!);
      expect(measured).not.toBeNull();
      const shape = cartridgeShape(key);
      expect(measured!.aspect).toBeCloseTo(Number(shape.aspect), 2);
      const visible = shape.labelWindow;
      // À plat, l'étiquette dépasse de la face de sa part repliée sur le dessus.
      const height = visible.height / (1 - shape.labelFold);
      const window = {
        ...visible,
        top: visible.top + visible.height - height,
        height,
      };
      expect(measured!.window.left).toBeCloseTo(window.left, 2);
      expect(measured!.window.width).toBeCloseTo(window.width, 2);
      expect(measured!.window.top).toBeCloseTo(window.top, 2);
      // L'étiquette ne dépasse pas la face (bruit d'ajustement borné à 1).
      expect(
        Math.min(1, measured!.window.top + measured!.window.height),
      ).toBeCloseTo(window.top + window.height, 2);
    },
  );

  it("pose l'étiquette de tranche à sa part du dessus, sans la déformer", () => {
    const area = cartridgeModelSpec("atari2600")?.endLabel;
    expect(area).toBeDefined();
    const top = { width: 100, depth: 27 };
    // Étiquette d'une photo 400 × 100 recadrée sur le cadre type (≈ 4,1:1).
    const size = cartridgeEndLabelSize(top, area!, 340 / 83);
    expect(size.width).toBeCloseTo(86);
    expect(size.height).toBeCloseTo(86 / (340 / 83));
    expect(size.height).toBeLessThanOrEqual(27 * 0.84);
    // Une étiquette plus haute est réduite en largeur, jamais rognée.
    const tall = cartridgeEndLabelSize(top, area!, 2);
    expect(tall.height).toBeCloseTo(27 * 0.84);
    expect(tall.width / tall.height).toBeCloseTo(2);
  });

  // Le connecteur est en bas : l'étiquette passe l'arrondi du haut, et la face
  // garde sa marge sous elle (photos de cartouches et texture du modèle).
  it("présente la Mega Drive à l'endroit", () => {
    const { labelWindow: w, labelFold } = cartridgeShape("megadrive");
    expect(w.top).toBe(0);
    expect(w.top + w.height).toBeLessThan(0.95);
    expect(labelFold).toBeGreaterThan(0);
  });

  it("pose l'étiquette du dessus NES au-dessus de celle de la face", () => {
    const area = cartridgeModelSpec("nes")?.endLabel;
    const { labelWindow: w } = cartridgeShape("nes");
    expect(area?.readFrom).toBe("back");
    expect(area!.center!.x).toBeCloseTo(w.left + w.width / 2, 1);
    // Contre la face avant, sans dépasser l'arête ni l'épaisseur.
    expect(area!.center!.depth - area!.depth / 2).toBeGreaterThanOrEqual(0);
    expect(area!.center!.depth).toBeLessThan(0.5);
  });

  it("place les contacts Vita près du bas quand l’étiquette est lisible", async () => {
    const scene = await loadGeometry("psvita.glb");
    const contacts = new Box3();
    scene.traverse((object) => {
      if (object instanceof Mesh && materialName(object) === "Contacts") {
        contacts.union(new Box3().setFromObject(object));
      }
    });
    const bounds = new Box3().setFromObject(scene);
    expect(contacts.isEmpty()).toBe(false);
    expect(contacts.max.y).toBeLessThan(bounds.getCenter(new Vector3()).y);
  });
});
