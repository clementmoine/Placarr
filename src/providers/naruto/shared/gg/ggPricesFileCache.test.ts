import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

const stagingRoot = vi.hoisted(() => ({ dir: "" }));
const readJsonFile = vi.hoisted(() => vi.fn());
vi.mock("@/lib/packPaths", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/packPaths")>()),
  packStagingDir: (packId: string) => path.join(stagingRoot.dir, packId),
}));
vi.mock("@/lib/fs/jsonFile", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/fs/jsonFile")>();
  readJsonFile.mockImplementation(actual.readJsonFile);
  return { ...actual, readJsonFile };
});

import { ggPricesStagingPath, loadGgPricesFile } from "./ggArchivePrices";

describe("loadGgPricesFile", () => {
  it("ne relit le fichier de cotes que lorsqu'il a changé", () => {
    stagingRoot.dir = mkdtempSync(path.join(os.tmpdir(), "gg-prices-"));
    const pack = "some/pack";
    expect(loadGgPricesFile(pack)).toBeNull();

    const file = ggPricesStagingPath(pack);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify({ source: "a", rows: [] }));
    utimesSync(file, new Date(1_000_000), new Date(1_000_000));

    // Un chiffrage de check-list le demande une fois par carte.
    const first = loadGgPricesFile(pack);
    for (let i = 0; i < 50; i += 1) loadGgPricesFile(pack);
    expect(first).toMatchObject({ source: "a" });
    expect(readJsonFile).toHaveBeenCalledTimes(1);

    // Une récolte réécrit le fichier : la lecture suivante le voit aussitôt.
    writeFileSync(file, JSON.stringify({ source: "b", rows: [] }));
    utimesSync(file, new Date(2_000_000), new Date(2_000_000));
    expect(loadGgPricesFile(pack)).toMatchObject({ source: "b" });
    expect(readJsonFile).toHaveBeenCalledTimes(2);
  });
});
