import { beforeEach, describe, expect, it, vi } from "vitest";

import { listTcgdexRemoteSets } from "@/providers/pokemon/tcgdex/fetch";
import { listTcgdexLocalSets } from "@/providers/pokemon/tcgdex/indexStore";

import { listPokemonLivePrintSetsMerged } from "./printSearch";

vi.mock("@/providers/pokemon/tcgdex/fetch", async (original) => ({
  ...(await original<typeof import("@/providers/pokemon/tcgdex/fetch")>()),
  listTcgdexRemoteSets: vi.fn(),
}));
vi.mock("@/providers/pokemon/tcgdex/indexStore", async (original) => ({
  ...(await original<typeof import("@/providers/pokemon/tcgdex/indexStore")>()),
  listTcgdexLocalSets: vi.fn(),
}));
vi.mock("@/providers/pokemon/tcgdex/setLogos", () => ({
  loadTcgdexSetLogoIndex: () => ({
    sets: [{ id: "bw1", name: "Noir & Blanc" }],
  }),
  withTcgdexSetSymbols: (sets: unknown) => sets,
}));

const ids = async (language: string) =>
  (await listPokemonLivePrintSetsMerged(language)).map((set) => set.id);

describe("extensions proposées à l'ajout d'une carte", () => {
  beforeEach(() => {
    vi.mocked(listTcgdexRemoteSets).mockResolvedValue([
      { id: "s4a", label: "シャイニースターV" },
    ]);
  });

  // 2026-12-29 : la série était proposée deux fois, et l'entrée de TCGdex,
  // sans aucune carte, répondait « Aucun tirage ne correspond ».
  it("ne propose en japonais que les séries qui ont des cartes", async () => {
    vi.mocked(listTcgdexLocalSets).mockReturnValue([
      { id: "s4a-ja", label: "シャイニースターV" },
      { id: "sv10", label: "ロケット団の栄光" },
    ]);
    expect((await ids("ja")).sort()).toEqual(["s4a-ja", "sv10"]);
  });

  it("garde les séries de TCGdex tant que le japonais n'est pas moissonné", async () => {
    vi.mocked(listTcgdexLocalSets).mockReturnValue([]);
    expect(await ids("ja")).toContain("s4a");
  });

  it("garde en français une série que la Sync n'a pas encore", async () => {
    vi.mocked(listTcgdexLocalSets).mockReturnValue([
      { id: "sv10", label: "Rivalités Destinées" },
    ]);
    expect(await ids("fr")).toEqual(expect.arrayContaining(["sv10", "bw1"]));
  });
});
