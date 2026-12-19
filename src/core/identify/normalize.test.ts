import { describe, expect, it } from "vitest";

import {
  normalizeProductBarcode,
  pickDiscoveredBarcode,
  barcodesEquivalent,
  barcodeMatchKey,
  barcodeSuggestsPalRegion,
  bookIdentifierToEan13,
} from "@/core/identify/normalize";
import { parsePriceChartingBarcode } from "@/core/identify/lookup/priceChartingParse";

describe("barcodeSuggestsPalRegion", () => {
  it("defaults to PAL when no barcode is provided", () => {
    expect(barcodeSuggestsPalRegion(null)).toBe(true);
    expect(barcodeSuggestsPalRegion("")).toBe(true);
  });

  it("treats UPC / leading-zero EAN as NTSC", () => {
    expect(barcodeSuggestsPalRegion("0045496365226")).toBe(false);
    expect(barcodeSuggestsPalRegion("045496365226")).toBe(false);
  });

  it("treats EU EAN-13 and 12-digit non-UPC codes as PAL", () => {
    expect(barcodeSuggestsPalRegion("5030917191690")).toBe(true);
    // Voodoo Vince PAL Xbox — Italy GS1 prefix, 12 digits (no check digit)
    expect(barcodeSuggestsPalRegion("805529493537")).toBe(true);
  });
});

describe("barcodesEquivalent", () => {
  it("treats EAN variants with leading zeros as the same product", () => {
    expect(barcodesEquivalent("0827912079678", "827912079678")).toBe(true);
    expect(barcodesEquivalent("0827912079678", "087169139338")).toBe(false);
  });

  it("normalizes via barcodeMatchKey for comparison", () => {
    expect(barcodeMatchKey("0827912079678")).toBe("827912079678");
    expect(barcodeMatchKey("000827912079678")).toBe("827912079678");
  });
});

describe("normalizeProductBarcode", () => {
  it("normalise les codes produits valides", () => {
    expect(normalizeProductBarcode("978-0-14-032872-1")).toBe("9780140328721");
    expect(normalizeProductBarcode("0045496365226")).toBe("0045496365226");
  });

  it("rejette les valeurs trop courtes ou trop longues", () => {
    expect(normalizeProductBarcode("123")).toBeNull();
    expect(normalizeProductBarcode("")).toBeNull();
  });
});

describe("pickDiscoveredBarcode", () => {
  it("prefere un EAN-13 quand plusieurs codes existent", () => {
    expect(pickDiscoveredBarcode(["45496365226", "9780140328721", null])).toBe(
      "9780140328721",
    );
  });
});

describe("parsePriceChartingBarcode", () => {
  it("extrait le premier code valide depuis la fiche produit", () => {
    const html = `
      <table><tr>
      <td class="title">EAN / GTIN:</td>
      <td class="details">045496363956,045496363949</td>
      </tr></table>
    `;

    expect(parsePriceChartingBarcode(html)).toBe("045496363956");
  });
});

describe("bookIdentifierToEan13", () => {
  it("garde un EAN-13 écrit avec des tirets", () => {
    expect(bookIdentifierToEan13("978-2-01-725370-9")).toBe("9782017253709");
  });

  it("convertit un ISBN-10, clé X comprise", () => {
    expect(bookIdentifierToEan13("2-86497-143-7")).toBe("9782864971436");
    expect(bookIdentifierToEan13("2-7242-6794-X")).toBe("9782724267945");
  });

  it("refuse un ISBN-10 dont la clé est fausse, ou un texte sans code", () => {
    expect(bookIdentifierToEan13("2-86497-143-8")).toBeNull();
    expect(bookIdentifierToEan13("")).toBeNull();
    expect(bookIdentifierToEan13("bdg-22956")).toBeNull();
  });
});
