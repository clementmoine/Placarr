import { describe, expect, it } from "vitest";

import { fluidTitleScale } from "@/components/fluidTitle";

describe("fluidTitleScale", () => {
  it("keeps short titles at full size", () => {
    expect(fluidTitleScale("Ariel")).toBe(1);
  });

  it("shrinks long titles so more of them fits in two lines", () => {
    const medium = fluidTitleScale("Hadès - Seigneur des Enfers");
    const long = fluidTitleScale("Professeur Layton et la boîte de Pandore");
    expect(medium).toBeLessThan(1);
    expect(long).toBeLessThan(medium);
  });

  it("never shrinks below a readable floor", () => {
    expect(fluidTitleScale("x".repeat(200))).toBeGreaterThanOrEqual(0.8);
  });
});
