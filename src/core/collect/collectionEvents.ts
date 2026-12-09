export type CollectionItemChange = {
  itemId: string;
  shelfId: string;
  itemSlug: string | null;
  shelfSlug: string | null;
};

export function parseCollectionItemChange(
  value: string,
): CollectionItemChange | null {
  try {
    const event = JSON.parse(value);
    if (
      typeof event?.itemId !== "string" ||
      !event.itemId ||
      typeof event.shelfId !== "string" ||
      !event.shelfId ||
      (event.itemSlug !== null && typeof event.itemSlug !== "string") ||
      (event.shelfSlug !== null && typeof event.shelfSlug !== "string")
    )
      return null;
    return event;
  } catch {
    return null;
  }
}
