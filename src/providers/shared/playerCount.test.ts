import { describe, expect, it } from "vitest";

import { normalizePlayerCountText } from "./playerCount";

describe("normalizePlayerCountText", () => {
  it.each([
    ["1-4 Players", "1-4"],
    ["2 to 4", "2-4"],
    ["2 à 4 joueurs", "2-4"],
    ["1 – 2", "1-2"],
    ["4+", "4"],
    ["1 player", "1"],
    ["  Up  to  8 ", "Up to 8"],
  ])("%j → %j", (value, expected) => {
    expect(normalizePlayerCountText(value)).toBe(expected);
  });

  it.each([null, undefined, "", "   "])("%j → null", (value) => {
    expect(normalizePlayerCountText(value)).toBeNull();
  });
});
