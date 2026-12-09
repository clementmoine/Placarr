import { createGameBarcodeEnrichmentDeps } from "@/core/catalog/barcode";
import { PROVIDER_MODULES } from "@/core/catalog/catalog";
import type {
  BarcodeLookupType,
  GameBarcodeEnrichmentDeps,
} from "@/types/providerModule";

import { resolveSettledLookups } from "./payload";
import { readEnv } from "@/lib/env";
import { createLog } from "@/lib/log";

const recordLookupLog = createLog("record lookup");

const RECORD_SLIM_BARCODE_TYPES: BarcodeLookupType[] = [
  "games",
  "books",
  "musics",
  "movies",
  "boardgames",
  "hardware",
  "tcg",
  "toys",
  "generic",
];

let cachedSlimSkipKeys: Set<string> | null = null;

/** Providers whose barcode task builder must not run in slim RECORD (no orphan fetches). */
export function shouldSkipBarcodeTaskInSlimRecord(info: {
  slowBarcodeLookup?: boolean;
  slowScanScrape?: boolean;
}): boolean {
  return !!(info.slowBarcodeLookup || info.slowScanScrape);
}

/**
 * Lookup task keys contributed by slow barcode providers. Derived from the
 * registry (no provider-id literals) by probing each tagged module's
 * `buildBarcodeTasks` with no-op deps so we read keys without firing scrapes.
 */
function recordSlimSkipLookupKeys(): Set<string> {
  if (cachedSlimSkipKeys) return cachedSlimSkipKeys;
  const keys = new Set<string>();
  const noopDeps = new Proxy(
    {},
    { get: () => () => Promise.resolve(null) },
  ) as never;
  for (const providerModule of PROVIDER_MODULES) {
    if (!shouldSkipBarcodeTaskInSlimRecord(providerModule.info)) {
      continue;
    }
    if (!providerModule.buildBarcodeTasks) continue;
    for (const type of RECORD_SLIM_BARCODE_TYPES) {
      const tasks = providerModule.buildBarcodeTasks(noopDeps, type, {
        barcode: "0000000000000",
      });
      for (const key of Object.keys(tasks)) keys.add(key);
    }
  }
  cachedSlimSkipKeys = keys;
  return keys;
}

export function isBarcodeRecordSlimMode(): boolean {
  return readEnv("BARCODE_RECORD_SLIM") === "1";
}

export function filterBarcodeLookupTasksForRecord(
  tasks: Record<string, Promise<unknown>>,
): Record<string, Promise<unknown>> {
  if (!isBarcodeRecordSlimMode()) return tasks;
  const skip = recordSlimSkipLookupKeys();
  return Object.fromEntries(
    Object.entries(tasks).filter(([key]) => !skip.has(key)),
  );
}

/** Slim RECORD: skip ScreenScraper media; keep PC name fallback (fast, anchor). */
export function buildBarcodeRecordEnrichmentDeps():
  GameBarcodeEnrichmentDeps | undefined {
  if (!isBarcodeRecordSlimMode()) return undefined;
  return {
    ...createGameBarcodeEnrichmentDeps(),
    fetchGameMediaByBarcode: undefined,
  };
}

export async function resolveBarcodeLookupTasks(
  tasks: Record<string, Promise<unknown>>,
  onSettled?: (settledSoFar: Record<string, unknown>) => void,
): Promise<Record<string, unknown>> {
  const filtered = filterBarcodeLookupTasksForRecord(tasks);
  if (!readEnv("RECORD")) {
    return resolveSettledLookups(filtered, onSettled);
  }

  const entries = Object.entries(filtered);
  const batchStarted = Date.now();
  const settled = await Promise.allSettled(
    entries.map(async ([key, task]) => {
      const started = Date.now();
      try {
        const value = await task;

        recordLookupLog.info(`${key} ${Date.now() - started}ms ok`);
        return value;
      } catch (error) {
        recordLookupLog.info(
          `${key} ${Date.now() - started}ms error`,
          error instanceof Error ? error.message : error,
        );
        throw error;
      }
    }),
  );

  recordLookupLog.info(
    `batch ${Date.now() - batchStarted}ms (${entries.map(([key]) => key).join(", ")})`,
  );

  return entries.reduce<Record<string, unknown>>((acc, [key], index) => {
    const result = settled[index];
    acc[key] = result?.status === "fulfilled" ? result.value : null;
    return acc;
  }, {});
}
