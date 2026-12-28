import { describe, expect, it } from "vitest";

import {
  dbsCgArenaLimit,
  dbsCgFaceDownloadLimit,
  dbsCgScrapeLangs,
  selectDbsCgSteps,
} from "./extract";

describe("selectDbsCgSteps", () => {
  it("reads dbscards' list before the faces pass that consumes it", () => {
    expect(selectDbsCgSteps([])).toEqual([
      "scrape",
      "dbscards",
      "products",
      "arena",
      "faces",
      "tutorial",
      "tcgplus",
      "documents",
    ]);
  });

  it("keeps the product graph off the hourly tick", () => {
    expect(selectDbsCgSteps(["--skip", "products"])).toEqual([
      "scrape",
      "dbscards",
      "arena",
      "faces",
      "tutorial",
      "tcgplus",
      "documents",
    ]);
  });

  it("still ranges a local clone when --offline", () => {
    // Arena dump, product HTML and the app's APK are already on disk; the rest
    // needs the network.
    expect(selectDbsCgSteps(["--offline"])).toEqual([
      "products",
      "arena",
      "tutorial",
    ]);
  });

  it("honours --only and --skip", () => {
    expect(selectDbsCgSteps(["--only", "arena"])).toEqual(["arena"]);
    expect(selectDbsCgSteps(["--only", "faces"])).toEqual(["faces"]);
    expect(selectDbsCgSteps(["--only", "dbscards"])).toEqual(["dbscards"]);
    expect(selectDbsCgSteps(["--only", "products"])).toEqual(["products"]);
    expect(selectDbsCgSteps(["--only", "products", "--offline"])).toEqual([
      "products",
    ]);
    expect(selectDbsCgSteps(["--skip", "faces"])).toEqual([
      "scrape",
      "dbscards",
      "products",
      "arena",
      "tutorial",
      "tcgplus",
      "documents",
    ]);
    expect(selectDbsCgSteps(["--only", "faces", "--offline"])).toEqual([]);
    expect(selectDbsCgSteps(["--only", "tcgplus"])).toEqual(["tcgplus"]);
  });
});

describe("dbsCgFaceDownloadLimit", () => {
  it("does not cap faces when scrape also runs", () => {
    expect(
      dbsCgFaceDownloadLimit(["--limit", "2"], ["scrape", "arena", "faces"]),
    ).toBeUndefined();
  });

  it("caps prints on --only faces", () => {
    expect(dbsCgFaceDownloadLimit(["--limit", "2"], ["faces"])).toBe(2);
  });
});

describe("dbsCgArenaLimit", () => {
  it("does not cap the dump on a full run", () => {
    expect(
      dbsCgArenaLimit(["--limit", "2"], ["scrape", "arena", "faces"]),
    ).toBeUndefined();
  });

  it("caps art files on --only arena", () => {
    expect(dbsCgArenaLimit(["--limit", "2"], ["arena"])).toBe(2);
  });
});

describe("dbsCgScrapeLangs", () => {
  it("defaults to both catalogues", () => {
    expect(dbsCgScrapeLangs([])).toEqual(["fr", "en"]);
  });

  it("honours --langs", () => {
    expect(dbsCgScrapeLangs(["--langs", "en"])).toEqual(["en"]);
    expect(dbsCgScrapeLangs(["--langs", "fr,en"])).toEqual(["fr", "en"]);
  });
});
