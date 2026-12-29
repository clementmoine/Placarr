import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { officialMaskContract } from "../../../tests/helpers/officialMaskContract";
import type { DonCardlistEntry } from "./donCardlist";
import {
  decorateOnepieceDonFoil,
  donFoilPairs,
  syncOnepieceDonFoils,
} from "./donFoils";

const entry = (
  donIndex: number,
  productCode: string | null,
): DonCardlistEntry => ({
  donIndex,
  page: 1,
  slot: 1,
  labelJa: null,
  productCode,
  file: null,
});
/** Deux cartes ordinaires, puis un coffret de dix illustrations. */
const LEDGER = {
  cards: [
    entry(1, "OP-01"),
    entry(2, null),
    ...Array.from({ length: 30 }, (_, i) => entry(3 + i, "PRB-01")),
  ],
};

let root: string;
beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), "don-foils-"));
  vi.stubEnv("PLACARR_DATA_DIR", root);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

/** Quatre quarts de couleur ; `shine` éclaircit la moitié droite. */
async function face(
  donIndex: number,
  shine: number,
  colors = ["#803020", "#205080", "#307040", "#907020"],
): Promise<void> {
  const quarters = await Promise.all(
    colors.map((background, i) =>
      sharp({
        create: { width: 94, height: 131, channels: 3, background },
      })
        .linear(1, i % 2 ? shine : 0)
        .png()
        .toBuffer(),
    ),
  );
  const image = await sharp({
    create: { width: 188, height: 262, channels: 3, background: "#000" },
  })
    .composite(
      quarters.map((input, i) => ({
        input,
        left: (i % 2) * 94,
        top: Math.floor(i / 2) * 131,
      })),
    )
    .webp({ lossless: true })
    .toBuffer();
  const dir = path.join(
    root,
    "onepiece/cards/ja/don",
    String(donIndex).padStart(3, "0"),
  );
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "art.don-cardlist.webp"), image);
}

const candidate = (donIndex: number) => ({
  printKey: `onepiece:don-${String(donIndex).padStart(3, "0")}`,
  title: "DON!!",
  reference: `DON-${donIndex}`,
});
const maskFile = (name: string) =>
  path.join(root, "onepiece/foil/textures/don", name);

describe("masque officiel d'abord", () => officialMaskContract(null));

describe("DON!! brillantes des coffrets", () => {
  it("marie chaque foil et chaque dorée à sa version normale", () => {
    const pairs = donFoilPairs(LEDGER);
    expect(pairs).toHaveLength(20);
    expect(pairs[0]).toEqual({ plain: 3, shiny: 13 });
    expect(pairs[10]).toEqual({ plain: 3, shiny: 23 });
    expect(pairs.at(-1)).toEqual({ plain: 12, shiny: 32 });
  });

  it("laisse un produit sans ses trois versions complètes", () => {
    expect(donFoilPairs({ cards: LEDGER.cards.slice(0, -1) })).toEqual([]);
  });

  it("mesure la zone une fois, et la montre sur la foil seule", async () => {
    await face(3, 0);
    await face(13, 40);
    // Même illustration, sans différence : foil, mais où ?
    await face(23, 0);
    // Une autre illustration n'est pas la version foil de la 4.
    await face(4, 0);
    await face(14, 40, ["#205080", "#907020", "#803020", "#307040"]);

    expect(await syncOnepieceDonFoils(LEDGER)).toEqual({
      written: 1,
      kept: 0,
      unmeasured: 1,
      refused: 18,
    });
    const { data, info } = await sharp(maskFile("DON-013.webp"))
      .toColourspace("b-w")
      .raw()
      .toBuffer({ resolveWithObject: true });
    const at = (x: number) =>
      data[
        Math.floor(info.height / 4) * info.width + Math.floor(info.width * x)
      ]!;
    expect([at(0.25), at(0.75)]).toEqual([0, 255]);

    expect(decorateOnepieceDonFoil(candidate(13))).toMatchObject({
      finishes: ["holo"],
      plainFinishes: [],
      foilMaskUrl: "/assets/onepiece/textures/don/DON-013.webp",
    });
    const flat = decorateOnepieceDonFoil(candidate(23));
    expect(flat.finishes).toEqual(["holo"]);
    expect(flat.foilMaskUrl).toBeUndefined();
    for (const plain of [3, 14]) {
      expect(decorateOnepieceDonFoil(candidate(plain)).finishes).toBe(
        undefined,
      );
    }

    expect(await syncOnepieceDonFoils(LEDGER)).toMatchObject({
      written: 0,
      kept: 2,
    });
  });

  it("garde la mesure quand une face manque à la Sync suivante", async () => {
    await face(3, 0);
    await face(13, 40);
    await syncOnepieceDonFoils(LEDGER);
    rmSync(path.join(root, "onepiece/cards"), { recursive: true });
    await syncOnepieceDonFoils(LEDGER);
    expect(existsSync(maskFile("DON-013.webp"))).toBe(true);
    expect(decorateOnepieceDonFoil(candidate(13)).foilMaskUrl).toBeTruthy();
  });
});
