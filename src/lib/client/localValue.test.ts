import { afterEach, describe, expect, it, vi } from "vitest";

import { readLocalValue, writeLocalValue } from "./localValue";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("readLocalValue / writeLocalValue", () => {
  it("lit, écrit et efface une valeur", () => {
    vi.stubGlobal("window", { localStorage: memoryStorage() });
    expect(readLocalValue("k")).toBeNull();
    expect(writeLocalValue("k", "1")).toBe(true);
    expect(readLocalValue("k")).toBe("1");
    expect(writeLocalValue("k", null)).toBe(true);
    expect(readLocalValue("k")).toBeNull();
  });

  it("rend null hors navigateur", () => {
    vi.stubGlobal("window", undefined);
    expect(readLocalValue("k")).toBeNull();
    expect(writeLocalValue("k", "1")).toBe(false);
  });

  it("avale les refus du stockage (navigation privée, quota)", () => {
    const refusing = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
      removeItem: () => {
        throw new Error("SecurityError");
      },
    };
    vi.stubGlobal("window", { localStorage: refusing });
    expect(readLocalValue("k")).toBeNull();
    expect(writeLocalValue("k", "1")).toBe(false);
  });
});
