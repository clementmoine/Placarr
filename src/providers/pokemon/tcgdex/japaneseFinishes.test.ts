import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { TcgplayerListing } from "@/providers/shared/tcgplayerCatalogue/groupIndex";

import { finishOfListing, refreshJapaneseListings } from "./japaneseFinishes";

it("lit la finition vendue, jamais l'édition", () => {
  expect(finishOfListing("1st Edition Holofoil")).toBe("holo");
  expect(finishOfListing("Unlimited Holofoil")).toBe("holo");
  expect(finishOfListing("Reverse Holofoil")).toBe("reverse");
  expect(finishOfListing("1st Edition")).toBe("normal");
  expect(finishOfListing("Normal")).toBe("normal");
  expect(finishOfListing("Autre chose")).toBeNull();
});

describe("relevé des ventes japonaises", () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), "ja-listings-"));
    vi.stubEnv("PLACARR_DATA_DIR", root);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(root, { recursive: true, force: true });
  });

  const DAY = 86_400_000;
  const T0 = new Date("2026-12-30T10:00:00.000Z");
  const later = (days: number) => new Date(T0.getTime() + days * DAY);
  // Sortie depuis longtemps : ses finitions ne bougent plus, son prix si.
  const group = {
    groupId: 7,
    name: "Série",
    abbreviation: "S4a",
    releasedAt: "2020-11-20",
    observedAt: T0.toISOString(),
    cards: [],
  };
  const sold = (
    productId: number,
    listing: string,
    marketCents: number | null,
  ): TcgplayerListing => ({ productId, listing, marketCents });
  const run = (
    now: Date,
    fetchListings: (groupId: number) => Promise<TcgplayerListing[]>,
  ) => refreshJapaneseListings({ groups: [group], now, fetchListings });

  it("tire finitions et prix de la même requête, avec la date", async () => {
    const fetchListings = vi.fn(async () => [
      sold(1, "Normal", 18),
      sold(2, "Holofoil", null),
    ]);
    const listed = await run(T0, fetchListings);
    expect(fetchListings).toHaveBeenCalledTimes(1);
    expect(listed.finishes).toEqual(
      new Map([
        [1, ["normal"]],
        [2, ["holo"]],
      ]),
    );
    expect(listed.prices).toEqual(
      new Map([[1, { normal: { cents: 18, observedAt: T0.toISOString() } }]]),
    );
  });

  it("relit le prix d'une série ancienne, une fois par jour", async () => {
    await run(T0, async () => [sold(1, "Normal", 18)]);
    const again = vi.fn(async () => [sold(1, "Normal", 25)]);
    await run(later(0.5), again);
    expect(again).not.toHaveBeenCalled();
    const { prices } = await run(later(1.1), again);
    expect(prices.get(1)).toEqual({
      normal: { cents: 25, observedAt: later(1.1).toISOString() },
    });
  });

  it("garde le prix connu, à sa date, quand la source se tait", async () => {
    await run(T0, async () => [sold(1, "Normal", 18)]);
    const known = { normal: { cents: 18, observedAt: T0.toISOString() } };
    const silent = await run(later(2), async () => [sold(1, "Normal", null)]);
    expect(silent.prices.get(1)).toEqual(known);
    const down = await run(later(4), async () => {
      throw new Error("503");
    });
    expect(down.prices.get(1)).toEqual(known);
    expect(down.finishes.get(1)).toEqual(["normal"]);
  });

  // Le foil et le masque d'une carte tiennent à sa finition.
  it("garde la finition d'un produit que la réponse ne liste plus", async () => {
    await run(T0, async () => [sold(1, "Holofoil", 500)]);
    const { finishes } = await run(later(2), async () => []);
    expect(finishes.get(1)).toEqual(["holo"]);
  });

  it("ne choisit pas entre deux éditions vendues à part", async () => {
    const { prices, finishes } = await run(T0, async () => [
      sold(1, "1st Edition Holofoil", 5000),
      sold(1, "Unlimited Holofoil", 900),
      sold(2, "1st Edition", 40),
      sold(2, "Unlimited", null),
      sold(3, "1st Edition", 30),
    ]);
    expect(finishes.get(1)).toEqual(["holo"]);
    expect(prices.has(1)).toBe(false);
    expect(prices.has(2)).toBe(false);
    // Une seule édition vendue : son prix est celui de la carte.
    expect(prices.get(3)?.normal?.cents).toBe(30);
  });
});
