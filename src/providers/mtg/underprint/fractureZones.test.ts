import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { officialMaskContract } from "../../../../tests/helpers/officialMaskContract";
import { measureFractureZones } from "./fractureZones";
import {
  mtgFoilMaskUrl,
  readUnderprintLedger,
  type UnderprintLedger,
  underprintDir,
  writeUnderprintLedger,
} from "./maskLedger";

let root = "";
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "fracture-"));
  vi.stubEnv("PLACARR_DATA_DIR", root);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

const COLORS = [
  "#331a66",
  "#1a4d33",
  "#66331a",
  "#4d4d59",
  "#203060",
  "#602040",
];
async function face(set: string, number: number, color: string, foil: boolean) {
  const shine = await sharp({
    create: { width: 61, height: 170, channels: 4, background: "#e6d999cc" },
  })
    .png()
    .toBuffer();
  const card = sharp({
    create: { width: 122, height: 170, channels: 3, background: color },
  });
  const dir = path.join(root, "mtg/cards/en", set, String(number));
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    path.join(dir, "art.scryfall.jpg"),
    await (foil ? card.composite([{ input: shine, left: 61, top: 0 }]) : card)
      .jpeg({ quality: 95 })
      .toBuffer(),
  );
}
async function fill(set: string, colors = COLORS) {
  const twins: Record<string, string> = {};
  for (const [i, color] of colors.entries()) {
    await face(set, 397 + i, color, false);
    await face(set, 407 + i, color, true);
    twins[`mtg:${set}-${407 + i}`] = `mtg:${set}-${397 + i}`;
  }
  return twins;
}
const measure = async (twins: Record<string, string>, over = {}) => {
  const ledger: UnderprintLedger = { ...readUnderprintLedger(), ...over };
  const report = await measureFractureZones({
    twins,
    ledger,
    root: underprintDir(),
  });
  writeUnderprintLedger(ledger);
  return report;
};
const OFFICIAL = {
  file: "dft/407.webp",
  source: "http://exemple/art.jpg",
  observed: "2026-12-28",
  stamp: "a",
};
const MEASURED = "/assets/mtg/textures/underprint/fracture/dft/407.webp";

describe("fracture foil mesurée", () => {
  it("mesure une extension entière, une seule fois", async () => {
    const twins = await fill("dft");
    expect(await measure(twins)).toEqual({ written: 6, kept: 0, refused: [] });
    expect(mtgFoilMaskUrl("mtg:dft-407")).toBe(MEASURED);
    expect(mtgFoilMaskUrl("mtg:dft-397")).toBeNull();
    const { data, info } = await sharp(
      path.join(underprintDir(), "fracture/dft/407.webp"),
    )
      .toColourspace("b-w")
      .raw()
      .toBuffer({ resolveWithObject: true });
    const row = 340 * info.width;
    expect(data[row + 120]).toBeLessThan(40);
    expect(data[row + 380]).toBeGreaterThan(200);

    expect(await measure(twins)).toEqual({ written: 0, kept: 6, refused: [] });
  });

  it("laisse une extension trop petite, ou sans face", async () => {
    const twins = await fill("dft", COLORS.slice(0, 3));
    expect(await measure({ ...twins, "mtg:ecl-1": "mtg:ecl-2" })).toEqual({
      written: 0,
      kept: 0,
      refused: ["dft", "ecl"],
    });
    expect(mtgFoilMaskUrl("mtg:dft-407")).toBeNull();
  });
});

describe("masque officiel d'abord", () =>
  officialMaskContract({
    computed: MEASURED,
    shown: () => {
      writeUnderprintLedger({
        ...readUnderprintLedger(),
        masks: { "mtg:dft-407": OFFICIAL },
        measured: {
          "mtg:dft-407": { ...OFFICIAL, file: "fracture/dft/407.webp" },
        },
      });
      return [mtgFoilMaskUrl("mtg:dft-407")];
    },
    write: async () => {
      const twins = await fill("dft", [...COLORS, "#305030"]);
      await measure(twins, { masks: { "mtg:dft-407": OFFICIAL } });
      return "mtg:dft-407" in (readUnderprintLedger().measured ?? {});
    },
  }));
