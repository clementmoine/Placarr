import { describe, expect, it } from "vitest";

import { escapeRegExp } from "./regex";

describe("escapeRegExp", () => {
  it("rend un texte littéral dans une expression régulière", () => {
    const literal = "Zelda (DS) v1.0 [FR] $5 a+b?";
    expect(escapeRegExp(literal)).toBe(
      "Zelda \\(DS\\) v1\\.0 \\[FR\\] \\$5 a\\+b\\?",
    );
    expect(new RegExp(`^${escapeRegExp(literal)}$`).test(literal)).toBe(true);
  });
});
