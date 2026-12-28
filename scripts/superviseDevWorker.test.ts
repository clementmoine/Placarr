import { describe, expect, it } from "vitest";

import {
  createChangeFilter,
  nextBackoffMs,
  shouldIgnoreWatchPath,
  shouldResetFailureStreak,
  WORKER_DRAIN_SIGNAL,
  workerSpawnCommand,
} from "./superviseDevWorkerLogic";

describe("superviseDevWorkerLogic", () => {
  it("backs off exponentially then caps", () => {
    expect(nextBackoffMs(0, 1000, 30_000)).toBe(1000);
    expect(nextBackoffMs(1, 1000, 30_000)).toBe(2000);
    expect(nextBackoffMs(2, 1000, 30_000)).toBe(4000);
    expect(nextBackoffMs(10, 1000, 30_000)).toBe(30_000);
  });

  it("resets the failure streak only after a healthy run", () => {
    expect(shouldResetFailureStreak(59_999, 60_000)).toBe(false);
    expect(shouldResetFailureStreak(60_000, 60_000)).toBe(true);
  });

  it("ignores non-TS and excluded watch paths", () => {
    expect(shouldIgnoreWatchPath("src/core/collect/jobs/workQueue.ts")).toBe(
      false,
    );
    expect(shouldIgnoreWatchPath("scripts/backgroundWorker.ts")).toBe(false);
    expect(shouldIgnoreWatchPath("src/readme.md")).toBe(true);
    expect(shouldIgnoreWatchPath("/app/data/pokemon/x.ts")).toBe(true);
    expect(shouldIgnoreWatchPath("/app/node_modules/tsx/cli.ts")).toBe(true);
    expect(shouldIgnoreWatchPath("/app/.next/server/chunk.ts")).toBe(true);
    expect(shouldIgnoreWatchPath("src\\providers\\foo\\data\\cache.ts")).toBe(
      true,
    );
  });

  it("ignores tests and fixtures the worker never imports", () => {
    // Another session editing tests must not restart a multi-hour Sync.
    expect(shouldIgnoreWatchPath("src/providers/leclerc/index.test.ts")).toBe(
      true,
    );
    expect(shouldIgnoreWatchPath("src/components/Foo.test.tsx")).toBe(true);
    expect(shouldIgnoreWatchPath("scripts/superviseDevWorker.test.ts")).toBe(
      true,
    );
    expect(shouldIgnoreWatchPath("tests/helpers/setup.ts")).toBe(true);
    expect(shouldIgnoreWatchPath("src/providers/leclerc/index.ts")).toBe(false);
  });

  it("spawns the worker under node --import tsx so signals reach it", () => {
    // The tsx CLI relays only SIGINT/SIGTERM; the drain signal must arrive.
    expect(workerSpawnCommand("/usr/bin/node", "/repo/scripts/w.ts")).toEqual({
      command: "/usr/bin/node",
      args: ["--import", "tsx", "/repo/scripts/w.ts"],
    });
    expect(WORKER_DRAIN_SIGNAL).toBe("SIGUSR2");
  });
});

// 2026-12-25 : la Sync Fusion World a relancé les deux workers.
it("ignore les tables générées qu'une Sync écrit elle-même", () => {
  expect(
    shouldIgnoreWatchPath("/repo/src/effects/dbsfw/s3tcSidecars.generated.ts"),
  ).toBe(true);
  expect(shouldIgnoreWatchPath("/repo/src/effects/dbsfw/index.ts")).toBe(false);
});

// 2026-12-27 : lire un fichier en change les attributs, pas le contenu ; la
// Sync Pokémon redémarrait à chaque lecture par une autre session.
it("ne voit un changement que si le fichier a vraiment changé", () => {
  const disk = new Map([["/repo/src/a.ts", "10:1"]]);
  const changed = createChangeFilter(
    (file) => disk.get(file) ?? null,
    ["/repo/src/a.ts"],
  );
  expect(changed("/repo/src/a.ts")).toBe(false);
  disk.set("/repo/src/a.ts", "12:2");
  expect(changed("/repo/src/a.ts")).toBe(true);
  expect(changed("/repo/src/a.ts")).toBe(false);
  disk.set("/repo/src/b.ts", "5:3");
  expect(changed("/repo/src/b.ts")).toBe(true);
  disk.delete("/repo/src/a.ts");
  expect(changed("/repo/src/a.ts")).toBe(true);
  expect(changed("/repo/src/a.ts")).toBe(false);
});
