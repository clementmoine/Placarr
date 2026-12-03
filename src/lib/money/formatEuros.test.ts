import { describe, expect, it } from "vitest";

import { formatEuroCents } from "./formatEuros";

const nbsp = (s: string) => s.replace(/[  ]/g, " ");

describe("formatEuroCents", () => {
  it("formate selon la locale", () => {
    expect(nbsp(formatEuroCents(1250, "fr-FR"))).toBe("12,50 €");
    expect(formatEuroCents(1250, "en-GB")).toBe("€12.50");
  });

  it("masque les centimes d'un montant rond quand demandé", () => {
    expect(nbsp(formatEuroCents(1200, "fr-FR", { trimRoundCents: true }))).toBe(
      "12 €",
    );
    expect(nbsp(formatEuroCents(1250, "fr-FR", { trimRoundCents: true }))).toBe(
      "12,50 €",
    );
  });

  it("arrondit à l'euro quand demandé", () => {
    expect(nbsp(formatEuroCents(1250, "fr-FR", { wholeEuros: true }))).toBe(
      "13 €",
    );
  });
});
