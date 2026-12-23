/** Construit la cartouche Neo Geo AES de Placarr depuis le STL de ryosama. */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import {
  mergeVertices,
  toCreasedNormals,
} from "three/addons/utils/BufferGeometryUtils.js";

// GLTFExporter assemble le GLB avec FileReader.
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};

const SOURCE_SHA256 =
  "66d469887b99867c08dc2369538ec1064f1d96b903db7af1aaf3415c6f57a267";
const FILL = 0x29292b;
// Un seul autocollant, replié sur le dessus. Les scans à plat (600 × 441)
// s'arrêtent juste après l'arête : la surface de l'étiquette aussi.
const LABEL_ASPECT = 600 / 441;
const FOLD_STEPS = 12;

const sourcePath = process.argv[2];
if (!sourcePath) {
  throw new Error(
    "Usage: node scripts/build-neogeo-cartridge.mjs <negeo_cartridge.stl>",
  );
}
const sourceBytes = await readFile(sourcePath);
if (createHash("sha256").update(sourceBytes).digest("hex") !== SOURCE_SHA256) {
  throw new Error("Unexpected source file for the Neo Geo cartridge");
}
const shellGeometry = new STLLoader().parse(
  Uint8Array.from(sourceBytes).buffer,
);
// Les couleurs du STL assombriraient la teinte de la coque.
shellGeometry.deleteAttribute("color");
// Source : face vers +Y, haut vers -Z. glTF : face vers +Z, haut vers +Y.
shellGeometry.rotateX(Math.PI / 2);
shellGeometry.computeBoundingBox();
const bounds = shellGeometry.boundingBox;
const size = bounds.getSize(new Vector3());
const center = bounds.getCenter(new Vector3());
shellGeometry.translate(-center.x, -center.y, -center.z);

// Le renfoncement de l'étiquette et les rainures du bas ont le même fond, à
// 1,13 mm sous la face : le premier est dans la moitié haute.
const recess = size.z / 2 - 1.13;
const positions = shellGeometry.getAttribute("position");
const labelPositions = [];
const groovePositions = [];
for (let i = 0; i < positions.count; i += 3) {
  const triangle = [i, i + 1, i + 2];
  if (
    !triangle.every(
      (vertex) => Math.abs(positions.getZ(vertex) - recess) < 0.02,
    )
  ) {
    continue;
  }
  const target = triangle.every((vertex) => positions.getY(vertex) > 0)
    ? labelPositions
    : groovePositions;
  for (const vertex of triangle) {
    target.push(positions.getX(vertex), positions.getY(vertex), recess + 0.05);
  }
}
if (!labelPositions.length) throw new Error("Missing Neo Geo label recess");
if (!groovePositions.length) throw new Error("Missing Neo Geo grooves");

const xs = labelPositions.filter((_, i) => i % 3 === 0);
const ys = labelPositions.filter((_, i) => i % 3 === 1);
const [left, right] = [Math.min(...xs), Math.max(...xs)];
const [bottom, foldStart] = [Math.min(...ys), Math.max(...ys)];
const labelWidth = right - left;
const labelLength = labelWidth / LABEL_ASPECT;

// Le renfoncement du dessus est à la même profondeur ; il commence après l'arrondi.
const topRecess = size.y / 2 - 1.13;
let foldEnd = -Infinity;
let topEnd = Infinity;
for (let i = 0; i < positions.count; i += 3) {
  const triangle = [i, i + 1, i + 2];
  if (
    triangle.every(
      (vertex) => Math.abs(positions.getY(vertex) - topRecess) < 0.02,
    )
  ) {
    for (const vertex of triangle) {
      foldEnd = Math.max(foldEnd, positions.getZ(vertex));
      topEnd = Math.min(topEnd, positions.getZ(vertex));
    }
  }
}
if (!Number.isFinite(foldEnd)) throw new Error("Missing Neo Geo top recess");

// Profil du repli : quart d'ellipse sur l'arête, puis à plat sur le dessus.
const fold = [];
let length = foldStart - bottom;
for (let step = 0; step <= FOLD_STEPS; step++) {
  const angle = ((Math.PI / 2) * step) / FOLD_STEPS;
  const y = foldStart + (topRecess + 0.05 - foldStart) * Math.sin(angle);
  const z = foldEnd + (recess + 0.05 - foldEnd) * Math.cos(angle);
  const previous = fold.at(-1);
  if (previous) length += Math.hypot(y - previous.y, z - previous.z);
  fold.push({ y, z, length, normal: [0, Math.sin(angle), Math.cos(angle)] });
}
const flatEnd = foldEnd - (labelLength - length);
if (flatEnd > foldEnd || flatEnd < topEnd) {
  throw new Error("Neo Geo label does not end on the top recess");
}
fold.push({
  y: topRecess + 0.05,
  z: flatEnd,
  length: labelLength,
  normal: [0, 1, 0],
});

const labelNormals = labelPositions.map((_, i) => (i % 3 === 2 ? 1 : 0));
const labelUvs = [];
for (let i = 0; i < labelPositions.length; i += 3) {
  labelUvs.push(
    (labelPositions[i] - left) / labelWidth,
    1 - (labelPositions[i + 1] - bottom) / labelLength,
  );
}
for (let i = 1; i < fold.length; i++) {
  const [low, high] = [fold[i - 1], fold[i]];
  for (const [x, at] of [
    [left, low],
    [right, low],
    [right, high],
    [left, low],
    [right, high],
    [left, high],
  ]) {
    labelPositions.push(x, at.y, at.z);
    labelNormals.push(...at.normal);
    labelUvs.push((x - left) / labelWidth, 1 - at.length / labelLength);
  }
}
const labelGeometry = new BufferGeometry();
labelGeometry.setAttribute(
  "position",
  new Float32BufferAttribute(labelPositions, 3),
);
labelGeometry.setAttribute(
  "normal",
  new Float32BufferAttribute(labelNormals, 3),
);
labelGeometry.setAttribute("uv", new Float32BufferAttribute(labelUvs, 2));

const model = new Group();
model.name = "Neo Geo AES cartridge";
model.scale.setScalar(0.001);

const shell = new Mesh(
  // Arêtes vives gardées, arrondis lissés, sommets communs fusionnés.
  mergeVertices(toCreasedNormals(shellGeometry, Math.PI / 6)),
  new MeshStandardMaterial({ name: "Shell", color: FILL, roughness: 0.5 }),
);
shell.name = "Cartridge shell";
model.add(shell);

// L'éclairage de l'app ne porte pas d'ombre : le fond des rainures est foncé.
const grooveGeometry = new BufferGeometry();
grooveGeometry.setAttribute(
  "position",
  new Float32BufferAttribute(groovePositions, 3),
);
grooveGeometry.computeVertexNormals();
const grooves = new Mesh(
  mergeVertices(grooveGeometry),
  new MeshStandardMaterial({
    name: "Grooves",
    color: 0x0c0c0d,
    roughness: 0.8,
  }),
);
grooves.name = "Front grooves";
model.add(grooves);

const label = new Mesh(
  mergeVertices(labelGeometry),
  new MeshStandardMaterial({ name: "Label", color: FILL, roughness: 0.6 }),
);
label.name = "Replaceable front label";
model.add(label);

const glb = await new GLTFExporter().parseAsync(model, { binary: true });
await writeFile(
  new URL("../public/models/cartridges/neogeo.glb", import.meta.url),
  Buffer.from(glb),
);
const fraction = (value) => value.toFixed(3);
process.stdout.write(
  [
    `mm ${size.toArray().map((value) => value.toFixed(1))}`,
    `aspect ${fraction(size.x / size.y)}`,
    `left ${fraction((left + size.x / 2) / size.x)}`,
    // À plat sur le plan de la face : le haut replié dépasse de la face.
    `top ${fraction((size.y / 2 - bottom - labelLength) / size.y)}`,
    `width ${fraction(labelWidth / size.x)}`,
    `height ${fraction(labelLength / size.y)}`,
    `top strip mm ${(foldEnd - flatEnd).toFixed(1)} / ${(foldEnd - topEnd).toFixed(1)}`,
  ].join("\n") + "\n",
);
