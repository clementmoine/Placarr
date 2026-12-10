// Assemble les modèles de consoles de Cartouche en un seul GLB par plateforme.
//
//   node scripts/pack-console-models.mjs <dossier-source> [dossier-cible]
//
// <dossier-source> contient un sous-dossier par console, copié de
// https://github.com/Hakimba/cartouche/tree/<commit>/app/carousel/consoles
// (fichier .glb, textures *_color / *_normal / *_orm.png, LICENSE.txt).
// Les textures référencées par URI sont intégrées au chunk binaire du GLB ;
// la géométrie et les matériaux ne changent pas. Cible par défaut :
// public/models/consoles (voir ATTRIBUTION.md).
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

/** Dossier Cartouche → clé de plateforme de l'app (suffixe = variante). */
const CONSOLES = {
  dreamcast: "dreamcast",
  ds_lite: "ds",
  gba_sp: "gba-sp",
  gbc: "gbc",
  mastersystem: "mastersystem",
  megadrive: "megadrive",
  megadrive2: "megadrive-2",
  nes: "nes",
  ps2_fat: "ps2-fat",
  psp: "psp",
  psvita: "psvita",
  snes: "snes",
  switch: "switch",
};

const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;

function pad4(buffer, fill) {
  const extra = (4 - (buffer.length % 4)) % 4;
  return extra ? Buffer.concat([buffer, Buffer.alloc(extra, fill)]) : buffer;
}

function readGlb(bytes) {
  if (bytes.readUInt32LE(0) !== 0x46546c67) throw new Error("pas un GLB");
  let offset = 12;
  let json = null;
  let bin = Buffer.alloc(0);
  while (offset < bytes.length) {
    const length = bytes.readUInt32LE(offset);
    const type = bytes.readUInt32LE(offset + 4);
    const data = bytes.subarray(offset + 8, offset + 8 + length);
    if (type === JSON_CHUNK) json = JSON.parse(data.toString("utf8"));
    if (type === BIN_CHUNK) bin = Buffer.from(data);
    offset += 8 + length;
  }
  return { json, bin };
}

function writeGlb(json, bin) {
  const jsonChunk = pad4(Buffer.from(JSON.stringify(json), "utf8"), 0x20);
  const binChunk = pad4(bin, 0);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonChunk.length + 8 + binChunk.length, 8);
  const chunk = (type, data) => {
    const head = Buffer.alloc(8);
    head.writeUInt32LE(data.length, 0);
    head.writeUInt32LE(type, 4);
    return Buffer.concat([head, data]);
  };
  return Buffer.concat([
    header,
    chunk(JSON_CHUNK, jsonChunk),
    chunk(BIN_CHUNK, binChunk),
  ]);
}

async function embedTextures(file) {
  const { json, bin } = readGlb(await readFile(file));
  let body = bin;
  json.bufferViews ??= [];
  for (const image of json.images ?? []) {
    if (!image.uri) continue;
    const bytes = await readFile(path.join(path.dirname(file), image.uri));
    body = pad4(body, 0);
    json.bufferViews.push({
      buffer: 0,
      byteOffset: body.length,
      byteLength: bytes.length,
    });
    body = Buffer.concat([body, bytes]);
    image.bufferView = json.bufferViews.length - 1;
    image.mimeType = "image/png";
    delete image.uri;
  }
  json.buffers = [{ byteLength: pad4(body, 0).length }];
  return writeGlb(json, body);
}

const [source, target = "public/models/consoles"] = process.argv.slice(2);
if (!source) {
  console.error(
    "usage : node scripts/pack-console-models.mjs <dossier-source> [dossier-cible]",
  );
  process.exit(2);
}
await mkdir(target, { recursive: true });
for (const [folder, key] of Object.entries(CONSOLES)) {
  const glb = await embedTextures(path.join(source, folder, `${folder}.glb`));
  await writeFile(path.join(target, `${key}.glb`), glb);
  console.log(`${key}.glb ${(glb.length / 1024).toFixed(0)} Ko`);
}
