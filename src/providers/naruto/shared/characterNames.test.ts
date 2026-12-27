import { describe, expect, it } from "vitest";

import { createNarutoCharacters } from "./characterNames";

const characters = createNarutoCharacters([
  { ja: "うちはサスケ", fr: "Sasuke Uchiwa", it: "Sasuke Uchiha" },
  { fr: "Sasuke Uchiwa", en: "Sasuke Uchiha" },
  { ja: "砂瀑の我愛羅", fr: "Gaara" },
  { en: "Gaara of the Desert" },
  { ja: "ロック・リー", fr: "Rock Lee" },
  { en: "ROCK LEE" },
  { en: "Rock Lee" },
  // Série 24 : sous un même numéro, deux cartes différentes.
  { fr: "Temari", en: "Kidomaru" },
  { en: "Temari" },
  { en: "Might Guy" },
  { ja: "マイト・ガイ", fr: "Gaï Maito" },
]);
const keys = (titles: Record<string, string>) =>
  characters
    .of(titles)
    .map(({ key, basis, confidence }) => [key, basis, confidence]);

describe("createNarutoCharacters", () => {
  it.each([
    [{ ja: "うちはサスケ" }, [["sasuke-uchiha", "source", 0.95]]],
    [{ fr: "Sasuke Uchiwa" }, [["sasuke-uchiha", "source", 0.95]]],
    [{ ja: "ロック･リー" }, [["rock-lee", "source", 0.95]]],
    [{ en: "Sasuke Uchiha (Childhood)" }, [["sasuke-uchiha", "deduced", 0.9]]],
    [{ en: "Gaara of the Desert" }, [["gaara", "deduced", 0.9]]],
    [{ ja: "砂瀑の我愛羅" }, [["gaara", "deduced", 0.9]]],
    [
      { ja: "うちはサスケ＆ロック・リー" },
      [
        ["sasuke-uchiha", "deduced", 0.8],
        ["rock-lee", "deduced", 0.8],
      ],
    ],
    [{ en: "Rock Lee & Inconnu" }, [["rock-lee", "deduced", 0.8]]],
    [{ fr: "Gaï Maito" }, [["might-guy", "deduced", 0.9]]],
    [{ ja: "マイト・ガイ" }, [["might-guy", "source", 0.95]]],
    [{ en: "Inconnu" }, []],
  ])("%j", (titles, expected) => {
    expect(keys(titles as Record<string, string>)).toEqual(expected);
  });

  it("ne relie rien quand deux langues nomment deux personnages", () => {
    expect(keys({ fr: "Temari", en: "Kidomaru" })).toEqual([]);
    expect(keys({ fr: "Temari" })).toEqual([["temari", "source", 0.95]]);
  });

  it("préfère un nom écrit normalement et garde chaque langue", () => {
    expect(characters.of({ en: "ROCK LEE" })[0]!.label).toEqual({
      en: "Rock Lee",
      fr: "Rock Lee",
      ja: "ロック・リー",
    });
  });

  it("rapproche un prénom seul, sauf s'il désigne deux personnages", () => {
    const people = createNarutoCharacters([
      { en: "Sakura Haruno" },
      { en: "Inner Sakura" },
      { en: "Sasuke Uchiha" },
      { en: "Itachi Uchiha" },
      { en: "Might Guy" },
    ]);
    const keys = (en: string) => people.loosely({ en }).map((one) => one.key);
    expect(keys("Sakura")).toEqual(["sakura-haruno"]);
    expect(keys("Gaï")).toEqual(["might-guy"]);
    expect(keys("Uchiha")).toEqual([]);
    expect(keys("Sakura & SASUKE")).toEqual(["sakura-haruno", "sasuke-uchiha"]);
    expect(keys("Sarada Uchiha")).toEqual(["sarada-uchiha"]);
    expect(keys("Sakura the Great")).toEqual([]);
  });
});
