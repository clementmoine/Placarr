/**
 * Scroll mode × fragmentTime — integration of leanPolicy with material shape.
 * FoilCardImage engages tilt only when a dual-frag sibling exists.
 */
import { describe, expect, it } from "vitest";

import { foilScrollModeForInteraction } from "./leanPolicy";
import { foilMaterialHasTimeSibling } from "./resolveCardMaterial";
import type { FoilMaterial } from "./types";

describe("scroll mode + fragmentTime", () => {
  it("single-frag Live keeps time clock while pointer-driven", () => {
    const material: Pick<FoilMaterial, "fragment" | "fragmentTime"> = {
      fragment: "SunPillar.frag",
    };
    const hasTimeSibling = foilMaterialHasTimeSibling(material);
    expect(hasTimeSibling).toBe(false);
    expect(
      foilScrollModeForInteraction({
        isDriven: true,
        followsTilt: hasTimeSibling,
      }),
    ).toBe("time");
  });

  it("dual-frag swaps to tilt while driven", () => {
    const material = {
      fragment: "CardFoilLore___SCROLLMODE_TILT.frag",
      fragmentTime: "CardFoilLore___SCROLLMODE_TIME.frag",
    };
    const hasTimeSibling = foilMaterialHasTimeSibling(material);
    expect(hasTimeSibling).toBe(true);
    expect(
      foilScrollModeForInteraction({
        isDriven: true,
        followsTilt: hasTimeSibling,
      }),
    ).toBe("tilt");
    expect(
      foilScrollModeForInteraction({
        isDriven: false,
        followsTilt: hasTimeSibling,
      }),
    ).toBe("time");
  });

  it("reduced-motion idle freezes on tilt even for single-frag", () => {
    expect(
      foilScrollModeForInteraction({
        isDriven: false,
        followsTilt: false,
        prefersReducedMotion: true,
      }),
    ).toBe("tilt");
  });
});
