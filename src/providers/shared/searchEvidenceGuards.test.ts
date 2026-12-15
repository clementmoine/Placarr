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

  it("exige le domaine déclaré, même pour une URL non analysable", () => {
    const hosted = searchUrlMatcher({
      host: "x.fr",
      path: "/search",
      param: "q",
    });
    expect(hosted("https://www.x.fr/search?q=a")).toBe(true);
    expect(hosted("https://autre.example/search?q=a")).toBe(false);
    expect(hosted("https://www.x.fr/fiche?q=a")).toBe(false);
    expect(hosted("x.fr?q=a")).toBe(true);
    expect(hosted("/search?q=a")).toBe(false);
  });

  it("accepte un texte de repli propre à la source", () => {
    const strict = searchUrlMatcher({
      path: "/search",
      param: "q",
      fallbackText: "/search?",
    });
    expect(strict("https://x.fr/search/?q=a")).toBe(true);
    expect(strict("/search?q=a")).toBe(true);
    expect(strict("/search/?q=a")).toBe(false);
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

  it("distingue nombre fini et liste de chaînes", () => {
    const isTyped = searchHitsGuard({
      required: { id: "finiteNumber" },
      optional: { authors: "stringArray" },
    });
    expect(isTyped([{ id: 1, authors: ["a"] }, { id: 0 }])).toBe(true);
    expect(isTyped([{ id: Number.NaN }])).toBe(false);
    expect(isTyped([{ id: "1" }])).toBe(false);
    expect(isTyped([{ id: 1, authors: ["a", 1] }])).toBe(false);
    expect(isTyped([{ id: 1, authors: "a" }])).toBe(false);
  });
});
