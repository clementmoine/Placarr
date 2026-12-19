import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  parseDvdfrBarcodeSearch,
  parseDvdfrProductPage,
  parseDvdfrTitleSearch,
} from "./parse";

const barcode = "3760133691557";
const fixture = (name: string) =>
  readFileSync(join(__dirname, "fixtures", name), "utf8");

describe("DVDfr parsers", () => {
  it("extracts a barcode-matched product and its image from search results", () => {
    expect(
      parseDvdfrBarcodeSearch(fixture("barcode-search.html"), barcode),
    ).toEqual({
      title: "Shin Godzilla (2016)",
      barcode,
      productUrl:
        "https://www.dvdfr.com/dvd/3760133691557-shin-godzilla-hideaki-anno-shinji-higuchi/",
      imageUrl:
        "https://images.epagine.fr/c7d4/c7d44d48ebae3c8a47f9a77e18e40d33_1_v.jpg",
      mediaFormat: "4K Ultra HD",
    });
  });

  it("rejects search results whose product path does not confirm the requested barcode", () => {
    const html = fixture("barcode-search.html").replaceAll(
      "/dvd/3760133691557-",
      "/dvd/3770015571884-",
    );

    expect(parseDvdfrBarcodeSearch(html, barcode)).toBeNull();
  });

  it("accepts the site's product href and image id as barcode evidence", () => {
    const html = fixture("barcode-search.html").replace(
      "<span>3760133691557</span>",
      "",
    );

    expect(parseDvdfrBarcodeSearch(html, barcode)?.barcode).toBe(barcode);
  });

  it("lit une « autre édition » avec son propre format et le titre du film", () => {
    // 3344428023133 n'est qu'une ligne du carrousel des autres éditions : sa
    // ligne porte un prix, pas un titre, et `.item_format` décrit l'édition
    // principale (Blu-ray), pas celle-ci (DVD).
    const html = fixture("title-search-anastasia.html");
    expect(html).toContain('otherEdition-line" href="/dvd/3344428023133-');
    expect(parseDvdfrBarcodeSearch(html, "3344428023133")).toMatchObject({
      title: "Anastasia (1997)",
      barcode: "3344428023133",
      productUrl:
        "https://www.dvdfr.com/dvd/3344428023133-anastasia-don-bluth-gary-goldman-i/",
      mediaFormat: "DVD",
    });
    expect(parseDvdfrBarcodeSearch(html, "3344428044558")).toMatchObject({
      title: "Anastasia (1997)",
      mediaFormat: "Blu-ray",
    });
  });

  it("maps structured product details only when gtin13 confirms the barcode", () => {
    expect(parseDvdfrProductPage(fixture("product.html"), barcode)).toEqual({
      title: "Shin Godzilla",
      barcode,
      productUrl:
        "https://www.dvdfr.com/dvd/3760133691557-shin-godzilla-hideaki-anno-shinji-higuchi/",
      imageUrl:
        "https://images.epagine.fr/c7d4/c7d44d48ebae3c8a47f9a77e18e40d33_1.jpg",
      description: "Résumé produit.",
      releaseDate: "2027-04-07",
      directors: ["Hideaki Anno", "Shinji Higuchi"],
      publisher: "Moon Squad Studio",
      originalTitle: "Shin Gojira",
      ageRating: "Tous publics",
    });

    expect(
      parseDvdfrProductPage(
        fixture("product.html").replace(barcode, "3770015571884"),
        barcode,
      ),
    ).toBeNull();
  });
});

describe("DVDfr edition label", () => {
  it("lit le libellé d'édition de la fiche (boîtier SteelBook®)", () => {
    expect(
      parseDvdfrProductPage(fixture("product-steelbook.html"), "5060314998795"),
    ).toMatchObject({
      title: "Arcane : League of Legends - Saison 2",
      editionLabel: "4K Ultra HD + Blu-ray bonus - Édition boîtier SteelBook®",
    });
  });

  it("n'invente pas de libellé quand la fiche n'en a pas", () => {
    expect(
      parseDvdfrProductPage(fixture("product.html"), barcode),
    ).not.toHaveProperty("editionLabel");
  });
});

describe("DVDfr title search", () => {
  const laHaut = fixture("title-search-la-haut.html");
  const anastasia = fixture("title-search-anastasia.html");
  const product = (ean: string) =>
    expect.objectContaining({
      barcode: ean,
      productUrl: expect.stringContaining(`/dvd/${ean}-`),
    });

  it("garde le film au titre exact et l'édition du support demandé", () => {
    expect(
      parseDvdfrTitleSearch(laHaut, "Là-haut", { format: "Blu-ray" }),
    ).toEqual({
      title: "Là-haut",
      barcode: "8717418609825",
      productUrl:
        "https://www.dvdfr.com/dvd/8717418609825-la-haut-pete-docter-bob-peterson/",
      imageUrl:
        "https://images.epagine.fr/d687/d68724c7b43c42f35f61f51000dd6eec_1_v.jpg",
      mediaFormat: "Blu-ray",
    });
  });

  it("descend dans les autres éditions pour trouver le bon support", () => {
    expect(parseDvdfrTitleSearch(laHaut, "Là-haut", { format: "DVD" })).toEqual(
      {
        title: "Là-haut",
        barcode: "8717418217532",
        productUrl:
          "https://www.dvdfr.com/dvd/8717418217532-la-haut-pete-docter-bob-peterson/",
        imageUrl:
          "https://images.epagine.fr/ce4e/ce4edddc54b82bda403bcd79d05b94ca_1_v.jpg",
        mediaFormat: "DVD",
      },
    );
  });

  it("compare les titres sans accents ni ponctuation", () => {
    expect(parseDvdfrTitleSearch(laHaut, "la haut")).toEqual(
      product("8717418609825"),
    );
  });

  it("départage deux films homonymes par l'année connue", () => {
    expect(
      parseDvdfrTitleSearch(anastasia, "Anastasia", { format: "DVD" }),
    ).toEqual(product("3344428023133"));
    expect(
      parseDvdfrTitleSearch(anastasia, "Anastasia", {
        format: "DVD",
        year: 1956,
      }),
    ).toEqual(product("3344428016968"));
  });

  it("ne rend rien sans titre exact ni édition du support demandé", () => {
    expect(parseDvdfrTitleSearch(laHaut, "Ratatouille")).toBeNull();
    expect(parseDvdfrTitleSearch(laHaut, "Au revoir")).toBeNull();
    expect(
      parseDvdfrTitleSearch(laHaut, "Là-haut", { format: "VHS" }),
    ).toBeNull();
  });
});
