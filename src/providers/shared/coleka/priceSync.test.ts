import { describe, expect, it, vi } from "vitest";

import type { ProviderModule } from "@/types/providerModule";

import type { ColekaPriceLedger } from "./dealsHarvest";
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
});
