import { describe, expect, it } from "vitest";

import {
  extraLiveFragStems,
  kebabCssStemToCamelId,
  liveLeavesMissingCssMap,
  liveLeavesMissingSharedMotifs,
  simeyCssGaps,
} from "./foilGapMaps";

describe("foilGapMaps", () => {
  it("kebabCssStemToCamelId", () => {
    expect(kebabCssStemToCamelId("radiant-holo")).toBe("radiantHolo");
  });

  it("extraLiveFragStems", () => {
    expect(extraLiveFragStems(["A", "B"], ["A"])).toEqual(["B"]);
  });

  it("liveLeavesMissingSharedMotifs", () => {
    expect(
      liveLeavesMissingSharedMotifs({
        foilNames: ["A", "NonFoil"],
        sheetAliases: [],
        hasShared: (n) => n === "A",
      }),
    ).toEqual([]);
  });

  it("liveLeavesMissingCssMap", () => {
    expect(
      liveLeavesMissingCssMap({
        foilNames: ["RadiantHolo", "NonFoil"],
        sheetAliases: [],
        liveFinishCss: { RadiantHolo: "radiantHolo" },
      }),
    ).toEqual([]);
  });

  it("simeyCssGaps", () => {
    const gaps = simeyCssGaps({
      files: [{ tree: "poke-holo", stem: "radiant-holo" }],
      portedIds: new Set(["radiantHolo"]),
    });
    expect(gaps).toEqual([]);
  });
});
