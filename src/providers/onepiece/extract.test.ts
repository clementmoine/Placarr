import { describe, expect, it } from "vitest";

import { selectOnepieceSteps } from "./extract";

describe("selectOnepieceSteps", () => {
  it("defaults to every step", () => {
    expect(selectOnepieceSteps([])).toEqual([
      "seed",
      "faces",
      "products",
      "decks",
      "documents",
    ]);
  });

  it("honours --only and --skip", () => {
    expect(selectOnepieceSteps(["--only", "products"])).toEqual(["products"]);
    expect(selectOnepieceSteps(["--skip", "faces"])).toEqual([
      "seed",
      "products",
      "decks",
      "documents",
    ]);
  });

  it("drops decks and documents under --offline", () => {
    expect(selectOnepieceSteps(["--offline"])).toEqual([
      "seed",
      "faces",
      "products",
    ]);
  });
});
