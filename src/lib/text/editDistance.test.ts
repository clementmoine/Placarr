import { describe, expect, it } from "vitest";

import { editDistance } from "./editDistance";

describe("editDistance", () => {
  it("compte les éditions caractère par caractère", () => {
    expect(editDistance("kitten", "sitting")).toBe(3);
    expect(editDistance("Smurf", "Smurf")).toBe(0);
    expect(editDistance("", "abc")).toBe(3);
  });
});
