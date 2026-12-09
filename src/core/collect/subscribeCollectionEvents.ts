import type { Query, QueryClient } from "@tanstack/react-query";

import { itemSlugLookupVariants } from "@/lib/routing/slugs";
import {
  parseCollectionItemChange,
  type CollectionItemChange,
} from "./collectionEvents";

const collectionRoots = new Set([
  "shelves",
  "searchItems",
  "collectionItems",
  "recentItems",
  "backgroundJobs",
]);

function matchesCollectionQuery(
  query: Query,
  changes: CollectionItemChange[],
  resync: boolean,
): boolean {
  const [root, shelfKey, segment, itemKey] = query.queryKey;
  if (typeof root !== "string") return false;
  if (collectionRoots.has(root)) return true;

  const detail =
    root === "item" ||
    (root === "shelf" && segment === "items" && query.queryKey.length === 4);
  const shelfList = root === "shelf" && query.queryKey.length <= 3;
  if (!detail && !shelfList) return false;
  if (resync) return true;

  const data = query.state.data as
    { id?: string; shelfId?: string } | undefined;
  return changes.some((change) => {
    const shelfMatches =
      shelfKey === change.shelfId || shelfKey === change.shelfSlug;
    if (shelfList) return shelfMatches || data?.id === change.shelfId;
    if (data?.id === change.itemId) return true;
    if (root === "item") return shelfKey === change.itemId;
    if (!shelfMatches && data?.shelfId !== change.shelfId) return false;
    return (
      itemKey === change.itemId ||
      (typeof itemKey === "string" &&
        change.itemSlug !== null &&
        itemSlugLookupVariants(itemKey).includes(change.itemSlug))
    );
  });
}

export function subscribeCollectionEvents(
  queryClient: QueryClient,
  setConnected: (connected: boolean) => void,
): () => void {
  const source = new EventSource("/api/collection-events");
  const changes = new Map<string, CollectionItemChange>();
  let connected = false;
  let active = true;
  let resync = false;
  let flushing = false;
  let batch: ReturnType<typeof setTimeout> | undefined;
  let watchdog: ReturnType<typeof setTimeout> | undefined;

  function scheduleFlush() {
    if (!active || batch || flushing) return;
    batch = setTimeout(() => {
      batch = undefined;
      const pending = [...changes.values()];
      changes.clear();
      const reread = resync;
      resync = false;

      flushing = true;
      void queryClient
        .invalidateQueries({
          predicate: (query) => matchesCollectionQuery(query, pending, reread),
        })
        .finally(() => {
          flushing = false;
          if (resync || changes.size) scheduleFlush();
        });
    }, 350);
  }

  function disconnected() {
    clearTimeout(watchdog);
    if (!connected) return;
    connected = false;
    setConnected(false);
  }

  function markAlive(forceResync = false) {
    clearTimeout(watchdog);
    watchdog = setTimeout(disconnected, 40_000);
    if (!connected || forceResync) {
      connected = true;
      setConnected(true);
      // Notifications missed before LISTEN or during an outage are reflected
      // in the latest persisted query response after the stream is ready.
      resync = true;
      scheduleFlush();
    }
  }

  source.addEventListener("ready", () => markAlive(true));
  source.addEventListener("heartbeat", () => markAlive());
  source.addEventListener("item", (event: MessageEvent<string>) => {
    const change = parseCollectionItemChange(event.data);
    if (!change) return;
    markAlive();
    changes.set(change.itemId, change);
    scheduleFlush();
  });
  source.onerror = disconnected;
  return () => {
    active = false;
    source.close();
    clearTimeout(watchdog);
    clearTimeout(batch);
    setConnected(false);
  };
}
