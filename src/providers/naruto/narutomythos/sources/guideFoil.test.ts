import { existsSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PrintCandidate } from "@/types/providerModule";

import { officialMaskContract } from "../../../../../tests/helpers/officialMaskContract";
import type { MythosOfficialPrint } from "../parse/catalogues";
import { decorateMythosCandidate, mythosGuideMaskUrl } from "../finishes";
import {
  measureFoilZone,
  parseMythosGuidePairs,
  syncMythosGuideMasks,
} from "./guideFoil";

const CDN = "https://irp.cdn-website.com/99e556bf/dms3rep/multi/";
const HTML = `
  <img src="${CDN}opt/09_C_Naruto_Genin_HOLO-1920w.png">
  <a href="${CDN}09_C_Naruto_Genin_NORMAL.png"></a>
  <a href="${CDN}09_C_Naruto_Genin.webp"></a>
  <a href="${CDN}09_C_Naruto_Genin_HOLO.png"></a>
  <a href="${CDN}12_C_Seul_HOLO.png"></a>`;

function print(
  setCode: string,
  edition: string,
  title: string,
): MythosOfficialPrint {
  return {
    sku: `${setCode}-0009`,
    uid: null,
    setCode,
    number: "0009",
    grouping: null,
    printed: "9/130",
    name: title,
    titles: [{ lang: "en", fullName: title }],
    rarity: "C",
    faceUrl: null,
    edition,
    setLabel: setCode,
    order: null,
  };
}

const PRINTS = [
  print("ks1", "1st edition", "Naruto Uzumaki — Genin of the Leaf Village"),
  print("ks1e2", "2nd edition", "Naruto Uzumaki — Genin of the Leaf Village"),
  print("ss2", "1st edition", "Choji Akimichi — Friend of Naruto"),
];

/** Carte grise dans une marge transparente ; la moitié droite prend `tint`. */
async function card(tint: string): Promise<Buffer> {
  const right = await sharp({
    create: { width: 150, height: 420, channels: 4, background: tint },
  })
    .png()
    .toBuffer();
  const whole = await sharp({
    create: { width: 300, height: 420, channels: 4, background: "#808080" },
  })
    .composite([{ input: right, left: 150, top: 0 }])
    .png()
    .toBuffer();
  return sharp(whole)
    .extend({
      top: 20,
      bottom: 20,
      left: 20,
      right: 20,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png()
    .toBuffer();
}

let root: string;
beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), "mythos-guide-"));
  vi.stubEnv("PLACARR_DATA_DIR", root);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

describe("masque officiel d'abord", () => officialMaskContract(null));

describe("couples du guide officiel Mythos", () => {
  it("n'apparie que l'illustration entière et sa version holo", () => {
    expect(parseMythosGuidePairs(HTML)).toEqual([
      {
        number: "0009",
        rarity: "C",
        name: "Naruto",
        faceUrl: `${CDN}09_C_Naruto_Genin.webp`,
        holoUrl: `${CDN}09_C_Naruto_Genin_HOLO.png`,
      },
    ]);
  });

  it("allume ce que le holo change, sans la marge du fichier", async () => {
    const zone = await measureFoilZone(
      await card("#808080"),
      await card("#a090b0"),
    );
    const { data, info } = await sharp(zone)
      .toColourspace("b-w")
      .raw()
      .toBuffer({ resolveWithObject: true });
    const at = (x: number) =>
      data[
        Math.floor(info.height / 2) * info.width + Math.floor(info.width * x)
      ]!;
    expect(info).toMatchObject({ width: 745, height: 1040 });
    // Moitié gauche mate, moitié droite brillante, sur toute la hauteur.
    const lit = data.reduce((sum, value) => sum + value, 0) / data.length;
    expect(lit / 255).toBeCloseTo(0.5, 1);
    expect(at(0.02)).toBeLessThan(10);
    expect(at(0.4)).toBeLessThan(10);
    expect(at(0.6)).toBeGreaterThan(245);
    expect(at(0.98)).toBeGreaterThan(245);
  });

  it("pose le masque sur la carte du guide, et sur elle seule", async () => {
    const download = vi.fn(async (url: string) =>
      card(url.includes("HOLO") ? "#a090b0" : "#808080"),
    );
    const run = () =>
      syncMythosGuideMasks({
        page: async () => HTML,
        download,
        prints: PRINTS,
      });
    expect(await run()).toEqual({ pairs: 1, written: 1, kept: 0, failed: 0 });
    expect(mythosGuideMaskUrl("ks1", "0009", null)).toBe(
      "/assets/naruto/mythos/ks1-0009_foil_mask.webp",
    );
    expect(
      existsSync(path.join(root, "naruto/mythos/foil/ks1-0009_foil_mask.webp")),
    ).toBe(true);
    expect(mythosGuideMaskUrl("ks1e2", "0009", null)).toBeNull();
    expect(mythosGuideMaskUrl("ss2", "0009", null)).toBeNull();
    expect(mythosGuideMaskUrl("ks1", "0009", "h")).toBeNull();

    expect(await run()).toEqual({ pairs: 1, written: 0, kept: 1, failed: 0 });
    expect(download).toHaveBeenCalledTimes(2);

    const base: PrintCandidate = {
      printKey: "mythos:ks1-0009",
      title: "Naruto",
      reference: "0009",
    };
    const row = {
      printKey: base.printKey,
      setCode: "ks1",
      number: "0009",
      cardType: "0009",
      grouping: null,
      category: null,
      lang: "fr",
      fullName: "Naruto",
      rarity: "C",
      art: null,
      thumb: null,
      back: null,
    };
    // La commune existe sans foil et en holo : l'exemplaire non précisé reste sans.
    expect(decorateMythosCandidate(base, row)).toMatchObject({
      finishes: ["normal", "holo"],
      plainFinishes: ["normal"],
      foilMaskUrl: "/assets/naruto/mythos/ks1-0009_foil_mask.webp",
    });
    expect(
      decorateMythosCandidate(base, { ...row, number: "0010" }).finishes,
    ).toBeUndefined();
  });

  it("n'écrit rien quand la page ou une image manque", async () => {
    expect(
      await syncMythosGuideMasks({
        page: async () => null,
        download: async () => null,
        prints: PRINTS,
      }),
    ).toEqual({ pairs: 0, written: 0, kept: 0, failed: 0 });
    expect(
      await syncMythosGuideMasks({
        page: async () => HTML,
        download: async () => null,
        prints: PRINTS,
      }),
    ).toEqual({ pairs: 1, written: 0, kept: 0, failed: 1 });
  });
});
