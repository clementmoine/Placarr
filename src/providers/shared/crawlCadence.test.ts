import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { runDueCrawl } from "./crawlCadence";
import { createSourceAttempts } from "./sourceAttempts";

const DAY = 86_400_000;
const NOW = Date.parse("2026-12-27T00:00:00Z");

describe("runDueCrawl", () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(path.join(os.tmpdir(), "crawl-cadence-"));
    vi.stubEnv("PLACARR_DATA_DIR", root);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(root, { recursive: true, force: true });
  });

  const crawl = (now: number, run: () => Promise<string>, force = false) => {
    const attempts = createSourceAttempts();
    const target = path.join(root, "liste.tsv");
    return runDueCrawl(attempts, {
      packId: "pack/a",
      source: "boutique",
      target,
      now,
      force,
      run,
    }).then((result) => ({ result, failures: attempts.failures }));
  };

  it("tourne quand la liste manque, puis une fois par période", async () => {
    const run = vi.fn(async () => {
      writeFileSync(path.join(root, "liste.tsv"), "x");
      return "ok";
    });
    expect((await crawl(NOW, run)).result).toBe("ok");
    expect((await crawl(NOW + 5 * DAY, run)).result).toBeNull();
    expect((await crawl(NOW + 5 * DAY, run, true)).result).toBe("ok");
    expect((await crawl(NOW + 40 * DAY, run)).result).toBe("ok");
    expect(run).toHaveBeenCalledTimes(3);
  });

  it("signale un échec et le retente à la Sync suivante", async () => {
    writeFileSync(path.join(root, "liste.tsv"), "x");
    const down = await crawl(NOW, async () => {
      throw new Error("403");
    });
    expect(down.result).toBeNull();
    expect(down.failures).toEqual([{ source: "boutique", error: "403" }]);
    expect((await crawl(NOW + 1000, async () => "ok")).result).toBe("ok");
  });
});
