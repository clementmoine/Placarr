import { describe, expect, it } from "vitest";

import { METADATA_OBSERVATION_SCHEMA_VERSION } from "@/core/enrich/observations";
import type { BarcodePriceRefreshContext } from "@/types/providerModule";

import {
  bookshopRefreshBarcode,
  retailerEvidence,
  pageLinkFact,
  retailerOffers,
  retailerNewPriceFacts,
  withRetailerObservations,
} from "./productPage";

const PRODUCT_URL = "https://www.example-libraire.fr/livre/9782070360024.html";

describe("withRetailerObservations", () => {
  it("ajoute les observations d'une fiche produit de détaillant", () => {
    const result = withRetailerObservations(
      { title: "L'Étranger", imageUrl: "https://cdn.example/x.jpg" },
      {
        providerId: "libraire",
        providerLabel: "Libraire",
        sourceUrl: PRODUCT_URL,
        evidenceSignals: retailerEvidence(true),
      },
    );
    expect(result.title).toBe("L'Étranger");
    expect(result.observationSchemaVersion).toBe(
      METADATA_OBSERVATION_SCHEMA_VERSION,
    );
    const title = result.observations?.find((o) => o.kind === "title");
    expect(title).toMatchObject({
      role: "catalog_title",
      language: "fr",
      provenance: {
        providerId: "libraire",
        sourceDocumentRole: "catalog_product",
        evidenceSignals: ["structured_data", "barcode_match"],
      },
    });
    expect(result.observations?.find((o) => o.kind === "image")).toMatchObject({
      role: "cover_front",
    });
  });
});

describe("retailerEvidence", () => {
  it("ne revendique l'EAN que s'il est sur la fiche", () => {
    expect(retailerEvidence(true)).toEqual([
      "structured_data",
      "barcode_match",
    ]);
    expect(retailerEvidence(false)).toEqual(["structured_data"]);
    expect(retailerEvidence(false, "title_match")).toEqual([
      "structured_data",
      "title_match",
    ]);
  });
});

describe("faits de détaillant", () => {
  it("lien vers la fiche et prix neuf", () => {
    expect(
      pageLinkFact("libraire", "Libraire", PRODUCT_URL, {
        confidence: 0.7,
        priority: 34,
      }),
    ).toEqual({
      kind: "external-link",
      label: "Libraire",
      value: "Voir la fiche",
      url: PRODUCT_URL,
      source: "libraire",
      confidence: 0.7,
      priority: 34,
    });
    expect(
      retailerNewPriceFacts("libraire", 1250, {
        confidence: 0.68,
        priority: 52,
      }),
    ).toEqual([
      {
        kind: "price",
        label: "Neuf",
        value: "12,50 €",
        source: "libraire",
        confidence: 0.68,
        priority: 52,
      },
    ]);
    expect(
      retailerNewPriceFacts("libraire", null, {
        confidence: 0.68,
        priority: 52,
      }),
    ).toEqual([]);
  });
});

describe("retailerOffers", () => {
  it("rend une offre neuve avec la fiche en provenance", () => {
    const product = { title: "L'Étranger", priceCents: 850 };
    const [offer] = retailerOffers("Libraire", product, {
      sourceUrl: PRODUCT_URL,
      merchantName: "Libraire",
    });
    expect(offer).toMatchObject({
      source: "Libraire",
      condition: "new",
      priceCents: 850,
      productName: "L'Étranger",
      merchantName: "Libraire",
      sourceUrl: PRODUCT_URL,
    });
  });

  it("garde l'état d'occasion déclaré et ne rend rien sans prix", () => {
    const used = retailerOffers(
      "Libraire",
      { title: "X", priceCents: 300 },
      { sourceUrl: PRODUCT_URL, condition: "used" },
    );
    expect(used[0]?.condition).toBe("used");
    expect(
      retailerOffers(
        "Libraire",
        { title: "X", priceCents: null },
        { sourceUrl: PRODUCT_URL },
      ),
    ).toEqual([]);
    expect(
      retailerOffers(
        "Libraire",
        { title: "X", priceCents: 300 },
        { sourceUrl: PRODUCT_URL },
      )[0],
    ).not.toHaveProperty("merchantName");
  });
});

describe("bookshopRefreshBarcode", () => {
  const ctx = (over: Partial<BarcodePriceRefreshContext>) =>
    ({
      shelfType: "books",
      cleanedBarcode: "978-2-07-036002-4",
      ...over,
    }) as BarcodePriceRefreshContext;

  it("rend l'EAN normalisé d'un livre, sinon null", () => {
    expect(bookshopRefreshBarcode(ctx({}))).toBe("9782070360024");
    expect(bookshopRefreshBarcode(ctx({ shelfType: "games" }))).toBeNull();
    expect(bookshopRefreshBarcode(ctx({ cleanedBarcode: "" }))).toBeNull();
  });
});
