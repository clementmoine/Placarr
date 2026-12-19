import { describe, expect, it } from "vitest";

import {
  compactEmbeddingEntry,
  expandEmbeddingEntry,
} from "./cardEmbeddingEntry";
import {
  compactProductEmbeddingEntry,
  expandProductEmbeddingEntry,
} from "./productEmbeddingEntry";

// Le format disque des index visuels ne bouge pas : mêmes clés, même ordre.
describe("formes compactes des index visuels", () => {
  it("carte : clés et ordre sur disque inchangés", () => {
    const wire = compactEmbeddingEntry({
      printKey: "naruto:ni-0001",
      lang: "fr",
      set: "maki1",
      card: "ni0001",
      artRel: "cards/fr/maki1/ni0001/art.png",
      row: 3,
      fp: "abc",
    });
    expect(JSON.stringify(wire)).toBe(
      '{"printKey":"naruto:ni-0001","lang":"fr","set":"maki1","card":"ni0001","row":3,"art":"art.png","fp":"abc"}',
    );
    expect(JSON.stringify(expandEmbeddingEntry(wire))).toBe(
      '{"printKey":"naruto:ni-0001","lang":"fr","set":"maki1","card":"ni0001","artRel":"cards/fr/maki1/ni0001/art.png","row":3,"fp":"abc"}',
    );
  });

  it("produit : chemin hors norme gardé entier", () => {
    const wire = compactProductEmbeddingEntry({
      productKey: "p1",
      lang: "en",
      slug: "box",
      artRel: "elsewhere/box.webp",
      row: 0,
    });
    expect(JSON.stringify(wire)).toBe(
      '{"productKey":"p1","lang":"en","slug":"box","row":0,"artRel":"elsewhere/box.webp"}',
    );
    expect(expandProductEmbeddingEntry({ ...wire, slug: " " })).toBeNull();
  });
});
