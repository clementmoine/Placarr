import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { cardArt } from "../../../../tests/helpers/cardArt";

import {
  bestProvenFace,
  isSetAside,
  loadOtherPrints,
  rightTwoSidedFace,
  saveOtherPrints,
  setAsideOtherPrints,
} from "./otherPrints";

const PRINT = "en:game:bt5-023";
const URL_WRONG = "https://shop.test/bt5-023-promo.webp";
const URL_RIGHT = "https://shop.test/bt5-023.webp";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "other-prints-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const put = (name: string, bytes: Buffer) =>
  writeFileSync(path.join(dir, name), bytes);
const held = (name: string) => existsSync(path.join(dir, name));

describe("setAsideOtherPrints", () => {
  const sort = (ledger = loadOtherPrints(dir)) =>
    setAsideOtherPrints({
      ledger,
      print: PRINT,
      cardDir: dir,
      reference: "art.publisher.png",
      faces: [{ file: "art.shop.webp", urls: [URL_WRONG] }],
    });

  it("écarte la face d'un autre tirage sans l'effacer et retient son adresse", async () => {
    const wrong = await cardArt(2, { width: 400, height: 560 });
    put("art.publisher.png", await cardArt(1));
    put("art.shop.webp", wrong);
    const ledger = loadOtherPrints(dir);
    expect(await sort(ledger)).toEqual(["art.shop.webp"]);
    expect(held("art.shop.webp")).toBe(false);
    expect(readFileSync(path.join(dir, "other-print.art.shop.webp"))).toEqual(
      wrong,
    );
    expect(isSetAside(dir, "art.shop.webp", wrong.byteLength)).toBe(true);
    expect(isSetAside(dir, "art.shop.webp", 12)).toBe(false);
    saveOtherPrints(dir, ledger);
    expect(loadOtherPrints(dir).refused[PRINT]).toEqual([URL_WRONG]);
  });

  it("garde la bonne face et ne la recompare pas", async () => {
    put("art.publisher.png", await cardArt(1));
    put("art.shop.webp", await cardArt(1, { width: 400, height: 560 }));
    const ledger = loadOtherPrints(dir);
    expect(await sort(ledger)).toEqual([]);
    expect(held("art.shop.webp")).toBe(true);
    ledger.dirty = false;
    await sort(ledger);
    expect(ledger.dirty).toBe(false);
  });

  it("garde une face qu'il ne sait pas lire", async () => {
    put("art.publisher.png", await cardArt(1));
    put("art.shop.webp", Buffer.from("illisible"));
    expect(await sort()).toEqual([]);
    expect(held("art.shop.webp")).toBe(true);
  });
});

describe("rightTwoSidedFace", () => {
  const right = () =>
    rightTwoSidedFace({
      ledger: loadOtherPrints(dir),
      print: PRINT,
      cardDir: dir,
      reference: "art.publisher.png",
      art: "art.shop.webp",
      back: "back.shop.webp",
    });
  const read = (name: string) => readFileSync(path.join(dir, name));

  it("échange les deux faces quand le verso est le vrai recto", async () => {
    const [front, awakened] = [await cardArt(1), await cardArt(2)];
    put("art.publisher.png", await cardArt(1, { width: 600, height: 838 }));
    put("art.shop.webp", awakened);
    put("back.shop.webp", front);
    expect(await right()).toBe("swapped");
    expect(read("art.shop.webp")).toEqual(front);
    expect(read("back.shop.webp")).toEqual(awakened);
    expect(await right()).toBe("kept");
  });

  it("écarte un verso qui répète le recto, et laisse une bonne paire", async () => {
    const [front, awakened] = [await cardArt(1), await cardArt(2)];
    put("art.publisher.png", front);
    put("art.shop.webp", front);
    put("back.shop.webp", awakened);
    expect(await right()).toBe("kept");
    expect(read("back.shop.webp")).toEqual(awakened);
    put("back.shop.webp", front);
    expect(await right()).toBe("kept");
    expect(held("back.shop.webp")).toBe(false);
  });
});

describe("bestProvenFace", () => {
  const serve = (faces: Record<string, Buffer>) => {
    const asked: string[] = [];
    return {
      asked,
      download: async (urls: readonly string[]) => {
        for (const url of urls) {
          asked.push(url);
          if (faces[url]) return { buf: faces[url], url };
        }
        return { buf: null };
      },
    };
  };

  it("passe l'image d'un autre tirage et prend la suivante", async () => {
    const right = await cardArt(1);
    const host = serve({ [URL_WRONG]: await cardArt(2), [URL_RIGHT]: right });
    const ledger = loadOtherPrints(dir);
    const ask = () =>
      bestProvenFace({
        ledger,
        print: PRINT,
        urls: [URL_WRONG, URL_RIGHT],
        reference: right,
        download: host.download,
      });
    expect((await ask()).buf).toEqual(right);
    await ask();
    // La mauvaise adresse n'est demandée qu'une fois.
    expect(host.asked).toEqual([URL_WRONG, URL_RIGHT, URL_RIGHT]);
  });

  it("préfère la carte de base à sa version tamponnée, dans tout ordre", async () => {
    const base = await cardArt(1);
    const stamped = await sharp(base)
      .composite([
        {
          input: Buffer.from(
            '<svg width="110" height="50"><rect width="110" height="50" fill="#e80"/></svg>',
          ),
          left: 130,
          top: 150,
        },
      ])
      .webp({ quality: 90 })
      .toBuffer();
    const host = serve({ [URL_WRONG]: stamped, [URL_RIGHT]: base });
    for (const urls of [
      [URL_WRONG, URL_RIGHT],
      [URL_RIGHT, URL_WRONG],
    ]) {
      const ledger = loadOtherPrints(dir);
      const got = await bestProvenFace({
        ledger,
        print: PRINT,
        urls,
        reference: base,
        download: host.download,
      });
      expect(got.buf).toEqual(base);
      // Même illustration : ce n'est pas un autre tirage prouvé.
      expect(ledger.refused[PRINT]).toBeUndefined();
    }
  });

  it("ne rend rien quand toutes les adresses servent un autre tirage", async () => {
    const host = serve({ [URL_WRONG]: await cardArt(2) });
    const got = await bestProvenFace({
      ledger: loadOtherPrints(dir),
      print: PRINT,
      urls: [URL_WRONG],
      reference: await cardArt(1),
      download: host.download,
    });
    expect(got.buf).toBeNull();
  });

  it("garde la première réponse quand aucun témoin n'existe", async () => {
    const first = await cardArt(2);
    const host = serve({ [URL_WRONG]: first });
    const got = await bestProvenFace({
      ledger: loadOtherPrints(dir),
      print: PRINT,
      urls: [URL_WRONG, URL_RIGHT],
      reference: null,
      download: host.download,
    });
    expect(got.buf).toEqual(first);
  });
});
