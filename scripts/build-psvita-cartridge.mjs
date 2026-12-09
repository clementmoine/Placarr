/** Rebuild the Placarr cartridge from the supplied PS Vita Cart with PCBA Cut GLB. */
import { readFile, writeFile } from "node:fs/promises";
import {
  BoxGeometry,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// GLTFExporter uses FileReader to assemble the final GLB.
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};

const sourcePath = process.argv[2];
if (!sourcePath) {
  throw new Error(
    "Usage: node scripts/build-psvita-cartridge.mjs <source.glb>",
  );
}
const sourceBytes = await readFile(sourcePath);
const { scene } = await new GLTFLoader().parseAsync(
  Uint8Array.from(sourceBytes).buffer,
  "",
);
scene.updateMatrixWorld(true);
const sourceMesh = scene.getObjectByProperty("isMesh", true);
if (!sourceMesh) throw new Error("Missing PS Vita cartridge shell");

const shellGeometry = sourceMesh.geometry.clone();
shellGeometry.applyMatrix4(sourceMesh.matrixWorld);
// The source points toward the connector. Align the front to a readable game label.
shellGeometry.rotateZ(Math.PI);
shellGeometry.computeBoundingBox();
const shellBounds = shellGeometry.boundingBox;
const size = shellBounds.getSize(new Vector3());
const center = shellBounds.getCenter(new Vector3());
if (
  Math.abs(size.x - 21.93) > 0.02 ||
  Math.abs(size.y - 30.95) > 0.02 ||
  Math.abs(size.z - 2) > 0.02
) {
  throw new Error("Unexpected dimensions or orientation for the PS Vita shell");
}
shellGeometry.translate(-center.x, -center.y, -center.z);

const model = new Group();
model.name = "PS Vita game card";
model.scale.setScalar(0.001);

const shell = new Mesh(
  shellGeometry,
  new MeshStandardMaterial({ name: "Shell", color: 0x242427, roughness: 0.64 }),
);
shell.name = "Cartridge shell";
model.add(shell);

// The label recess is 0.05 mm below the front face. Reuse its outline,
// including the curved lower edge, and give it front-facing glTF UVs.
const front = size.z / 2;
const recess = front - 0.05;
const positions = shellGeometry.getAttribute("position");
const indices = shellGeometry.getIndex();
const labelPositions = [];
for (let i = 0; i < (indices?.count ?? positions.count); i += 3) {
  const triangle = [0, 1, 2].map((j) => indices?.getX(i + j) ?? i + j);
  if (
    !triangle.every(
      (vertex) => Math.abs(positions.getZ(vertex) - recess) < 0.001,
    )
  ) {
    continue;
  }
  for (const vertex of triangle) {
    labelPositions.push(
      positions.getX(vertex),
      positions.getY(vertex),
      recess + 0.01,
    );
  }
}
if (!labelPositions.length) throw new Error("Missing PS Vita label recess");

const labelGeometry = new BufferGeometry();
labelGeometry.setAttribute(
  "position",
  new Float32BufferAttribute(labelPositions, 3),
);
labelGeometry.computeBoundingBox();
const labelBounds = labelGeometry.boundingBox;
const labelSize = labelBounds.getSize(new Vector3());
const labelUvs = [];
for (let i = 0; i < labelPositions.length; i += 3) {
  labelUvs.push(
    (labelPositions[i] - labelBounds.min.x) / labelSize.x,
    (labelBounds.max.y - labelPositions[i + 1]) / labelSize.y,
  );
}
labelGeometry.setAttribute("uv", new Float32BufferAttribute(labelUvs, 2));
labelGeometry.computeVertexNormals();
const label = new Mesh(
  labelGeometry,
  new MeshStandardMaterial({ name: "Label", color: 0x242427, roughness: 0.69 }),
);
label.name = "Replaceable front label";
model.add(label);

// Ten 1.4 mm-pitch slots run along the lower edge of the rear face.
const gold = new MeshStandardMaterial({
  name: "Contacts",
  color: 0xc3a15e,
  metalness: 0.68,
  roughness: 0.32,
});
const padWidth = 0.82;
const padLength = 4.45;
const padThickness = 0.04;
const pitch = 1.4;
const firstSlotCenter = 4.48;
const padGeometry = new BoxGeometry(padWidth, padLength, padThickness);
for (let i = 0; i < 10; i++) {
  const contact = new Mesh(padGeometry, gold);
  contact.name = "Contact";
  contact.position.set(
    size.x / 2 - firstSlotCenter - i * pitch,
    -size.y / 2 + 1.6 + padLength / 2,
    -padThickness / 2,
  );
  model.add(contact);
}

const glb = await new GLTFExporter().parseAsync(model, { binary: true });
await writeFile(
  new URL("../public/models/cartridges/psvita.glb", import.meta.url),
  Buffer.from(glb),
);
