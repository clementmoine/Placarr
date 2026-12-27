import { describe, expect, it } from "vitest";

import { foilsMatching } from "./foilSearch";

const NAMES = ["Thatch", "EnergyCosmos", "SunLava"];
const aliasesOf = (name: string) =>
  name === "Thatch" ? [{ name: "Crosshatch" }] : [];

describe("foilsMatching", () => {
  it("cherche dans le nom et dans les autres noms", () => {
    expect(foilsMatching(NAMES, aliasesOf, "crossh")).toEqual(["Thatch"]);
    expect(foilsMatching(NAMES, aliasesOf, "energy cosmos")).toEqual([
      "EnergyCosmos",
    ]);
  });

  it("montre tout sans recherche, rien sans correspondance", () => {
    expect(foilsMatching(NAMES, aliasesOf, " ")).toEqual(NAMES);
    expect(foilsMatching(NAMES, aliasesOf, "disco")).toEqual([]);
  });
});
