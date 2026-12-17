import { beforeEach, expect, it, vi } from "vitest";

const listShelfNames = vi.hoisted(() => vi.fn());
const fetchWikidataShelfArt = vi.hoisted(() => vi.fn());
vi.mock("@/core/catalog/shelfNames", () => ({ listShelfNames }));
vi.mock("./shelfArt", async (original) => ({
  ...(await original<typeof import("./shelfArt")>()),
  fetchWikidataShelfArt,
}));

import { wikidataModule } from "./index";

beforeEach(() => vi.resetAllMocks());

it("le Sync cherche les étagères de la collection, pas une liste écrite ici", async () => {
  listShelfNames.mockResolvedValue(["Mysterium", "Sega Dreamcast"]);
  fetchWikidataShelfArt.mockResolvedValue([]);
  await expect(wikidataModule.catalog!.refresh()).rejects.toThrow();
  expect(fetchWikidataShelfArt.mock.calls.map(([name]) => name)).toEqual([
    "Mysterium",
    "Sega Dreamcast",
  ]);
});

it("une collection vide ne cherche rien et n'échoue pas", async () => {
  listShelfNames.mockResolvedValue([]);
  await expect(wikidataModule.catalog!.refresh()).resolves.toBeUndefined();
  expect(fetchWikidataShelfArt).not.toHaveBeenCalled();
});
