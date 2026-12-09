import { describe, expect, it } from "vitest";

import {
  buildItemSearchConditions,
  barcodeLookupVariants,
  itemMatchesBarcodeQuery,
  itemMatchesSearchQuery,
  itemSearchHaystacks,
} from "./search";

describe("barcodeLookupVariants", () => {
  it("includes EAN-13 and UPC-A variants", () => {
    expect(barcodeLookupVariants("0827912079678")).toEqual([
      "0827912079678",
      "827912079678",
    ]);
    expect(barcodeLookupVariants("827912079678")).toEqual([
      "827912079678",
      "0827912079678",
    ]);
  });
});

describe("itemMatchesBarcodeQuery", () => {
  it("matches equivalent barcode forms", () => {
    expect(itemMatchesBarcodeQuery("827912079678", "0827912079678")).toBe(true);
    expect(itemMatchesBarcodeQuery("0827912079678", "0827912079678")).toBe(
      true,
    );
    expect(itemMatchesBarcodeQuery("0087169139499", "0827912079678")).toBe(
      false,
    );
  });
});

describe("buildItemSearchConditions", () => {
  it("includes the straight-apostrophe title for a typographic query", () => {
    expect(
      buildItemSearchConditions("Assassin’s Creed Valhalla"),
    ).toContainEqual({
      name: { contains: "Assassin's Creed Valhalla", mode: "insensitive" },
    });
  });

  it("ajoute une condition AND par token pour les requêtes multi-mots", () => {
    const conditions = buildItemSearchConditions("alice madness");
    expect(conditions.some((condition) => "AND" in condition)).toBe(true);
  });

  it("normalise le marqueur de volume et étend le padding (naruto vol 1)", () => {
    const json = JSON.stringify(buildItemSearchConditions("naruto vol 1"));
    expect(json).toContain('"naruto"');
    // Volume 1 expands to padded forms so it matches "Naruto Tome 01".
    expect(json).toContain('"01"');
    // The marker word itself is never a required token.
    expect(json).not.toContain('"vol"');
  });

  it("cherche aussi printKey et slug (numéro Carddass / TCG)", () => {
    const json = JSON.stringify(buildItemSearchConditions("250"));
    expect(json).toContain('"printKey"');
    expect(json).toContain('"slug"');
    expect(json).toContain('"250"');
  });
});

describe("itemMatchesSearchQuery", () => {
  it("matches both apostrophe spellings in either direction", () => {
    const straight = "Assassin's Creed Valhalla";
    const curly = "Assassin’s Creed Valhalla";
    expect(itemMatchesSearchQuery([straight], curly)).toBe(true);
    expect(itemMatchesSearchQuery([curly], straight)).toBe(true);
  });

  it("does not treat a franchise title as owning another barcode product", () => {
    const haystacks = itemSearchHaystacks({
      name: "Black Stories Faits vécus",
      barcode: "1234567890123",
    });

    expect(itemMatchesSearchQuery(haystacks, "0827912079678")).toBe(false);
    expect(
      itemMatchesSearchQuery(haystacks, "Black Stories FR Kikigagne"),
    ).toBe(false);
  });

  it("matche un alias anglais même quand la ponctuation sépare les mots", () => {
    const haystacks = itemSearchHaystacks({
      name: "Alice Retour Au Pays de la Folie",
      metadata: {
        title: "Alice Retour Au Pays de la Folie",
        aliases: ["Alice: Madness Returns"],
      },
    });

    expect(itemMatchesSearchQuery(haystacks, "alice madness")).toBe(true);
  });

  it("matche encore une phrase exacte sur le titre", () => {
    const haystacks = itemSearchHaystacks({
      name: "Super Mario Galaxy",
      metadata: { title: "Super Mario Galaxy" },
    });

    expect(itemMatchesSearchQuery(haystacks, "mario galaxy")).toBe(true);
  });

  it("ne matche pas si un token est absent partout", () => {
    const haystacks = itemSearchHaystacks({
      name: "Alice Retour Au Pays de la Folie",
      metadata: {
        title: "Alice Retour Au Pays de la Folie",
        aliases: [],
      },
    });

    expect(itemMatchesSearchQuery(haystacks, "alice madness")).toBe(false);
  });

  it("matche un alias romaji même quand le titre affiché est en français", () => {
    const haystacks = itemSearchHaystacks({
      name: "L'Attaque des Titans n°1",
      metadata: {
        title: "L'Attaque des Titans n°1",
        aliases: ["Shingeki no Kyojin", "Attack on Titan"],
      },
    });

    expect(itemMatchesSearchQuery(haystacks, "shingeki")).toBe(true);
    expect(itemMatchesSearchQuery(haystacks, "attack on titan")).toBe(true);
  });

  it("matche un numéro de carte via printKey même si le titre est un nom", () => {
    const haystacks = itemSearchHaystacks({
      name: "Piccolo",
      printKey: "dbsjcc:part2-d0250a",
      slug: "part2-d0250a-fr",
      metadata: { title: "Piccolo" },
    });

    expect(itemMatchesSearchQuery(haystacks, "250")).toBe(true);
    expect(itemMatchesSearchQuery(haystacks, "d0250")).toBe(true);
    expect(itemMatchesSearchQuery(haystacks, "piccolo")).toBe(true);
    expect(itemMatchesSearchQuery(haystacks, "999")).toBe(false);
  });

  it("ignore les accents (« 7 epees » ≡ « 7 Épées »)", () => {
    const haystacks = itemSearchHaystacks({
      name: "7 Épées",
      metadata: { title: "7 Épées" },
    });

    expect(itemMatchesSearchQuery(haystacks, "7 epees")).toBe(true);
    expect(itemMatchesSearchQuery(haystacks, "epees")).toBe(true);
    expect(itemMatchesSearchQuery(haystacks, "7 épées")).toBe(true);
    expect(itemMatchesSearchQuery(haystacks, "7 sabres")).toBe(false);
  });
});

describe("itemMatchesSearchQuery — volume marqueur/padding indifférents", () => {
  const naruto = itemSearchHaystacks({
    name: "Naruto Tome 01",
    metadata: { title: "Naruto Tome 01" },
  });

  it.each([
    "naruto 1",
    "naruto 01",
    "naruto vol 1",
    "naruto vol. 01",
    "naruto volume 01",
    "naruto n°01",
    "naruto n°1",
    "naruto tome 1",
    "naruto #1",
  ])("trouve « Naruto Tome 01 » via « %s »", (query) => {
    expect(itemMatchesSearchQuery(naruto, query)).toBe(true);
  });

  it("ne matche pas un autre numéro de volume", () => {
    expect(itemMatchesSearchQuery(naruto, "naruto 5")).toBe(false);
  });

  const picsou = itemSearchHaystacks({
    name: "Super Picsou Géant n°36",
    metadata: { title: "Super Picsou Géant n°36" },
  });

  it.each(["super picsou 36", "super picsou n°036", "super picsou #36"])(
    "trouve « n°36 » via « %s »",
    (query) => {
      expect(itemMatchesSearchQuery(picsou, query)).toBe(true);
    },
  );
});
