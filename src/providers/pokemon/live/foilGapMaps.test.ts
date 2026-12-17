import { describe, expect, it } from "vitest";

import {
  extraLiveFragStems,
  liveLeavesMissingSharedMotifs,
} from "./foilGapMaps";

describe("foilGapMaps", () => {
  it("extraLiveFragStems", () => {
    expect(extraLiveFragStems(["A", "B"], ["A"])).toEqual(["B"]);
  });

  it("liveLeavesMissingSharedMotifs", () => {
    expect(
      liveLeavesMissingSharedMotifs({
        foilNames: ["A", "NonFoil"],
        hasShared: (n) => n === "A",
      }),
    ).toEqual([]);
  });
});
