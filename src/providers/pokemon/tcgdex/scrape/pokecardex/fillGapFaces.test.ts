import { existsSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { SetCrosswalk } from "@/providers/shared/setCrosswalk/learnSetCrosswalk";

import { fillPokecardexGapFaces } from "./fillGapFaces";

let root: string;
beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), "pcx-gaps-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function crosswalk(
  cards: [setId: string, localId: string, code: string, key: string][],
): SetCrosswalk {
  return {
    version: 1,
    sourceId: "pokecardex",
    lang: "fr",
    observedAt: "2026-12-25T00:00:00Z",
    links: [],
    cards: cards.map(([setId, localId, code, key]) => ({
      setId,
      localId,
      code,
      key,
      url: null,
    })),
  };
}

async function run(
  lang: "fr" | "en",
  cards: [string, string, string, string][],
  extra: [string, string][] = [],
) {
  const urls: string[] = [];
  const report = await fillPokecardexGapFaces({
    lang,
    cardsRoot: path.join(root, "cards"),
    crosswalk: crosswalk(cards),
    prints: [
      ...cards.map(([setId, localId]) => [setId, localId]),
      ...extra,
    ].map(([setId, localId]) => ({
      printKey: `pokemon:${setId}-${localId}`,
      setId: setId!,
      localId: localId!,
      lang,
    })),
    downloadImage: async (url) => {
      urls.push(new URL(url).pathname);
      return Buffer.alloc(600, 1);
    },
  });
  return { ...report, urls };
}

describe("fillPokecardexGapFaces", () => {
  it("prend le fichier du crosswalk dans la zone de la langue", async () => {
    const fr = await run("fr", [["ecard2", "H01", "AQ", "155"]]);
    expect(fr.urls).toEqual(["/sets/AQ/FR/155.jpg"]);
    const en = await run("en", [["tk-xy-b", "1", "TK7-S", "1"]]);
    expect(en).toMatchObject({ prints: 1, written: 1 });
    expect(en.urls).toEqual(["/sets/TK7-S/US/1.jpg"]);
    expect(
      existsSync(path.join(root, "cards/en/tk-xy-b/001/art.pokecardex.jpg")),
    ).toBe(true);
  });

  it("ignore un set non vérifié : TK3-M/US sert des cartes françaises", async () => {
    const report = await run("en", [["tk-dp-m", "1", "TK3-M", "1"]]);
    expect(report).toMatchObject({ prints: 0, urls: [] });
  });

  it("ignore un scan connu pour être d'une autre langue", async () => {
    const report = await run("fr", [
      ["xyp", "XY91", "PRXY", "91"],
      ["xyp", "XY94", "PRXY", "94"],
    ]);
    expect(report.urls).toEqual(["/sets/PRXY/FR/91.jpg"]);
  });

  it("laisse vide un tirage que le crosswalk n'atteste pas", async () => {
    const report = await run("fr", [], [["2021swsh", "12"]]);
    expect(report).toMatchObject({ prints: 1, written: 0, unmapped: 1 });
  });
});
