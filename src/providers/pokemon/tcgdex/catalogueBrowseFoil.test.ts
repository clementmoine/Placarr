import { expect, it, vi } from "vitest";

import { pokemonCatalogueHasFoil } from "./catalogueBrowse";
import { communityFoilFor } from "./communityFoils";
import { reprintFoilFor } from "./reprintFoils";

vi.mock("./reprintFoils", () => ({ reprintFoilFor: vi.fn(() => null) }));
vi.mock("./communityFoils", () => ({ communityFoilFor: vi.fn(() => null) }));

it("signale le foil reconstitué par la Sync, pas une carte refusée", () => {
  const listed = {
    finishes: ["holo"],
    sourceUrl: "https://www.tcgplayer.com/product/1",
  };
  vi.mocked(reprintFoilFor).mockReturnValueOnce({
    ...listed,
    refusal: { reason: "no-reprint", method: 1, checkedAt: "2026-12-26" },
  });
  expect(pokemonCatalogueHasFoil("pokemon:hors-serie-1", "fr")).toBe(false);
  vi.mocked(reprintFoilFor).mockReturnValueOnce({
    ...listed,
    foil: {
      finish: "holo",
      material: "SquareConfetti",
      reprintOf: "bw1_fr_011",
      similarity: 0.9,
      maskUrls: {},
    },
  });
  expect(pokemonCatalogueHasFoil("pokemon:hors-serie-1", "fr")).toBe(true);
});

it("signale le foil dont le masque vient de la communauté", () => {
  vi.mocked(communityFoilFor).mockReturnValueOnce({
    material: "Galaxy",
    maskUrls: {},
    maskFrom: [],
    faces: {},
    method: "1",
  });
  expect(pokemonCatalogueHasFoil("pokemon:hors-serie-2", "fr")).toBe(true);
});
