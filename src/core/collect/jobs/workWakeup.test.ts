import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { openPgListener, type PgListenerHandlers } from "@/lib/db/pgListener";
import { hasEnv } from "@/lib/env";

import {
  FALLBACK_POLL_MS,
  notifyWorkAvailable,
  startWorkWakeup,
} from "./workWakeup";

const POLL_MS = 1_000;

describe("startWorkWakeup", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.spyOn(console, "info").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  function start() {
    const opened: PgListenerHandlers[] = [];
    const close = vi.fn();
    const wakeup = startWorkWakeup({
      pollMs: POLL_MS,
      openListener: (_channel, handlers) => {
        opened.push(handlers);
        return { close };
      },
    });
    /** Durée d'attente d'un slot endormi maintenant, `null` s'il dort encore. */
    const waitedWithin = async (ms: number) => {
      const startedAt = Date.now();
      let wokeAt: number | null = null;
      void wakeup.wait(wakeup.signal()).then(() => {
        wokeAt = Date.now() - startedAt;
      });
      await vi.advanceTimersByTimeAsync(ms);
      return wokeAt;
    };
    return { wakeup, opened, close, waitedWithin };
  }

  it("interroge de près tant que l'écoute n'est pas active, de loin ensuite", async () => {
    const { opened, waitedWithin } = start();
    expect(await waitedWithin(60_000)).toBe(POLL_MS);
    opened[0].onListening();
    expect(await waitedWithin(60_000)).toBe(FALLBACK_POLL_MS);
  });

  it("une notification réveille tous les slots endormis", async () => {
    const { wakeup, opened } = start();
    opened[0].onListening();
    const woken = vi.fn();
    void wakeup.wait(wakeup.signal()).then(woken);
    void wakeup.wait(wakeup.signal()).then(woken);
    opened[0].onNotification("0");
    await vi.advanceTimersByTimeAsync(0);
    expect(woken).toHaveBeenCalledTimes(2);
  });

  it("ne perd pas un réveil arrivé pendant la prise", async () => {
    const { wakeup, opened } = start();
    opened[0].onListening();
    const beforeClaim = wakeup.signal();
    opened[0].onNotification("0");
    const woken = vi.fn();
    void wakeup.wait(beforeClaim).then(woken);
    await vi.advanceTimersByTimeAsync(0);
    expect(woken).toHaveBeenCalled();
  });

  it("attend l'échéance annoncée, et laisse les reports lointains au secours", async () => {
    const { opened, waitedWithin } = start();
    opened[0].onListening();
    opened[0].onNotification("15000");
    expect(await waitedWithin(20_000)).toBe(15_005);
    opened[0].onNotification(String(FALLBACK_POLL_MS + 10_000));
    expect(await waitedWithin(60_000)).toBe(FALLBACK_POLL_MS);
  });

  it("écoute perdue : réveille, interroge de près, puis se reconnecte", async () => {
    const { wakeup, opened, waitedWithin } = start();
    opened[0].onListening();
    const woken = vi.fn();
    void wakeup.wait(wakeup.signal()).then(woken);
    opened[0].onClosed(new Error("coupée"));
    await vi.advanceTimersByTimeAsync(0);
    expect(woken).toHaveBeenCalled();

    expect(await waitedWithin(999)).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(opened).toHaveLength(2);
    opened[1].onListening();
    expect(await waitedWithin(60_000)).toBe(FALLBACK_POLL_MS);
  });

  it("espace les tentatives de reconnexion, 30 s au plus", async () => {
    const { opened } = start();
    const gaps: number[] = [];
    for (let attempt = 0; attempt < 7; attempt += 1) {
      const count = opened.length;
      const lostAt = Date.now();
      opened[count - 1].onClosed();
      while (opened.length === count) await vi.advanceTimersByTimeAsync(500);
      gaps.push(Date.now() - lostAt);
    }
    expect(gaps).toEqual([1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000]);
  });

  it("à la fermeture, libère les slots et ne se reconnecte plus", async () => {
    const { wakeup, opened, close } = start();
    opened[0].onListening();
    opened[0].onNotification("15000");
    const woken = vi.fn();
    void wakeup.wait(wakeup.signal()).then(woken);
    wakeup.close();
    await vi.advanceTimersByTimeAsync(0);
    expect(woken).toHaveBeenCalled();
    expect(close).toHaveBeenCalledTimes(1);
    opened[0].onClosed();
    await wakeup.wait(wakeup.signal());
    expect(opened).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe.skipIf(!hasEnv("DATABASE_URL"))("notifyWorkAvailable", () => {
  it("annonce l'attente restante à l'horloge de Postgres", async () => {
    const channel = `test_${randomUUID()}`;
    const onListening = vi.fn();
    const received: number[] = [];
    const listener = openPgListener(channel, {
      onListening,
      onNotification: (payload) => received.push(Number(payload)),
      onClosed: () => undefined,
    });
    await vi.waitFor(() => expect(onListening).toHaveBeenCalled());
    await notifyWorkAvailable(undefined, channel);
    await notifyWorkAvailable(new Date(Date.now() + 60_000), channel);
    await vi.waitFor(() => expect(received).toHaveLength(2));
    listener.close();
    expect(received[0]).toBe(0);
    // Large : les horloges de l'hôte et du conteneur peuvent diverger.
    expect(received[1]).toBeGreaterThan(50_000);
    expect(received[1]).toBeLessThan(70_000);
  });
});
