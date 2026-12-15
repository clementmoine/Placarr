import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  isPriceChartingQuotaBlocked,
  markPriceChartingQuotaHit,
  resetPriceChartingQuotaBlockForTests,
} from "./fetch";
import {
  readCircuitPersistedState,
  setCircuitPersistenceRoot,
} from "@/lib/http/circuitPersistence";

describe("priceCharting quota", () => {
  afterEach(() => {
    resetPriceChartingQuotaBlockForTests();
    vi.useRealTimers();
  });

  it("blocks further calls for ten minutes after a rate-limit hit", () => {
    vi.useFakeTimers();
    markPriceChartingQuotaHit();
    expect(isPriceChartingQuotaBlocked()).toBe(true);
    vi.advanceTimersByTime(10 * 60 * 1000 - 1);
    expect(isPriceChartingQuotaBlocked()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(isPriceChartingQuotaBlocked()).toBe(false);
  });

  it("persists the block so the workers and Next share it", () => {
    const root = mkdtempSync(path.join(tmpdir(), "placarr-quota-"));
    setCircuitPersistenceRoot(root);
    try {
      markPriceChartingQuotaHit();
      const persisted = readCircuitPersistedState("quota-pricecharting");
      expect(persisted?.until).toBeTruthy();
      resetPriceChartingQuotaBlockForTests();
      expect(readCircuitPersistedState("quota-pricecharting")).toBeNull();
    } finally {
      setCircuitPersistenceRoot(null);
      rmSync(root, { recursive: true, force: true });
    }
  });
});
