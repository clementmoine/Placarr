import { expect, it } from "vitest";

import { sharesCardNumbers } from "./localeNumbering";

it("sépare une langue qui a sa propre numérotation", () => {
  expect(sharesCardNumbers(["ja"], "ja", "fr")).toBe(false);
  expect(sharesCardNumbers(["ja"], "EN", "JA")).toBe(false);
  expect(sharesCardNumbers(["ja"], "ja", "ja")).toBe(true);
  expect(sharesCardNumbers(["ja"], "fr", "en")).toBe(true);
});

it("ne sépare rien quand le pack ne déclare rien", () => {
  expect(sharesCardNumbers(undefined, "ja", "fr")).toBe(true);
});
