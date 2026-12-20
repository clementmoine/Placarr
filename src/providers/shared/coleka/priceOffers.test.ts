import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import type {
  BarcodePriceRefreshContext,
  ProviderModule,
} from "@/types/providerModule";

import { withDeclaredColekaPriceOffers } from "./priceOffers";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

function ledgerFile(cards: object[]): string {
  const dir = mkdtempSync(path.join(tmpdir(), "coleka-offers-"));
  dirs.push(dir);
  const file = path.join(dir, "coleka-prices.json");
  writeFileSync(
    file,
    JSON.stringify({
      source: "coleka.com deals ajax (test)",
      sourceId: "coleka-deals",
      packId: "test/pack",
      fetchedAt: "2026-12-20T11:42:00.097Z",
      rubriques: [],
      offerCount: cards.length,
      uniqueItems: cards.length,
      withQuotation: cards.length,
      withPrintKey: cards.length,
      cards,
    }),
  );
  return file;
}

const row = {
  printKey: "naruto:uc-0001",
  printed: "1",
  colekaId: "886780",
  rubriqueId: "18770",
  refItem: "001",
  title: "Carte n°1",
  quotationEuro: 164,
  quotationCents: 16400,
  offerEuro: 61.59,
  offerCents: 6159,
  shippingEuro: 9.19,
  marketplace: "eBay",
  observedAt: "2026-12-17 00:52:36",
  affiliatePath: "/oo/886780/ebay/257876860589/fr",
};

function moduleWith(
  file: string,
  extra: Partial<ProviderModule> = {},
): ProviderModule {
  return {
    info: {
      id: "testpack",
      label: "Test",
      types: ["tcg"],
      capabilities: ["identify", "cover"],
      auth: { kind: "none" },
    },
    colekaPrices: {
      ledgerPack: "test/pack",
      ledgerPath: () => file,
      targets: () => [],
    },
    ...extra,
  } as unknown as ProviderModule;
}

function ctx(printKey: string): BarcodePriceRefreshContext {
  return {
    shelfType: "tcg",
    printKey,
    barcodes: [],
    cleanedBarcode: "",
    primaryTitle: "Naruto",
    primaryName: "Naruto",
    titles: [],
    acceptanceTitles: [],
    fallbackNames: [],
    leDenicheurQueries: [],
    isPal: false,
    isClassics: false,
  } as BarcodePriceRefreshContext;
}

describe("withDeclaredColekaPriceOffers", () => {
  it("laisse tel quel un module sans cotes Coleka", () => {
    const mdl = { info: { id: "x" } } as unknown as ProviderModule;
    expect(withDeclaredColekaPriceOffers(mdl)).toBe(mdl);
  });

  it("donne la cote de la carte, marquée estimation, avec date et lien", async () => {
    const mdl = withDeclaredColekaPriceOffers(moduleWith(ledgerFile([row])));
    expect(mdl.info.capabilities).toContain("price");
    expect(mdl.info.evidenceOnlyPriceRefresh).toBe(true);
    const offers = await mdl.refreshBarcodePriceOffers!(ctx("naruto:uc-0001"));
    expect(offers).toEqual([
      expect.objectContaining({
        source: "Coleka",
        condition: "estimated",
        priceCents: 16400,
        currency: "EUR",
        productName: "Naruto",
        sourceUrl: "https://www.coleka.com/oo/886780/ebay/257876860589/fr",
        observedAt: new Date("2026-12-17T00:52:36Z"),
        metadataScoped: true,
      }),
    ]);
  });

  it("ne donne rien sans cote, sans lien, ou pour une autre carte", async () => {
    const mdl = withDeclaredColekaPriceOffers(
      moduleWith(
        ledgerFile([
          { ...row, printKey: "naruto:uc-0002", quotationCents: null },
          { ...row, printKey: "naruto:uc-0003", affiliatePath: null },
        ]),
      ),
    );
    for (const key of ["naruto:uc-0002", "naruto:uc-0003", "naruto:uc-0001"]) {
      expect(await mdl.refreshBarcodePriceOffers!(ctx(key))).toEqual([]);
    }
  });

  it("garde les prix que le module donnait déjà, et sa règle de relecture", async () => {
    const own = {
      source: "Maison",
      condition: "estimated",
      priceCents: 30,
    };
    const mdl = withDeclaredColekaPriceOffers(
      moduleWith(ledgerFile([row]), {
        refreshBarcodePriceOffers: async () => [own],
      }),
    );
    expect(mdl.info.evidenceOnlyPriceRefresh).toBeUndefined();
    const offers = await mdl.refreshBarcodePriceOffers!(ctx("naruto:uc-0001"));
    expect(offers.map((o) => o.source)).toEqual(["Maison", "Coleka"]);
  });
});
