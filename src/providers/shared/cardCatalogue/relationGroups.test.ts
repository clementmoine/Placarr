import { describe, expect, it } from "vitest";

import type { RelationProof } from "@/types/cardRelations";

import { createGlossary, createRelationGroups } from "./relationGroups";

const proof: RelationProof = {
  provider: "src",
  basis: "source",
  observedAt: "2026-12-26T00:00:00.000Z",
  confidence: 1,
  url: "https://example.org/a",
};
const elsa = { kind: "character", key: "elsa", label: { en: "Elsa" } };

describe("createRelationGroups", () => {
  it("réunit les tirages d'une même preuve, sans doublon", () => {
    const groups = createRelationGroups();
    groups.join(elsa, "g:1-1", proof);
    groups.join(elsa, ["g:1-1", "g:1-2"], { ...proof });
    expect(groups.list()).toEqual([
      { ...elsa, proof, prints: ["g:1-1", "g:1-2"] },
    ]);
  });

  it.each([
    { provider: "autre" },
    { basis: "deduced" as const },
    { observedAt: "2026-12-25T00:00:00.000Z" },
    { confidence: 0.6 },
    { url: "https://example.org/b" },
  ])("sépare une preuve qui diffère par %o", (change) => {
    const groups = createRelationGroups();
    groups.join(elsa, "g:1-1", proof);
    groups.join(elsa, "g:1-1", { ...proof, ...change });
    expect(groups.list()).toHaveLength(2);
  });

  it("ignore une clé vide ou un groupe sans tirage", () => {
    const groups = createRelationGroups();
    groups.join({ ...elsa, key: "" }, "g:1-1", proof);
    groups.join(elsa, [], proof);
    expect(groups.list()).toEqual([]);
    expect(groups.has(elsa)).toBe(false);
    groups.join(elsa, "g:1-1", proof);
    expect(groups.has(elsa)).toBe(true);
    expect(groups.has({ kind: "card", key: "elsa" })).toBe(false);
  });
});

describe("createGlossary", () => {
  it("garde la traduction majoritaire, et tait les listes inégales", () => {
    const glossary = createGlossary();
    glossary.add(["Hero", "Queen"], ["Héros", "Reine"]);
    glossary.add(["Hero"], ["Héros"]);
    glossary.add(["Hero"], ["Héroïne"]);
    glossary.add(["Ally", "Hero"], ["Allié"]);
    expect(["Hero", "Queen", "Ally"].map(glossary.get)).toEqual([
      "Héros",
      "Reine",
      null,
    ]);
  });
});
