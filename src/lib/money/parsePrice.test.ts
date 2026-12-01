import { describe, expect, it } from "vitest";

import { parseEuroPriceCents } from "./parsePrice";

describe("parseEuroPriceCents", () => {
  it.each([
    ["12,50 €", 1250],
    ["12.50", 1250],
    ["Prix : 9,9 €", 990],
    ["1 234,56 €", 123456],
    ["1\u00a0234,56\u00a0€", 123456],
    ["1.234,56 €", 123456],
    ["1,234.56", 123456],
    ["45 €", 4500],
    [12.5, 1250],
  ])("%j → %d centimes", (value, cents) => {
    expect(parseEuroPriceCents(value)).toBe(cents);
  });

  it.each([null, undefined, "", "gratuit", "0,00 €", 0, -3, Number.NaN])(
    "%j → vide",
    (value) => {
      expect(
        parseEuroPriceCents(value as string | number | null),
      ).toBeUndefined();
    },
  );
});
