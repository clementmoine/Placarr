import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const httpGet = vi.hoisted(() => vi.fn());
vi.mock("@/lib/http/httpClient", async (original) => ({
  ...(await original<object>()),
  httpGet,
}));

import { runWithJobAbortSignal } from "@/lib/http/jobAbort";
import { runWithSyncReport } from "@/lib/http/syncReport";
import { packCardDir } from "@/lib/packPaths";
import {
  packCatalogIngestLedgerPath,
  readCatalogIngestLedger,
} from "@/providers/shared/catalogIngestLedger";

import { dbsCgFactsPath } from "../harvest/buildMastersFacts";
import {
  DBS_CG_PACK_ID,
  resetDbsCgDbCache,
  writeDbsCgIndex,
} from "../indexStore";
import { arenaStagingDir, keptArenaMastersPath, syncArena } from "./arena";

let root: string;
let repo: string;
const git = (...args: string[]) =>
  execFileSync(
    "git",
    ["-C", repo, "-c", "user.name=t", "-c", "user.email=t@t.test", ...args],
    { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
  ).trim();

/** Pousse une version du dépôt : ses cartes, une image chacune. */
function publish(...cards: string[]): string {
  mkdirSync(path.join(repo, "assets", "BT1"), { recursive: true });
  for (const card of cards) {
    writeFileSync(path.join(repo, "assets", "BT1", `${card}.webp`), card);
  }
  writeFileSync(
    path.join(repo, "masters_superset.json"),
    JSON.stringify(
      cards.map((card) => ({ card_number: card, card_name: card })),
    ),
  );
  git("add", ".");
  git("commit", "-qm", cards.join(" "));
  return git("rev-parse", "HEAD");
}
const face = (number: string) =>
  path.join(
    packCardDir(DBS_CG_PACK_ID, { set: "bt1", lang: "en", card: number }),
    "art.deckplanet.webp",
  );
const promoted = () =>
  readCatalogIngestLedger(packCatalogIngestLedgerPath(DBS_CG_PACK_ID)).entries[
    "dbs-cg:arena-clone"
  ]?.contentHash;
const sync = (opts: Parameters<typeof syncArena>[0] = {}) =>
  syncArena({ repo, ...opts });

beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), "dbscg-arena-sync-"));
  vi.stubEnv("PLACARR_DATA_DIR", path.join(root, "data"));
  repo = path.join(root, "repo");
  mkdirSync(repo);
  git("init", "-q");
  httpGet.mockReset().mockRejectedValue(new Error("pas de réseau"));
  resetDbsCgDbCache();
  writeDbsCgIndex({
    prints: ["001", "002"].map((number) => ({
      printKey: `dbscg:bt1-${number}`,
      setCode: "bt1",
      number,
      grouping: null,
      cardType: null,
      sourceUrl: null,
    })),
    assets: [],
  });
});
afterEach(() => {
  resetDbsCgDbCache();
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

describe("syncArena", () => {
  it("pose le dépôt, garde ses textes, puis ne le reclone plus", async () => {
    const commit = publish("BT1-001");
    expect(await sync()).toBe("promoted");
    expect(promoted()).toBe(commit);
    expect(existsSync(face("001"))).toBe(true);
    expect(existsSync(arenaStagingDir())).toBe(false);
    expect(existsSync(keptArenaMastersPath())).toBe(true);

    rmSync(face("001"));
    expect(await sync()).toBe("current");
    // Rien n'a été recloné : l'image retirée n'est pas revenue.
    expect(existsSync(face("001"))).toBe(false);
    expect(await sync({ force: true })).toBe("promoted");
    expect(existsSync(face("001"))).toBe(true);
  });

  it("reclone quand le dépôt a changé", async () => {
    publish("BT1-001");
    await sync();
    const next = publish("BT1-001", "BT1-002");
    expect(await sync()).toBe("promoted");
    expect(promoted()).toBe(next);
    expect(existsSync(face("002"))).toBe(true);
  });

  it("refait les faits du catalogue sans clone", async () => {
    publish("BT1-001");
    await sync();
    writeFileSync(dbsCgFactsPath(), "{}");
    expect(await sync()).toBe("current");
    expect(JSON.parse(readFileSync(dbsCgFactsPath(), "utf8"))).toMatchObject({
      coverage: { exact: 1 },
    });
  });

  it("reprend les textes seuls quand la copie manque, sinon laisse les faits", async () => {
    const commit = publish("BT1-001");
    await sync();
    rmSync(keptArenaMastersPath());
    writeFileSync(dbsCgFactsPath(), "{}");
    expect(await sync()).toBe("current");
    expect(readFileSync(dbsCgFactsPath(), "utf8")).toBe("{}");

    httpGet.mockResolvedValue({
      data: '[{"card_number":"BT1-001","card_name":"Champa"}]',
    });
    expect(await sync()).toBe("current");
    expect(httpGet.mock.lastCall?.[0]).toBe(
      `https://raw.githubusercontent.com/vitorjcorreia/Dragon-Ball-Masters-Arena/${commit}/masters_superset.json`,
    );
    expect(existsSync(keptArenaMastersPath())).toBe(true);
  });

  it("garde tout quand le dépôt ne répond pas, et le dit au relevé", async () => {
    publish("BT1-001");
    await sync();
    const { result, sources } = await runWithSyncReport(() =>
      syncArena({ repo: path.join(root, "disparu") }),
    );
    expect(result).toBe("current");
    expect(sources).toEqual([
      expect.objectContaining({ source: "Dragon-Ball-Masters-Arena" }),
    ]);
  });

  it("ne note pas comme posé un essai limité", async () => {
    publish("BT1-001", "BT1-002");
    expect(await sync({ limit: 1 })).toBe("kept");
    expect(promoted()).toBeUndefined();
    expect(await sync()).toBe("promoted");
    expect(existsSync(face("002"))).toBe(true);
  });

  it("retire les clones interrompus une fois les textes gardés", async () => {
    const partial = (pid: number) => `${arenaStagingDir()}.partial-${pid}`;
    const [dead, alive] = [partial(99999942), partial(process.ppid)];
    for (const dir of [dead, alive]) {
      mkdirSync(dir, { recursive: true });
      writeFileSync(path.join(dir, "masters_superset.json"), "[]");
    }
    publish("BT1-001");
    expect(await sync({ limit: 1 })).toBe("kept");
    expect(existsSync(dead)).toBe(true);
    expect(await sync()).toBe("promoted");
    expect(existsSync(dead)).toBe(false);
    // Un autre worker y clone encore.
    expect(existsSync(alive)).toBe(true);
  });

  it("laisse battre le worker, et s'arrête avec le job", async () => {
    publish("BT1-001");
    let beats = 0;
    const heart = setInterval(() => (beats += 1), 1);
    await sync();
    clearInterval(heart);
    expect(beats).toBeGreaterThan(0);

    const stop = new AbortController();
    stop.abort(new Error("arrêt du worker"));
    await expect(
      runWithJobAbortSignal(stop.signal, () => sync({ force: true })),
    ).rejects.toThrow();
    expect(existsSync(arenaStagingDir())).toBe(false);
  });
});
