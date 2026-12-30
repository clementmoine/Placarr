import { expect, it } from "vitest";

import {
  compareNumberedPrints,
  numberedPrintRef,
  numberingLanguage,
  parseNumberedPrintRef,
  sharesCardNumbers,
} from "./localeNumbering";

it("sépare une langue qui a sa propre numérotation", () => {
  expect(sharesCardNumbers(["ja"], "ja", "fr")).toBe(false);
  expect(sharesCardNumbers(["ja"], "EN", "JA")).toBe(false);
  expect(sharesCardNumbers(["ja"], "ja", "ja")).toBe(true);
  expect(sharesCardNumbers(["ja"], "fr", "en")).toBe(true);
});

it("ne sépare rien quand le pack ne déclare rien", () => {
  expect(sharesCardNumbers(undefined, "ja", "fr")).toBe(true);
});

it("nomme la langue seulement si elle a sa propre numérotation", () => {
  expect(numberingLanguage(["ja"], " JA ")).toBe("ja");
  expect(numberingLanguage(["ja"], "fr")).toBeNull();
  expect(numberingLanguage(undefined, "ja")).toBeNull();
  expect(numberingLanguage(["ja"], null)).toBeNull();
});

it("distingue deux cartes de la même clé, et les range côte à côte", () => {
  const ref = numberedPrintRef("jeu:1-2", "ja");
  expect(parseNumberedPrintRef(ref)).toEqual({
    printKey: "jeu:1-2",
    language: "ja",
  });
  expect(parseNumberedPrintRef("jeu:1-2")).toEqual({
    printKey: "jeu:1-2",
    language: null,
  });
  expect(["jeu:1-10", ref, "jeu:1-2"].sort(compareNumberedPrints)).toEqual([
    "jeu:1-2",
    ref,
    "jeu:1-10",
  ]);
});
