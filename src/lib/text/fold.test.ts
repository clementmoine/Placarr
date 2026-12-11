import { describe, expect, it } from "vitest";

import {
  foldDiacritics,
  searchableText,
  textMatchKey,
  titleComparisonKey,
} from "./fold";

describe("foldDiacritics", () => {
  it("retire les accents sans toucher au reste", () => {
    expect(foldDiacritics("Pokémon Écarlate — Noël")).toBe(
      "Pokemon Ecarlate — Noel",
    );
  });
});

describe("searchableText", () => {
  it("donne la forme de recherche", () => {
    expect(searchableText("  Hôtel Giant: DS!  ")).toBe("hotel giant ds");
  });
});

describe("foldMarks", () => {
  it("retire aussi les marques non latines", async () => {
    const { foldMarks } = await import("./fold");
    expect(foldMarks("Pokémon が")).toBe("Pokemon か");
    expect(foldDiacritics("が")).toBe("が");
  });
});

describe("foldCompatMarks", () => {
  it("décompose aussi les formes de compatibilité avant de retirer les marques", async () => {
    const { foldCompatMarks, foldMarks } = await import("./fold");
    expect(
      foldCompatMarks("\uFB01nal \uFF30\uFF4F\uFF4Bémon\u00B2 \u304C"),
    ).toBe("final Pokemon2 \u304B");
    expect(foldMarks("\uFB01")).toBe("\uFB01");
  });
});

describe("Unicode title keys", () => {
  it("equates case, Latin accents, apostrophes and fullwidth numbers", () => {
    expect(textMatchKey("L’Été — Tome ０４")).toBe(
      textMatchKey("l'ete tome 04"),
    );
    expect(textMatchKey("L’Été — Tome ０４")).not.toBe(
      textMatchKey("l'ete tome 05"),
    );
    expect(titleComparisonKey("Pokémon Ｒ＆Ｂ ０２")).toBe(
      "pokemon r and b 02",
    );
  });

  it("preserves Japanese voicing across canonical and width variants", () => {
    expect(titleComparisonKey("か\u3099 ０２")).toBe("が 02");
    expect(textMatchKey("ｶﾞ")).toBe(textMatchKey("ガ"));
    expect(textMatchKey("か")).not.toBe(textMatchKey("が"));
    expect(titleComparisonKey("ロックマン")).not.toBe(
      titleComparisonKey("ポケモン"),
    );
  });

  it("retains non-Latin vowel signs with their letters", () => {
    expect(textMatchKey("किताब")).toBe("किताब");
    expect(textMatchKey("किताब")).not.toBe(textMatchKey("कतब"));
    expect(textMatchKey("❤️")).toBe("");
  });
});
