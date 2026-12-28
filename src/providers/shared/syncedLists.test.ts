import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { runWithSyncReport } from "@/lib/http/syncReport";
import { packSyncedSourcePath } from "@/lib/packPaths";

import { defineSyncedLists, mergeListRows, syncedList } from "./syncedLists";

type Row = { id: string; name?: string; note?: string };
type List = { observed?: string; rows: Row[] };

let root = "";
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "synced-lists-"));
  vi.stubEnv("PLACARR_DATA_DIR", root);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

const file = () => packSyncedSourcePath("pack-test", "cartes.json");
const read = () => JSON.parse(readFileSync(file(), "utf8")) as List;
const lists = (refresh: (previous: List | null) => Promise<List | null>) =>
  defineSyncedLists("pack-test", [
    syncedList<List>({
      file: "cartes.json",
      label: "Cartes",
      url: "https://e.test",
      refresh,
    }),
  ]);

describe("mergeListRows", () => {
  it("ajoute et met à jour sans jamais effacer", () => {
    expect(
      mergeListRows<Row>(
        [
          { id: "1", name: "ancien", note: "gardée" },
          { id: "2", name: "absente de la relecture" },
        ],
        [
          { id: "3", name: "nouvelle" },
          { id: "1", name: "relue" },
        ],
        (row) => row.id,
      ),
    ).toEqual([
      { id: "1", name: "relue", note: "gardée" },
      { id: "2", name: "absente de la relecture" },
      { id: "3", name: "nouvelle" },
    ]);
  });

  it("garde la valeur connue quand la relecture ne la trouve plus", () => {
    expect(
      mergeListRows<{ id: string; image: string | null }>(
        [{ id: "1", image: "a.png" }],
        [{ id: "1", image: null }],
        (row) => row.id,
      ),
    ).toEqual([{ id: "1", image: "a.png" }]);
  });
});

describe("defineSyncedLists", () => {
  it("refait une liste absente", async () => {
    const [row] = await lists(async (previous) => {
      expect(previous).toBeNull();
      return { rows: [{ id: "1" }] };
    }).refresh();
    expect(row).toMatchObject({ file: "cartes.json", status: "written" });
    expect(read().rows).toHaveLength(1);
  });

  it("ne réécrit pas une liste où seule la date change", async () => {
    await lists(async () => ({ observed: "2026-01-01", rows: [] })).refresh();
    const [row] = await lists(async () => ({
      observed: "2026-02-02",
      rows: [],
    })).refresh();
    expect(row!.status).toBe("unchanged");
    expect(read().observed).toBe("2026-01-01");
  });

  it("garde la dernière bonne liste quand la source échoue, et le dit", async () => {
    await lists(async () => ({ rows: [{ id: "1" }] })).refresh();
    const { result, sources } = await runWithSyncReport(() =>
      lists(async () => {
        throw new Error("HTTP 503");
      }).refresh(),
    );
    expect(result[0]).toMatchObject({ status: "kept", error: "HTTP 503" });
    expect(read().rows).toHaveLength(1);
    expect(sources).toEqual([
      expect.objectContaining({ source: "Cartes", failed: 1 }),
    ]);
  });

  it("signale une liste absente que la source ne rend pas", async () => {
    const [row] = await lists(async () => null).refresh();
    expect(row!.status).toBe("missing");
  });

  it("n'écrase pas une liste illisible", async () => {
    await lists(async () => ({ rows: [] })).refresh();
    writeFileSync(file(), "{ coupé");
    const [row] = await lists(async () => ({ rows: [{ id: "1" }] })).refresh();
    expect(row!.status).toBe("kept");
    expect(readFileSync(file(), "utf8")).toBe("{ coupé");
  });

  it("une source en panne n'arrête pas la suivante", async () => {
    const out = await defineSyncedLists("pack-test", [
      {
        file: "a.json",
        label: "A",
        url: "https://a.test",
        refresh: async () => {
          throw new Error("panne");
        },
      },
      {
        file: "b.json",
        label: "B",
        url: "https://b.test",
        refresh: async () => ({ rows: [] }),
      },
    ]).refresh();
    expect(out.map((row) => row.status)).toEqual(["missing", "written"]);
  });

  it("laisse passer une annulation", async () => {
    const abort = Object.assign(new Error("aborted"), { name: "AbortError" });
    await expect(
      lists(async () => {
        throw abort;
      }).refresh(),
    ).rejects.toBe(abort);
  });
});
