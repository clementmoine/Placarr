import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { catalogToKayouOfficialCardBacks } from "./backs";
import {
  crawlKayouOfficialNaruto,
  writeKayouOfficialCatalog,
  type KayouOfficialCatalog,
} from "./crawl";

const { fetchText } = vi.hoisted(() => ({
  fetchText: vi.fn<(url: string) => Promise<string>>(),
}));
vi.mock("@/providers/naruto/narutokayou/sources/fetchText", () => ({
  fetchText,
  fetchJson: vi.fn(),
}));

const SITE = "https://www.kayouofficial.com";
const US_IP = "ip-rtqgm0xa";
const ASIA_IP = "ip-3679a183-db6b-4cc9-a29e-2e0da228cd76";

const index = (ipId: string, ids: string[]) =>
  [
    `\\"id\\":\\"${ipId}\\",\\"eyebrow\\":\\"Smriti\\",\\"title\\":\\"Chapter Jin\\"`,
    ...ids.map((id) => `\\"seriesId\\":\\"${id}\\",\\"title\\":\\"T\\"`),
  ].join(",");

const seriesPage = (idCodes: string[]) =>
  `\\"cards\\":[${idCodes
    .map(
      (idCode) =>
        `{\\"id\\":\\"merch-${idCode}\\",\\"name\\":\\"A\\",\\"rarity\\":\\"R\\",\\"image\\":\\"https://f/${idCode}.png\\",\\"backImage\\":\\"https://b/${idCode}.png\\",\\"idCode\\":\\"${idCode}\\"}`,
    )
    .join(",")}]`;

const PAGES: Record<string, string> = {
  [`${SITE}/en-US/ip-collections`]: index(US_IP, ["series-us1"]),
  [`${SITE}/en-US/series/series-us1`]: seriesPage([
    "NRSA01-R-001L1",
    "NREA03-R-001L1",
  ]),
  [`${SITE}/en-SG/ip-collections`]: index(ASIA_IP, [
    "series-11c66fe4-812b-472b-b41b-6bb9b6d85831",
    "series-xn8gsk10",
    "series-vide0",
  ]),
  // Mêmes cartes que l'édition américaine : rien à ajouter.
  [`${SITE}/en-SG/series/series-11c66fe4-812b-472b-b41b-6bb9b6d85831`]:
    seriesPage(["NREA03-R-001L1"]),
  [`${SITE}/en-SG/series/series-xn8gsk10`]: seriesPage(["NRV01-R-001L1"]),
  [`${SITE}/en-SG/series/series-vide0`]: "",
};

const crawl = () => crawlKayouOfficialNaruto({ onProgress: () => {} });
const codes = (catalog: KayouOfficialCatalog) =>
  catalog.series.map((series) => [
    series.locale,
    ...series.cards.map((card) => card.idCode),
  ]);

describe("éditions du site officiel Kayou", () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(path.join(os.tmpdir(), "kayou-editions-"));
    vi.stubEnv("PLACARR_DATA_DIR", root);
    fetchText.mockImplementation(async (url) => {
      const page = PAGES[url];
      if (page === undefined) throw new Error(`404 ${url}`);
      return page;
    });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(root, { recursive: true, force: true });
  });

  it("n'ajoute d'une édition étrangère que les cartes inconnues", async () => {
    const catalog = await crawl();
    expect(codes(catalog)).toEqual([
      ["en-US", "NRSA01-R-001L1", "NREA03-R-001L1"],
      ["en-SG", "NRV01-R-001L1"],
    ]);
    expect(catalog.series[1]!.url).toBe(`${SITE}/en-SG/series/series-xn8gsk10`);
  });

  it("garde les cartes déjà lues quand l'édition étrangère ne répond plus", async () => {
    await writeKayouOfficialCatalog(await crawl());
    fetchText.mockImplementation(async (url) => {
      if (url.includes("/en-SG/")) throw new Error("503");
      return PAGES[url]!;
    });
    expect(codes(await crawl())).toContainEqual(["en-SG", "NRV01-R-001L1"]);
  });

  it("tient les dos étrangers hors du choix du dos commun", async () => {
    const rows = catalogToKayouOfficialCardBacks(await crawl());
    expect(
      rows.filter((row) => row.ownSleeve).map((row) => row.idCode),
    ).toEqual(["NRV01-R-001L1"]);
  });
});
