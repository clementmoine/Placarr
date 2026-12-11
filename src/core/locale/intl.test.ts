import { describe, expect, it } from "vitest";

import { formatAppDate, formatAppNumber, intlLocale } from "./intl";

describe("intlLocale", () => {
  it("donne une seule locale Intl par langue de l'app", () => {
    expect(intlLocale("fr")).toBe("fr-FR");
    expect(intlLocale("en")).toBe("en-GB");
    // Une locale déjà régionale garde sa langue, pas sa région.
    expect(intlLocale("en-US")).toBe("en-GB");
    expect(intlLocale("fr-CA")).toBe("fr-FR");
    expect(intlLocale(undefined)).toBe("fr-FR");
  });
});

describe("formatAppDate", () => {
  const date = "2026-12-11T09:00:00.000Z";

  it("formate une date dans la langue de l'app, en toutes lettres par défaut", () => {
    expect(formatAppDate(date, "fr")).toBe("11 décembre 2026");
    expect(formatAppDate(date, "en")).toBe("11 December 2026");
  });

  it("accepte d'autres options et rend null pour une date illisible", () => {
    expect(formatAppDate(date, "en", { day: "numeric", month: "short" })).toBe(
      "11 Dec",
    );
    expect(formatAppDate("pas une date", "fr")).toBeNull();
    expect(formatAppDate(null, "fr")).toBeNull();
  });
});

describe("formatAppNumber", () => {
  it("groupe les milliers selon la langue", () => {
    expect(formatAppNumber(1234567, "en")).toBe("1,234,567");
    expect(formatAppNumber(1234567, "fr")).toBe("1 234 567");
  });
});
