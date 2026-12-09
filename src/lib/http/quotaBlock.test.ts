import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setCircuitPersistenceRoot } from "@/lib/http/circuitPersistence";
import { createQuotaBlock } from "@/lib/http/quotaBlock";

let root: string;

beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), "quota-block-"));
  setCircuitPersistenceRoot(root);
});

afterEach(() => {
  vi.useRealTimers();
  setCircuitPersistenceRoot(null);
  rmSync(root, { recursive: true, force: true });
});

describe("createQuotaBlock", () => {
  it("bloque pendant la durée demandée puis se lève", () => {
    vi.useFakeTimers();
    const block = createQuotaBlock("api-test");
    expect(block.isBlocked()).toBe(false);
    block.mark(60_000, "quota mensuel épuisé");
    expect(block.isBlocked()).toBe(true);
    vi.advanceTimersByTime(60_001);
    expect(block.isBlocked()).toBe(false);
  });

  it("partage le blocage avec un autre processus par le disque", () => {
    vi.useFakeTimers();
    // Deux instances = deux processus (Next et le worker) sur le même disque.
    const next = createQuotaBlock("api-partagee");
    const worker = createQuotaBlock("api-partagee");
    expect(worker.isBlocked()).toBe(false);
    next.mark(12 * 60 * 60 * 1000, "quota mensuel épuisé");
    // Le worker relit le disque au plus toutes les 30 s.
    vi.advanceTimersByTime(30_001);
    expect(worker.isBlocked()).toBe(true);
  });

  it("une instance neuve (redémarrage) reprend le blocage en cours", () => {
    createQuotaBlock("api-redemarrage").mark(60_000, "quota");
    expect(createQuotaBlock("api-redemarrage").isBlocked()).toBe(true);
  });
});
