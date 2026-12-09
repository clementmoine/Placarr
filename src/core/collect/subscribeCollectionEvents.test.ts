import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";

import { metadataBusyRefetchInterval } from "./enrichment";
import { subscribeCollectionEvents } from "./subscribeCollectionEvents";

class TestEventSource extends EventTarget {
  static current: TestEventSource;
  onerror?: () => void;
  close = vi.fn();

  constructor() {
    super();
    TestEventSource.current = this;
  }
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("batches item notices and catches up on reconnect without another refresh job", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("EventSource", TestEventSource);
  const client = new QueryClient();
  const key = ["shelf", "atari", "items", "defender"];
  const unrelatedKey = ["shelf", "vita", "items", "fifa-13"];
  const busy = {
    id: "defender-id",
    metadataRefreshStartedAt: new Date(Date.now() - 15_000).toISOString(),
  };
  let stored = { ...busy, title: "Defender" };
  const fetchItem = vi.fn(async () => stored);
  const fetchUnrelatedItem = vi.fn(async () => ({ id: "fifa-id" }));
  const detail = new QueryObserver(client, {
    queryKey: key,
    queryFn: fetchItem,
  }).subscribe(() => {});
  const unrelated = new QueryObserver(client, {
    queryKey: unrelatedKey,
    queryFn: fetchUnrelatedItem,
  }).subscribe(() => {});
  const setConnected = vi.fn();
  const close = subscribeCollectionEvents(client, setConnected);
  const source = TestEventSource.current;

  try {
    source.dispatchEvent(new Event("ready"));
    await vi.advanceTimersByTimeAsync(350);
    const before = fetchItem.mock.calls.length;
    const unrelatedBefore = fetchUnrelatedItem.mock.calls.length;

    const data = JSON.stringify({
      itemId: busy.id,
      shelfId: "atari-id",
      itemSlug: "defender",
      shelfSlug: "atari",
    });
    source.dispatchEvent(new MessageEvent("item", { data }));
    source.dispatchEvent(new MessageEvent("item", { data }));
    await vi.advanceTimersByTimeAsync(350);
    expect(fetchItem).toHaveBeenCalledTimes(before + 1);
    expect(fetchUnrelatedItem).toHaveBeenCalledTimes(unrelatedBefore);

    source.onerror?.();
    expect(setConnected).toHaveBeenLastCalledWith(false);
    expect(metadataBusyRefetchInterval([busy], false)).toBe(5_000);
    stored = { ...stored, title: "Defender (fiche complète)" };
    await vi.advanceTimersByTimeAsync(350);
    expect(client.getQueryData(key)).toMatchObject({ title: "Defender" });

    source.dispatchEvent(new Event("ready"));
    await vi.advanceTimersByTimeAsync(350);
    expect(setConnected).toHaveBeenLastCalledWith(true);
    expect(client.getQueryData(key)).toMatchObject({ title: stored.title });
    expect(metadataBusyRefetchInterval([busy], true)).toBe(45_000);
  } finally {
    close();
    detail();
    unrelated();
    client.clear();
  }
});
