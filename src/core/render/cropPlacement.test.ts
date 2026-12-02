import { describe, expect, it } from "vitest";

import { cropImagePlacement } from "./cropPlacement";

describe("cropImagePlacement", () => {
  it("une étiquette seule remplit la fenêtre", () => {
    expect(
      cropImagePlacement({ left: 0, top: 0, width: 1, height: 1 }),
    ).toEqual({ left: "0%", top: "0%", width: "100%", height: "100%" });
  });

  it("une photo est agrandie et décalée pour que son étiquette remplisse la fenêtre", () => {
    expect(
      cropImagePlacement({ left: 0.1, top: 0.05, width: 0.8, height: 0.5 }),
    ).toEqual({
      left: "-12.5%",
      top: "-10%",
      width: "125%",
      height: "200%",
    });
  });
});
