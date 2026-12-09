import axios from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("axios", () => ({ default: { get: vi.fn() } }));

const readShopifySearchEvidence = vi.fn();
const promoteShopifySearchEvidence = vi.fn();

vi.mock("./durableEvidence", () => ({
  readShopifySearchEvidence: (...args: unknown[]) =>
    readShopifySearchEvidence(...args),
  promoteShopifySearchEvidence: (...args: unknown[]) =>
    promoteShopifySearchEvidence(...args),
}));

vi.mock("@/lib/http/flareSolverr", () => ({
  flareSolverrRequestGet: vi.fn().mockResolvedValue(null),
}));

import {
  extractProductHandles,
  fetchShopifySearchHandles,
  resetShopifyChromeHandlesForTests,
  searchShopifyHits,
  stripHtml,
} from "./fetch";
import { resetHostLimiterForTests } from "@/lib/http/hostLimiter";
import { LATELIERDESJEUX_CONFIG } from "./configs";

const mockedGet = vi.mocked(axios.get);

const CHROME_HTML = `
  <header><a href="/products/carte-cadeaux">Carte cadeau</a></header>
  <main>Aucun résultat</main>`;

const SEARCH_HTML = `
  <header><a href="/products/carte-cadeaux">Carte cadeau</a></header>
  <main>
    <a href="/products/mille-sabords-3421272109517"><img/></a>
    <a href="/products/mille-sabords-3421272109517">Mille Sabords</a>
  </main>`;

describe("extractProductHandles", () => {
  it("renvoie tous les handles dédupliqués dans l'ordre (résultat ≠ premier lien)", () => {
    expect(extractProductHandles(SEARCH_HTML)).toEqual([
      "carte-cadeaux",
      "mille-sabords-3421272109517",
    ]);
  });

  it("renvoie une liste vide sans lien produit", () => {
    expect(extractProductHandles("<div>aucun produit</div>")).toEqual([]);
  });
});

describe("stripHtml", () => {
  it("retire les balises et décode les entités courantes", () => {
    expect(stripHtml("<p>Jeu&nbsp;de <b>dés</b> &amp; pirates</p>")).toBe(
      "Jeu de dés & pirates",
    );
    expect(stripHtml(null)).toBeUndefined();
    expect(stripHtml("   ")).toBeUndefined();
  });
});

describe("fetchShopifySearchHandles", () => {
  beforeEach(() => {
    resetHostLimiterForTests();
    resetShopifyChromeHandlesForTests();
    mockedGet.mockReset();
    readShopifySearchEvidence.mockReset();
    promoteShopifySearchEvidence.mockReset();
    readShopifySearchEvidence.mockResolvedValue(null);
    promoteShopifySearchEvidence.mockResolvedValue(undefined);
  });

  it("réutilise ProviderEvidence SearchYield sans HTTP", async () => {
    readShopifySearchEvidence.mockResolvedValueOnce({
      handles: ["mille-sabords-3421272109517", "carte-cadeaux"],
    });

    await expect(
      fetchShopifySearchHandles(LATELIERDESJEUX_CONFIG, "", "3421272109517"),
    ).resolves.toEqual(["mille-sabords-3421272109517", "carte-cadeaux"]);
    expect(mockedGet).not.toHaveBeenCalled();
    expect(promoteShopifySearchEvidence).not.toHaveBeenCalled();
  });

  it("cherche un nom par la recherche prédictive JSON, sans page HTML", async () => {
    mockedGet.mockImplementation(async (url: string) => {
      if (String(url).includes("/search/suggest.json")) {
        return {
          status: 200,
          data: {
            resources: {
              results: {
                products: [
                  {
                    handle: "mille-sabords-3421272109517",
                    title: "Mille Sabords",
                  },
                ],
              },
            },
          },
        } as never;
      }
      throw new Error(`requête inattendue ${url}`);
    });

    const handles = await fetchShopifySearchHandles(
      LATELIERDESJEUX_CONFIG,
      "Mille Sabords",
    );
    expect(handles).toEqual(["mille-sabords-3421272109517"]);
    expect(mockedGet).toHaveBeenCalledTimes(1);
    expect(promoteShopifySearchEvidence).toHaveBeenCalledWith(
      "latelierdesjeux",
      expect.stringContaining("/search?q=Mille"),
      { handles: ["mille-sabords-3421272109517"] },
      { answeredEmpty: true },
    );
  });

  it("par code-barres, retire de la page HTML les liens du gabarit du site", async () => {
    mockedGet.mockImplementation(async (url: string, config?: unknown) => {
      const target = String(url);
      if (target.includes("/search/suggest.json")) {
        return {
          status: 200,
          data: { resources: { results: { products: [] } } },
        } as never;
      }
      const q = (config as { params?: Record<string, string> } | undefined)
        ?.params?.q;
      const query = new URL(target).searchParams.get("q") ?? q ?? "";
      return {
        status: 200,
        data: query ? SEARCH_HTML : CHROME_HTML,
      } as never;
    });

    const handles = await fetchShopifySearchHandles(
      { ...LATELIERDESJEUX_CONFIG, searchPageFindsBarcodes: true },
      "",
      "3421272109517",
    );
    expect(handles).toEqual(["mille-sabords-3421272109517"]);
  });

  it("par code-barres, sans page qui les trouve, s'en tient à la prédictive", async () => {
    mockedGet.mockResolvedValue({
      status: 200,
      data: { resources: { results: { products: [] } } },
    } as never);

    const handles = await fetchShopifySearchHandles(
      LATELIERDESJEUX_CONFIG,
      "",
      "3421272109517",
    );
    expect(handles).toEqual([]);
    expect(mockedGet).toHaveBeenCalledTimes(1);
  });
});

describe("searchShopifyHits", () => {
  beforeEach(() => {
    resetHostLimiterForTests();
    resetShopifyChromeHandlesForTests();
    mockedGet.mockReset();
    readShopifySearchEvidence.mockReset();
    readShopifySearchEvidence.mockResolvedValue({
      handles: ["zombicide-saison-1", "escape-box-zombie"],
    });
  });

  it("ne charge que les fiches dont le handle mérite d'être ouvert", async () => {
    mockedGet.mockResolvedValue({
      status: 200,
      data: {
        product: {
          title: "Escape Box Zombie",
          handle: "escape-box-zombie",
          variants: [],
          images: [],
        },
      },
    } as never);

    const products = await searchShopifyHits(
      LATELIERDESJEUX_CONFIG,
      "Escape Box Zombie",
      null,
      5,
      (handle) => handle.includes("escape"),
    );

    expect(mockedGet).toHaveBeenCalledTimes(1);
    expect(String(mockedGet.mock.calls[0]?.[0])).toContain(
      "/products/escape-box-zombie.json",
    );
    expect(products.map((product) => product.title)).toEqual([
      "Escape Box Zombie",
    ]);
  });
});

describe("searchShopifyHits — limite du site", () => {
  beforeEach(() => {
    resetHostLimiterForTests();
    resetShopifyChromeHandlesForTests();
    mockedGet.mockReset();
    readShopifySearchEvidence.mockReset();
    readShopifySearchEvidence.mockResolvedValue({ handles: ["a", "b", "c"] });
  });

  it("s'arrête dès que la boutique répond 429", async () => {
    mockedGet.mockResolvedValue({ status: 429, data: "" } as never);

    const products = await searchShopifyHits(
      LATELIERDESJEUX_CONFIG,
      "Jeu",
      null,
      5,
    );

    expect(products).toEqual([]);
    expect(mockedGet).toHaveBeenCalledTimes(1);
  });
});
