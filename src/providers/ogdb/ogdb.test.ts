import { readFileSync } from "node:fs";
import path from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/lib/http/httpClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/http/httpClient")>()),
  httpGet: h.get,
}));

import {
  fetchOgdbMetadataByBarcode,
  ogdbBarcodeQuery,
  ogdbRegionCode,
} from "./fetch";
import { parseOgdbGamePage, parseOgdbSearchResults } from "./parse";

const fixture = (name: string) =>
  readFileSync(path.join(__dirname, "fixtures", name), "utf8");

describe("parse OGDB", () => {
  it("liste les versions trouvées par la recherche", () => {
    const hits = parseOgdbSearchResults(fixture("search-045496462321.html"));
    expect(hits.map((hit) => hit.gameId)).toEqual(["8640", "94051", "94050"]);
    expect(hits[0].label).toBe(
      "Mario Kart DS [Nintendo DS/Deutschland/Österreich/Schweiz] (2005)",
    );
  });

  it("lit la fiche d'une version : code-barres, numéros de série, langues", () => {
    const release = parseOgdbGamePage(fixture("game-8640.html"), "8640");
    expect(release).toMatchObject({
      title: "Mario Kart DS",
      system: "Nintendo DS",
      region: "Deutschland/Österreich/Schweiz",
      releaseDate: "2005-11-25",
      publisher: "Nintendo of Europe GmbH",
      serials: ["NTR-AMCP-NOE (Inlay)", "NTR-AMCP-EUR (Modul)"],
      productCode: "AMCP",
      barcodes: ["045496462321"],
      pegi: "3+",
    });
    expect(release?.textLanguages).toContain("Französisch");
    expect(release?.developers[0]).toBe("Nintendo EAD Group 1");
  });
});

describe("fetchOgdbMetadataByBarcode", () => {
  beforeEach(() => {
    h.get.mockReset();
    h.get.mockImplementation(async (url: string) => ({
      data: url.includes("simplesearchresults")
        ? fixture("search-045496462321.html")
        : fixture("game-8640.html"),
    }));
  });

  it("cherche l'UPC tel qu'imprimé et retient la version qui le confirme", async () => {
    const result = await fetchOgdbMetadataByBarcode("0045496462321");
    expect(h.get.mock.calls[0][0]).toContain("searchstring=045496462321");
    expect(result?.title).toBe("Mario Kart DS");
    expect(result?.externalIds).toEqual({ ogdb: "8640", productCode: "AMCP" });
    expect(result?.platformKey).toBe("ds");
    expect(
      result?.facts?.find((fact) => fact.kind === "languages")?.value,
    ).toContain("French");
  });

  it("ne retient rien quand aucune fiche ne porte le code", async () => {
    expect(await fetchOgdbMetadataByBarcode("5030931046773")).toBeNull();
  });

  it("formes du code et régions", () => {
    expect(ogdbBarcodeQuery("0045496462321")).toBe("045496462321");
    expect(ogdbBarcodeQuery("3760137145179")).toBe("3760137145179");
    expect(ogdbRegionCode("Frankreich")).toBe("fr");
    expect(ogdbRegionCode("Deutschland/Österreich/Schweiz")).toBe("de");
    expect(ogdbRegionCode("Europa")).toBe("eu");
    expect(ogdbRegionCode("Mars")).toBeUndefined();
  });
});
