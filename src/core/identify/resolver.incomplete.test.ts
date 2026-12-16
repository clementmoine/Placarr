import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Un scan dont la recherche de film par titre a échoué est rendu, mais pas
 * gardé : sinon une panne passagère deviendrait un résultat définitif.
 */
const h = vi.hoisted(() => ({
  cache: null as unknown,
  upsert: vi.fn(async () => ({})),
  movieByTitle: vi.fn(),
  persistPrices: vi.fn(async () => ({
    priceNew: 900,
    priceUsed: null,
    priceUsedCIB: null,
  })),
}));

vi.mock("@/lib/db/prisma", () => {
  const table = (methods: Record<string, unknown> = {}) =>
    new Proxy(methods, {
      get: (target, method: string) =>
        target[method] ??
        (async () => (method.toLowerCase().includes("many") ? [] : null)),
    });
  const barcodeCache = table({
    findUnique: async () => h.cache,
    upsert: h.upsert,
  });
  return {
    prisma: new Proxy(
      {},
      {
        get: (_target, name) =>
          name === "barcodeCache" ? barcodeCache : table(),
      },
    ),
  };
});

vi.mock("@/core/catalog/barcode", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/core/catalog/barcode")>()),
  createBarcodeLookupTaskBuilders: () =>
    new Proxy(
      {},
      {
        get: () => () => ({
          dvdfr: Promise.resolve({ title: "Aladdin" }),
          ebay: Promise.resolve([{ name: "Aladdin" }]),
        }),
      },
    ),
  createGameBarcodeEnrichmentDeps: () => ({
    fetchMovieByTitle: h.movieByTitle,
    movieByTitleSlot: "tmdb",
  }),
}));

// Confrontation du titre à la base du type, sans réseau : la panne était
// passagère, la base de films confirme le titre juste après.
vi.mock("@/core/enrich/database", () => ({
  confrontWithDatabase: async (name: string, type: string) =>
    type === "movies" ? name : null,
}));

vi.mock("@/core/catalog/barcodePrices", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/core/catalog/barcodePrices")>()),
  collectScanPriceOffers: () => [{ source: "x", priceCents: 900 }],
}));

vi.mock("@/core/commerce/pricing/resolver", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/core/commerce/pricing/resolver")
  >()),
  persistBarcodePrices: h.persistPrices,
}));

import { resolveBarcode } from "./resolver";

const BARCODE = "3760133691557";

function cachedRow(shelfType: string) {
  return {
    id: 1,
    barcode: BARCODE,
    provider: "x-canonical-v0",
    shelfType,
    rawNames: [{ id: 1, value: "Aladdin", coverUrl: null, barcodeCacheId: 1 }],
  };
}

beforeEach(() => {
  h.cache = null;
  h.upsert.mockClear();
  h.persistPrices.mockClear();
  h.movieByTitle.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("scan dont la recherche de film par titre échoue", () => {
  it.each(["movies", null])(
    "rendu mais pas mis en cache (%s)",
    async (type) => {
      h.movieByTitle.mockRejectedValue(new Error("source injoignable"));
      const result = await resolveBarcode(BARCODE, type);
      expect(result.displayName).toBe("Aladdin");
      expect(result.shelfType).toBe("movies");
      expect(result.priceNew).toBe(900);
      expect(h.upsert).not.toHaveBeenCalled();
    },
  );

  it("n'écrase pas une fiche déjà en cache, ni son type par les prix", async () => {
    h.movieByTitle.mockRejectedValue(new Error("source injoignable"));
    h.cache = cachedRow("games");
    const result = await resolveBarcode(BARCODE, null, { refresh: true });
    expect(result.shelfType).toBe("movies");
    expect(h.upsert).not.toHaveBeenCalled();
    expect(h.persistPrices).not.toHaveBeenCalled();
  });

  it.each([
    ["film trouvé", { title: "Aladdin" }],
    ["aucun film (réponse honnête)", null],
  ])("sans échec, le cache est écrit : %s", async (_cas, hit) => {
    h.movieByTitle.mockResolvedValue(hit);
    h.cache = cachedRow("games");
    await resolveBarcode(BARCODE, null, { refresh: true });
    expect(h.upsert).toHaveBeenCalledTimes(1);
    expect(h.persistPrices).toHaveBeenCalledTimes(1);
  });
});
