import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { parseDvdfrBarcodeSearch, parseDvdfrProductPage } from "./parse";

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
