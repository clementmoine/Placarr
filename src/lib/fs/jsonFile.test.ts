import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { readJsonFile, readJsonFileIfExists, writeJsonFile } from "./jsonFile";

let dir: string | null = null;
const tmp = () => (dir ??= mkdtempSync(path.join(tmpdir(), "json-file-")));

afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = null;
});

describe("jsonFile", () => {
  it("écrit en JSON indenté avec un saut de ligne final, dossiers créés", () => {
    const file = path.join(tmp(), "a", "b", "meta.json");
    writeJsonFile(file, { listed: 2, names: ["é"] });
    expect(readFileSync(file, "utf8")).toBe(
      '{\n  "listed": 2,\n  "names": [\n    "é"\n  ]\n}\n',
    );
    expect(readJsonFile<{ listed: number }>(file).listed).toBe(2);
  });

  it("lit un fichier absent comme null seulement sur demande", () => {
    const file = path.join(tmp(), "absent.json");
    expect(readJsonFileIfExists(file)).toBeNull();
    expect(() => readJsonFile(file)).toThrow();
  });

  it("ne masque pas un fichier corrompu", () => {
    const file = path.join(tmp(), "bad.json");
    writeFileSync(file, "{oops");
    expect(() => readJsonFileIfExists(file)).toThrow();
  });
});
