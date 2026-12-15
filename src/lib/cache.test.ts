import { afterEach, describe, expect, it, vi } from "vitest";

import { createTtlCache } from "@/lib/cache";

afterEach(() => {
  vi.useRealTimers();
});

describe("createTtlCache", () => {
  it("rend une valeur jusqu'à son expiration", () => {
    vi.useFakeTimers();
    const cache = createTtlCache<string>({ ttlMs: 1_000, max: 10 });
    cache.set("a", "un");
    vi.advanceTimersByTime(999);
    expect(cache.get("a")).toBe("un");
    vi.advanceTimersByTime(2);
    expect(cache.get("a")).toBeUndefined();
    expect(cache.has("a")).toBe(false);
  });

  it("garde une valeur null, distincte d'une absence", () => {
    const cache = createTtlCache<string | null>({ ttlMs: 1_000, max: 10 });
    cache.set("vide", null);
    expect(cache.get("vide")).toBeNull();
    expect(cache.get("absent")).toBeUndefined();
  });

  it("ne dépasse jamais sa taille maximale", () => {
    const cache = createTtlCache<number>({ ttlMs: 60_000, max: 3 });
    for (let i = 0; i < 10; i += 1) cache.set(`k${i}`, i);
    expect(cache.size).toBe(3);
    expect(cache.get("k0")).toBeUndefined();
    expect(cache.get("k9")).toBe(9);
  });

  it("accepte une durée de vie propre à une entrée", () => {
    vi.useFakeTimers();
    const cache = createTtlCache<string>({ ttlMs: 60_000, max: 10 });
    cache.set("court", "x", 100);
    vi.advanceTimersByTime(101);
    expect(cache.get("court")).toBeUndefined();
  });

  it("lit l'heure à chaque appel, même après un retour aux vrais minuteurs", () => {
    const cache = createTtlCache<number>({ ttlMs: 60_000, max: 10 });
    vi.useFakeTimers();
    cache.set("a", 1);
    vi.advanceTimersByTime(5 * 60_000);
    cache.get("a");
    // Un minuteur interne en attente serait abandonné ici, l'heure resterait
    // figée cinq minutes dans le futur.
    vi.useRealTimers();
    vi.useFakeTimers();
    cache.set("b", 2, 30_000);
    expect(cache.get("b")).toBe(2);
    vi.useRealTimers();
  });
});
