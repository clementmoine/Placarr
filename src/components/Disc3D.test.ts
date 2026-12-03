import { describe, expect, it } from "vitest";

import { discFaceSrc } from "./DiscFaceArt";
import { showsBack, turnAfterPush } from "./FlippableCard";
import { opticalDiscBackRecipe } from "@/core/enrich/media/opticalDisc";

describe("Disc3D flip contract", () => {
  it("reuses card half-turn semantics so Face/Dos tabs stay in sync", () => {
    expect(showsBack(turnAfterPush(0, true))).toBe(true);
    expect(showsBack(turnAfterPush(turnAfterPush(0, true), true))).toBe(false);
  });
});

describe("Disc3D back recipes", () => {
  it("exposes CSS-ready tokens for every optical kind", () => {
    for (const kind of [
      "ps1-cd",
      "ps2-cd",
      "dvd",
      "bluray",
      "audio-cd",
      "generic",
    ] as const) {
      const recipe = opticalDiscBackRecipe(kind);
      expect(recipe.base.length).toBeGreaterThan(0);
      expect(recipe.rainbow).toBeGreaterThan(0);
      expect(recipe.rainbow).toBeLessThanOrEqual(1);
    }
  });
});

describe("discFaceSrc", () => {
  it("passe une étiquette ScreenScraper par le proxy distant", () => {
    const label =
      "https://neoclone.screenscraper.fr/api2/mediaJeu.php?systemeid=58&jeuid=21982&media=support-texture(eu)";
    expect(discFaceSrc(label)).toBe(
      `/api/media/remote?url=${encodeURIComponent(label)}`,
    );
  });

  it("laisse une copie locale telle quelle", () => {
    expect(discFaceSrc("/uploads/disc.webp")).toBe("/uploads/disc.webp");
  });
});
