import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { stagedPage } from "./stagedPage";

let dir: string | null = null;
const tmp = () => (dir ??= mkdtempSync(path.join(tmpdir(), "staged-page-")));
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = null;
});

describe("stagedPage", () => {
  it("télécharge une page absente et la garde", async () => {
    const dest = path.join(tmp(), "details", "a.html");
    const fetch = vi.fn().mockResolvedValue("<html>a</html>");
    expect(await stagedPage(dest, fetch)).toEqual({
      text: "<html>a</html>",
      fetched: true,
    });
    expect(readFileSync(dest, "utf8")).toBe("<html>a</html>");
  });

  it("réutilise la copie gardée sans réseau, sauf force", async () => {
    const dest = path.join(tmp(), "a.html");
    writeFileSync(dest, "<html>vieux</html>");
    const fetch = vi.fn().mockResolvedValue("<html>neuf</html>");
    expect((await stagedPage(dest, fetch)).text).toBe("<html>vieux</html>");
    expect(fetch).not.toHaveBeenCalled();
    expect(await stagedPage(dest, fetch, { force: true })).toEqual({
      text: "<html>neuf</html>",
      fetched: true,
    });
  });

  it("garde l'ancienne copie quand le téléchargement échoue", async () => {
    const dest = path.join(tmp(), "a.html");
    writeFileSync(dest, "<html>vieux</html>");
    const fetch = vi.fn().mockResolvedValue(null);
    expect(await stagedPage(dest, fetch, { force: true })).toEqual({
      text: "<html>vieux</html>",
      fetched: false,
    });
  });

  it("hors ligne : jamais de réseau", async () => {
    const fetch = vi.fn();
    const res = await stagedPage(path.join(tmp(), "x.html"), fetch, {
      offline: true,
    });
    expect(res).toEqual({ text: null, fetched: false });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("une copie trop courte compte comme absente", async () => {
    const dest = path.join(tmp(), "a.html");
    writeFileSync(dest, "<p>");
    const fetch = vi.fn().mockResolvedValue(null);
    expect(await stagedPage(dest, fetch, { minLength: 400 })).toEqual({
      text: null,
      fetched: false,
    });
    expect(fetch).toHaveBeenCalledOnce();
  });
});
