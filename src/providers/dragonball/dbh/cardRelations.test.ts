import { describe, expect, it } from "vitest";

import {
  createPrintFixture as print,
  groupsOf,
} from "@/providers/shared/cardCatalogue/relationFixtures";

import type { DragonBallNames } from "../shared/characterReferences";
import { buildDbhRelations } from "./cardRelations";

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

describe("relations Dragon Ball Heroes", () => {
  it("atteste un nom nu, déduit un nom suivi d'une forme", () => {
    const relations = buildDbhRelations({
      page,
      names,
      cards: [{ set: "h1", number: "01", categoryId: "42" }],
      prints: [
        print("dbh:h1-01", { ja: "孫悟空" }),
        print("dbh:h1-02", { ja: "孫悟空：少年期" }),
        print("dbh:h1-03", {}),
      ],
    });
    const people = (key: string) => groupsOf(relations, "character", key);
    expect(people("dbh:h1-01")).toEqual(["孫悟空 (source)"]);
    expect(people("dbh:h1-02")).toEqual(["孫悟空 (deduced)"]);
    expect(people("dbh:h1-03")).toEqual([]);
    expect(
      relations.groups.find((group) => group.kind === "character"),
    ).toMatchObject({
      label: { ja: "孫悟空", en: "Son Goku" },
      proof: {
        url: "https://example.org/liste/1?search=true&category=42",
      },
    });
  });
});
