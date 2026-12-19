import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("axios", () => ({ default: { get: vi.fn() } }));

const readEspritJeuSearchEvidence = vi.fn();
const promoteEspritJeuSearchEvidence = vi.fn();

vi.mock("@/core/enrich/providerEvidenceStore", async () =>
  (
    await import("@/providers/shared/searchEvidenceStoreMock")
  ).searchEvidenceStoreMock({
    read: (url) => readEspritJeuSearchEvidence(url),
    promote: (url, hits) => promoteEspritJeuSearchEvidence(url, hits),
  }),
);

import axios from "axios";

import {
  parseEspritJeuProductHtml,
  parseEspritJeuProductImages,
  parseEspritJeuSearchHits,
  searchEspritJeuHits,
} from "./fetch";

const mockedGet = vi.mocked(axios.get);

const PRODUCT_URL =
  "https://www.espritjeu.com/jeu-de-societe/black-stories-mort-de-rire.html";

const PRODUCT_HTML = `
<html><head>
<meta property="og:title" content="Black Stories - Mort de Rire - Jeux de soci&eacute;t&eacute; - Acheter sur Espritjeu.com" />
<meta property="og:description" content="50 &eacute;nigmes lugubres &agrave; r&eacute;soudre !" />
<meta property="og:image" content="https://www.espritjeu.com/upload/image/black-stories---mort-de-rire-p-image-99838-moyenne.jpg" />
<meta itemprop="gtin13" content="0626570614616" />
</head><body>
<span itemprop="name" style="display:none;">Black Stories - Mort de Rire</span>
<div class="bp_prix"><div class="d-inline-block">12,50 &euro;</div></div>
<a href="https://www.espritjeu.com/upload/image/black-stories---mort-de-rire-p-image-99838-grande.jpg"></a>
<a href="https://www.espritjeu.com/upload/image/black-stories---mort-de-rire-p-image-99839-grande.jpg"></a>
</body></html>`;

const SEARCH_HTML = `
<div class="bp_footer">
<h3 class="bp_designation">
<a href="https://www.espritjeu.com/jeu-de-societe/black-stories-mort-de-rire.html">
Black Stories - Mort de Rire
</a>
</h3>
</div>`;

beforeEach(() => {
  mockedGet.mockReset();
  readEspritJeuSearchEvidence.mockReset();
  promoteEspritJeuSearchEvidence.mockReset();
  readEspritJeuSearchEvidence.mockResolvedValue(null);
  promoteEspritJeuSearchEvidence.mockResolvedValue(undefined);
});

describe("parseEspritJeuSearchHits", () => {
  it("extracts product URLs and listing titles", () => {
    expect(parseEspritJeuSearchHits(SEARCH_HTML)).toEqual([
      {
        url: PRODUCT_URL,
        title: "Black Stories - Mort de Rire",
      },
    ]);
  });
});

describe("parseEspritJeuProductHtml", () => {
  it("extracts title, barcode, price and gallery images", () => {
    const product = parseEspritJeuProductHtml(PRODUCT_HTML, PRODUCT_URL);
    expect(product.title).toBe("Black Stories - Mort de Rire");
    expect(product.barcode).toBe("0626570614616");
    expect(product.priceCents).toBe(1250);
    expect(product.images).toEqual([
      "https://www.espritjeu.com/upload/image/black-stories---mort-de-rire-p-image-99838-grande.jpg",
      "https://www.espritjeu.com/upload/image/black-stories---mort-de-rire-p-image-99839-grande.jpg",
    ]);
    expect(product.imageUrl).toBe(
      "https://www.espritjeu.com/upload/image/black-stories---mort-de-rire-p-image-99838-grande.jpg",
    );
  });
});

describe("Esprit Jeu, mise en page actuelle (2026-12-18)", () => {
  it("trouve les tuiles de recherche hors /jeu-de-societe/", () => {
    // Recherche « catan » réduite : les fiches sont rangées par catégorie.
    const html = `<div class="product_box column"><div class="bp_footer">
<h3 class="bp_designation">
<a href="https://www.espritjeu.com/jeux-de-strategie/catan-duel.html">
Catan Duel
</a>
</h3></div></div>`;
    expect(parseEspritJeuSearchHits(html)).toEqual([
      {
        url: "https://www.espritjeu.com/jeux-de-strategie/catan-duel.html",
        title: "Catan Duel",
      },
    ]);
  });

  it("lit le Product JSON-LD, pas le prix d'une suggestion", () => {
    // Fiche Catan réduite : une tuile suggérée (15,80 €) précède le prix,
    // le JSON-LD porte le nom, le GTIN, l'offre et la galerie.
    const html = `<html><head>
<meta property="og:title" content="Catan (Les Colons de Catane) - Jeu de soci&eacute;t&eacute; - Acheter sur Espritjeu.com" />
<meta property="product:price:amount" content="38.5" />
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Organization","name":"405 - Stock ESPRIT JEU"},{"@type":"Product","name":"Catan","gtin13":"3558380126133","image":["https://www.espritjeu.com/upload/image/catan-p-image-106398-grande.jpg","https://www.espritjeu.com/upload/image/catan-p-image-106399-grande.jpg"],"description":"Catan est un jeu de plateau.","offers":{"@type":"Offer","price":"38.50","priceCurrency":"EUR"}}]}</script>
</head><body>
<div class="product_box"><div class="bp_prix"><div class="d-inline-block">15,80 &euro;</div></div>
<a href="https://www.espritjeu.com/upload/image/-image-86525-grande.jpg"></a></div>
</body></html>`;
    expect(parseEspritJeuProductHtml(html, PRODUCT_URL)).toMatchObject({
      title: "Catan",
      barcode: "3558380126133",
      priceCents: 3850,
      description: "Catan est un jeu de plateau.",
      imageUrl:
        "https://www.espritjeu.com/upload/image/catan-p-image-106398-grande.jpg",
      images: [
        "https://www.espritjeu.com/upload/image/catan-p-image-106398-grande.jpg",
        "https://www.espritjeu.com/upload/image/catan-p-image-106399-grande.jpg",
      ],
    });
  });

  it("ne prend pas le prix ni les images d'une tuile suggérée", () => {
    const html = `<div class="product_box"><div class="bp_prix">15,80 &euro;</div>
<a href="https://www.espritjeu.com/upload/image/autre-jeu-p-image-1-grande.jpg"></a></div>`;
    expect(parseEspritJeuProductHtml(html, PRODUCT_URL)).toMatchObject({
      priceCents: undefined,
      images: undefined,
    });
  });
});

describe("parseEspritJeuProductImages", () => {
  it("ignores promotional banner assets", () => {
    const html = `
      <a href="https://www.espritjeu.com/upload/image/offre-happy-weeks-ete-2026-image-113657-grande.png"></a>
      <a href="https://www.espritjeu.com/upload/image/black-stories---mort-de-rire-p-image-99838-grande.jpg"></a>`;
    expect(parseEspritJeuProductImages(html)).toEqual([
      "https://www.espritjeu.com/upload/image/black-stories---mort-de-rire-p-image-99838-grande.jpg",
    ]);
  });
});

describe("searchEspritJeuHits", () => {
  it("réutilise ProviderEvidence SearchYield sans HTTP", async () => {
    readEspritJeuSearchEvidence.mockResolvedValueOnce([
      { url: PRODUCT_URL, title: "Black Stories - Mort de Rire" },
    ]);

    await expect(searchEspritJeuHits("Black Stories")).resolves.toEqual([
      { url: PRODUCT_URL, title: "Black Stories - Mort de Rire" },
    ]);
    expect(mockedGet).not.toHaveBeenCalled();
    expect(promoteEspritJeuSearchEvidence).not.toHaveBeenCalled();
  });

  it("promotes SearchYield after a live search GET", async () => {
    mockedGet.mockResolvedValueOnce({
      status: 200,
      data: SEARCH_HTML,
    } as never);

    await expect(searchEspritJeuHits("Black Stories")).resolves.toEqual([
      { url: PRODUCT_URL, title: "Black Stories - Mort de Rire" },
    ]);
    expect(promoteEspritJeuSearchEvidence).toHaveBeenCalledWith(
      "https://www.espritjeu.com/dhtml/resultat_recherche.php?keywords=Black%20Stories",
      [{ url: PRODUCT_URL, title: "Black Stories - Mort de Rire" }],
    );
  });
});
