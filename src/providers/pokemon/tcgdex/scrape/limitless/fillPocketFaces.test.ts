import { existsSync, mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  fillLimitlessPocketFacesForSet,
  limitlessPocketFaceUrl,
  limitlessPocketSetCodeFromImageBase,
} from "./fillPocketFaces";

describe("limitlessPocketFaceUrl", () => {
  it("pads collector numbers for Pocket CDN paths", () => {
    expect(limitlessPocketFaceUrl("B2a", "1")).toBe(
      "https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/pocket/B2a/B2a_001_EN.webp",
    );
    expect(limitlessPocketFaceUrl("b2a", "131", "EN")).toBe(
      "https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/pocket/b2a/b2a_131_EN.webp",
    );
  });
});

describe("limitlessPocketSetCodeFromImageBase", () => {
  it("keeps TCGdex Pocket casing for Limitless CDN", () => {
    expect(
      limitlessPocketSetCodeFromImageBase(
        "https://assets.tcgdex.net/en/tcgp/A3b/001",
        "a3b",
      ),
    ).toBe("A3b");
    expect(
      limitlessPocketSetCodeFromImageBase(
        "https://assets.tcgdex.net/fr/tcgp/B1/014",
      ),
    ).toBe("B1");
  });

  it("restores Limitless casing when CDN base is absent", () => {
    expect(limitlessPocketSetCodeFromImageBase(null, "b2a")).toBe("B2a");
    expect(limitlessPocketSetCodeFromImageBase(null, "p-a")).toBe("P-A");
    expect(limitlessPocketSetCodeFromImageBase(null, "miscp")).toBe("miscp");
    expect(limitlessPocketSetCodeFromImageBase("")).toBe("");
  });
});

describe("fillLimitlessPocketFacesForSet", () => {
  const webp = Buffer.alloc(600, 1);

  it("asks only for the scan in the folder's language", async () => {
    const root = mkdtempSync(path.join(os.tmpdir(), "poke-pocket-fr-"));
    const urls: string[] = [];
    const report = await fillLimitlessPocketFacesForSet({
      setId: "A4a",
      localIds: ["104"],
      lang: "fr",
      cardsRoot: path.join(root, "cards"),
      downloadImage: async (url) => {
        urls.push(url);
        return url.endsWith("_FR.webp") ? webp : null;
      },
    });

    expect(urls).toEqual([limitlessPocketFaceUrl("A4a", "104", "FR")]);
    expect(report.written).toBe(1);
  });

  it("leaves the FR print empty when only the English scan exists", async () => {
    const root = mkdtempSync(path.join(os.tmpdir(), "poke-pocket-en-only-"));
    const report = await fillLimitlessPocketFacesForSet({
      setId: "A4a",
      localIds: ["104"],
      lang: "fr",
      cardsRoot: path.join(root, "cards"),
      downloadImage: async (url) => (url.endsWith("_EN.webp") ? webp : null),
    });

    expect(report.written).toBe(0);
    expect(report.failed).toBe(1);
    expect(
      existsSync(
        path.join(root, "cards", "fr", "A4a", "104", "art.limitless.webp"),
      ),
    ).toBe(false);
  });
});
