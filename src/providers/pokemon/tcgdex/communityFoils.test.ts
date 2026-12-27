import { beforeEach, expect, it, vi } from "vitest";

import { readJsonFileIfExists } from "@/lib/fs/jsonFile";

import {
  clearCommunityFoilsCache,
  communityFoilFor,
  listedFinishes,
} from "./communityFoils";

vi.mock("@/lib/fs/jsonFile", () => ({ readJsonFileIfExists: vi.fn() }));
vi.mock("@/lib/packPaths", () => ({
  packSyncedSourcePath: (_: string, file: string) => file,
  resolvePackSyncedSourcePath: (_: string, file: string) => file,
}));

beforeEach(() => {
  clearCommunityFoilsCache();
  vi.mocked(readJsonFileIfExists).mockReturnValue({
    prints: {
      "pokemon:base1-4": {
        material: "Galaxy",
        maskUrls: { en: "/en.webp" },
        maskFrom: [],
        faces: {
          en: { file: "art.tcgdex.webp", similarity: 1 },
          fr: { file: "art.pokecardex.jpg", similarity: 0.3 },
        },
        method: "1",
      },
    },
  });
});

it("ne pose pas le masque d'une langue sur une face d'une autre image", () => {
  expect(communityFoilFor("pokemon:base1-4", "en")?.material).toBe("Galaxy");
  expect(communityFoilFor("pokemon:base1-4", "fr")).toBeNull();
});

it("ne prête pas le masque à une langue qui n'a pas le sien", () => {
  expect(communityFoilFor("pokemon:base1-4", "ja")).toBeNull();
});

it("n'ajoute rien quand le relevé est illisible", () => {
  vi.mocked(readJsonFileIfExists).mockImplementation(() => {
    throw new Error("illisible");
  });
  expect(communityFoilFor("pokemon:base1-4", "en")).toBeNull();
});

it("garde la version mate d'une carte qui existe aussi en brillant", () => {
  const print = communityFoilFor("pokemon:base1-4", "en")!;
  expect(listedFinishes([], print)).toEqual(["holo"]);
  expect(listedFinishes([], { ...print, alsoPlain: true })).toEqual([
    "normal",
    "holo",
  ]);
  expect(listedFinishes(["normal"], { ...print, alsoPlain: true })).toEqual([
    "normal",
    "holo",
  ]);
  expect(listedFinishes(["normal"], print)).toEqual(["normal"]);
  expect(listedFinishes(["reverse"], null)).toEqual(["reverse"]);
});
