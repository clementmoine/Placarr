import { readFile, stat } from "node:fs/promises";
import { LRUCache } from "lru-cache";

type ImageFileCacheEntry = {
  version: string;
  analyses: Map<symbol, Promise<unknown>>;
  buffer?: Promise<Buffer>;
  activeAnalyses: number;
};

const files = new LRUCache<string, ImageFileCacheEntry>({ max: 1500 });

/**
 * Cache a derived image value by file version. Share the bytes only while
 * analyses are in flight so the cache retains measurements, not image buffers.
 */
export function createLocalImageAnalysis<T>(
  analyze: (buffer: Buffer) => Promise<T>,
): (filePath: string | null) => Promise<T | null> {
  const analysis = Symbol();

  return async (filePath) => {
    if (!filePath) return null;
    const info = await stat(filePath, { bigint: true }).catch(() => undefined);
    if (!info?.isFile()) return null;

    // Include inode and change time to catch atomic replacement and rewrites
    // of the same size, even if an importer preserves the modification date.
    const version = `${info.dev}:${info.ino}:${info.size}:${info.mtimeNs}:${info.ctimeNs}`;
    const cached = files.get(filePath);
    const file =
      cached?.version === version
        ? cached
        : {
            version,
            analyses: new Map<symbol, Promise<unknown>>(),
            activeAnalyses: 0,
          };
    if (file !== cached) files.set(filePath, file);

    const previous = file.analyses.get(analysis) as
      Promise<T | null> | undefined;
    if (previous) return previous;

    file.activeAnalyses++;
    const task = (file.buffer ??= readFile(filePath))
      .then(analyze)
      .catch(() => {
        // A transient read failure must be retryable for the same version.
        file.analyses.delete(analysis);
        return null;
      })
      .finally(() => {
        if (--file.activeAnalyses === 0) file.buffer = undefined;
      });
    file.analyses.set(analysis, task);
    return task;
  };
}
