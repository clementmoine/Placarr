import axios from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("axios", () => ({
  default: {
    get: vi.fn(),
  },
}));

const readFuretSearchEvidence = vi.fn();
const promoteFuretSearchEvidence = vi.fn();

vi.mock("@/core/enrich/providerEvidenceStore", async () =>
  (
    await import("@/providers/shared/searchEvidenceStoreMock")
  ).searchEvidenceStoreMock({
    read: (url) => readFuretSearchEvidence(url),
    promote: (url, hits) => promoteFuretSearchEvidence(url, hits),
  }),
);

vi.mock("@/lib/http/flareSolverr", () => ({
  flareSolverrRequestGet: vi.fn().mockResolvedValue(null),
}));

import {
  furetAttributeValue,
  furetSearchUrl,
  parseFuretProductPage,
  parseFuretSearchHits,
  searchFuretHits,
} from "./fetch";
import { mapFuretMetadata } from "./index";

const mockedGet = vi.mocked(axios.get);

const SAMPLE_EAN = "9782017253709";
const PRODUCT_URL = `https://www.furet.com/livre/${SAMPLE_EAN}-asterix-tome-41-asterix-en-lusitanie-fabcaro-didier-conrad/`;

/** Gabarit ePagine de furet.com (relevé le 19 décembre 2026). */
function productHtml() {
  return `
<!DOCTYPE html>
<html>
<head>
  <title>Astérix Tome 41 : Astérix en Lusitanie - Fabcaro, Didier Conrad - Hachette - Grand format - Furet du Nord</title>
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": ["Product", "Book"],
    "datePublished": "2025-10-23",
    "isbn": "${SAMPLE_EAN}",
    "numberOfPages": 48,
    "name": "Ast\\u00e9rix Tome 41 : Ast\\u00e9rix en Lusitanie",
    "image": "https://images.epagine.fr/709/${SAMPLE_EAN}_1_75.jpg",
    "author": { "@type": "Person", "name": "Fabcaro, Didier Conrad" },
    "publisher": { "@type": "Organization", "name": "Hachette" },
    "offers": { "@type": "Offer", "price": "10.99", "priceCurrency": "EUR" }
  }
  </script>
</head>
<body>
  <h1 class="titre mb-01">
    Astérix Tome 41 : Astérix en Lusitanie
  </h1>
  <h2 class="livre_auteur mb-01">
    <a href="/listeliv.php?base=paper&amp;auteurs=Fabcaro&amp;exact">Fabcaro</a><span> (Scénario)</span>,
    <a href="/listeliv.php?base=paper&amp;auteurs=Didier%20Conrad&amp;exact">Didier Conrad</a><span> (Dessins)</span>
  </h2>
  <ul class="autresInformations-list">
    <li class="col-xs-12 no-padding Éditeur"><p class="libelle">Éditeur</p>
      <p class="info"><a href="/listeliv.php?editeur=Hachette">Hachette</a></p></li>
    <li class="col-xs-12 no-padding Date de parution"><p class="libelle">Date de parution</p><p class="info">23/10/2025</p></li>
    <li class="col-xs-12 no-padding EAN"><p class="libelle">EAN</p><p class="info">${SAMPLE_EAN}</p></li>
    <li class="col-xs-12 no-padding Nombre de pages"><p class="libelle">Nombre de pages</p><p class="info">48 Pages</p></li>
  </ul>
</body>
</html>`;
}

function searchHtml() {
  return `
<!DOCTYPE html>
<html>
<body>
  <a href="/livres/ssh-13252">Tout voir</a>
  <ul id="liste_livres" class="resultsList col-xs-12">
    <li>
      <div class="zone_image">
        <a href="/livre/${SAMPLE_EAN}-asterix-tome-41-asterix-en-lusitanie-fabcaro-didier-conrad/">
          <img src="https://images.epagine.fr/709/${SAMPLE_EAN}_1_m.jpg" alt="Astérix Tome 41 : Astérix en Lusitanie">
        </a>
      </div>
      <h2 class="livre_titre">
        <a href="/livre/${SAMPLE_EAN}-asterix-tome-41-asterix-en-lusitanie-fabcaro-didier-conrad/"> Astérix Tome 41 : Astérix en Lusitanie </a>
      </h2>
      <span class="item_format"><a href="/livre/${SAMPLE_EAN}-asterix-tome-41-asterix-en-lusitanie-fabcaro-didier-conrad/"> Grand format </a></span>
      <!-- Autre édition, listée dans la carte par son format et son prix. -->
      <span class="item_format"><a href="/livre/9782017253716-asterix-tome-41-asterix-en-lusitanie-edition-luxe-fabcaro-didier-conrad/">Grand format - 23/10/2025 Hachette 42.00&nbsp;&euro;</a></span>
    </li>
    <li>
      <h2 class="livre_titre">
        <a href="/livre/9782012101371-asterix-tome-5-le-tour-de-gaule-d-asterix-rene-goscinny-albert-uderzo/">Astérix Tome 5 : le tour de Gaule d'Astérix</a>
      </h2>
    </li>
  </ul>
</body>
</html>`;
}

describe("furet", () => {
  beforeEach(() => {
    mockedGet.mockReset();
    readFuretSearchEvidence.mockReset();
    promoteFuretSearchEvidence.mockReset();
    readFuretSearchEvidence.mockResolvedValue(null);
    promoteFuretSearchEvidence.mockResolvedValue(undefined);
  });

  it("construit l'URL de recherche", () => {
    expect(furetSearchUrl("Astérix")).toContain("/rechercher/result?q=");
    expect(furetSearchUrl("Astérix")).toContain("Ast%C3%A9rix");
  });

  it("parse les résultats de recherche (liens /livre/<EAN>-<slug>/)", () => {
    expect(parseFuretSearchHits(searchHtml())).toEqual([
      {
        title: "Astérix Tome 41 : Astérix en Lusitanie",
        productUrl: PRODUCT_URL,
        barcode: SAMPLE_EAN,
      },
      {
        title: "Astérix Tome 5 : le tour de Gaule d'Astérix",
        productUrl:
          "https://www.furet.com/livre/9782012101371-asterix-tome-5-le-tour-de-gaule-d-asterix-rene-goscinny-albert-uderzo/",
        barcode: "9782012101371",
      },
    ]);
  });

  it("lit les attributs fiche (libellé / info)", () => {
    expect(furetAttributeValue(productHtml(), "EAN")).toBe(SAMPLE_EAN);
    expect(furetAttributeValue(productHtml(), "Éditeur")).toBe("Hachette");
    expect(furetAttributeValue(productHtml(), "Nombre de pages")).toBe(
      "48 Pages",
    );
  });

  it("parse la fiche produit", () => {
    const product = parseFuretProductPage(productHtml(), PRODUCT_URL);
    expect(product).toMatchObject({
      title: "Astérix Tome 41 : Astérix en Lusitanie",
      barcode: SAMPLE_EAN,
      publisher: "Hachette",
      pageCount: 48,
      releaseDate: "2025-10-23",
      priceCents: 1099,
    });
    // Le JSON-LD joint les auteurs (« Fabcaro, Didier Conrad ») ; la fiche
    // les liste un par un.
    expect(product?.authors).toEqual(["Fabcaro", "Didier Conrad"]);
  });

  it("mappe metadata / prix", () => {
    const metadata = mapFuretMetadata(
      parseFuretProductPage(productHtml(), PRODUCT_URL),
    );
    expect(metadata?.barcode).toBe(SAMPLE_EAN);
    expect(metadata?.facts?.find((f) => f.kind === "price")?.value).toBe(
      "10,99 €",
    );
  });

  it("réutilise ProviderEvidence SearchYield sans HTTP", async () => {
    const hits = [
      {
        title: "Astérix Tome 41 : Astérix en Lusitanie",
        productUrl: PRODUCT_URL,
        barcode: SAMPLE_EAN,
      },
    ];
    readFuretSearchEvidence.mockResolvedValueOnce(hits);

    await expect(searchFuretHits("Astérix")).resolves.toEqual(hits);
    expect(mockedGet).not.toHaveBeenCalled();
    expect(promoteFuretSearchEvidence).not.toHaveBeenCalled();
  });

  it("promotes SearchYield after a live search GET", async () => {
    mockedGet.mockResolvedValueOnce({
      status: 200,
      data: searchHtml(),
      responseUrl: furetSearchUrl("Astérix"),
    } as never);

    const hits = await searchFuretHits("Astérix");
    expect(hits.length).toBeGreaterThanOrEqual(1);
    expect(promoteFuretSearchEvidence).toHaveBeenCalledWith(
      expect.stringContaining("/rechercher/result?q="),
      expect.arrayContaining([
        expect.objectContaining({ barcode: SAMPLE_EAN }),
      ]),
    );
  });
});
