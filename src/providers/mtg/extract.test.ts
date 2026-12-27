import { describe, expect, it } from "vitest";

import { selectMtgSteps } from "./extract";

describe("selectMtgSteps", () => {
  it("defaults to seed + scryfall-faces + products + documents + foil-masks (shop faces opt-in)", () => {
    expect(selectMtgSteps([])).toEqual([
      "seed",
      "scryfall-faces",
      "products",
      "documents",
      "foil-masks",
    ]);
  });

  it("honours --only and --skip", () => {
    expect(selectMtgSteps(["--only", "seed"])).toEqual(["seed"]);
    expect(selectMtgSteps(["--only", "scryfall-faces"])).toEqual([
      "scryfall-faces",
    ]);
    expect(selectMtgSteps(["--only", "foil-masks"])).toEqual(["foil-masks"]);
    expect(selectMtgSteps(["--only", "products"])).toEqual(["products"]);
    expect(selectMtgSteps(["--skip", "products"])).toEqual([
      "seed",
      "scryfall-faces",
      "documents",
      "foil-masks",
    ]);
    expect(selectMtgSteps(["--skip", "scryfall-faces"])).toEqual([
      "seed",
      "products",
      "documents",
      "foil-masks",
    ]);
  });

  it("drops online densify/products/documents/masks under --offline", () => {
    expect(selectMtgSteps(["--offline"])).toEqual(["seed"]);
  });

  it("adds shop faces via --mtgcards-faces compat flag", () => {
    expect(selectMtgSteps(["--mtgcards-faces"])).toEqual([
      "seed",
      "scryfall-faces",
      "products",
      "documents",
      "foil-masks",
      "faces",
    ]);
  });

  it("does not add faces when --offline", () => {
    expect(selectMtgSteps(["--offline", "--mtgcards-faces"])).toEqual(["seed"]);
  });
});
