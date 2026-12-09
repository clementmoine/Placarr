"use client";

import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  type TouchEvent,
} from "react";

import { compareTitlesForSort } from "@/core/enrich/titles/sort";
import { shouldIgnoreItemSiblingNavigation } from "@/lib/client/itemSiblingNavigation";
import { itemPath } from "@/lib/routing/slugs";
import type { Item } from "@/generated/prisma/browser";
import type { ShelfWithItems } from "@/types/shelves";

/**
 * Navigation entre les objets d'une même étagère depuis la fiche : liens
 * précédent / suivant (en boucle, ordre alphabétique), flèches du clavier et
 * glissé horizontal. Coupée quand une fenêtre (édition, zoom) est ouverte.
 */
export function useShelfSiblingNavigation({
  shelf,
  item,
  isDetailOverlayOpen,
}: {
  shelf: ShelfWithItems | null | undefined;
  item: Pick<Item, "id"> | null | undefined;
  isDetailOverlayOpen: boolean;
}) {
  const router = useRouter();
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const shelfItems = useMemo(
    () =>
      ((shelf?.items || []) as Item[])
        .filter((shelfItem) => shelfItem.id)
        .sort((a, b) => compareTitlesForSort(a.name, b.name)),
    [shelf?.items],
  );

  const currentItemIndex = useMemo(() => {
    if (!item?.id || shelfItems.length === 0) return -1;
    return shelfItems.findIndex((shelfItem) => shelfItem.id === item.id);
  }, [item, shelfItems]);

  const hasSiblingNavigation =
    shelfItems.length > 1 && currentItemIndex >= 0 && Boolean(shelf);
  const previousShelfItem = hasSiblingNavigation
    ? shelfItems[(currentItemIndex - 1 + shelfItems.length) % shelfItems.length]
    : null;
  const nextShelfItem = hasSiblingNavigation
    ? shelfItems[(currentItemIndex + 1) % shelfItems.length]
    : null;
  const previousItemHref =
    shelf && previousShelfItem ? itemPath(shelf, previousShelfItem) : null;
  const nextItemHref =
    shelf && nextShelfItem ? itemPath(shelf, nextShelfItem) : null;

  const navigateToSibling = useCallback(
    (href?: string | null) => {
      if (!href) return;
      router.push(href);
    },
    [router],
  );

  useEffect(() => {
    if (isDetailOverlayOpen || !previousItemHref || !nextItemHref) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        shouldIgnoreItemSiblingNavigation(event.target)
      ) {
        return;
      }

      if (event.key === "ArrowLeft") {
        event.preventDefault();
        navigateToSibling(previousItemHref);
      }

      if (event.key === "ArrowRight") {
        event.preventDefault();
        navigateToSibling(nextItemHref);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isDetailOverlayOpen, navigateToSibling, nextItemHref, previousItemHref]);

  const handleTouchStart = useCallback(
    (event: TouchEvent<HTMLDivElement>) => {
      if (
        !previousItemHref ||
        !nextItemHref ||
        isDetailOverlayOpen ||
        event.touches.length !== 1 ||
        shouldIgnoreItemSiblingNavigation(event.target)
      ) {
        touchStartRef.current = null;
        return;
      }

      const touch = event.touches[0];
      touchStartRef.current = { x: touch.clientX, y: touch.clientY };
    },
    [isDetailOverlayOpen, nextItemHref, previousItemHref],
  );

  const handleTouchEnd = useCallback(
    (event: TouchEvent<HTMLDivElement>) => {
      const start = touchStartRef.current;
      touchStartRef.current = null;
      if (
        !start ||
        isDetailOverlayOpen ||
        !previousItemHref ||
        !nextItemHref ||
        shouldIgnoreItemSiblingNavigation(event.target)
      ) {
        return;
      }

      const touch = event.changedTouches[0];
      if (!touch) return;

      const deltaX = touch.clientX - start.x;
      const deltaY = touch.clientY - start.y;
      const absX = Math.abs(deltaX);
      const absY = Math.abs(deltaY);

      if (absX < 80 || absX < absY * 1.5) return;

      navigateToSibling(deltaX < 0 ? nextItemHref : previousItemHref);
    },
    [isDetailOverlayOpen, navigateToSibling, nextItemHref, previousItemHref],
  );

  return {
    hasSiblingNavigation,
    previousShelfItem,
    nextShelfItem,
    previousItemHref,
    nextItemHref,
    handleTouchStart,
    handleTouchEnd,
  };
}
