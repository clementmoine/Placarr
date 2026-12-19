import { describe, expect, it } from "vitest";

import {
  catalogueColekaPriceQuoteByPrintKey,
  colekaPriceLedgerPathsForPack,
} from "./priceIndex";

describe("coleka priceIndex", () => {
  it("lit les registres déclarés par les modules (ADR-056)", () => {
    expect(colekaPriceLedgerPathsForPack("naruto/ninja-ranks")[0]).toMatch(
      /data[/\\]naruto[/\\]ninja-ranks[/\\]coleka-prices\.json$/,
    );
    expect(colekaPriceLedgerPathsForPack("naruto/ultra-challenge")[0]).toMatch(
      /data[/\\]naruto[/\\]ultra-challenge[/\\]coleka-prices\.json$/,
    );
    // Plusieurs modules du même pack ne dédoublent pas le registre.
    expect(colekaPriceLedgerPathsForPack("pokemon")).toHaveLength(1);
  });

  it("maps known TCG packs to synced data/ ledgers", () => {
    expect(colekaPriceLedgerPathsForPack("bleach/scb")[0]).toMatch(
      /data[/\\]bleach[/\\]scb[/\\]coleka-prices\.json$/,
    );
    expect(colekaPriceLedgerPathsForPack("naruto/carddass")[0]).toMatch(
      /data[/\\]naruto[/\\]carddass[/\\]coleka-prices\.json$/,
    );
    expect(colekaPriceLedgerPathsForPack("dragonball/lamincards")[0]).toMatch(
      /data[/\\]dragonball[/\\]lamincards[/\\]coleka-prices\.json$/,
    );
    expect(colekaPriceLedgerPathsForPack("pokemon")[0]).toMatch(
      /data[/\\]pokemon[/\\]coleka-mcdo-prices\.json$/,
    );
    expect(colekaPriceLedgerPathsForPack("leclerc/marvel24")[0]).toMatch(
      /data[/\\]leclerc[/\\]coleka-prices\.json$/,
    );
    expect(colekaPriceLedgerPathsForPack("lorcana")).toEqual([]);
  });

  const bleachQuotes = catalogueColekaPriceQuoteByPrintKey("bleach/scb");

  it.skipIf(bleachQuotes.size === 0)(
    "loads bleach deals quotes by printKey after harvest",
    () => {
      expect(bleachQuotes.size).toBeGreaterThan(10);
      const ichigo = bleachQuotes.get("bleachscb:a-001");
      expect(ichigo?.priceCents).toBeGreaterThan(0);
    },
  );

  it("loads Lamincards deals quotes by printKey after harvest", () => {
    const quotes = catalogueColekaPriceQuoteByPrintKey("dragonball/lamincards");
    expect(quotes.size).toBeGreaterThan(100);
    expect(
      quotes.get("dbslamincards:argento-0010")?.priceCents,
    ).toBeGreaterThan(0);
  });
});
