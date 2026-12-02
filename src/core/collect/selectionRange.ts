/**
 * Contiguous IDs between two anchors in the currently visible order
 * (inclusive). Used for Shift+click multi-select on collection grids.
 */
export function itemIdsInVisibleRange(
  orderedIds: readonly string[],
  fromId: string,
  toId: string,
): string[] {
  if (fromId === toId) return [toId];

  const fromIndex = orderedIds.indexOf(fromId);
  const toIndex = orderedIds.indexOf(toId);
  if (toIndex < 0) return [];
  if (fromIndex < 0) return [toId];

  const start = Math.min(fromIndex, toIndex);
  const end = Math.max(fromIndex, toIndex);
  return orderedIds.slice(start, end + 1);
}

/**
 * Sélection après un clic sur une tuile : Maj+clic ajoute la plage visible
 * depuis l'ancre (l'ancre ne bouge pas) ; un clic simple bascule la tuile et
 * devient la nouvelle ancre.
 */
export function selectionAfterClick(
  current: ReadonlySet<string>,
  anchorId: string | null,
  itemId: string,
  orderedIds: readonly string[],
  shiftKey = false,
): { selected: Set<string>; anchorId: string } {
  if (shiftKey && anchorId) {
    const range = itemIdsInVisibleRange(orderedIds, anchorId, itemId);
    if (range.length > 0) {
      return { selected: new Set([...current, ...range]), anchorId };
    }
  }
  const selected = new Set(current);
  if (selected.has(itemId)) selected.delete(itemId);
  else selected.add(itemId);
  return { selected, anchorId: itemId };
}
