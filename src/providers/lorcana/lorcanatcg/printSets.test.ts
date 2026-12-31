import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const listLorcanaTcgSets = vi.fn();
const listLorcanaPrintSets = vi.fn();

vi.mock("./indexStore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./indexStore")>()),
  listLorcanaTcgSets: (...args: unknown[]) => listLorcanaTcgSets(...args),
}));
vi.mock("@/providers/lorcana/lorcanajson/fetch", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/providers/lorcana/lorcanajson/fetch")
  >()),
  listLorcanaPrintSets: (...args: unknown[]) => listLorcanaPrintSets(...args),
}));

import { lorcanatcgModule } from "./index";

const LOCAL = [{ id: "1", label: "Premier chapitre", sortKey: 1 }];
const REMOTE = [{ id: "2", label: "Rise of the Floodborn", sortKey: 2 }];
const ids = async () =>
  (await lorcanatcgModule.listPrintSets!("tcg", "fr")).map((set) => set.id);

describe("séries Lorcana : catalogue local et LorcanaJSON", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.resetAllMocks();
  });

  it("ajoute les séries distantes quand le site répond", async () => {
    listLorcanaTcgSets.mockReturnValue(LOCAL);
    listLorcanaPrintSets.mockResolvedValue(REMOTE);
    expect(await ids()).toEqual(["1", "2"]);
  });

  it("rend le catalogue local quand le site traîne", async () => {
    listLorcanaTcgSets.mockReturnValue(LOCAL);
    listLorcanaPrintSets.mockReturnValue(new Promise(() => {}));
    const result = ids();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await result).toEqual(["1"]);
  });

  it("attend le site tant qu'aucune Sync n'a rempli le catalogue", async () => {
    listLorcanaTcgSets.mockReturnValue([]);
    listLorcanaPrintSets.mockReturnValue(
      new Promise((resolve) => setTimeout(() => resolve(REMOTE), 20_000)),
    );
    const result = ids();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await result).toEqual(["2"]);
  });
});
