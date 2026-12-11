import { afterEach, describe, expect, it, vi } from "vitest";

import { pageVisibleSnapshot, subscribePageVisible } from "./usePageVisible";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("visibilité de la page", () => {
  it("dit si la page est au premier plan", () => {
    vi.stubGlobal("document", { visibilityState: "visible" });
    expect(pageVisibleSnapshot()).toBe(true);
    vi.stubGlobal("document", { visibilityState: "hidden" });
    expect(pageVisibleSnapshot()).toBe(false);
  });

  it("prévient au changement et se désabonne", () => {
    const listeners = new Set<() => void>();
    vi.stubGlobal("document", {
      visibilityState: "visible",
      addEventListener: (_: string, fn: () => void) => listeners.add(fn),
      removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
    });
    const onChange = vi.fn();
    const unsubscribe = subscribePageVisible(onChange);
    for (const fn of listeners) fn();
    expect(onChange).toHaveBeenCalledTimes(1);
    unsubscribe();
    expect(listeners.size).toBe(0);
  });
});
