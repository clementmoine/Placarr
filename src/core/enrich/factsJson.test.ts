import { describe, expect, it } from "vitest";

import { aliasValuesFromFacts, parseMetadataFactsJson } from "./factsJson";

describe("parseMetadataFactsJson", () => {
  it("lit une liste JSON ou la reprend telle quelle", () => {
    const fact = { kind: "rating", value: "8/10" };
    expect(parseMetadataFactsJson(JSON.stringify([fact]))).toEqual([fact]);
    expect(parseMetadataFactsJson([fact])).toEqual([fact]);
  });

  it("rend une liste vide pour un texte illisible ou une autre forme", () => {
    expect(parseMetadataFactsJson("{oops")).toEqual([]);
    expect(parseMetadataFactsJson('{"kind":"rating"}')).toEqual([]);
    expect(parseMetadataFactsJson("  ")).toEqual([]);
    expect(parseMetadataFactsJson(null)).toEqual([]);
    expect(parseMetadataFactsJson(undefined)).toEqual([]);
  });
});

describe("aliasValuesFromFacts", () => {
  it("découpe les faits aliases, ignore les autres", () => {
    expect(
      aliasValuesFromFacts([
        { kind: "aliases", value: "Alpha · Beta | Gamma" },
        { kind: "rating", value: "8/10" },
      ]),
    ).toEqual(["Alpha", "Beta", "Gamma"]);
    expect(aliasValuesFromFacts(null)).toEqual([]);
  });
});
