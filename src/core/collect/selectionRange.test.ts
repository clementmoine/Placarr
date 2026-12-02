import { describe, expect, it } from "vitest";

import { itemIdsInVisibleRange, selectionAfterClick } from "./selectionRange";

describe("itemIdsInVisibleRange", () => {
  const ids = ["a", "b", "c", "d", "e"];

  it("selects the inclusive range between two anchors", () => {
    expect(itemIdsInVisibleRange(ids, "b", "d")).toEqual(["b", "c", "d"]);
    expect(itemIdsInVisibleRange(ids, "d", "b")).toEqual(["b", "c", "d"]);
  });

  it("returns a single id when both ends match", () => {
    expect(itemIdsInVisibleRange(ids, "c", "c")).toEqual(["c"]);
  });

  it("falls back to the clicked id when the anchor is missing", () => {
    expect(itemIdsInVisibleRange(ids, "missing", "c")).toEqual(["c"]);
  });

  it("returns empty when the clicked id is not in the list", () => {
    expect(itemIdsInVisibleRange(ids, "a", "missing")).toEqual([]);
  });
});

describe("selectionAfterClick", () => {
  const ids = ["a", "b", "c", "d"];

  it("un clic bascule la tuile et pose l'ancre", () => {
    const first = selectionAfterClick(new Set(), null, "b", ids);
    expect([...first.selected]).toEqual(["b"]);
    expect(first.anchorId).toBe("b");
    expect([
      ...selectionAfterClick(first.selected, "b", "b", ids).selected,
    ]).toEqual([]);
  });

  it("Maj+clic ajoute la plage depuis l'ancre sans la déplacer", () => {
    const next = selectionAfterClick(new Set(["b"]), "b", "d", ids, true);
    expect([...next.selected].sort()).toEqual(["b", "c", "d"]);
    expect(next.anchorId).toBe("b");
  });

  it("Maj+clic sans ancre bascule simplement", () => {
    const next = selectionAfterClick(new Set(), null, "c", ids, true);
    expect([...next.selected]).toEqual(["c"]);
  });
});
