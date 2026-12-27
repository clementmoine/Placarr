import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { alignFace, correlation, warpFace, type RawImage } from "./faceAlign";
import {
  cleanMask,
  coverStage,
  foilInkGap,
  foilMaskFromGap,
  hasStageMedallion,
  maskCredibility,
  officialZones,
  transplantDigits,
  transplantNumber,
  withoutStamp,
} from "./reprintFace";
import { litShare, readFoil, showsFoil, windowMask } from "./foilWindow";
import { findStamp, pasteStamp } from "./printedStamp";
import { isSameType, isSureMatch } from "./reprintSearch";
import { layoutOfBundle, SET_FINISHES, SET_FOILS } from "./setFoils";
import { finishesByCard } from "./soldFinishes";
import { squareFlakes } from "./squareFlakes";
import { removeRebuiltFiles } from "./syncReprintFoils";

function paint(
  width: number,
  height: number,
  color: (x: number, y: number) => readonly [number, number, number],
): RawImage {
  const data = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      data.set(color(x, y), 3 * (y * width + x));
    }
  }
  return { data, width, height, channels: 3 };
}

describe("alignFace", () => {
  it("retrouve le décalage d'un scan", () => {
    const width = 60;
    const height = 84;
    const data = new Uint8Array(width * height);
    for (let i = 0; i < data.length; i += 1) {
      const x = i % width;
      const y = Math.floor(i / width);
      data[i] = 128 + 60 * Math.sin(x / 5) + 60 * Math.cos(y / 7 + x / 11);
    }
    const clean: RawImage = { data, width, height, channels: 1 };
    const scan = warpFace(clean, [0.03, -0.02, 1, 1, 0], width, height);
    const before = correlation(scan.data, clean.data);
    const { pose, score } = alignFace([{ scan, clean, step: 0.016 }]);
    expect(score).toBeGreaterThan(before);
    expect(score).toBeGreaterThan(0.98);
    expect(pose[0]).toBeCloseTo(-0.03, 1);
  });
});

describe("masque de foil", () => {
  it("garde l'encre assombrie par le foil, pas l'encre opaque", () => {
    const blue = [60, 140, 200] as const;
    const orange = [240, 150, 80] as const;
    const clean = paint(60, 60, (_x, y) => (y < 30 ? blue : orange));
    // Exposition générale à 80 %, puis le foil assombrit le bleu de moitié.
    const scan = paint(60, 60, (_x, y) => {
      const k = y < 30 ? 0.4 : 0.8;
      const [r, g, b] = y < 30 ? blue : orange;
      return [r * k, g * k, b * k];
    });
    const mask = foilMaskFromGap(
      clean,
      foilInkGap(clean, scan, [0, 0.6, 1, 1]),
    );
    expect(mask[15 * 60 + 30]).toBe(255);
    expect(mask[45 * 60 + 30]).toBe(0);
    // Le bord suit le dessin, sans bavure.
    expect(mask[31 * 60 + 30]).toBe(0);
  });

  it("efface les taches, bouche les trous et respecte le cadre", () => {
    const at = (x: number, y: number) => y * 40 + x;
    const mask = new Uint8Array(40 * 40);
    mask.fill(255, 0, at(0, 20));
    mask[at(20, 10)] = 0;
    mask.fill(255, at(5, 30), at(9, 30));
    const frame = new Uint8Array(40 * 40);
    frame.fill(200, 0, at(0, 5));
    const out = cleanMask(mask, frame, 40, 10);
    expect(out[at(20, 10)]).toBe(255);
    expect(out[at(7, 30)]).toBe(0);
    expect(out[at(20, 2)]).toBe(0);
    expect(out[at(20, 15)]).toBe(255);
  });

  it("ne prend pas l'ombre d'un filigrane pour un numéro", () => {
    const clean = paint(80, 80, () => [240, 200, 60]);
    const isDigit = (x: number, y: number) =>
      x > 44 && x < 56 && x % 5 < 2 && y > 34 && y < 44;
    // Le filigrane assombrit la gauche de la zone, chiffres compris.
    const scan = paint(80, 80, (x, y) => {
      if (isDigit(x, y)) return [70, 60, 30];
      return x < 38 ? [150, 125, 40] : [210, 175, 55];
    });
    const out = transplantDigits(clean, scan, [0.2, 0.38, 0.8, 0.6]);
    const red = (x: number, y: number) => out[3 * (y * 80 + x)];
    expect(red(50, 39)).toBe(0);
    expect(red(22, 39)).toBe(240);
    expect(red(60, 39)).toBe(240);
  });

  it("retire la pastille d'évolution et son bandeau", () => {
    const mask = new Uint8Array(100 * 100).fill(255);
    const out = coverStage(mask, 100, {
      medallion: [0.2, 0.2, 0.1],
      bannerBottom: 0.12,
    });
    expect(out[5 * 100 + 90]).toBe(0);
    expect(out[20 * 100 + 25]).toBe(0);
    expect(out[20 * 100 + 40]).toBe(255);
  });

  it("reconnaît une pastille au trou qu'elle laisse dans le cadre", () => {
    const window = [0.08, 0.1, 0.92, 0.48] as const;
    const basic = new Uint8Array(200 * 200).fill(200);
    const stage = basic.slice();
    for (let y = 20; y < 33; y += 1) stage.fill(0, y * 200, y * 200 + 30);
    expect(hasStageMedallion(basic, 200, window)).toBe(false);
    expect(hasStageMedallion(stage, 200, window)).toBe(true);
  });

  it("prolonge un masque officiel sous le tampon d'une version à part", () => {
    const face = paint(40, 40, () => [90, 160, 90]);
    const stamped = paint(40, 40, (x, y) =>
      x > 28 && y > 28 ? [250, 250, 250] : [90, 160, 90],
    );
    const mask = new Uint8Array(40 * 40);
    for (let i = 0; i < mask.length; i += 1) {
      const inStamp = i % 40 > 28 && Math.floor(i / 40) > 28;
      mask[i] = inStamp ? 0 : 255;
    }
    const out = withoutStamp(mask, face, stamped);
    expect(out.every((value) => value === 255)).toBe(true);
    expect(withoutStamp(mask, face, face)).toEqual(mask);
    // Sous le tampon, une mesure sur scan passe avant le prolongement.
    const read = withoutStamp(mask, face, stamped, () => 0);
    expect(read[39 * 40 + 39]).toBe(0);
    expect(read[5 * 40 + 5]).toBe(255);
  });

  it("ne garde d'un masque officiel que ses zones", () => {
    expect([...officialZones([0, 35, 80, 130, 255])]).toEqual([
      0, 0, 128, 255, 255,
    ]);
  });

  it("ne croit ni un scan sans reflet ni un masque qui bave", () => {
    const text = [0.2, 0.6, 0.8, 0.9] as const;
    const border = new Uint8Array(100 * 100);
    for (let y = 0; y < 100; y += 1) {
      border.fill(255, y * 100, y * 100 + 4);
      border.fill(255, y * 100 + 96, y * 100 + 100);
    }
    expect(maskCredibility(border, 100, 100, text)).toBe(1);
    expect(maskCredibility(new Uint8Array(100 * 100), 100, 100, text)).toBe(0);
    const spilled = new Uint8Array(100 * 100).fill(255);
    expect(maskCredibility(spilled, 100, 100, text)).toBeLessThan(0);
  });
});

describe("transplantNumber", () => {
  it("pose le numéro du scan sur l'encre de l'image nette", () => {
    const oldNumber = (x: number) => x > 20 && x < 30;
    const newNumber = (x: number) => x > 50 && x < 60;
    const inside = (y: number) => y >= 24 && y < 36;
    const clean = paint(100, 60, (x, y) =>
      inside(y) && oldNumber(x) ? [0, 0, 0] : [240, 100, 40],
    );
    const scan = paint(100, 60, (x, y) =>
      inside(y) && newNumber(x) ? [20, 20, 20] : [190, 80, 30],
    );
    const out = transplantNumber(clean, scan, [0.1, 0.35, 0.8, 0.65]);
    const at = (x: number, y: number) => [
      ...out.slice(3 * (y * 100 + x), 3 * (y * 100 + x) + 3),
    ];
    expect(at(25, 30)).toEqual([240, 100, 40]);
    expect(at(55, 30)[0]).toBeLessThan(20);
    // Hors de la zone, rien ne bouge.
    expect(at(90, 10)).toEqual([240, 100, 40]);
  });
});

describe("squareFlakes", () => {
  it("rend toujours le même motif, avec les seules couleurs reçues", () => {
    const palette = paint(2, 1, (x) => (x === 0 ? [255, 0, 0] : [0, 0, 255]));
    const tile = squareFlakes(palette, 64);
    expect(tile).toEqual(squareFlakes(palette, 64));
    const colors = new Set<string>();
    for (let i = 0; i < tile.length; i += 3) {
      colors.add([...tile.slice(i, i + 3)].join());
    }
    expect([...colors].sort()).toEqual(["0,0,255", "255,0,0"]);
  });
});

describe("fenêtre mesurée", () => {
  const window = [0.08, 0.1, 0.92, 0.48] as const;
  const subject = (x: number, y: number) =>
    Math.hypot(x - 90, y - 75) < 34 ? ([230, 150, 60] as const) : null;
  const clean = paint(183, 256, (x, y) => subject(x, y) ?? [70, 130, 190]);
  /** Bruit fixe, sans `Math.random` : le test doit rendre le même résultat. */
  const noise = (x: number, y: number, step: number) => {
    const seed = Math.floor(x / step) * 73 + Math.floor(y / step) * 179;
    return ((seed * 7919) % 101) / 101 - 0.5;
  };
  const inWindow = (x: number, y: number) =>
    x > 15 && x < 168 && y > 26 && y < 122;
  const scanWith = (glitter: number) =>
    paint(183, 256, (x, y) => {
      const foil = inWindow(x, y) && !subject(x, y);
      const base = subject(x, y) ?? [70, 130, 190];
      const shift = foil ? noise(x, y, 4) * glitter : noise(x, y, 1) * 6;
      return base.map((value) =>
        Math.max(0, Math.min(255, value * (foil ? 0.8 : 1) + shift)),
      ) as [number, number, number];
    });

  it("suit le contour du sujet et reste dans la fenêtre", () => {
    const reading = readFoil(clean, scanWith(110), window);
    expect(showsFoil(reading)).toBe(true);
    const mask = windowMask(clean, [reading], window);
    const at = (x: number, y: number) => mask[y * 183 + x];
    expect(at(90, 75)).toBe(0);
    expect(at(30, 40)).toBe(255);
    expect(at(150, 110)).toBe(255);
    expect(at(30, 200)).toBe(0);
    expect(at(5, 40)).toBe(0);
    expect(litShare(mask, 183, window)).toBeGreaterThan(0.5);
  });

  it("ne croit ni une image numérique ni une version mate", () => {
    // Relevés réels : Bulbizarre 2021, puis Clic 2012 et Tarsal 2012.
    expect(showsFoil({ separation: 0.62, spread: 6.2, grain: 2.2 })).toBe(
      false,
    );
    expect(showsFoil({ separation: 0.75, spread: 3.1, grain: 2.6 })).toBe(
      false,
    );
    expect(showsFoil({ separation: 0.77, spread: 5.1, grain: 1.6 })).toBe(true);
    expect(showsFoil({ separation: 0.6, spread: 4.7, grain: 3.1 })).toBe(true);
  });
});

describe("logo imprimé", () => {
  const isLogo = (x: number, y: number) => x > 12 && x < 18 && y > 12 && y < 18;
  const cards = Array.from({ length: 6 }, (_, k) => {
    const art = (x: number, y: number) =>
      [(k * 45 + x) % 256, (k * 90 + y) % 256, (k * 140) % 256] as const;
    return {
      clean: paint(30, 30, art),
      scan: paint(30, 30, (x, y) =>
        isLogo(x, y) ? [250, 200, 20] : art(x, y),
      ),
    };
  });

  it("isole ce qui ne change pas d'une carte à l'autre", () => {
    const stamp = findStamp(cards, [0.2, 0.2, 0.8, 0.8])!;
    expect(stamp.pixels).toHaveLength(25);
    const face = Uint8Array.from(cards[0]!.clean.data);
    const mask = new Uint8Array(900).fill(255);
    pasteStamp(face, mask, stamp);
    expect([...face.slice(3 * (15 * 30 + 15), 3 * (15 * 30 + 15) + 3)]).toEqual(
      [250, 200, 20],
    );
    expect(mask[15 * 30 + 15]).toBe(0);
    expect(mask[5 * 30 + 5]).toBe(255);
  });

  it("ne conclut pas sur trop peu de cartes", () => {
    expect(findStamp(cards.slice(0, 3), [0.2, 0.2, 0.8, 0.8])).toBeNull();
  });
});

describe("illustration retrouvée", () => {
  it("croit un score moyen seulement s'il distance le suivant", () => {
    expect(isSureMatch(0.93, 0.6)).toBe(true);
    // Onix 2019, foil très clair : la bonne carte.
    expect(isSureMatch(0.49, 0.14)).toBe(true);
    // Tic et Munna 2011 : illustrations propres à McDonald's.
    expect(isSureMatch(0.5, 0.5)).toBe(false);
    expect(isSureMatch(0.48, 0.42)).toBe(false);
    expect(isSureMatch(0.36, 0)).toBe(false);
  });
});

describe("type de la carte", () => {
  it("refuse une illustration reprise pour un autre type", () => {
    // Magnéti 2018 : Métal au McDonald's, Électrique dans TCG Live.
    expect(isSameType([-14, 7], [27, -177])).toBe(false);
    // Klawf 2023, scan le plus délavé des bonnes cartes.
    expect(isSameType([36, -57], [57, -144])).toBe(true);
  });
});

describe("séries déclarées", () => {
  it("donne à chaque série une preuve et de quoi attester ses finitions", () => {
    for (const set of SET_FOILS) {
      expect(set.evidence, set.setId).toMatch(/^https:\/\/[^/]+\/.+/);
      expect(Boolean(set.tcgplayerGroup) !== Boolean(set.finish)).toBe(true);
    }
    expect(new Set(SET_FOILS.map(({ setId }) => setId)).size).toBe(
      SET_FOILS.length,
    );
  });

  it("lit la mise en page dans le code de série", () => {
    expect(layoutOfBundle("xybsp_en_036")).toBe(layoutOfBundle("bw1_en_011"));
    expect(layoutOfBundle("smalt_fr_001")).not.toBe(
      layoutOfBundle("swsh7_en_015"),
    );
    expect(layoutOfBundle("rsv10-5_fr_062")).toBe(layoutOfBundle("sv3_fr_038"));
    expect(layoutOfBundle("hgss1_en_001")).toBeNull();
  });
});

describe("carte refaite puis refusée", () => {
  it("retire la face et le masque refaits, et garde les scans", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "reprint-"));
    try {
      for (const name of [
        "art.reconstructed.webp",
        "mask.webp",
        "art.pokecardex.jpg",
      ]) {
        writeFileSync(path.join(dir, name), "x");
      }
      removeRebuiltFiles([dir, path.join(dir, "absent")]);
      expect(readdirSync(dir)).toEqual(["art.pokecardex.jpg"]);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });
});

describe("finitions vendues", () => {
  const product = (productId: number, title: string, number = "30/30") => ({
    productId,
    title,
    number,
    rarity: null,
  });
  const card = (localId: string, en: string) => ({ localId, titles: { en } });

  it("départage par le titre deux decks numérotés pareil", () => {
    const finishesOf = finishesByCard(
      [
        product(1, "Bisharp (#30 Holofoil)"),
        product(2, "Wigglytuff (#30 Holofoil)"),
        product(3, "Switch (#29)", "29/30"),
        product(4, "Granbull (#29)", "29/30"),
      ],
      new Map([
        [1, ["Holofoil"]],
        [2, ["Holofoil"]],
        [3, ["Normal"]],
        [4, ["Normal"]],
      ]),
    );
    expect(finishesOf(card("30", "Wigglytuff"))).toEqual({
      finishes: ["holo"],
      sourceUrl: "https://www.tcgplayer.com/product/2",
    });
    expect(finishesOf(card("29", "Potion"))).toBeNull();
  });

  it("ne conclut pas quand deux fiches du même nom se contredisent", () => {
    const finishesOf = finishesByCard(
      [product(1, "Pikachu"), product(2, "Pikachu (Holo)")],
      new Map([
        [1, ["Normal"]],
        [2, ["Holofoil"]],
      ]),
    );
    expect(finishesOf(card("30", "Pikachu"))).toBeNull();
  });

  it("n'annonce aucun foil pour les séries au motif inconnu", () => {
    const foiled = new Set(SET_FOILS.map(({ setId }) => setId));
    for (const set of SET_FINISHES) {
      expect(foiled.has(set.setId), set.setId).toBe(false);
      expect(set.tcgplayerGroup, set.setId).toBeGreaterThan(0);
    }
  });
});
