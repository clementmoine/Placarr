import { describe, expect, it } from "vitest";

import {
  calendarMonthTerms,
  isoDate,
  isoDayNumber,
  monthFromName,
  parseNumericDate,
  parseReleaseDate,
  parseTextDate,
} from "./dates";

describe("isoDate", () => {
  it("compose une date ISO et refuse une date impossible", () => {
    expect(isoDate(2020, 3, 1)).toBe("2020-03-01");
    expect(isoDate(2021, 2, 29)).toBeUndefined();
    expect(isoDate(2020, 13, 1)).toBeUndefined();
  });
});

describe("monthFromName", () => {
  it("reconnaît les mois longs et abrégés, accents et points compris", () => {
    expect(monthFromName("février")).toBe(2);
    expect(monthFromName("fevr.")).toBe(2);
    expect(monthFromName("Déc")).toBe(12);
    expect(monthFromName("sept")).toBe(9);
    expect(monthFromName("March")).toBe(3);
    expect(monthFromName("Mar.")).toBe(3);
    expect(monthFromName("mai")).toBe(5);
    expect(monthFromName("May")).toBe(5);
  });

  it("refuse un préfixe ambigu ou un mot quelconque", () => {
    expect(monthFromName("jui")).toBeNull();
    expect(monthFromName("ju")).toBeNull();
    expect(monthFromName("tome")).toBeNull();
  });

  it("se limite aux langues demandées", () => {
    expect(monthFromName("août", ["en"])).toBeNull();
    expect(monthFromName("août", ["fr"])).toBe(8);
  });
});

describe("parseNumericDate", () => {
  it("lit jour / mois / année avec les séparateurs courants", () => {
    expect(parseNumericDate("12/03/2020")).toBe("2020-03-12");
    expect(parseNumericDate("1.3.2020")).toBe("2020-03-01");
    expect(parseNumericDate("01-03-2020")).toBe("2020-03-01");
    expect(parseNumericDate("03/12/2020", "mdy")).toBe("2020-03-12");
    expect(parseNumericDate("31/02/2020")).toBeUndefined();
    expect(parseNumericDate("vers 2020")).toBeUndefined();
  });
});

describe("parseTextDate", () => {
  it("lit les dates en toutes lettres en français et en anglais", () => {
    expect(parseTextDate("12 mars 2020")).toBe("2020-03-12");
    expect(parseTextDate("1er août 2019")).toBe("2019-08-01");
    expect(parseTextDate("5 déc. 2018")).toBe("2018-12-05");
    expect(parseTextDate("March 12, 2020")).toBe("2020-03-12");
    expect(parseTextDate("12 Mar 2010")).toBe("2010-03-12");
    expect(parseTextDate("Sortie le 7 juillet 2021 en France")).toBe(
      "2021-07-07",
    );
  });

  it("ne dépend pas du fuseau horaire", () => {
    expect(parseTextDate("1 January 2010")).toBe("2010-01-01");
  });

  it("rend undefined sans jour, mois et année lisibles", () => {
    expect(parseTextDate("mars 2020")).toBeUndefined();
    expect(parseTextDate("12 truc 2020")).toBeUndefined();
    expect(parseTextDate("N/A")).toBeUndefined();
  });
});

describe("parseReleaseDate", () => {
  it("garde la précision d'une date ISO", () => {
    expect(parseReleaseDate("2020-03-12T00:00:00Z")).toBe("2020-03-12");
    expect(parseReleaseDate("2020-03")).toBe("2020-03");
    expect(parseReleaseDate("2020")).toBe("2020");
  });

  it("essaie ensuite les formes numériques puis en toutes lettres", () => {
    expect(parseReleaseDate("12/03/2020")).toBe("2020-03-12");
    expect(parseReleaseDate("12 mars 2020")).toBe("2020-03-12");
    expect(parseReleaseDate("bientôt")).toBeUndefined();
    expect(parseReleaseDate(null)).toBeUndefined();
  });
});

describe("calendarMonthTerms", () => {
  it("donne les noms de mois longs, avec et sans accents", () => {
    const terms = calendarMonthTerms(["fr", "en"]);
    for (const word of ["janvier", "février", "fevrier", "août", "aout"]) {
      expect(terms).toContain(word);
    }
    for (const word of ["january", "may", "december"]) {
      expect(terms).toContain(word);
    }
    expect(terms).toHaveLength(new Set(terms).size);
  });
});

describe("isoDayNumber", () => {
  it("rend le numéro de jour UTC d'une date complète, sinon null", () => {
    expect(isoDayNumber("1970-01-02")).toBe(1);
    expect(isoDayNumber("2017-07-28")).toBe(Date.UTC(2017, 6, 28) / 86_400_000);
    expect(isoDayNumber("2017-07")).toBeNull();
    expect(isoDayNumber("2017-02-30")).toBeNull();
    expect(isoDayNumber(null)).toBeNull();
  });
});
