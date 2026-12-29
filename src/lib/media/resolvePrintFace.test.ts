import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  matchPrintsAssetRest,
  printKeyGameForPack,
  resolvePrintFace,
} from "./resolvePrintFace";
import { writeJsonFile } from "@/lib/fs/jsonFile";
import { assetsPrintFaceUrl } from "@/lib/packAssetUrls";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
  vi.unstubAllEnvs();
});

describe("printKeyGameForPack", () => {
  it("uses the first path segment, with known corpus divergences", () => {
    expect(printKeyGameForPack("pokemon")).toBe("pokemon");
    expect(printKeyGameForPack("lorcana")).toBe("lorcana");
    expect(printKeyGameForPack("naruto/carddass")).toBe("naruto");
    expect(printKeyGameForPack("naruto/kayou")).toBe("kayou");
    expect(printKeyGameForPack("dragonball/jcc")).toBe("dbsjcc");
    expect(printKeyGameForPack("dragonball/cg")).toBe("dbscg");
  });
});

describe("matchPrintsAssetRest", () => {
  it("parses shelf-stem URLs for any pack game", () => {
    expect(
      matchPrintsAssetRest("pokemon", ["prints", "sv1-001-fr", "face"]),
    ).toEqual({
      printKey: "pokemon:sv1-001",
      lang: "fr",
      role: "face",
    });
    expect(
      matchPrintsAssetRest("lorcana", ["prints", "1-106-fr", "thumb"]),
    ).toEqual({
      printKey: "lorcana:1-106",
      lang: "fr",
      role: "thumb",
    });
    expect(
      matchPrintsAssetRest("dragonball/jcc", [
        "prints",
        "part1-d0050-fr",
        "face",
      ]),
    ).toEqual({
      printKey: "dbsjcc:part1-d0050",
      lang: "fr",
      role: "face",
    });
  });

  it("keeps Naruto Carddass stem matching", () => {
    expect(
      matchPrintsAssetRest("naruto/carddass", [
        "prints",
        "s1-cl0001-fr",
        "thumb",
      ]),
    ).toEqual({
      printKey: "naruto:s1-cl0001",
      lang: "fr",
      role: "thumb",
    });
  });
});

describe("adresse de face → clé de tirage", () => {
  it.each([
    ["naruto/kayou", "kayou:smritiheavenscrolls1-nrss.hr.005", "en"],
    ["naruto/kayou", "kayou:badge-nr.br.002", "en"],
    ["naruto/kayou", "kayou:t4w1-nr.slr..001", "en"],
    ["pokemon", "pokemon:swsh10.5-004", "fr"],
    ["pokemon", "pokemon:2018sm.fr-1", "fr"],
    ["pokemon", "pokemon:exu-?", "en"],
    ["pokemon", "pokemon:exu-!", "en"],
    ["pokemon", "pokemon:sv1-001", "fr"],
    ["naruto/ninja-ranks", "naruto:nr-0026", "fr"],
    ["naruto/carddass", "naruto:s1-cl0001", "ja"],
    ["naruto/mythos", "mythos:ks1promo-0104-v", "fr"],
  ])("%s relit %s (%s)", (pack, printKey, lang) => {
    const url = assetsPrintFaceUrl(pack, printKey, lang, "thumb");
    const rest = url.slice(`/assets/${pack}/`.length).split("/");
    expect(matchPrintsAssetRest(pack, rest)).toEqual({
      printKey,
      lang,
      role: "thumb",
    });
  });
});

describe("adresse de face : remontée de dossier", () => {
  it.each([
    [["prints", "..-001-en", "face"]],
    [["prints", "t4w1-..-en", "face"]],
    [["prints", "%2e%2e-001-en", "face"]],
    [["prints", "..%2Ft4w1-001-en", "face"]],
    [["prints", "en", "..", "001", "face"]],
    [["prints", "en", "t4w1", "%2e%2e", "face"]],
    [["prints", "en", "..-001", "face"]],
  ])("refuse %j", (rest) => {
    expect(matchPrintsAssetRest("naruto/kayou", rest)).toBeNull();
  });
});

describe("resolvePrintFace (owned packs)", () => {
  const PNG_1X1 = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
  );

  async function writeFace(
    filePath: string,
    width: number,
    height: number,
    format: "webp" | "jpeg" = "webp",
  ) {
    const { default: sharp } = await import("sharp");
    const pipeline = sharp(PNG_1X1).resize(width, height);
    const buf =
      format === "jpeg"
        ? await pipeline.jpeg().toBuffer()
        : await pipeline.webp().toBuffer();
    fs.writeFileSync(filePath, buf);
  }

  it("prefers larger catalog scan over Coleka when both sit on disk", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "print-face-"));
    roots.push(root);
    vi.stubEnv("PLACARR_DATA_DIR", root);
    const dir = path.join(
      root,
      "naruto",
      "ninja-ranks",
      "cards",
      "fr",
      "nr",
      "0026",
    );
    fs.mkdirSync(dir, { recursive: true });
    await writeFace(path.join(dir, "art.coleka.webp"), 400, 560);
    await writeFace(
      path.join(dir, "art.animecollection.jpg"),
      800,
      1120,
      "jpeg",
    );

    const hit = resolvePrintFace({
      pack: "naruto/ninja-ranks",
      printKey: "naruto:nr-0026",
      lang: "fr",
      role: "face",
    });
    expect(hit?.artFile).toBe("art.animecollection.jpg");
  });

  it("prefers larger eBay crop over smaller Coleka when both sit on disk (Leclerc)", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "print-face-"));
    roots.push(root);
    vi.stubEnv("PLACARR_DATA_DIR", root);
    const dir = path.join(
      root,
      "leclerc",
      "disney25",
      "cards",
      "fr",
      "disney25",
      "001",
    );
    fs.mkdirSync(dir, { recursive: true });
    await writeFace(path.join(dir, "art.coleka.webp"), 300, 420);
    await writeFace(path.join(dir, "art.ebay.jpg"), 900, 1260, "jpeg");

    const hit = resolvePrintFace({
      pack: "leclerc/disney25",
      printKey: "leclerc:disney25-001",
      lang: "fr",
      role: "face",
    });
    expect(hit?.artFile).toBe("art.ebay.jpg");
  });

  it("trouve un numéro court rangé sur trois chiffres, le dossier exact d'abord", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "print-face-"));
    roots.push(root);
    vi.stubEnv("PLACARR_DATA_DIR", root);
    const set = path.join(root, "leclerc", "disney25", "cards", "fr", "s1");
    for (const card of ["003", "004", "4"]) {
      fs.mkdirSync(path.join(set, card), { recursive: true });
      await writeFace(path.join(set, card, "art.coleka.webp"), 30, 42);
    }
    const folderOf = (number: string) =>
      resolvePrintFace({
        pack: "leclerc/disney25",
        printKey: `leclerc:s1-${number}`,
        lang: "fr",
      })?.disk.card;
    expect(folderOf("3")).toBe("003");
    expect(folderOf("4")).toBe("4");
    expect(folderOf("5")).toBeUndefined();
  });

  it("n'emprunte pas la carte d'une langue à numérotation propre", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "print-face-"));
    roots.push(root);
    vi.stubEnv("PLACARR_DATA_DIR", root);
    const cards = path.join(root, "pokemon", "cards");
    for (const dir of ["ja/neo4/001", "en/sm10/101"]) {
      fs.mkdirSync(path.join(cards, dir), { recursive: true });
      await writeFace(path.join(cards, dir, "art.tcgdex.webp"), 30, 42);
    }
    const langOf = (printKey: string, lang: string) =>
      resolvePrintFace({ pack: "pokemon", printKey, lang })?.disk.lang;
    expect(langOf("pokemon:neo4-1", "fr")).toBeUndefined();
    expect(langOf("pokemon:sm10-101", "ja")).toBeUndefined();
    expect(langOf("pokemon:sm10-101", "fr")).toBe("en");
  });

  it("borrows EN art when IT folder is missing (sd-0004 hole)", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "print-face-"));
    roots.push(root);
    vi.stubEnv("PLACARR_DATA_DIR", root);
    const enDir = path.join(
      root,
      "naruto",
      "ninja-ranks",
      "cards",
      "en",
      "sd",
      "0004",
    );
    // Legacy set-first dir must not be treated as a language.
    fs.mkdirSync(path.join(root, "naruto", "ninja-ranks", "cards", "sd"), {
      recursive: true,
    });
    fs.mkdirSync(enDir, { recursive: true });
    await writeFace(path.join(enDir, "art.reconstructed.webp"), 400, 560);

    const hit = resolvePrintFace({
      pack: "naruto/ninja-ranks",
      printKey: "naruto:sd-0004",
      lang: "it",
      role: "face",
    });
    expect(hit).toMatchObject({
      artFile: "art.reconstructed.webp",
      source: "borrowed",
      disk: { lang: "en", set: "sd", card: "0004" },
    });
  });

  it("ranks by pixels + provenance — face.json is not SSOT", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "print-face-"));
    roots.push(root);
    vi.stubEnv("PLACARR_DATA_DIR", root);
    const dir = path.join(
      root,
      "naruto",
      "ninja-ranks",
      "cards",
      "fr",
      "nr",
      "0044",
    );
    fs.mkdirSync(dir, { recursive: true });
    await writeFace(path.join(dir, "art.coleka.webp"), 900, 1260);
    await writeFace(
      path.join(dir, "art.animecollection.jpg"),
      400,
      560,
      "jpeg",
    );
    writeJsonFile(path.join(dir, "face.json"), {
      art: "art.animecollection.jpg",
    });

    expect(
      resolvePrintFace({
        pack: "naruto/ninja-ranks",
        printKey: "naruto:nr-0044",
        lang: "fr",
      })?.artFile,
    ).toBe("art.coleka.webp");
  });
});
