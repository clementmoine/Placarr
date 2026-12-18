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

  it("lit le système de sa cellule et un développeur par ligne", () => {
    // Fiche 40883 / 86614 réduites : l'en-tête « Allgemeine Informationen »
    // est une cellule `tboldc` seule, et les développeurs gardent leurs
    // virgules (« Co., Ltd. », rôle « [Musik, Sound] »).
    const html = `<html><head><title>OGDB - Super Mario Kart [Nintendo Super Famicom/SNES/Australien] (1993)</title></head><body>
<table><tr><td class="tboldc" width="100%">&nbsp;Allgemeine Informationen:</td></tr></table>
<table>
<tr><td class="tboldc">&nbsp; System:</td><td class="tnormg">&nbsp;Nintendo Super Famicom/SNES</td></tr>
<tr><td class="tboldc">&nbsp; Region:</td><td class="tnorm">&nbsp;Australien</td></tr>
<tr><td class="tboldc">&nbsp;
Entwickler:
</td><td class="tnorm">* <span id="ta2"><a href="index.php?section=company&companyid=1"><b>Intelligent Systems Co., Ltd.</b></a></span><br />* <span id="ta2"><a href="index.php?section=company&companyid=11484"><b>Nintendo EAD Sound Group</b></a></span> <i>[Musik, Sound]</i></td></tr>
</table></body></html>`;
    expect(parseOgdbGamePage(html, "86614")).toMatchObject({
      title: "Super Mario Kart",
      system: "Nintendo Super Famicom/SNES",
      region: "Australien",
      developers: ["Intelligent Systems Co., Ltd.", "Nintendo EAD Sound Group"],
    });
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
