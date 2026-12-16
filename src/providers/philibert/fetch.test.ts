import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("axios", () => ({ default: { get: vi.fn(), head: vi.fn() } }));

const readPhilibertSearchEvidence = vi.fn();
const promotePhilibertSearchEvidence = vi.fn();

vi.mock("@/core/enrich/providerEvidenceStore", async () =>
  (
    await import("@/providers/shared/searchEvidenceStoreMock")
  ).searchEvidenceStoreMock({
    read: (url) => readPhilibertSearchEvidence(url),
    promote: (url, hits) => promotePhilibertSearchEvidence(url, hits),
  }),
);

import axios from "axios";

import {
  parsePhilibertFeatureRows,
  parsePhilibertGalleryImages,
  parsePhilibertProductId,
  parsePhilibertReviewSummary,
  parsePhilibertReviewsHtml,
  parsePhilibertTopFeatures,
  philibertImageId,
  searchPhilibertHits,
} from "./fetch";

const mockedGet = vi.mocked(axios.get);

beforeEach(() => {
  mockedGet.mockReset();
  readPhilibertSearchEvidence.mockReset();
  promotePhilibertSearchEvidence.mockReset();
  readPhilibertSearchEvidence.mockResolvedValue(null);
  promotePhilibertSearchEvidence.mockResolvedValue(undefined);
});

describe("parsePhilibertTopFeatures", () => {
  it("extrait joueurs, durée, âge et langue", () => {
    const html = `
      <span class="product-top-features__item-label h6">Français</span>
      <span class="product-top-features__item-label h6">à partir de 10 ans</span>
      <span class="product-top-features__item-label h6">1 à 2h</span>
      <span class="product-top-features__item-label h6">3 à 4 joueurs</span>
    `;

    expect(parsePhilibertTopFeatures(html)).toEqual({
      language: "Français",
      ageRating: "10+",
      playtime: "1 à 2h",
      players: "3 à 4",
    });
  });
});

describe("parsePhilibertFeatureRows", () => {
  it("extrait les paires nom/valeur de la fiche technique", () => {
    const html = `
      <li class="product-features__item">
        <span class="product-features__name">Création</span>
        <a class="product-features__value"><span>Klaus Teuber</span></a>
      </li>
      <li class="product-features__item">
        <span class="product-features__name">Editeur</span>
        <a class="product-features__value"><span>Kosmos</span></a>
      </li>
      <li class="product-features__item">
        <span class="product-features__name">Note globale</span>
        <span class="product-features__value">4.6</span>
      </li>
    `;

    expect(parsePhilibertFeatureRows(html)).toEqual({
      Création: ["Klaus Teuber"],
      Editeur: ["Kosmos"],
      "Note globale": ["4.6"],
    });
  });
});

describe("parsePhilibertReviewSummary", () => {
  it("extrait la note agrégée et le nombre d'avis", () => {
    const html = `
      <div class="product-reviews d-flex">
        <div class="note-value">4.6/5</div>
      </div>
      <a href="#product-reviews-profiles"><span>Voir les 56 avis</span></a>
    `;

    expect(parsePhilibertReviewSummary(html)).toEqual({
      rating: "4.6",
      reviewCount: 56,
    });
  });
});

describe("parsePhilibertReviewsHtml", () => {
  it("extrait auteur, note et extrait d'avis", () => {
    const html = `
      <div class="review-content__reviews-item shadow-light">
        <p class="review-content__reviews-item-header-content-name">L'avis de Guillaume Ghrenassia</p>
        <div class="note-value">5/5</div>
        <div class="review-content__reviews-item-content mt-3"><p>Un classique indémodable.</p></div>
      </div>
    `;

    expect(parsePhilibertReviewsHtml(html)).toEqual([
      {
        author: "Guillaume Ghrenassia",
        rating: "5",
        text: "Un classique indémodable.",
      },
    ]);
  });
});

describe("parsePhilibertProductId", () => {
  it("extrait l'id produit depuis l'url Philibert", () => {
    expect(
      parsePhilibertProductId(
        "https://www.philibertnet.com/fr/kosmos/10772-catane-3558380126133.html",
      ),
    ).toBe("10772");
  });
});

describe("philibertImageId", () => {
  it("extrait l'id image depuis une url CDN, quelle que soit la taille", () => {
    expect(
      philibertImageId(
        "https://cdn1.philibertnet.com/547785-large_default/x--3558380099505.jpg",
      ),
    ).toBe("547785");
    expect(
      philibertImageId(
        "https://cdn1.philibertnet.com/547785/x--3558380099505.jpg",
      ),
    ).toBe("547785");
    expect(philibertImageId(null)).toBeNull();
  });
});

describe("parsePhilibertGalleryImages", () => {
  it("récupère les images distinctes du produit (originaux) et ignore les produits liés", () => {
    const url =
      "https://www.philibertnet.com/fr/space-cowboys/111299-mon-jeu--3558380099505.html";
    const html = `
      <img src="https://cdn1.philibertnet.com/100-large_default/mon-jeu--3558380099505.jpg">
      <img src="https://cdn1.philibertnet.com/100-thickbox_default/mon-jeu--3558380099505.jpg">
      <img src="https://cdn1.philibertnet.com/100/mon-jeu--3558380099505.jpg">
      <img src="https://cdn1.philibertnet.com/200-large_default/mon-jeu--3558380099505.jpg">
      <img src="https://cdn1.philibertnet.com/999-home_default/autre-jeu--3558380099499.jpg">
    `;

    expect(parsePhilibertGalleryImages(html, url)).toEqual([
      "https://cdn1.philibertnet.com/100/mon-jeu--3558380099505.jpg",
      "https://cdn1.philibertnet.com/200/mon-jeu--3558380099505.jpg",
    ]);
  });

  it("renvoie une liste vide quand l'url de la fiche n'a pas de slug exploitable", () => {
    expect(parsePhilibertGalleryImages("<img src=''>", "")).toEqual([]);
  });
});

describe("searchPhilibertHits", () => {
  const PRODUCT_PATH = "/fr/kosmos/123-catan-3558380126133.html";
  const PRODUCT_URL = `https://www.philibertnet.com${PRODUCT_PATH}`;
  const SEARCH_HTML = `<a href="${PRODUCT_PATH}">Catan</a>`;

  it("réutilise ProviderEvidence SearchYield sans HTTP", async () => {
    readPhilibertSearchEvidence.mockResolvedValueOnce([
      {
        url: PRODUCT_URL,
        title: "Catan",
        barcode: "3558380126133",
      },
    ]);

    await expect(searchPhilibertHits("Catan")).resolves.toEqual([
      {
        url: PRODUCT_URL,
        title: "Catan",
        barcode: "3558380126133",
      },
    ]);
    expect(mockedGet).not.toHaveBeenCalled();
    expect(promotePhilibertSearchEvidence).not.toHaveBeenCalled();
  });

  it("promotes SearchYield after a live search GET", async () => {
    mockedGet.mockResolvedValueOnce({
      status: 200,
      data: SEARCH_HTML,
    } as never);

    await expect(searchPhilibertHits("Catan")).resolves.toEqual([
      expect.objectContaining({
        url: PRODUCT_URL,
        barcode: "3558380126133",
      }),
    ]);
    expect(promotePhilibertSearchEvidence).toHaveBeenCalledWith(
      "https://www.philibertnet.com/fr/recherche?search_query=Catan",
      [
        expect.objectContaining({
          url: PRODUCT_URL,
          barcode: "3558380126133",
        }),
      ],
    );
  });
});
