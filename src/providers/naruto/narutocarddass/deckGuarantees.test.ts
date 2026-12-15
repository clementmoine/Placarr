import { afterEach, describe, expect, it, vi } from "vitest";

const loadSealedProductEntries = vi.hoisted(() => vi.fn());
vi.mock("@/lib/collect/sealedProductsLoad", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/lib/collect/sealedProductsLoad")
  >()),
  loadSealedProductEntries,
}));

import {
  narutoSeriesDeckGuaranteePrintKeys,
  resetNarutoDeckGuaranteesForTests,
} from "./search";

const deck = (setCode: string, kind: string, keys: string[]) => ({
  slug: `${kind}-${setCode}`,
  setCode,
  kind,
  guaranteedPrints: keys.map((printKey) => ({ printKey })),
});

describe("narutoSeriesDeckGuaranteePrintKeys", () => {
  afterEach(() => {
    resetNarutoDeckGuaranteesForTests();
    loadSealedProductEntries.mockReset();
    vi.useRealTimers();
  });

  it("rend les tirages garantis par les decks du set, pas ceux des boosters", () => {
    loadSealedProductEntries.mockReturnValue([
      deck("s2", "deck", ["naruto:s2-ni0001", "naruto:s1-ni0019"]),
      deck("s2", "deck_bundle", ["naruto:s2-te0003", "naruto:s2-ni0001"]),
      deck("s2", "booster", ["naruto:s2-ni0099"]),
      deck("s3", "deck", ["naruto:s3-ni0200"]),
    ]);

    expect(narutoSeriesDeckGuaranteePrintKeys("s2")).toEqual([
      "naruto:s2-ni0001",
      "naruto:s1-ni0019",
      "naruto:s2-te0003",
    ]);
    expect(narutoSeriesDeckGuaranteePrintKeys("s3")).toEqual([
      "naruto:s3-ni0200",
    ]);
    expect(narutoSeriesDeckGuaranteePrintKeys("s9")).toEqual([]);
    expect(narutoSeriesDeckGuaranteePrintKeys(" ")).toEqual([]);
  });

  it("ne recharge pas l'index des scellés pour chaque set d'une même check-list", () => {
    vi.useFakeTimers();
    loadSealedProductEntries.mockReturnValue([deck("s2", "deck", ["k"])]);

    for (const set of ["s1", "s2", "s3", "s4", "s5"]) {
      narutoSeriesDeckGuaranteePrintKeys(set);
    }
    expect(loadSealedProductEntries).toHaveBeenCalledTimes(1);

    // Un index réécrit par une Sync est relu peu après.
    vi.advanceTimersByTime(5_001);
    narutoSeriesDeckGuaranteePrintKeys("s2");
    expect(loadSealedProductEntries).toHaveBeenCalledTimes(2);
  });

  it("rend une copie : l'appelant ne peut pas altérer la liste gardée", () => {
    loadSealedProductEntries.mockReturnValue([deck("s2", "deck", ["k"])]);
    narutoSeriesDeckGuaranteePrintKeys("s2").push("intrus");
    expect(narutoSeriesDeckGuaranteePrintKeys("s2")).toEqual(["k"]);
  });
});
