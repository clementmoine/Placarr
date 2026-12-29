import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it, vi } from "vitest";

import { writeJsonFile } from "@/lib/fs/jsonFile";

import { fetchTcgdexCardByPrintKey } from "../fetch";
import {
  harvestTcgdexMcdoPrices,
  mcdoSetLanguage,
  tcgdexMcdoPriceTargets,
} from "./tcgdexMcdoPrices";

vi.mock("../fetch", async (original) => ({
  ...(await original<typeof import("../fetch")>()),
  fetchTcgdexCardByPrintKey: vi.fn(),
}));

describe("tcgdexMcdoPriceTargets", () => {
  it("covers PokéCardex McDo years including 2011bw / 2012bw", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "mcdo-prices-"));
    const ledger = path.join(dir, "pokecardex-mcdo.json");
    writeJsonFile(ledger, {
      source: "test",
      campaigns: [
        ["MC1", "2011bw", 12],
        ["MC2", "2012bw", 12],
        ["M23", "2023sv", 15],
        ["M24", "2024sv", 15],
      ].map(([seriesCode, setId, cardCount]) => ({
        seriesCode,
        setId,
        cardCount,
      })),
    });
    const targets = tcgdexMcdoPriceTargets(ledger);
    rmSync(dir, { recursive: true, force: true });
    const ids = targets.map((t) => t.setId);
    expect(ids).toEqual(
      expect.arrayContaining(["2011bw", "2012bw", "2023sv", "2024sv"]),
    );
    expect(targets.find((t) => t.setId === "2011bw")?.cardCount).toBe(12);
    expect(targets.find((t) => t.setId === "2012bw")?.cardCount).toBe(12);
  });
});

describe("liste PokéCardex absente", () => {
  it("garde les sets de pokemontcg.io au lieu d'échouer", () => {
    const targets = tcgdexMcdoPriceTargets("/nulle/part/pokecardex-mcdo.json");
    expect(targets.map((t) => t.setId)).toContain("2022swsh");
  });
});

describe("mcdoSetLanguage", () => {
  const sets = {
    fr: new Set(["2017sm", "2018sm-fr"]),
    en: new Set(["2017sm", "2018sm"]),
  };
  it("demande en anglais un set qui n'existe pas en français", () => {
    expect(mcdoSetLanguage("2017sm", "fr", sets)).toBe("fr");
    expect(mcdoSetLanguage("2018sm-fr", "fr", sets)).toBe("fr");
    expect(mcdoSetLanguage("2018sm", "fr", sets)).toBe("en");
  });
  it("garde la langue demandée quand le catalogue est vide", () => {
    expect(mcdoSetLanguage("2018sm", "fr", {})).toBe("fr");
  });
});

describe("harvestTcgdexMcdoPrices", () => {
  it("garde les cotes connues quand la source ne répond plus", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "mcdo-harvest-"));
    const opts = {
      ledgerPath: path.join(dir, "absent.json"),
      outPath: path.join(dir, "prices.json"),
    };
    const answer = vi.mocked(fetchTcgdexCardByPrintKey);
    answer.mockResolvedValue({
      name: "Pikachu",
      cardmarketProductId: 42,
      cmPriceCents: 150,
      cmFoilPriceCents: null,
    } as Awaited<ReturnType<typeof fetchTcgdexCardByPrintKey>>);
    const first = await harvestTcgdexMcdoPrices(opts);
    expect(first.ledger.withQuotation).toBeGreaterThan(0);

    answer.mockResolvedValue(null);
    const second = await harvestTcgdexMcdoPrices(opts);
    rmSync(dir, { recursive: true, force: true });
    expect(second.ledger.withQuotation).toBe(first.ledger.withQuotation);
    expect(second.ledger.withPrintKey).toBe(first.ledger.withPrintKey);
  });
});
