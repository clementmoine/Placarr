import { describe, expect, it, vi } from "vitest";

const resolveNarutoArtDiskNumber = vi.hoisted(() => vi.fn());
vi.mock("./diskArtAttachments", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./diskArtAttachments")>();
  resolveNarutoArtDiskNumber.mockImplementation(
    actual.resolveNarutoArtDiskNumber,
  );
  return { ...actual, resolveNarutoArtDiskNumber };
});

import { lookupNarutoPrintDetail } from "./search";

const KEYS = [
  "naruto:s1-ta0005",
  "naruto:promo-te0034",
  "naruto:promo-ta0081",
  "naruto:s1-te0034",
];

describe("lookupNarutoPrintDetail sans art", () => {
  it("rend les mêmes faits que la fiche complète, l'art mis à part", () => {
    for (const key of KEYS) {
      const full = lookupNarutoPrintDetail(key);
      const bare = lookupNarutoPrintDetail(key, { art: false });
      expect(bare, key).not.toBeNull();
      const { art: _a, thumb: _t, artNumber: _n, ...facts } = full!;
      const { art: _a2, thumb: _t2, artNumber: _n2, ...bareFacts } = bare!;
      expect(bareFacts, key).toEqual(facts);
    }
  });

  it("ne lit pas le disque des faces : un prix n'a pas besoin d'image", () => {
    resolveNarutoArtDiskNumber.mockClear();
    for (const key of KEYS) lookupNarutoPrintDetail(key, { art: false });
    expect(resolveNarutoArtDiskNumber).not.toHaveBeenCalled();
  });
});
