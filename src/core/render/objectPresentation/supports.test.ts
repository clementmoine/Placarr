/**
 * Garde du registre des supports (ADR-048) : chaque support a une face avant,
 * chaque face déclarée a un repli, et une description ne porte que les faces
 * de son support.
 */
import { describe, expect, it } from "vitest";
import { describeObject } from "@/core/render/objectPresentation/describeObject";
import {
  SUPPORTS,
  type FaceFallback,
} from "@/core/render/objectPresentation/supports";

const FALLBACKS: readonly FaceFallback[] = [
  "unavailable",
  "drawn",
  "absent",
  "icon",
];

describe("registre des supports", () => {
  it.each(Object.entries(SUPPORTS))(
    "%s : face avant et repli pour chaque face",
    (_support, spec) => {
      expect(spec.faces.front).toBeDefined();
      for (const fallback of Object.values(spec.faces))
        expect(FALLBACKS).toContain(fallback);
    },
  );

  it("une description ne déclare que les faces de son support", () => {
    const description = describeObject({
      item: { condition: "loose", metadata: { platformKey: "gb" } },
      shelf: { type: "games", name: "Game Boy" },
      coverImage: null,
    });
    expect(description.support).toBe("cartridge");
    expect(Object.keys(description.faces).sort()).toEqual(
      Object.keys(SUPPORTS.cartridge.faces).sort(),
    );
  });
});
