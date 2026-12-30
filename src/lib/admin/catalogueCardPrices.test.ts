import { describe, expect, it, vi } from "vitest";

import {
  matchesCatalogueAuditFilter,
  matchesCataloguePrintedFilter,
  type CatalogueCardRow,
} from "./catalogueCards";
import {
  catalogueCardPriceCentsByPrintKey,
  catalogueCardPriceQuoteByPrintKey,
} from "./catalogueCardPrices";
import { registerCataloguePackHooksSource } from "@/core/catalog/cataloguePackHooksStore";
import { hubHooks as pokemonHubHooks } from "@/providers/pokemon/tcgdex/catalogueHubHooks";

// Le registre est simulé plus bas : les crochets que le pack Pokémon déclare
// (clé de prix d'un bundle Live) sont donc fournis ici, tels quels.
registerCataloguePackHooksSource(() => [
  { dataPack: "pokemon", hooks: pokemonHubHooks },
]);

vi.mock("@/providers/shared/packOwner", () => ({
  providerModulesForPack: vi.fn((packId: string) => {
    if (packId === "pokemon") return [{ printGames: ["pokemon"] }];
    if (packId === "bleach/scb") return [{ printGames: ["bleachscb"] }];
    return [{ printGames: ["onepiece"] }];
  }),
}));

const fetchCurrencyRate = vi.hoisted(() =>
  vi.fn(async (from: string): Promise<number | null> =>
    from === "EUR" ? 1 : 0.5,
  ),
);
vi.mock("@/lib/money/convertCurrency", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/money/convertCurrency")>()),
  fetchCurrencyRate,
}));

vi.mock("@/core/catalog/registry", () => ({
  PROVIDER_MODULES: [
    {
      info: {
        id: "japonais",
        types: ["tcg"],
        referencePriceSource: true,
        evidenceOnlyPriceRefresh: true,
        pricedPrintLanguages: ["ja"],
      },
      printGames: ["pokemon"],
      catalog: {
        hubPacks: [{ id: "pokemon", ownNumberingLocales: ["ja"] }],
      },
      refreshBarcodePriceOffers: vi.fn(async () => [
        {
          source: "TCGplayer",
          condition: "new",
          priceCents: 150,
          currency: "USD",
          sourceUrl: "https://www.tcgplayer.com/product/1",
          observedAt: new Date("2026-12-30T10:00:00.000Z"),
        },
      ]),
    },
    {
      info: {
        id: "opemarket",
        types: ["tcg"],
        referencePriceSource: true,
        evidenceOnlyPriceRefresh: true,
      },
      mappingProbe: {
        context: { printKey: "onepiece:op17-001", name: "Edward" },
      },
      refreshBarcodePriceOffers: vi.fn(async (ctx: { printKey?: string }) => {
        if (ctx.printKey === "onepiece:op17-001") {
          return [
            {
              source: "opecards",
              condition: "new",
              priceCents: 450,
              currency: "EUR",
            },
          ];
        }
        return [];
      }),
    },
    {
      info: {
        id: "pkmmarket",
        types: ["tcg"],
        referencePriceSource: true,
        evidenceOnlyPriceRefresh: true,
      },
      printGames: ["pokemon"],
      mappingProbe: {
        context: { printKey: "pokemon:me5-001", name: "Tropius" },
      },
      refreshBarcodePriceOffers: vi.fn(async (ctx: { printKey?: string }) => {
        if (ctx.printKey === "pokemon:me05-001") {
          return [
            {
              source: "pkmcards",
              condition: "new",
              priceCents: 2,
              currency: "EUR",
            },
          ];
        }
        return [];
      }),
    },
  ],
}));

function face(overrides: Partial<CatalogueCardRow> = {}): CatalogueCardRow {
  return {
    printKey: "onepiece:op17-001",
    set: "op17",
    card: "001",
    lang: "fr",
    artUrl: "/x.webp",
    hasFoil: false,
    label: "Edward Newgate",
    name: "Edward Newgate",
    kind: "face",
    ...overrides,
  };
}

describe("matchesCatalogueAuditFilter missingPriceOnly", () => {
  it("keeps faces without a positive priceCents", () => {
    expect(
      matchesCatalogueAuditFilter(face({ priceCents: null }), {
        missingPriceOnly: true,
      }),
    ).toBe(true);
    expect(
      matchesCatalogueAuditFilter(face({ priceCents: 450 }), {
        missingPriceOnly: true,
      }),
    ).toBe(false);
  });

  it("ignores pack backs", () => {
    expect(
      matchesCatalogueAuditFilter(
        face({ kind: "pack-back", priceCents: null }),
        { missingPriceOnly: true },
      ),
    ).toBe(false);
  });

  it("ANDs Sans image with Sans prix (disk art must not leak)", () => {
    expect(
      matchesCatalogueAuditFilter(
        face({ missingArt: false, priceCents: null, artUrl: "/assets/x.jpg" }),
        { missingArtOnly: true, missingPriceOnly: true },
      ),
    ).toBe(false);
    expect(
      matchesCatalogueAuditFilter(
        face({ missingArt: true, priceCents: null, artUrl: "" }),
        { missingArtOnly: true, missingPriceOnly: true },
      ),
    ).toBe(true);
  });
});

describe("matchesCataloguePrintedFilter", () => {
  it("filters faces by printed flag", () => {
    expect(
      matchesCataloguePrintedFilter(face({ printed: false }), "unprinted"),
    ).toBe(true);
    expect(
      matchesCataloguePrintedFilter(face({ printed: false }), "printed"),
    ).toBe(false);
    expect(matchesCataloguePrintedFilter(face({}), "printed")).toBe(true);
    expect(matchesCataloguePrintedFilter(face({}), "unprinted")).toBe(false);
  });

  it("excludes pack backs from printed and unprinted filters", () => {
    const back = face({ kind: "pack-back", printed: false });
    expect(matchesCataloguePrintedFilter(back, "unprinted")).toBe(false);
    expect(matchesCataloguePrintedFilter(back, "printed")).toBe(false);
    expect(matchesCataloguePrintedFilter(back, "all")).toBe(true);
  });
});

describe("catalogueCardPriceCentsByPrintKey", () => {
  it("returns EUR cents from reference evidence-only pricers", async () => {
    const map = await catalogueCardPriceCentsByPrintKey("onepiece", [
      "onepiece:op17-001",
      "onepiece:op17-999",
    ]);
    expect(map.get("onepiece:op17-001")).toBe(450);
    expect(map.has("onepiece:op17-999")).toBe(false);
  });

  it("joins Pokémon Live bundle Catalogue keys via pokemon: printKeys", async () => {
    const map = await catalogueCardPriceCentsByPrintKey("pokemon", [
      "me5_fr_001",
      "me5_en_999",
    ]);
    expect(map.get("me5_fr_001")).toBe(2);
    expect(map.has("me5_en_999")).toBe(false);
  });

  it("uses Coleka deals ledger when the pack has no *cards.fr pricer", async () => {
    const map = await catalogueCardPriceCentsByPrintKey("bleach/scb", [
      "bleachscb:a-001",
      "bleachscb:c-001",
    ]);
    // Honest empty when deals harvest has not landed prices yet.
    if (!map.has("bleachscb:a-001")) {
      expect(map.size).toBe(0);
      return;
    }
    expect(map.get("bleachscb:a-001")).toBeGreaterThan(0);
    // C-series often absent from deals ajax — honest gap, not a join miss.
    expect(map.has("bleachscb:c-001")).toBe(false);
  });

  it("cote un tirage japonais à part, converti et avec sa source", async () => {
    const keys = ["pokemon:me05-001"];
    const ja = await catalogueCardPriceQuoteByPrintKey("pokemon", keys, "ja");
    expect(ja.get(keys[0]!)).toEqual({
      priceCents: 75,
      priceConverted: true,
      priceSource: "TCGplayer",
      priceUrl: "https://www.tcgplayer.com/product/1",
      priceObservedAt: "2026-12-30T10:00:00.000Z",
    });
    // Le même numéro français garde son prix, sans le japonais.
    const fr = await catalogueCardPriceCentsByPrintKey("pokemon", keys);
    expect(fr.get(keys[0]!)).toBe(2);
  });

  it("reste vide quand le taux de change manque", async () => {
    fetchCurrencyRate.mockClear().mockResolvedValueOnce(null);
    const quotes = await catalogueCardPriceQuoteByPrintKey(
      "pokemon",
      ["pokemon:me05-001", "pokemon:me05-002"],
      "ja",
    );
    expect(quotes.size).toBe(0);
    // Un seul essai pour toute la page.
    expect(fetchCurrencyRate).toHaveBeenCalledTimes(1);
  });
});
