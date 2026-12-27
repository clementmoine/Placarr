import { describe, expect, it } from "vitest";

import {
  createPrintFixture as print,
  groupsOf,
} from "@/providers/shared/cardCatalogue/relationFixtures";

import type { DragonBallNames } from "../shared/characterReferences";
import { buildLamincardsRelations } from "./cardRelations";

const page = {
  url: "https://example.org/liste/1",
  observed: "2026-12-25T00:00:00.000Z",
};
const names: DragonBallNames = {
  references: [{ en: "Son Goku" }, { en: "Android 18", fr: "C-18" }],
  pairs: [
    { fr: "Son Goku", ja: "孫悟空" },
    { fr: "C-18", ja: "人造人間１８号" },
  ],
};

describe("relations des Lamincards", () => {
  it("lit un nom encodé et réunit les finitions", () => {
    const relations = buildLamincardsRelations({
      names,
      pages: new Map([["nero", page]]),
      prints: [
        print("dbslamincards:nero-0001", { it: "C&#45;18" }),
        print("dbslamincards:nero-0001-silver", { it: "C&#45;18" }),
        print("dbslamincards:nero-0002", { it: "Kamehameha" }),
      ],
    });
    const silver = "dbslamincards:nero-0001-silver";
    expect(groupsOf(relations, "card", silver)).toEqual(["nero-0001 (source)"]);
    expect(groupsOf(relations, "character", silver)).toEqual([
      "android-18 (deduced)",
    ]);
    expect(groupsOf(relations, "character", "dbslamincards:nero-0002")).toEqual(
      [],
    );
  });
});
