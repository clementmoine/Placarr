import axios from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("axios", () => ({ default: { get: vi.fn() } }));

const readGibertSearchEvidence = vi.fn();
const promoteGibertSearchEvidence = vi.fn();

vi.mock("@/core/enrich/providerEvidenceStore", async () =>
  (
    await import("@/providers/shared/searchEvidenceStoreMock")
  ).searchEvidenceStoreMock({
    read: (url) => readGibertSearchEvidence(url),
    promote: (url, hits) => promoteGibertSearchEvidence(url, hits),
  }),
);

vi.mock("@/lib/http/flareSolverr", () => ({
  flareSolverrRequestGet: vi.fn().mockResolvedValue(null),
}));

import {
  gibertSearchUrl,
  parseGibertProductPage,
  parseGibertSearchHits,
  searchGibertHits,
} from "./fetch";
import { mapGibertMetadata } from "./index";

const mockedGet = vi.mocked(axios.get);

describe("gibert", () => {
  beforeEach(() => {
    mockedGet.mockReset();
    readGibertSearchEvidence.mockReset();
    promoteGibertSearchEvidence.mockReset();
    readGibertSearchEvidence.mockResolvedValue(null);
    promoteGibertSearchEvidence.mockResolvedValue(undefined);
  });

  it("construit l'URL Magento catalogsearch", () => {
    expect(gibertSearchUrl("9782070360024")).toContain(
      "catalogsearch/result/?q=9782070360024",
    );
  });

  it("parse les liens product-item-link", () => {
    const hits = parseGibertSearchHits(`
      <a class="product-item-link" href="https://www.gibert.com/etranger-9782070360024.html">L'Étranger</a>
    `);
    expect(hits[0]).toMatchObject({
      title: "L'Étranger",
      barcode: "9782070360024",
    });
  });

  it("ne prend pas le menu ni les promotions d'une recherche sans résultat", () => {
    // Page « aucun résultat » : seuls le menu et des produits mis en avant ;
    // les ouvrir coûtait ~8 pages Byparr par recherche, toutes rejetées.
    const hits = parseGibertSearchHits(`
      <nav><a href="https://www.gibert.com/promotions/romans-et-litterature.html">Romans et littérature</a></nav>
      <div class="widget"><a href="https://www.gibert.com/analyse-de-la-beaute-12580093.html">Analyse de la beauté</a></div>
      <p class="message notice">Votre recherche ne renvoie aucun résultat.</p>
    `);
    expect(hits).toEqual([]);
  });

  it("parse JSON-LD Product", () => {
    const product = parseGibertProductPage(
      `<!DOCTYPE html><html><head>
        <script type="application/ld+json">
        {
          "@type":"Book",
          "name":"L'Étranger",
          "isbn":"9782070360024",
          "gtin13":"9782070360024",
          "author":{"@type":"Person","name":"Albert Camus"},
          "publisher":{"@type":"Organization","name":"Gallimard"},
          "image":"https://www.gibert.com/media/cover.jpg",
          "offers":{"@type":"Offer","price":6.2,"priceCurrency":"EUR","itemCondition":"https://schema.org/UsedCondition"}
        }
        </script>
      </head><body></body></html>`,
      "https://www.gibert.com/etranger-9782070360024.html",
    );
    expect(product).toMatchObject({
      title: "L'Étranger",
      barcode: "9782070360024",
      authors: ["Albert Camus"],
      publisher: "Gallimard",
      priceCents: 620,
      condition: "used",
    });
    const metadata = mapGibertMetadata(product);
    expect(metadata?.facts?.find((f) => f.kind === "price")?.label).toBe(
      "Occasion",
    );
  });

  it("lit la fiche Magento sans JSON-LD : titre, contributeurs, résumé, jaquette", () => {
    // Fiche « Le ciel lui tombe sur la tête » / Zelda T.8 réduites (2026-12-18) :
    // pas de JSON-LD, la balise <title> est un titre de référencement.
    const page = (
      contrib: string,
      image: string,
    ) => `<!DOCTYPE html><html><head>
<title>Gibert.com - Astérix t.33 - Le ciel lui tombe sur la tête livre pas cher - Rene Goscinny - bd classiques</title>
<meta property="og:image"
      content="${image}" />
</head><body>
<h1 class="page-title"><span class="base" data-ui-id="page-title-wrapper">Astérix Tome 33 : le ciel lui tombe sur la tête</span></h1>
<p class="product-contrib">${contrib}</p>
<div id="product-options-wrapper"><label>Neuf - <span class="price">10,99\u00a0€</span></label></div>
<div itemprop="offers"><meta itemprop="price" content="7.1" /></div>
<div class="product attribute description"><div class="value">La tranquillité du village gaulois est perturbée.</div></div>
<table><tbody>
<tr><th class="col label" scope="row">EAN</th><td class="col data" data-th="EAN" itemprop="gtin">9782864971702</td></tr>
<tr><th class="col label" scope="row">Éditeur</th><td class="col data" data-th="Éditeur" itemprop="brand">Albert René</td></tr>
</tbody></table></body></html>`;
    const product = parseGibertProductPage(
      page(
        '<a href="https://www.gibert.com/personne/Akira%20Himekawa/">Akira Himekawa</a> (Auteur principal), <a href="https://www.gibert.com/personne/Florent%20Gorges/">Florent Gorges</a> (Traducteur)',
        "https://media.gibert.com/media/catalog/product/cache/b08b/c/_/c_9782864971702_1.jpg",
      ),
      "https://www.gibert.com/asterix-tome-33-le-ciel-lui-tombe-sur-la-tete-8569369.html",
    );
    expect(product).toMatchObject({
      title: "Astérix Tome 33 : le ciel lui tombe sur la tête",
      barcode: "9782864971702",
      authors: ["Akira Himekawa"],
      publisher: "Albert René",
      description: "La tranquillité du village gaulois est perturbée.",
      coverUrl:
        "https://media.gibert.com/media/catalog/product/cache/b08b/c/_/c_9782864971702_1.jpg",
      priceCents: 1099,
      condition: "new",
    });

    const noImage = parseGibertProductPage(
      page(
        "",
        "https://media.gibert.com/media/catalog/product/placeholder/default/no_image.png",
      ),
      "https://www.gibert.com/zelda-t-1-1.html",
    );
    expect(noImage?.coverUrl).toBeUndefined();
  });

  it("guards empty search queries", async () => {
    await expect(searchGibertHits("")).resolves.toEqual([]);
    expect(gibertSearchUrl("")).toContain("q=");
  });

  it("réutilise ProviderEvidence SearchYield sans HTTP", async () => {
    const hits = [
      {
        title: "L'Étranger",
        productUrl: "https://www.gibert.com/etranger-9782070360024.html",
        barcode: "9782070360024",
      },
    ];
    readGibertSearchEvidence.mockResolvedValueOnce(hits);

    await expect(searchGibertHits("9782070360024")).resolves.toEqual(hits);
    expect(mockedGet).not.toHaveBeenCalled();
    expect(promoteGibertSearchEvidence).not.toHaveBeenCalled();
  });

  it("promotes SearchYield after a live search GET", async () => {
    mockedGet.mockResolvedValueOnce({
      status: 200,
      data: `
        <a class="product-item-link" href="https://www.gibert.com/etranger-9782070360024.html">L'Étranger</a>
      `,
    } as never);

    const hits = await searchGibertHits("9782070360024");
    expect(hits[0]).toMatchObject({ barcode: "9782070360024" });
    expect(promoteGibertSearchEvidence).toHaveBeenCalledWith(
      expect.stringContaining("/catalogsearch/result/?q=9782070360024"),
      expect.arrayContaining([
        expect.objectContaining({ barcode: "9782070360024" }),
      ]),
    );
  });
});
