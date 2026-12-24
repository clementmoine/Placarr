import { describe, expect, it } from "vitest";

import { mcdoSetLanguage, tcgdexMcdoPriceTargets } from "./tcgdexMcdoPrices";

describe("tcgdexMcdoPriceTargets", () => {
  it("covers PokéCardex McDo years including 2011bw / 2012bw", () => {
    const targets = tcgdexMcdoPriceTargets();
    const ids = targets.map((t) => t.setId);
    expect(ids).toEqual(
      expect.arrayContaining(["2011bw", "2012bw", "2023sv", "2024sv"]),
    );
    expect(targets.find((t) => t.setId === "2011bw")?.cardCount).toBe(12);
    expect(targets.find((t) => t.setId === "2012bw")?.cardCount).toBe(12);
  });
});

describe("mcdoSetLanguage", () => {
  const sets = {
    fr: new Set(["2017sm", "2018sm-fr"]),
    en: new Set(["2017sm", "2018sm"]),
  };
  it("demande en anglais un set qui n'existe pas en français", () => {
    expect(mcdoSetLanguage("2017sm", "fr", sets)).toBe("fr");
    expect(mcdoSetLanguage("2018sm-fr", "fr", sets)).toBe("fr");
    expect(mcdoSetLanguage("2018sm", "fr", sets)).toBe("en");
  });
  it("garde la langue demandée quand le catalogue est vide", () => {
    expect(mcdoSetLanguage("2018sm", "fr", {})).toBe("fr");
  });
});
