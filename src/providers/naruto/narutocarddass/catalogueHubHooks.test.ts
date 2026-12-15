import { describe, expect, it } from "vitest";

import { hubHooks } from "./catalogueHubHooks";

describe("crochets Carddass du hub Catalogue", () => {
  it("rapproche les écritures d'une même référence de collection", () => {
    const key = hubHooks.collectorKey!;
    expect(key("NI-019")).not.toBeNull();
    expect(key("NI-019")).toBe(key("ni019"));
    expect(key("NI-019")).not.toBe(key("NI-020"));
  });

  it("ne prend pas un mot quelconque pour une référence", () => {
    expect(hubHooks.collectorKey!("promo")).toBeNull();
  });
});
