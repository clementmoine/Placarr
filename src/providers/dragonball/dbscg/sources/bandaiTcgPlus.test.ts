import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { packCardDir } from "@/lib/packPaths";

import { DBS_CG_PACK_ID } from "../indexStore";

import { dbsCgTcgPlusHoles } from "./bandaiTcgPlus";

let tmp: string;
beforeEach(() => {
  tmp = mkdtempSync(path.join(os.tmpdir(), "dbscg-tcgplus-"));
  vi.stubEnv("PLACARR_DATA_DIR", tmp);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(tmp, { recursive: true, force: true });
});

const hold = (card: string, ...files: string[]) => {
  const dir = packCardDir(DBS_CG_PACK_ID, { set: "bt10", lang: "fr", card });
  mkdirSync(dir, { recursive: true });
  for (const file of files) writeFileSync(path.join(dir, file), "x");
};
const print = (number: string, grouping?: string) => ({
  printKey: `dbscg:bt10-${number}${grouping ? `-${grouping}` : ""}`,
  setCode: "bt10",
  number,
  grouping,
});
const entry = (id: number, number: string) => ({
  id,
  number,
  name: "",
  image: `https://files.test/${id}.png`,
  back: null,
});

describe("dbsCgTcgPlusHoles", () => {
  it("ne demande que ce que la seule vignette Bandai illustre", () => {
    hold("097", "art.bandai.png");
    hold("097-pr", "art.bandai.png", "art.dbscards.webp");
    hold("098", "art.dbscards.webp", "back.bandai.png");
    hold("099", "art.bandai.png", "art.tcgplus-sample.webp");
    hold("100", "art.bandai.png", "other-print.art.dbscards.webp");
    const cards = ["097", "098", "099", "100"].flatMap((number, i) => [
      entry(i * 2, `BT10-${number}`),
      entry(i * 2 + 1, `BT10-${number}`),
    ]);
    const holes = dbsCgTcgPlusHoles(
      "fr",
      [
        print("097"),
        print("097", "pr"),
        print("098"),
        print("099"),
        print("100"),
        print("101"),
      ],
      cards,
    );
    expect(holes.map((hole) => `${hole.print} ${hole.role}`)).toEqual([
      "fr:dbscg:bt10-097 art",
      "fr:dbscg:bt10-098 back",
      "fr:dbscg:bt10-100 art",
    ]);
    expect(holes[0]?.candidates.map((card) => card.id)).toEqual([0, 1]);
    expect(path.basename(holes[1]!.reference)).toBe("back.bandai.png");
  });
});
