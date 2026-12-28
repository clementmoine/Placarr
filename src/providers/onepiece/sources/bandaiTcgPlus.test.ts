import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/http/httpClient", () => ({ httpGet: vi.fn() }));

import { httpGet } from "@/lib/http/httpClient";
import { packCardDir } from "@/lib/packPaths";
import type { BandaiTcgPlusCard } from "@/providers/shared/bandaiTcgPlus/list";
import {
  createLocalPrintsIndex,
  type LocalPrintsIndex,
} from "@/providers/shared/cardCatalogue/localPrintsIndex";

import { cardArt } from "../../../../tests/helpers/cardArt";
import { ONEPIECE_PACK_ID } from "../pack";

import { installOnepieceTcgPlusPromos } from "./bandaiTcgPlus";

const mockedGet = vi.mocked(httpGet);
let tmp: string;
let index: LocalPrintsIndex;

const dirOf = (lang: string, card: string) =>
  packCardDir(ONEPIECE_PACK_ID, { set: "p", lang, card });

/** Une promo japonaise tenue, recto compris. */
async function hold(printKey: string, card: string, seed: number) {
  index.writePrints([
    {
      printKey,
      setCode: "p",
      number: "108",
      cardType: "p",
      grouping: card.split("-")[1] ?? null,
      category: "Character",
      titles: [{ lang: "ja", fullName: "ルフィ", rarity: "P" }],
    },
  ]);
  mkdirSync(dirOf("ja", card), { recursive: true });
  writeFileSync(
    path.join(dirOf("ja", card), "art.bandai.webp"),
    await cardArt(seed),
  );
  index.writeAssets([{ printKey, lang: "ja", art: "art.bandai.webp" }]);
}

const entry = (
  id: number,
  number: string,
  name = "Monkey.D.Luffy",
): BandaiTcgPlusCard => ({
  id,
  number,
  name,
  image: `https://files.bandai-tcg-plus.com/card_image/OP-EN/${id}.png`,
  back: null,
});

async function serve(seeds: Record<number, number>) {
  const files = new Map<string, Buffer>();
  for (const [id, seed] of Object.entries(seeds)) {
    files.set(
      `${id}.png`,
      await cardArt(seed, { width: 640, height: 893, format: "png" }),
    );
  }
  mockedGet.mockReset();
  mockedGet.mockImplementation((async (url: string) => {
    const data = files.get(path.basename(url));
    if (data) return { status: 200, data };
    throw { response: { status: 404 } };
  }) as never);
}

const install = (cards: BandaiTcgPlusCard[], lang = "en") =>
  installOnepieceTcgPlusPromos(index, lang, cards, { delayMs: 0 });

beforeEach(() => {
  tmp = mkdtempSync(path.join(os.tmpdir(), "op-tcgplus-"));
  vi.stubEnv("PLACARR_DATA_DIR", tmp);
  index = createLocalPrintsIndex(ONEPIECE_PACK_ID);
});
afterEach(() => {
  index.resetCache();
  vi.unstubAllEnvs();
  rmSync(tmp, { recursive: true, force: true });
});

describe("installOnepieceTcgPlusPromos", () => {
  it("rattache chaque entrée au tirage qu'elle montre", async () => {
    await hold("onepiece:p-108", "108", 1);
    await hold("onepiece:p-108-p1", "108-p1", 2);
    await serve({ 10: 2, 11: 1 });
    expect(await install([entry(10, "P-108"), entry(11, "P-108")])).toEqual({
      prints: 0,
      titles: 2,
      unlinked: [],
    });
    const row = index.lookupRow("onepiece:p-108-p1", { language: "en" });
    expect(row).toMatchObject({
      fullName: "Monkey.D.Luffy",
      rarity: "P",
      category: "Character",
      art: "art.tcgplus-sample.webp",
    });
    // Marquée SAMPLE pour l'affichage.
    expect(Boolean(row?.watermarked)).toBe(true);
    expect(
      existsSync(path.join(dirOf("en", "108"), "art.tcgplus-sample.webp")),
    ).toBe(true);
    mockedGet.mockClear();
    // À la Sync suivante, le titre est là : plus rien à demander.
    await install([entry(10, "P-108"), entry(11, "P-108")]);
    expect(mockedGet).not.toHaveBeenCalled();
  });

  it("laisse de côté une entrée qui montre une autre illustration", async () => {
    await hold("onepiece:p-108", "108", 1);
    await serve({ 10: 3 });
    expect(await install([entry(10, "P-108")])).toEqual({
      prints: 0,
      titles: 0,
      unlinked: ["P-108"],
    });
  });

  it("crée la carte inconnue partout quand elle n'a qu'une entrée", async () => {
    await serve({ 10: 1, 11: 2, 12: 3 });
    const done = await install(
      [entry(10, "P-158", "ナミ"), entry(11, "P-160"), entry(12, "P-160")],
      "ja",
    );
    expect(done).toEqual({
      prints: 1,
      titles: 1,
      unlinked: ["P-160", "P-160"],
    });
    expect(index.lookupRow("onepiece:p-158", { language: "ja" })).toMatchObject(
      { fullName: "ナミ", rarity: null },
    );
  });
});
