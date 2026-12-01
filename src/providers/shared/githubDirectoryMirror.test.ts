import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/lib/http/httpClient", () => ({ httpGet: h.get }));

import { mirrorGithubDirectory } from "./githubDirectoryMirror";

const API = "https://api.github.com/repos/o/r/contents/dir";

function listing(entries: Array<{ name: string; sha: string }>) {
  return entries.map((entry) => ({
    ...entry,
    type: "file",
    download_url: `https://raw.example/${entry.name}`,
  }));
}

describe("mirrorGithubDirectory", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), "placarr-mirror-"));
    h.get.mockReset();
  });

  it("télécharge les fichiers acceptés, puis seulement ceux qui ont changé", async () => {
    h.get.mockImplementation(async (url: string) =>
      url === API
        ? {
            data: listing([
              { name: "a.dat", sha: "1" },
              { name: "b.dat", sha: "2" },
              { name: "skip.txt", sha: "3" },
            ]),
          }
        : { data: `contenu de ${url}` },
    );
    const first = await mirrorGithubDirectory({
      apiUrl: API,
      destDir: dir,
      accept: /\.dat$/,
      label: "test",
    });
    expect(first.downloaded).toBe(2);
    expect(first.files.map((file) => path.basename(file))).toEqual([
      "a.dat",
      "b.dat",
    ]);
    expect(readFileSync(path.join(dir, "a.dat"), "utf8")).toBe(
      "contenu de https://raw.example/a.dat",
    );

    h.get.mockClear();
    h.get.mockImplementation(async (url: string) =>
      url === API
        ? {
            data: listing([
              { name: "a.dat", sha: "1" },
              { name: "b.dat", sha: "9" },
            ]),
          }
        : { data: "nouveau" },
    );
    const second = await mirrorGithubDirectory({
      apiUrl: API,
      destDir: dir,
      accept: /\.dat$/,
      label: "test",
    });
    expect(second.downloaded).toBe(1);
    expect(h.get).toHaveBeenCalledWith(
      "https://raw.example/b.dat",
      expect.anything(),
    );
    expect(readFileSync(path.join(dir, "b.dat"), "utf8")).toBe("nouveau");
  });

  it("garde la copie locale quand la liste distante est injoignable", async () => {
    writeFileSync(path.join(dir, "a.dat"), "local");
    h.get.mockRejectedValue(new Error("offline"));
    const result = await mirrorGithubDirectory({
      apiUrl: API,
      destDir: dir,
      accept: /\.dat$/,
      label: "test",
    });
    expect(result.listed).toBe(false);
    expect(result.files.map((file) => path.basename(file))).toEqual(["a.dat"]);
  });

  it("n'écrit jamais hors du dossier", async () => {
    h.get.mockImplementation(async (url: string) =>
      url === API
        ? { data: listing([{ name: "../evil.dat", sha: "1" }]) }
        : { data: "x" },
    );
    const result = await mirrorGithubDirectory({
      apiUrl: API,
      destDir: dir,
      accept: /\.dat$/,
      label: "test",
    });
    expect(result.files).toEqual([path.join(dir, "evil.dat")]);
  });
});
