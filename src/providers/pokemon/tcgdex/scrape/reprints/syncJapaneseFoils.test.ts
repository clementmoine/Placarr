import { expect, it } from "vitest";

import { mergeMasks } from "./syncJapaneseFoils";

it("réunit les deux masques là où chaque langue épargne son texte", () => {
  const en = [255, 0, 255, 0];
  const fr = [255, 255, 0, 0];
  expect([...mergeMasks(en, fr)!]).toEqual([255, 255, 255, 0]);
});

it("garde le masque officiel quand les deux langues sont pareilles", () => {
  expect(mergeMasks([255, 0, 10], [255, 0, 12])).toBeNull();
});
