import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { stageFaceFiles } from "./faceStaging";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function stagingDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "face-staging-"));
  dirs.push(dir);
  return path.join(dir, "nested", "staging");
}

describe("stageFaceFiles", () => {
  it("écrit les faces téléchargées et compte réussites et échecs", async () => {
    const dir = stagingDir();
    const result = await stageFaceFiles(["a", "b", "c"], {
      stagingDir: dir,
      fileName: (row) => `${row}.webp`,
      download: async (row) => (row === "b" ? null : Buffer.from(row)),
      delayMs: 0,
    });
    expect(result).toEqual({ ok: 2, skip: 0, fail: 1 });
    expect(readFileSync(path.join(dir, "a.webp"), "utf8")).toBe("a");
    expect(existsSync(path.join(dir, "b.webp"))).toBe(false);
  });

  it("saute un fichier déjà là, sans le télécharger ni attendre", async () => {
    const dir = stagingDir();
    await stageFaceFiles(["a"], {
      stagingDir: dir,
      fileName: () => "a.webp",
      download: async () => Buffer.from("old"),
      delayMs: 0,
    });
    const asked: string[] = [];
    const pauses: number[] = [];
    const result = await stageFaceFiles(["a", "b"], {
      stagingDir: dir,
      fileName: (row) => `${row}.webp`,
      download: async (row) => {
        asked.push(row);
        return Buffer.from("new");
      },
      pause: async (ms) => {
        pauses.push(ms);
      },
      delayMs: 50,
    });
    expect(result).toEqual({ ok: 1, skip: 1, fail: 0 });
    expect(asked).toEqual(["b"]);
    expect(pauses).toEqual([50]);
    expect(readFileSync(path.join(dir, "a.webp"), "utf8")).toBe("old");
  });

  it("retélécharge avec force, et marque une pause après chaque essai, échec compris", async () => {
    const dir = stagingDir();
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "a.webp"), "old");
    const pauses: number[] = [];
    const result = await stageFaceFiles(["a", "b"], {
      stagingDir: dir,
      fileName: (row) => `${row}.webp`,
      download: async (row) => (row === "a" ? Buffer.from("new") : null),
      force: true,
      pause: async (ms) => {
        pauses.push(ms);
      },
      delayMs: 400,
    });
    expect(result).toEqual({ ok: 1, skip: 0, fail: 1 });
    expect(pauses).toEqual([400, 400]);
    expect(readFileSync(path.join(dir, "a.webp"), "utf8")).toBe("new");
  });
});
