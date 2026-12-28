import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/http/httpClient", () => ({ httpGet: vi.fn() }));

import { writeJsonFile } from "@/lib/fs/jsonFile";
import { httpGet } from "@/lib/http/httpClient";

import {
  loadBandaiTcgPlusList,
  readBandaiTcgPlusList,
  refreshBandaiTcgPlusList,
} from "./list";

const mockedGet = vi.mocked(httpGet);
const FILES = "https://files.bandai-tcg-plus.com/card_image";
const FR = { gameId: 13, imageFolder: "OP-FR" };

const card = (id: number, number: string, folder: string, file = number) => ({
  id,
  card_number: number,
  card_name: `Carte ${id}`,
  image_url: `${FILES}/${folder}/${file}.png`,
});

const answer = (total: number, ...pages: unknown[][]) => {
  mockedGet.mockReset();
  for (const cards of pages) {
    mockedGet.mockResolvedValueOnce({
      status: 200,
      data: { success: { total, cards } },
    } as never);
  }
};
const read = () => readBandaiTcgPlusList(FR, { pageDelayMs: 0 });

describe("readBandaiTcgPlusList", () => {
  it("lit toutes les pages", async () => {
    answer(
      3,
      [card(1, "OP09-001", "OP-FR"), card(2, "OP09-002", "OP-FR")],
      [card(3, "P-108", "OP-FR")],
    );
    expect((await read()).cards.map((c) => c.number)).toEqual([
      "OP09-001",
      "OP09-002",
      "P-108",
    ]);
    expect(String(mockedGet.mock.calls[1]?.[0])).toContain("offset=2");
  });

  it("écarte les cartes anglaises du catalogue français", async () => {
    answer(2, [card(1, "OP01-001", "OP-EN"), card(2, "OP09-001", "OP-FR")]);
    const got = await read();
    expect(got.cards.map((c) => c.id)).toEqual([2]);
    expect(got.otherLanguage).toBe(1);
  });

  it("ignore un numéro non saisi et rend demandable une adresse à espaces", async () => {
    answer(2, [
      card(1, "P", "OP-FR"),
      card(2, "P-1", "OP-FR", "Other Product Card/P-1"),
    ]);
    const { cards } = await read();
    expect(cards.map((c) => c.image)).toEqual([
      `${FILES}/OP-FR/Other%20Product%20Card/P-1.png`,
    ]);
  });

  it("garde l'adresse de la face éveillée", async () => {
    const back = `${FILES}/OP-FR/back.png`;
    answer(1, [{ ...card(1, "BT1-001", "OP-FR"), backcard_image_url: back }]);
    expect((await read()).cards[0]?.back).toBe(back);
  });
});

describe("refreshBandaiTcgPlusList", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), "tcgplus-"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("garde la liste connue quand la lecture est coupée", async () => {
    const file = path.join(dir, "list.json");
    const known = [{ id: 9, number: "P-1", name: "", image: "x", back: null }];
    writeJsonFile(file, known);
    answer(5, []);
    await expect(refreshBandaiTcgPlusList(file, FR)).rejects.toThrow(
      "0 cartes",
    );
    expect(loadBandaiTcgPlusList(file)).toEqual(known);
  });
});
