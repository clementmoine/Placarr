import { readFileSync } from "node:fs";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ head: vi.fn() }));
vi.mock("@/lib/http/httpClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/http/httpClient")>()),
  httpHead: h.head,
}));

import {
  __resetGameTdbIndexForTests,
  __setGameTdbIndexForTests,
  listGameTdbGamesForPreview,
} from "./indexStore";
import { gameTdbProductCode, parseGameTdbXml } from "./parse";
import { resolveGameTdbMetadata } from "./resolver";

const xml = readFileSync(
  path.join(__dirname, "fixtures", "dstdb-excerpt.xml"),
  "utf8",
);

describe("parseGameTdbXml", () => {
  const games = parseGameTdbXml(xml);

  it("lit chaque sortie avec ses titres par langue", () => {
    const yhzp = games.find((game) => game.id === "YHZP");
    expect(yhzp).toMatchObject({
      region: "PAL",
      dumpName: expect.stringContaining("Pippa Funnell 2"),
    });
    expect(yhzp?.locales).toContainEqual(
      expect.objectContaining({
        lang: "FR",
        title: "Alexandra Ledermann 2 - Mon aventure au haras",
      }),
    );
  });

  it("lit éditeur, date, genres, PEGI et joueurs", () => {
    const amcp = games.find((game) => game.id === "AMCP");
    expect(amcp).toMatchObject({
      publisher: "Nintendo",
      developer: "Nintendo EAD",
      releaseDate: "2005-11-24",
      rating: { type: "PEGI", value: "3" },
      players: 8,
    });
    expect(amcp?.genres).toContain("racing");
  });

  it("dérive le code produit selon le format de la plateforme", () => {
    expect(gameTdbProductCode("YHZP")).toBe("YHZP");
    expect(gameTdbProductCode("RMCP01")).toBe("RMCP");
    expect(gameTdbProductCode("BLES00001")).toBe("BLES-00001");
  });
});

describe("resolveGameTdbMetadata", () => {
  beforeEach(() => {
    __setGameTdbIndexForTests(parseGameTdbXml(xml));
    h.head.mockReset();
    h.head.mockImplementation(async (url: string) => ({
      status: url.includes("/coverM/FR/YHZP") ? 200 : 404,
    }));
  });
  afterEach(() => __resetGameTdbIndexForTests());

  it("trouve un jeu par son titre français et donne les autres titres", async () => {
    const result = await resolveGameTdbMetadata({
      name: "Alexandra Ledermann 2",
      platform: "Nintendo DS",
    });
    expect(result?.title).toBe("Pippa Funnell 2: Farm Adventures");
    expect(result?.externalIds?.productCode).toBe("YHZP");
    expect(result?.regionalTitles).toContainEqual({
      region: "fr",
      text: "Alexandra Ledermann 2 - Mon aventure au haras",
    });
    expect(result?.aliases).toContain(
      "Abenteuer auf dem Reiterhof 2 - Wiedersehen im Tal",
    );
  });

  it("ne prend pas le premier épisode pour la suite", async () => {
    const result = await resolveGameTdbMetadata({
      name: "Alexandra Ledermann 2",
      platform: "Nintendo DS",
    });
    expect(result?.externalIds?.productCode).not.toBe("AHZP");
  });

  it("prend la sortie exacte quand le code produit est connu", async () => {
    const result = await resolveGameTdbMetadata({
      name: "nom sans rapport",
      platform: "Nintendo DS",
      externalIds: { productCode: "NTR-YHZE-USA" },
    });
    expect(result?.title).toBe("Petz: Horsez 2");
  });

  it("ne propose que les jaquettes qui existent", async () => {
    const result = await resolveGameTdbMetadata({
      name: "Alexandra Ledermann 2",
      platform: "Nintendo DS",
    });
    expect(result?.attachments).toEqual([
      expect.objectContaining({
        type: "cover",
        url: "https://art.gametdb.com/ds/coverM/FR/YHZP.jpg",
        role: "fr",
        source: "gametdb",
      }),
    ]);
    expect(result?.imageUrl).toBe(
      "https://art.gametdb.com/ds/coverM/FR/YHZP.jpg",
    );
  });

  it("ne renvoie rien sur une autre plateforme", async () => {
    expect(
      await resolveGameTdbMetadata({
        name: "Mario Kart DS",
        platform: "PlayStation 2",
      }),
    ).toBeNull();
  });

  it("liste les jeux du corpus pour l’aperçu paginé", () => {
    const db = __setGameTdbIndexForTests(parseGameTdbXml(xml));
    const page = listGameTdbGamesForPreview(db, {
      query: "Alexandra Ledermann 2",
      page: 1,
      limit: 12,
    });
    expect(page.total).toBeGreaterThan(0);
    expect(page.entries.some((game) => game.id === "YHZP")).toBe(true);
  });
});
