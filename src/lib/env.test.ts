import { afterEach, describe, expect, it, vi } from "vitest";

import {
  hasEnv,
  readEnv,
  readEnvFlag,
  readEnvNumber,
  readEnvNumberOrNull,
} from "@/lib/env";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("readEnv", () => {
  it("nettoie la valeur et traite le vide comme absent", () => {
    vi.stubEnv("PLACARR_TEST_A", "  valeur  ");
    vi.stubEnv("PLACARR_TEST_B", "   ");
    expect(readEnv("PLACARR_TEST_A")).toBe("valeur");
    expect(readEnv("PLACARR_TEST_B")).toBeUndefined();
    expect(readEnv("PLACARR_TEST_ABSENT")).toBeUndefined();
  });

  it("lit les alias dans l'ordre, la première valeur renseignée gagne", () => {
    vi.stubEnv("PLACARR_TEST_NEW", "");
    vi.stubEnv("PLACARR_TEST_OLD", "ancien");
    expect(readEnv(["PLACARR_TEST_NEW", "PLACARR_TEST_OLD"])).toBe("ancien");
  });

  it("relit la valeur à chaque appel", () => {
    vi.stubEnv("PLACARR_TEST_A", "un");
    expect(readEnv("PLACARR_TEST_A")).toBe("un");
    vi.stubEnv("PLACARR_TEST_A", "deux");
    expect(readEnv("PLACARR_TEST_A")).toBe("deux");
  });
});

describe("hasEnv", () => {
  it("exige chaque variable renseignée", () => {
    vi.stubEnv("PLACARR_TEST_A", "x");
    vi.stubEnv("PLACARR_TEST_B", " ");
    expect(hasEnv(["PLACARR_TEST_A"])).toBe(true);
    expect(hasEnv(["PLACARR_TEST_A", "PLACARR_TEST_B"])).toBe(false);
  });
});

describe("readEnvFlag", () => {
  it.each([
    ["1", true],
    ["TRUE", true],
    ["yes", true],
    ["on", true],
    ["0", false],
    ["false", false],
    ["no", false],
    ["Off", false],
  ])("%s → %s", (value, expected) => {
    vi.stubEnv("PLACARR_TEST_FLAG", value);
    expect(readEnvFlag("PLACARR_TEST_FLAG", !expected)).toBe(expected);
  });

  it("garde la valeur par défaut si absente ou illisible", () => {
    vi.stubEnv("PLACARR_TEST_FLAG", "peut-être");
    expect(readEnvFlag("PLACARR_TEST_FLAG", true)).toBe(true);
    expect(readEnvFlag("PLACARR_TEST_ABSENT", false)).toBe(false);
  });

  it("passe à l'alias suivant quand le premier est absent", () => {
    vi.stubEnv("PLACARR_TEST_OLD", "0");
    expect(readEnvFlag(["PLACARR_TEST_NEW", "PLACARR_TEST_OLD"], true)).toBe(
      false,
    );
  });
});

describe("readEnvNumber", () => {
  it("lit un entier strictement positif par défaut", () => {
    vi.stubEnv("PLACARR_TEST_N", "42");
    expect(readEnvNumber("PLACARR_TEST_N", 7)).toBe(42);
    vi.stubEnv("PLACARR_TEST_N", "0");
    expect(readEnvNumber("PLACARR_TEST_N", 7)).toBe(7);
    vi.stubEnv("PLACARR_TEST_N", "abc");
    expect(readEnvNumber("PLACARR_TEST_N", 7)).toBe(7);
  });

  it("accepte zéro avec min: 0", () => {
    vi.stubEnv("PLACARR_TEST_N", "0");
    expect(readEnvNumber("PLACARR_TEST_N", 7, { min: 0 })).toBe(0);
  });

  it("garde les décimales avec integer: false", () => {
    vi.stubEnv("PLACARR_TEST_N", "1.5");
    expect(readEnvNumber("PLACARR_TEST_N", 7, { integer: false })).toBe(1.5);
    expect(readEnvNumber("PLACARR_TEST_N", 7)).toBe(1);
  });

  it("saute un alias invalide", () => {
    vi.stubEnv("PLACARR_TEST_NEW", "-3");
    vi.stubEnv("PLACARR_TEST_OLD", "9");
    expect(readEnvNumberOrNull(["PLACARR_TEST_NEW", "PLACARR_TEST_OLD"])).toBe(
      9,
    );
    expect(readEnvNumberOrNull("PLACARR_TEST_ABSENT")).toBeNull();
  });
});
