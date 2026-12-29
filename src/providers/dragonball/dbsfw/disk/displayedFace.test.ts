import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { packCardDir, packDataDir } from "@/lib/packPaths";

import { cardArt } from "../../../../../tests/helpers/cardArt";
import {
  DBS_FW_PACK_ID,
  dbsFwLocalArtFilename,
  dbsFwLocalBackFilename,
} from "../indexStore";
import { measureClientFaces } from "./clientFaceGaps";

const PRINT = { setCode: "fb03", number: "001", grouping: null };
const CLIENT = { width: 733, height: 1024 };
const PUBLISHER = { width: 600, height: 838 };
const SHOP = { width: 400, height: 560 };

let tmp: string;
let cardDir: string;

beforeEach(() => {
  tmp = mkdtempSync(path.join(os.tmpdir(), "dbsfw-face-"));
  vi.stubEnv("PLACARR_DATA_DIR", tmp);
  cardDir = packCardDir(DBS_FW_PACK_ID, {
    set: "fb03",
    lang: "en",
    card: "001",
  });
  mkdirSync(cardDir, { recursive: true });
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(tmp, { recursive: true, force: true });
});

const put = (name: string, image: Buffer) =>
  writeFileSync(path.join(cardDir, name), image);
const measure = () => measureClientFaces(packDataDir(DBS_FW_PACK_ID));

/** La même carte, à qui il manque un bord entier. */
async function withoutFrame(image: Buffer): Promise<Buffer> {
  const hole = await sharp({
    create: { width: 733, height: 260, channels: 3, background: "#000" },
  })
    .png()
    .toBuffer();
  return sharp(image)
    .composite([{ input: hole, left: 0, top: 0 }])
    .webp()
    .toBuffer();
}

describe("face affichée d'une carte Fusion World", () => {
  it("suit le disque, pas une ancienne décision", async () => {
    put("face.json", Buffer.from('{"art":"art.dbscards.webp"}'));
    put("art.dbscards.webp", await cardArt(5, SHOP));
    put("art.bandai.webp", await cardArt(5, PUBLISHER));
    put("art.client.webp", await cardArt(5, CLIENT));
    await measure();
    expect(dbsFwLocalArtFilename(PRINT, "en")).toBe("art.client.webp");
  });

  it("écarte l'image SAMPLE de l'éditeur, même plus grande", async () => {
    put("art.dbscards.webp", await cardArt(5, SHOP));
    put("art.bandai.webp", await cardArt(5, PUBLISHER));
    expect(dbsFwLocalArtFilename(PRINT, "en")).toBe("art.dbscards.webp");
  });

  it("garde l'image de l'éditeur quand rien d'autre ne tient la carte", async () => {
    put("art.bandai.webp", await cardArt(5, PUBLISHER));
    expect(dbsFwLocalArtFilename(PRINT, "en")).toBe("art.bandai.webp");
    expect(dbsFwLocalArtFilename(PRINT, "ja")).toBeNull();
  });

  it("écarte la face du client à qui il manque un morceau, dos compris", async () => {
    put("art.dbscards.webp", await cardArt(5, SHOP));
    put("back.dbscards.webp", await cardArt(6, SHOP));
    put("art.bandai.webp", await cardArt(5, PUBLISHER));
    put("art.client.webp", await withoutFrame(await cardArt(5, CLIENT)));
    put("back.client.webp", await cardArt(6, CLIENT));
    expect(await measure()).toEqual({ measured: 1, incomplete: 1, total: 1 });
    expect(dbsFwLocalArtFilename(PRINT, "en")).toBe("art.dbscards.webp");
    expect(dbsFwLocalBackFilename(PRINT, "en")).toBe("back.dbscards.webp");
  });

  it("préfère la carte de l'éditeur à une face du client incomplète", async () => {
    put("art.bandai.webp", await cardArt(5, PUBLISHER));
    put("art.client.webp", await withoutFrame(await cardArt(5, CLIENT)));
    await measure();
    expect(dbsFwLocalArtFilename(PRINT, "en")).toBe("art.bandai.webp");
  });

  it("ne remesure que ce qui a changé", async () => {
    put("art.bandai.webp", await cardArt(5, PUBLISHER));
    put("art.client.webp", await withoutFrame(await cardArt(5, CLIENT)));
    await measure();
    expect((await measure()).measured).toBe(0);
    put("art.client.webp", await cardArt(5, CLIENT));
    expect(await measure()).toEqual({ measured: 1, incomplete: 0, total: 1 });
    expect(dbsFwLocalArtFilename(PRINT, "en")).toBe("art.client.webp");
  });
});
