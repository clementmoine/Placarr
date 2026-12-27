import { describe, expect, it, vi } from "vitest";

import type { ProviderModule } from "@/types/providerModule";

import type { ColekaPriceLedger, ColekaPriceRow } from "./dealsHarvest";
import { syncDeclaredColekaPrices } from "./priceSync";

function ledger(packId: string): ColekaPriceLedger {
  return {
    source: "coleka",
    sourceId: "coleka-deals",
    packId,
    fetchedAt: "2026-12-19T00:00:00.000Z",
    rubriques: [],
    offerCount: 12,
    uniqueItems: 10,
    withQuotation: 7,
    withPrintKey: 9,
    cards: [],
  };
}

function moduleWith(
  id: string,
  colekaPrices?: ProviderModule["colekaPrices"],
): ProviderModule {
  return { info: { id }, colekaPrices } as unknown as ProviderModule;
}

function row(over: Partial<ColekaPriceRow>): ColekaPriceRow {
  return {
    printKey: null,
    printed: null,
    colekaId: "1",
    rubriqueId: "1",
    refItem: null,
    title: null,
    quotationEuro: null,
    quotationCents: null,
    offerEuro: null,
    offerCents: null,
    shippingEuro: null,
    marketplace: null,
    observedAt: "2026-12-01 00:00:00",
    affiliatePath: null,
    ...over,
  };
}

const target = { rubriqueId: "1", label: "r", resolvePrintKey: () => null };

describe("syncDeclaredColekaPrices", () => {
  it("récolte une fois chaque registre déclaré par les modules du pack", async () => {
    const shared = {
      ledgerPack: "leclerc",
      ledgerPath: () => "/data/leclerc/coleka-prices.json",
      targets: () => [target],
    };
    const harvest = vi.fn(async (packId: string) => ledger(packId));
    const write = vi.fn((file: string) => file);
    const lines = await syncDeclaredColekaPrices(
      "leclerc/disney25",
      {},
      {
        modules: () => [
          moduleWith("a", shared),
          moduleWith("b", { ...shared }),
          moduleWith("c"),
        ],
        harvest,
        write,
        read: () => null,
      },
    );
    expect(harvest).toHaveBeenCalledTimes(1);
    expect(harvest.mock.calls[0]![0]).toBe("leclerc");
    expect(write).toHaveBeenCalledWith(
      "/data/leclerc/coleka-prices.json",
      expect.objectContaining({ packId: "leclerc" }),
    );
    expect(lines).toEqual([
      "── Coleka deals (leclerc) : 9 tirages reliés sur 10 objets, 7 cotes",
    ]);
  });

  it("ne récolte rien en Sync partielle ni sans déclaration", async () => {
    const harvest = vi.fn();
    const declared = moduleWith("a", {
      ledgerPack: "bleach/scb",
      ledgerPath: () => "/x",
      targets: () => [target],
    });
    expect(
      await syncDeclaredColekaPrices(
        "bleach/scb",
        { only: ["seed"] },
        { modules: () => [declared], harvest, write: vi.fn() },
      ),
    ).toEqual([]);
    expect(
      await syncDeclaredColekaPrices(
        "lorcana",
        {},
        { modules: () => [moduleWith("l")], harvest, write: vi.fn() },
      ),
    ).toEqual([]);
    expect(harvest).not.toHaveBeenCalled();
  });

  it("journalise un échec sans le propager", async () => {
    const lines = await syncDeclaredColekaPrices(
      "naruto/carddass",
      {},
      {
        modules: () => [
          moduleWith("n", {
            ledgerPack: "naruto/carddass",
            ledgerPath: () => "/x",
            targets: () => [target],
          }),
        ],
        harvest: async () => {
          throw new Error("HTTP 503");
        },
        write: vi.fn(),
      },
    );
    expect(lines).toEqual(["── Coleka deals (naruto/carddass) : HTTP 503"]);
  });

  /** Une Sync dont le registre précédent porte `before`, la récolte `now`. */
  async function syncOver(before: ColekaPriceRow[], now: ColekaPriceRow[]) {
    const write = vi.fn((file: string, _ledger: ColekaPriceLedger) => file);
    const lines = await syncDeclaredColekaPrices(
      "dragonball/lamincards",
      {},
      {
        modules: () => [
          moduleWith("l", {
            ledgerPack: "dragonball/lamincards",
            ledgerPath: () => "/x",
            targets: () => [target],
          }),
        ],
        harvest: async (packId) => ({ ...ledger(packId), cards: now }),
        read: () => ({ ...ledger("dragonball/lamincards"), cards: before }),
        write,
      },
    );
    return { cards: write.mock.calls[0]![1].cards, lines };
  }

  // 2026-12-25 : trois séries Lamincards sans offre ce jour-là ont perdu tous
  // leurs prix, le registre étant réécrit en entier à chaque Sync.
  it("garde le dernier prix connu, à sa date, d'un objet sans offre", async () => {
    const known = row({
      colekaId: "10",
      printKey: "dbslamincards:argento-0010",
      quotationCents: 300,
    });
    const fresh = row({
      colekaId: "20",
      printKey: "dbslamincards:fror-0001",
      quotationCents: 500,
      observedAt: "2026-12-25 00:00:00",
    });
    const { cards, lines } = await syncOver([known], [fresh]);
    expect(cards).toEqual([known, fresh]);
    expect(lines[0]).toContain("1 prix connu(s) gardé(s)");
  });

  it("remplace le prix connu par celui du jour", async () => {
    const key = "dbslamincards:argento-0010";
    const before = row({ printKey: key, quotationCents: 300 });
    const now = row({
      printKey: key,
      quotationCents: 400,
      observedAt: "2026-12-25 00:00:00",
    });
    const { cards, lines } = await syncOver([before], [now]);
    expect(cards).toEqual([now]);
    expect(lines[0]).not.toContain("gardé");
  });

  it("ne garde pas l'ancien rattachement d'un objet relié autrement", async () => {
    const before = row({ printKey: "a:1", quotationCents: 300 });
    const now = row({ printKey: "a:2", quotationCents: 300 });
    const { cards } = await syncOver([before], [now]);
    expect(cards).toEqual([now]);
  });

  it("garde la cote quand l'offre du jour n'en porte plus", async () => {
    const before = row({ printKey: "a:1", quotationCents: 300 });
    const now = row({
      printKey: "a:1",
      offerCents: 9000,
      observedAt: "2026-12-25 00:00:00",
    });
    const { cards } = await syncOver([before], [now]);
    expect(cards).toEqual([before]);
  });
});
