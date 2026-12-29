/**
 * Extraction des faces d'un Leader, un paquet par côté, dans un dossier de
 * données temporaire. Le client Unity est doublé : chaque « paquet » décrit
 * ses textures et son matériau `Card` en JSON.
 */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { packCardDir } from "@/lib/packPaths";

import { extractFusionWorldCardFaces } from "./cardFaces";

type FakeBundle = {
  textures: { name: string; rgba: [number, number, number, number] }[];
  /** `null` : paquet sans matériau `Card`. */
  material: { front: string; useFrame: number } | null;
};

vi.mock("@/lib/unity/loadUnityFs", async (importOriginal) => {
  const pathId = (name: string) => `id:${name}`;
  function* entries(loaded: FakeBundle, classId: number) {
    if (classId === 28) {
      for (const t of loaded.textures) {
        yield {
          tree: { m_Name: t.name, rgba: t.rgba },
          pathId: pathId(t.name),
        };
      }
    }
    if (classId === 21 && loaded.material) {
      yield {
        tree: {
          m_Name: "Card",
          m_SavedProperties: {
            m_Floats: [
              ["_UseFront", 1],
              ["_UseMainTex", 0],
              ["_UseFrame", loaded.material.useFrame],
            ],
            m_TexEnvs: [["_FrontTex", pathId(loaded.material.front)]],
          },
        },
        pathId: "id:mat",
      };
    }
  }
  return {
    ...(await importOriginal<object>()),
    loadUnityFs: (bytes: Buffer) => JSON.parse(bytes.toString("utf8")),
    iterClassTreeEntries: entries,
    *iterClassTrees(loaded: FakeBundle, classId: number) {
      for (const { tree } of entries(loaded, classId)) yield tree;
    },
  };
});
vi.mock("@/lib/unity/texturePathId", () => ({
  texturePathId: (id: unknown) => id,
}));
vi.mock("@/lib/unity/texture2d", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  decodeTextureTree: (tree: { rgba: number[] }) => ({
    rgba: Buffer.from(Array.from({ length: 63 * 88 }, () => tree.rgba).flat()),
    width: 63,
    height: 88,
  }),
  rawS3tcMip0FromTree: () => ({
    data: new Uint8Array(16),
    width: 63,
    height: 88,
    glFormat: "dxt1",
  }),
}));

const facts = vi.hoisted(() => ({ card: null as object | null }));
vi.mock("../harvest/factsStore", () => ({ dbsFwFactsFor: () => facts.card }));

const BLUE: [number, number, number, number] = [0, 0, 255, 255];
const RED: [number, number, number, number] = [255, 0, 0, 255];
const CLEAR: [number, number, number, number] = [0, 0, 0, 0];

let root: string;
let bundlesDir: string;

function putBundle(side: "front" | "back", bundle: FakeBundle): void {
  writeFileSync(
    path.join(
      bundlesDir,
      `packdata_assets_card_series_fb03_fb03-001_${side}.bundle`,
    ),
    JSON.stringify(bundle),
  );
}

const cardDir = () =>
  packCardDir("dragonball/fw", { set: "fb03", lang: "en", card: "001" });

async function middlePixel(file: string): Promise<number[]> {
  const { data, info } = await sharp(path.join(cardDir(), file))
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const at = (44 * info.width + 31) * info.channels;
  return [...data.subarray(at, at + 3)];
}

beforeEach(() => {
  facts.card = null;
  root = mkdtempSync(path.join(tmpdir(), "fw-faces-"));
  bundlesDir = path.join(root, "bundles");
  mkdirSync(bundlesDir);
  vi.stubEnv("PLACARR_DATA_DIR", path.join(root, "data"));
  vi.stubEnv("PLACARR_EFFECTS_DIR", path.join(root, "data"));
  // Valeurs réelles de FB03-001 : `_UseFront 1`, `_UseFrame 0`.
  putBundle("back", {
    textures: [
      { name: "FB03-001_Back_Card", rgba: BLUE },
      { name: "FB03-001_Back_Text_En", rgba: CLEAR },
    ],
    material: { front: "FB03-001_Back_Card", useFrame: 0 },
  });
  putBundle("front", {
    textures: [
      { name: "FB03-001_Front_Card", rgba: RED },
      { name: "FB03-001_Front_Text_En", rgba: CLEAR },
    ],
    material: { front: "FB03-001_Front_Card", useFrame: 0 },
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

describe("extractFusionWorldCardFaces — dos d'un Leader", () => {
  it("garde le dessin du dos quand son paquet n'a pas de matériau Card", async () => {
    putBundle("back", {
      textures: [
        { name: "FB03-001_Back_Card", rgba: BLUE },
        { name: "FB03-001_Back_Text_En", rgba: CLEAR },
      ],
      material: null,
    });
    await extractFusionWorldCardFaces({ bundlesDir });
    expect(await middlePixel("back.client.webp")).toEqual([0, 0, 255]);
  });

  it("écrit la recette du dos à côté de celle du recto, sans la remplacer", async () => {
    await extractFusionWorldCardFaces({ bundlesDir });
    const read = (file: string) =>
      JSON.parse(readFileSync(path.join(cardDir(), file), "utf8"));
    expect(read("layers.compose.json").material.frontTex).toBe(
      "FB03-001_Front_Card",
    );
    expect(read("layers.back-compose.json")).toMatchObject({
      order: ["picture", "frame", "text"],
      material: { frontTex: "FB03-001_Back_Card", useFront: true },
    });
  });

  it("ne refait pas sans fin une carte dont le client n'a pas le cercle de coût", async () => {
    // Le client n'a pas de `CostFrame_Black` : une carte noire n'a jamais de
    // calque `costRing`, l'attendre la refaisait à chaque passage.
    facts.card = {
      cardType: "BATTLE",
      color: "Black",
      cost: "1",
      specifiedCost: "B",
    };
    writeFileSync(
      path.join(bundlesDir, "packdata_assets_card_frame.bundle"),
      JSON.stringify({
        textures: [
          { name: "Cost_01", rgba: RED },
          { name: "BattleCard_Black_01_cost1", rgba: CLEAR },
        ],
        material: null,
      }),
    );
    await extractFusionWorldCardFaces({ bundlesDir });
    expect(readdirSync(cardDir())).toContain("layer.badge.webp");
    const again = await extractFusionWorldCardFaces({ bundlesDir });
    expect(again).toMatchObject({ written: 0, skipped: 2, failed: 0 });
  });

  it("refait une seule fois un dos sans recette, sans toucher au recto", async () => {
    await extractFusionWorldCardFaces({ bundlesDir });
    // Dos blanc laissé par l'ancienne extraction : aucun fichier ne manque.
    const back = path.join(cardDir(), "back.client.webp");
    await sharp({
      create: { width: 63, height: 88, channels: 3, background: "white" },
    })
      .webp({ lossless: true })
      .toFile(back);
    rmSync(path.join(cardDir(), "layers.back-compose.json"), { force: true });
    const front = path.join(cardDir(), "art.client.webp");
    writeFileSync(front, "recto intact");

    const again = await extractFusionWorldCardFaces({ bundlesDir });
    expect(again).toMatchObject({ written: 1, skipped: 1, failed: 0 });
    expect(await middlePixel("back.client.webp")).toEqual([0, 0, 255]);
    expect(readFileSync(front, "utf8")).toBe("recto intact");

    const third = await extractFusionWorldCardFaces({ bundlesDir });
    expect(third).toMatchObject({ written: 0, skipped: 2, failed: 0 });
    expect(existsSync(back)).toBe(true);
    expect(readdirSync(cardDir())).toContain("layers.back-compose.json");
  });
});
