import { describe, expect, it } from "vitest";

import { searchHitsGuard, searchUrlMatcher } from "./searchEvidence";

describe("searchUrlMatcher", () => {
  const magento = searchUrlMatcher({
    path: "/catalogsearch/result",
    param: "q",
  });
  const suffix = searchUrlMatcher({
    path: "/search",
    param: "search",
    pathIsSuffix: true,
  });

  it("accepte une recherche Magento avec q", () => {
    expect(magento("https://x.fr/catalogsearch/result/?q=naruto")).toBe(true);
    expect(magento("https://x.fr/catalogsearch/result/?q=%20")).toBe(false);
    expect(magento("https://x.fr/produit/naruto")).toBe(false);
  });

  it("exige le chemin en suffixe quand demandé", () => {
    expect(suffix("https://x.fr/search?search=one")).toBe(true);
    expect(suffix("https://x.fr/fr/search?search=one")).toBe(true);
    expect(suffix("https://x.fr/search/advanced?search=one")).toBe(false);
    expect(suffix("https://x.fr/search?q=one")).toBe(false);
  });

  it("accepte n'importe lequel de plusieurs paramètres", () => {
    const multi = searchUrlMatcher({
      path: "/jeux/resultats",
      param: ["ean", "titre_jeu"],
    });
    expect(multi("https://x.fr/jeux/resultats?titre_jeu=catan")).toBe(true);
    expect(multi("https://x.fr/jeux/resultats?ean=123")).toBe(true);
    expect(multi("https://x.fr/jeux/resultats?page=2")).toBe(false);
    expect(multi("/jeux/resultats?ean=1")).toBe(true);
  });

  it("retombe sur un test textuel pour une URL non analysable", () => {
    expect(magento("/catalogsearch/result?q=a")).toBe(true);
    expect(suffix("/search?search=a")).toBe(true);
    expect(suffix("/searching")).toBe(false);
  });
});

describe("searchHitsGuard", () => {
  const isHits = searchHitsGuard({
    required: { title: "string", productUrl: "nonEmptyString" },
    optional: { barcode: "string", priceCents: "number" },
  });
  const isNullableHits = searchHitsGuard({
    required: { name: "nonEmptyString" },
    optional: { coverUrl: "string" },
    nullableOptional: true,
  });

  it("valide les champs requis et optionnels", () => {
    expect(isHits([{ title: "", productUrl: "/p", priceCents: 120 }])).toBe(
      true,
    );
    expect(isHits([{ title: "a", productUrl: " " }])).toBe(false);
    expect(isHits([{ title: "a", productUrl: "/p", barcode: 1 }])).toBe(false);
    expect(isHits([{ title: "a", productUrl: "/p", barcode: null }])).toBe(
      false,
    );
    expect(isHits({ title: "a" })).toBe(false);
    expect(isHits([null])).toBe(false);
    expect(isHits([])).toBe(true);
  });

  it("accepte null sur les optionnels quand la source l'écrit", () => {
    expect(isNullableHits([{ name: "a", coverUrl: null }])).toBe(true);
    expect(isNullableHits([{ name: " " }])).toBe(false);
  });
});
