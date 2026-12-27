import { beforeEach, describe, expect, it, vi } from "vitest";

import type { RelationProof } from "@/types/cardRelations";

const findMany = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db/prisma", () => ({ prisma: { item: { findMany } } }));
vi.mock("@/core/catalog/cardRelations", () => ({
  readPrintRelations: vi.fn(),
  readCardsWithFacets: vi.fn(),
  readDeckCards: vi.fn(),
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
const item = (printKey: string, presence = "owned") => ({
  id: printKey,
  slug: printKey.replace(":", "-"),
  name: printKey,
  printKey,
  presence,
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
    expect(readCardsWithFacets).toHaveBeenCalledWith("g:1-1", facets);
    expect(readPrintRelations).not.toHaveBeenCalled();
  });
});
