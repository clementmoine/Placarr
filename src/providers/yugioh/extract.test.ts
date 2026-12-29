import { describe, expect, it } from "vitest";

import { selectYugiohSteps } from "./extract";

describe("selectYugiohSteps", () => {
  it("defaults to seed + faces + products + documents + neuron", () => {
    expect(selectYugiohSteps([])).toEqual([
      "seed",
      "faces",
      "products",
      "documents",
      "neuron",
    ]);
  });

  it("honours --only and --skip", () => {
    expect(selectYugiohSteps(["--only", "products"])).toEqual(["products"]);
    expect(selectYugiohSteps(["--skip", "faces"])).toEqual([
      "seed",
      "products",
      "documents",
      "neuron",
    ]);
  });

  it("maps --skip-faces alias onto faces", () => {
    expect(selectYugiohSteps(["--skip-faces"])).toEqual([
      "seed",
      "products",
      "documents",
      "neuron",
    ]);
  });

  it("keeps products under --offline; drops seed/faces/documents", () => {
    expect(selectYugiohSteps(["--offline"])).toEqual(["products"]);
  });
});
