import { describe, expect, it } from "vitest";

import { countFactText } from "./factText";

describe("countFactText", () => {
  it("écrit un compteur de fait à la française, espace fine insécable", () => {
    expect(countFactText(1234567)).toBe("1 234 567");
    expect(countFactText(42)).toBe("42");
  });
});
