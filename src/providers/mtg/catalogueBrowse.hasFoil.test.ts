import { describe, expect, it, vi } from "vitest";

import type { LocalPrintSearchRow } from "@/providers/shared/cardCatalogue/localPrintsIndex";

// Une seule carte « brille » dans ce faux registre : celle qui a un masque.
vi.mock("./underprint/maskLedger", () => ({
  mtgFoilMaskUrl: (key: string) =>
    key === "mtg:fdn-216"
      ? "/assets/mtg/textures/underprint/fdn/216.webp"
      : null,
  mtgFoilMaskLedgerMtimeMs: () => 0,
}));

import { rowToCatalogueCard } from "./catalogueBrowse";

const row = (printKey: string, number: string): LocalPrintSearchRow =>
  ({
    printKey,
    setCode: "fdn",
    number,
    grouping: null,
    lang: "en",
    fullName: "Test",
    rarity: null,
    cardType: null,
    art: null,
    thumb: null,
  }) as unknown as LocalPrintSearchRow;

describe("rowToCatalogueCard — étiquette brillant Magic", () => {
  it("marque brillante la carte qui a un masque officiel", () => {
    expect(
      rowToCatalogueCard(row("mtg:fdn-216", "216"), { softFillCdn: false })
        .hasFoil,
    ).toBe(true);
  });

  it("laisse les autres à plat", () => {
    expect(
      rowToCatalogueCard(row("mtg:fdn-999", "999"), { softFillCdn: false })
        .hasFoil,
    ).toBe(false);
  });
});
