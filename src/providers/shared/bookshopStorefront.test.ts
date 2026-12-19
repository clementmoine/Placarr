import axios from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("axios", () => ({ default: { get: vi.fn() } }));
vi.mock("@/lib/http/flareSolverr", () => ({
  flareSolverrRequestGet: vi.fn().mockResolvedValue(null),
}));

const evidence = {
  read: vi.fn<(url: string) => Promise<BookshopSearchHit[] | null>>(),
  promote: vi.fn<(url: string, hits: unknown) => Promise<void>>(),
};
vi.mock("@/core/enrich/providerEvidenceStore", async () =>
  (await import("./searchEvidenceStoreMock")).searchEvidenceStoreMock({
    read: (url) => evidence.read(url),
    promote: (url, hits) => evidence.promote(url, hits),
  }),
);

import {
  captionedAttributeValue,
  createBookshopStorefront,
  type BookshopSearchHit,
} from "./bookshopStorefront";
import { defineSearchHitsEvidence } from "./searchEvidence";

const mockedGet = vi.mocked(axios.get);
const EAN = "9782070360024";
const BASE_URL = "https://librairie.example";

const base = {
  logScope: "Librairie",
  baseUrl: BASE_URL,
  search: { path: "/chercher", param: "mot" },
  productPath: /^\/livres\/.+-(\d{10,13})(?:_[A-Z0-9]+)*\.html$/,
  titleSuffix: "La Librairie",
  coverImageBase: "https://images.example/image/",
  evidence: defineSearchHitsEvidence<BookshopSearchHit>({
    providerId: "librairie",
    searchUrl: { path: "/chercher", param: "mot" },
    hits: { required: { title: "string", productUrl: "nonEmptyString" } },
  }),
} as const;

const shop = createBookshopStorefront(base);
const richShop = createBookshopStorefront({
  ...base,
  productPath: /^\/(?:livres|ebooks)\/.+-(\d{10,13})(?:_\d+)*\.html$/,
  titleSelector: "h1.product-title",
  extraFields: ({ attribute, isbn }) => ({
    isbn,
    format: attribute("Format"),
  }),
});

const attribute = (label: string, value: string) =>
  `<span class="caption title">${label}</span><span class="body">${value}</span>`;

const productPage = `<title>L'étranger | La Librairie</title>
  <img src="https://images.example/image/etranger.jpg">
  ${attribute("EAN", EAN)}${attribute("ISBN", "978-2-07-036002-4")}
  ${attribute("Éditeur", "Gallimard")}${attribute("Nombre de pages", "184 pages")}
  ${attribute("Date de parution", "01/02/1971")}${attribute("Format", "Poche")}
  <b>7,60 €</b>`;

describe("createBookshopStorefront", () => {
  beforeEach(() => {
    mockedGet.mockReset();
    evidence.read.mockReset().mockResolvedValue(null);
    evidence.promote.mockReset().mockResolvedValue(undefined);
  });

  it("construit l'URL de recherche déclarée", () => {
    expect(shop.searchUrl("  Astérix ")).toBe(
      `${BASE_URL}/chercher?mot=Ast%C3%A9rix`,
    );
  });

  it("ne lit que les rayons et suffixes d'édition déclarés", () => {
    const html = `
      <a href="/livres/un-${EAN}_LO_2.html">Un</a>
      <a href="/ebooks/deux-${EAN}_3.html"><img alt="Deux"></a>
      <a href="/livres/trois-${EAN}.html">Tout voir</a>`;
    expect(shop.parseSearchHits(html).map((hit) => hit.title)).toEqual(["Un"]);
    // Sans texte dans le lien, le titre vient de l'alt de la vignette.
    expect(richShop.parseSearchHits(html)).toEqual([
      {
        title: "Deux",
        productUrl: `${BASE_URL}/ebooks/deux-${EAN}_3.html`,
        barcode: EAN,
      },
    ]);
  });

  it("lit la fiche par ses attributs quand le JSON-LD manque", () => {
    expect(captionedAttributeValue(productPage, "Éditeur")).toBe("Gallimard");
    expect(shop.parseProductPage(productPage, "/livres/x.html")).toEqual({
      title: "L'étranger",
      productUrl: `${BASE_URL}/livres/x.html`,
      barcode: EAN,
      description: undefined,
      coverUrl: "https://images.example/image/etranger.jpg",
      authors: [],
      publisher: "Gallimard",
      pageCount: 184,
      releaseDate: "1971-02-01",
      priceCents: 760,
    });
  });

  it("ajoute les champs propres à la source et son titre de repli", () => {
    const product = richShop.parseProductPage(productPage, "/livres/x.html");
    expect(product).toMatchObject({
      isbn: "978-2-07-036002-4",
      format: "Poche",
    });
    const bare = '<h1 class="product-title">Nana</h1>';
    expect(richShop.parseProductPage(bare, "/x")?.title).toBe("Nana");
    expect(shop.parseProductPage(bare, "/x")).toBeNull();
  });

  it("réutilise la preuve de recherche, sinon cherche et la promeut", async () => {
    const hits = [{ title: "Un", productUrl: `${BASE_URL}/livres/un.html` }];
    evidence.read.mockResolvedValueOnce(hits);
    expect(await shop.searchHits("un")).toEqual(hits);
    expect(mockedGet).not.toHaveBeenCalled();

    mockedGet.mockResolvedValueOnce({
      status: 200,
      data: `<a href="/livres/un-${EAN}.html">Un</a>`,
    });
    const live = await shop.searchHits("un");
    expect(live).toHaveLength(1);
    expect(evidence.promote).toHaveBeenCalledWith(shop.searchUrl("un"), live);
    expect(await shop.searchHits("  ")).toEqual([]);
  });

  it("n'accepte par code-barres que la fiche qui le porte", async () => {
    const search = {
      status: 200,
      data: `<a href="/livres/un-${EAN}.html">Un</a>`,
    };
    mockedGet
      .mockResolvedValueOnce(search)
      .mockResolvedValueOnce({ status: 200, data: productPage });
    expect((await shop.fetchByBarcode(EAN))?.title).toBe("L'étranger");

    mockedGet.mockResolvedValueOnce(search).mockResolvedValueOnce({
      status: 200,
      data: productPage.replace(EAN, "9780000000002"),
    });
    expect(await shop.fetchByBarcode(EAN)).toBeNull();
    expect(await shop.fetchByBarcode("abc")).toBeNull();
  });
});
