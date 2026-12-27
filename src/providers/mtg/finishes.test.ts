import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PrintCandidate } from "@/types/providerModule";

vi.mock("./harvest/seedFromScryfall", () => ({
  loadMtgFinishesMap: () => ({
    "mtg:blb-65": ["nonfoil", "foil"],
    "mtg:blb-66": ["nonfoil", "foil"],
    "mtg:blb-67": ["nonfoil", "etched"],
  }),
}));
vi.mock("./underprint/maskLedger", () => ({
  mtgFoilMaskUrl: (key: string) =>
    key === "mtg:blb-66" ? null : `/assets/mtg/${key}.webp`,
}));

import { decorateMtgCandidate, resetMtgFinishesCache } from "./finishes";

const decorate = (printKey: string) =>
  decorateMtgCandidate({ printKey, imageUrl: "/face" } as PrintCandidate);

describe("decorateMtgCandidate", () => {
  beforeEach(resetMtgFinishesCache);

  it("donne le masque au seul foil", () => {
    expect(decorate("mtg:blb-65")).toMatchObject({
      finishFoilMaskUrls: { foil: "/assets/mtg/mtg:blb-65.webp" },
      plainFinishes: ["nonfoil"],
    });
  });

  it("laisse à plat une carte sans masque, et les autres traitements", () => {
    expect(decorate("mtg:blb-66").finishFoilMaskUrls).toBeUndefined();
    expect(decorate("mtg:blb-67").finishFoilMaskUrls).toBeUndefined();
  });
});
