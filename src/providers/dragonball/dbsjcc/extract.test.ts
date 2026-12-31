import { describe, expect, it } from "vitest";

import { harvestOrKeepLast, selectDbsJccSteps } from "./extract";

describe("selectDbsJccSteps", () => {
  it("defaults to seed + faces + products + documents", () => {
    expect(selectDbsJccSteps([])).toEqual([
      "seed",
      "faces",
      "products",
      "documents",
    ]);
  });

  it("maps --skip-faces alias", () => {
    expect(selectDbsJccSteps(["--skip-faces"])).toEqual([
      "seed",
      "products",
      "documents",
    ]);
  });

  it("honours --offline", () => {
    expect(selectDbsJccSteps(["--offline"])).toEqual(["seed", "products"]);
  });
});

it("une source en panne n'arrête pas la Sync", async () => {
  await expect(
    harvestOrKeepLast("source", async () => {
      throw new Error("getaddrinfo ENOTFOUND");
    }),
  ).resolves.toBeUndefined();
});
