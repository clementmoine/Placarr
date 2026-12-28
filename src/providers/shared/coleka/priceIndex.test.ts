import { describe, expect, it } from "vitest";

import { existsSync } from "node:fs";

import { packTcgdexMcdoPricesPath } from "@/lib/packPaths";

import { colekaRowPreferredCents, readColekaPriceLedger } from "./dealsHarvest";
import {
  catalogPriceLedgerPathsForPack,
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
    // Coleka ne cote que ce qui est en vente : aucune carte n'est garantie. Ce
    // qui l'est : chaque prix du relevé sort sous son tirage.
    const file = colekaPriceLedgerPathsForPack("dragonball/lamincards")[0]!;
    const rows = readColekaPriceLedger(file)!.cards.filter(
      (row) => row.printKey && colekaRowPreferredCents(row) != null,
    );
    expect(rows.length).toBeGreaterThan(100);
    for (const row of rows) {
      expect(quotes.get(row.printKey!)?.priceCents, row.printKey!).toBe(
        colekaRowPreferredCents(row),
      );
    }
  });

  // 2026-12-21 : la cote Cardmarket des McDo (TCGdex) était récoltée à chaque
  // Sync et lue par personne — 30 cartes cotées sur 258 (audit Pokémon).
  it("lit aussi les registres de prix déclarés hors Coleka, après eux", () => {
    const paths = catalogPriceLedgerPathsForPack("pokemon");
    expect(paths[0]).toMatch(/coleka-mcdo-prices\.json$/);
    expect(paths).toContain(packTcgdexMcdoPricesPath());
    expect(catalogPriceLedgerPathsForPack("lorcana")).toEqual([]);
  });

  it.skipIf(!existsSync(packTcgdexMcdoPricesPath()))(
    "cote une carte McDo ancienne depuis le registre TCGdex",
    () => {
      const quotes = catalogueColekaPriceQuoteByPrintKey("pokemon");
      expect(quotes.get("pokemon:2011bw-1")?.priceCents).toBeGreaterThan(0);
      expect(quotes.size).toBeGreaterThan(200);
    },
  );
});
