import { describe, expect, it } from "vitest";

import {
  createDragonBallCharacters,
  dragonBallNameKey,
} from "./characterNames";

const characters = createDragonBallCharacters({
  references: [
    { en: "Son Goku", fr: "Son Goku" },
    { en: "Frieza", fr: "Freezer" },
    { en: "Vegeta" },
    { en: "Cooler", ja: "クウラ" },
  ],
  pairs: [
    { fr: "Freezer", ja: "フリーザ" },
    { ja: "クウラ", fr: "Tyran" },
    // Deux personnages pour un même mot : on n'apprend rien.
    { fr: "Vegeta", ja: "サイヤ人" },
    { fr: "Son Goku", ja: "サイヤ人" },
  ],
});
const keys = (titles: Record<string, string>) =>
  characters.of(titles).map((one) => one.key);

describe("personnages Dragon Ball", () => {
  it("ramène les variantes d'un nom à une clé", () => {
    expect(dragonBallNameKey("Goku (singe géant)")).toBe("goku");
    expect(dragonBallNameKey("Son Goku")).toBe("goku");
    for (const name of ["C-18", "人造人間１８号", "Android 18"]) {
      expect(dragonBallNameKey(name)).toBe("android-18");
    }
  });

  it("apprend un nom par une carte bilingue, dans les deux sens", () => {
    expect(keys({ ja: "フリーザ" })).toEqual(["frieza"]);
    expect(keys({ fr: "Tyran" })).toEqual(["cooler"]);
    expect(keys({ ja: "サイヤ人" })).toEqual([]);
  });

  it("sépare un duo, jamais une phrase", () => {
    expect(keys({ fr: "Vegeta et Freezer" })).toEqual(["vegeta", "frieza"]);
    expect(keys({ fr: "Vegeta et son armée" })).toEqual([]);
    expect(characters.of({ fr: "Vegeta" })[0]!.basis).toBe("deduced");
  });
});
