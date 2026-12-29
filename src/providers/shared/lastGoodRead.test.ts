import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { readOrLastGood } from "./lastGoodRead";

let dir = "";
beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "last-good-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const source = (read: () => Promise<string[]>) => ({
  file: path.join(dir, "sources", "liste.json"),
  label: "Liste",
  url: "https://exemple.test/liste",
  isGood: (rows: string[]) => rows.length > 0,
  read,
});
const down = async (): Promise<string[]> => {
  throw new Error("HTTP 503");
};

describe("readOrLastGood", () => {
  it("rend la dernière bonne lecture quand la source tombe", async () => {
    expect(await readOrLastGood(source(async () => ["a"]))).toEqual({
      value: ["a"],
      error: null,
    });
    expect(await readOrLastGood(source(down))).toEqual({
      value: ["a"],
      error: "HTTP 503",
    });
  });

  it("une réponse vide ne remplace pas la bonne", async () => {
    await readOrLastGood(source(async () => ["a"]));
    const out = await readOrLastGood(source(async () => []));
    expect(out.value).toEqual(["a"]);
    expect(out.error).toBeTruthy();
    expect(readFileSync(source(down).file, "utf8")).toContain('"a"');
  });

  it("sans copie, une réponse vide passe et une panne lève", async () => {
    expect(await readOrLastGood(source(async () => []))).toEqual({
      value: [],
      error: null,
    });
    await expect(readOrLastGood(source(down))).rejects.toThrow("HTTP 503");
  });
});
