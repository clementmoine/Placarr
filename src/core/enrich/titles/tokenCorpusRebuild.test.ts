import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  readTokenCorpusIndexSummary,
  rebuildTokenCorpusIndex,
} from "./tokenCorpusRebuild";
import { __resetTokenCorpusIndexForTests } from "./tokenCorpusIndex";

const dirs: string[] = [];
function tmpFile(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "token-df-"));
  dirs.push(dir);
  return path.join(dir, "token-df.json");
}

afterEach(() => {
  __resetTokenCorpusIndexForTests();
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

describe("rebuildTokenCorpusIndex", () => {
  it("compte chaque titre une fois, toutes sources confondues", async () => {
    const filePath = tmpFile();
    const result = await rebuildTokenCorpusIndex({
      filePath,
      source: async () => [
        "One Piece Tome 1",
        " One Piece Tome 1 ",
        "Naruto Tome 1",
        "",
        null,
      ],
    });
    expect(result.docCount).toBe(2);
    expect(result.filePath).toBe(filePath);
    expect(result.top[0]).toEqual({ token: "tome", df: 2 });
    const written = JSON.parse(readFileSync(filePath, "utf8"));
    expect(written.docCount).toBe(2);
    expect(written.documentFrequency.tome).toBe(2);
  });
});

describe("readTokenCorpusIndexSummary", () => {
  it("résume l'index écrit, et rend null sans fichier", async () => {
    const filePath = tmpFile();
    expect(readTokenCorpusIndexSummary(filePath)).toBeNull();
    await rebuildTokenCorpusIndex({
      filePath,
      source: async () => ["Dragon Ball Tome 3", "Dragon Ball Tome 4"],
    });
    const summary = readTokenCorpusIndexSummary(filePath);
    expect(summary?.docCount).toBe(2);
    expect(summary?.tokenCount).toBeGreaterThan(0);
    expect(summary?.builtAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });
});
