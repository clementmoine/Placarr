import { describe, expect, it } from "vitest";

import { lorcardsTileToPrintKey } from "./index";

describe("lorcardsTileToPrintKey", () => {
  it("maps a Set 12 Jessie tile onto lorcana:12-223", () => {
    expect(
      lorcardsTileToPrintKey({
        slug: "223-204-fr-12-jessie-cowgirl-energique",
      }),
    ).toBe("lorcana:12-223");
  });

  // 2026-12-26 : 14 cartes de la Quête 2 cotaient la carte n° 35 d'un chapitre.
  it("range une carte de Quête dans sa Quête, même sur un relevé ancien", () => {
    const slug = "1-35-fr-q2-scorpion-metallique-statue-mortelle";
    expect(lorcardsTileToPrintKey({ slug })).toBe("lorcana:q2-1");
    expect(lorcardsTileToPrintKey({ slug, ref: "1-35", sku: null })).toBe(
      "lorcana:q2-1",
    );
  });

  it("returns null for junk", () => {
    expect(lorcardsTileToPrintKey({ slug: "" })).toBeNull();
    expect(lorcardsTileToPrintKey({ slug: "not-a-card" })).toBeNull();
  });
});
