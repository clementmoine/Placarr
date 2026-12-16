import { describe, expect, it } from "vitest";

import { backgroundWorkRetryDelayMs } from "./retryDelay";

const noJitter = () => 0;
const fullJitter = () => 1;

describe("backgroundWorkRetryDelayMs", () => {
  it("croît d'un facteur quatre à chaque essai", () => {
    expect(backgroundWorkRetryDelayMs(1, noJitter)).toBe(15_000);
    expect(backgroundWorkRetryDelayMs(2, noJitter)).toBe(60_000);
    expect(backgroundWorkRetryDelayMs(3, noJitter)).toBe(240_000);
  });

  it("plafonne à quatre minutes, même après de nombreux essais", () => {
    expect(backgroundWorkRetryDelayMs(4, noJitter)).toBe(240_000);
    expect(backgroundWorkRetryDelayMs(5_000, noJitter)).toBe(240_000);
  });

  it("ajoute au plus 20 % d'aléa, jamais en dessous du délai de base", () => {
    expect(backgroundWorkRetryDelayMs(1, fullJitter)).toBe(18_000);
    expect(backgroundWorkRetryDelayMs(3, fullJitter)).toBe(288_000);
    expect(backgroundWorkRetryDelayMs(2, () => 0.5)).toBe(66_000);
  });

  it("traite un compteur nul ou négatif comme un premier essai", () => {
    expect(backgroundWorkRetryDelayMs(0, noJitter)).toBe(15_000);
    expect(backgroundWorkRetryDelayMs(-2, noJitter)).toBe(15_000);
  });
});
