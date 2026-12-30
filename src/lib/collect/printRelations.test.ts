import { beforeEach, describe, expect, it, vi } from "vitest";

import type { RelationProof } from "@/types/cardRelations";

const findMany = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db/prisma", () => ({ prisma: { item: { findMany } } }));
vi.mock("@/core/catalog/cardRelations", () => ({
  readPrintRelations: vi.fn(),
  readCardsWithFacets: vi.fn(),
  readDeckCards: vi.fn(),
  relationsReadersForPrint: () => [],
  // `g:2-1` nomme une autre carte en japonais.
  relationPrintRef: (printKey: string, language: string | null) =>
    printKey === "g:2-1" && language ? `${printKey}@${language}` : printKey,
}));
vi.mock("@/core/catalog/printLanguagePricing", () => ({
  copyLanguageGroup: (_printKey: string, language?: string | null) =>
    language === "ja" ? "ja" : null,
}));
const lookup = vi.hoisted(() => vi.fn());
vi.mock("@/core/identify/printSearch", () => ({
  lookupPrintCandidate: lookup,
}));

import {
  readCardsWithFacets,
  readPrintRelations,
} from "@/core/catalog/cardRelations";

import { loadPrintRelations } from "./printRelations";

const proof: RelationProof = {
  provider: "src",
  basis: "source",
  observedAt: "2026-12-26T00:00:00.000Z",
  confidence: 0.9,
  url: "https://example.org/cards.json",
};
const row = (id: string, ...cards: string[][]) => ({
  id,
  kind: "character" as const,
  label: { en: id },
  linkLabel: null,
  cards: cards.map((prints) => ({ prints, proof })),
});
const item = (
  printKey: string,
  presence = "owned",
  language: string | null = null,
) => ({
  id: printKey,
  slug: printKey.replace(":", "-"),
  name: printKey,
  printKey,
  presence,
  language,
  shelf: { id: "s", slug: "cartes", name: "Cartes" },
});
const input = { printKey: "g:1-1", type: "tcg", userId: "u", limit: 2 };

beforeEach(() => {
  vi.clearAllMocks();
  findMany.mockResolvedValue([]);
  lookup.mockImplementation(async (printKey: string) => ({
    printKey,
    title: `T ${printKey}`,
    reference: "1",
  }));
});

describe("loadPrintRelations", () => {
  it("montre d'abord les cartes possédées, dans la version possédée", async () => {
    vi.mocked(readPrintRelations).mockReturnValue({
      rows: [row("elsa", ["g:1-2"], ["g:1-3"], ["g:1-4", "g:9-4"])],
      facets: [],
      decks: [],
    });
    findMany.mockResolvedValue([item("g:9-4"), item("g:1-2", "past")]);

    const [out] = (await loadPrintRelations(input)).rows;
    expect(out).toMatchObject({ total: 3, ownedTotal: 1 });
    expect(out!.prints.map((print) => [print.printKey, print.owned])).toEqual([
      ["g:9-4", { path: "/shelves/cartes/g-9-4" }],
      // Vendue : plus dans la collection.
      ["g:1-2", null],
    ]);
    // Au-delà du plafond, aucune relecture du catalogue.
    expect(lookup).toHaveBeenCalledTimes(2);
  });

  it("ne prend pas pour possédée la carte du même numéro dans l'autre langue", async () => {
    vi.mocked(readPrintRelations).mockReturnValue({
      rows: [row("elsa", ["g:2-1"], ["g:2-1@ja"])],
      facets: [],
      decks: [],
    });
    findMany.mockResolvedValue([item("g:2-1", "owned", "ja")]);

    const out = await loadPrintRelations({ ...input, language: "ja" });
    expect(
      out.rows[0]!.prints.map(({ printKey, language, owned }) => [
        printKey,
        language,
        Boolean(owned),
      ]),
    ).toEqual([
      ["g:2-1", "ja", true],
      ["g:2-1", null, false],
    ]);
    // Chaque carte est relue dans sa langue, pas dans celle de la fiche.
    expect(
      lookup.mock.calls.map(([key, , opts]) => [key, opts.language]),
    ).toEqual([
      ["g:2-1", "ja"],
      ["g:2-1", null],
    ]);
  });

  it("lit les liens de la carte dans sa langue", async () => {
    vi.mocked(readPrintRelations).mockReturnValue({
      rows: [],
      facets: [],
      decks: [],
    });
    await loadPrintRelations({ ...input, printKey: "g:2-1", language: "ja" });
    expect(readPrintRelations).toHaveBeenCalledWith("g:2-1@ja", []);
  });

  it("ne rend que la rangée demandée", async () => {
    vi.mocked(readPrintRelations).mockReturnValue({
      rows: [row("elsa", ["g:1-2"]), row("anna", ["g:1-3"])],
      facets: [],
      decks: [],
    });
    const { rows } = await loadPrintRelations({ ...input, rowId: "anna" });
    expect(rows.map((entry) => entry.id)).toEqual(["anna"]);
  });

  it("cherche par facettes sans lire les liens", async () => {
    vi.mocked(readCardsWithFacets).mockReturnValue(row("ink", ["g:1-2"]));
    const facets = [{ kind: "ink", key: "amber" }];
    const { rows } = await loadPrintRelations({ ...input, facets });
    expect(rows).toHaveLength(1);
    expect(readCardsWithFacets).toHaveBeenCalledWith("g:1-1", facets, []);
    expect(readPrintRelations).not.toHaveBeenCalled();
  });
});
