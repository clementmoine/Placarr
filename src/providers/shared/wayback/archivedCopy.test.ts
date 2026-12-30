import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/lib/http/httpClient", async (original) => ({
  ...(await original<typeof import("@/lib/http/httpClient")>()),
  httpGet: http.get,
}));

import { downloadCardFaceBytes } from "@/providers/shared/cardCatalogue/faceInstall";
import { stagedPage } from "@/providers/shared/stagedPage";

import { createArchivePolicy } from "./archivePolicy";
import { openArchiveStore } from "./archiveStore";

const FACE = "https://i.ebayimg.com/images/g/a/s-l1600.jpg";
const PAGE = "https://petit-site.example/cartes/12";
const TS = "20261230120000";
const JPEG = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.alloc(1_000, 1),
]);

const targetOf = createArchivePolicy([]);

let dir: string;

function archive(url: string) {
  const store = openArchiveStore();
  store.addTargets([targetOf(url)!]);
  store.markSaved(store.find(url)!, TS, url);
  store.markArchived(store.find(url)!);
  store.close();
}

beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "placarr-wayback-"));
  vi.stubEnv("PLACARR_DATA_DIR", dir);
  // L'origine est morte ; seule la copie brute répond.
  http.get.mockReset().mockImplementation(async (url: string) => {
    if (url === `https://web.archive.org/web/${TS}id_/${FACE}`) {
      return { status: 200, data: JPEG };
    }
    if (url === `https://web.archive.org/web/${TS}id_/${PAGE}`) {
      return { status: 200, data: Buffer.from("<html>carte 12</html>") };
    }
    throw Object.assign(new Error("HTTP 404"), { response: { status: 404 } });
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

describe("source morte relue depuis sa copie", () => {
  it("rend la face archivée quand l'origine est morte", async () => {
    archive(FACE);
    const bytes = await downloadCardFaceBytes(FACE, { requireImage: true });
    expect(bytes?.equals(JPEG)).toBe(true);
  });

  it("rend et garde la page archivée", async () => {
    archive(PAGE);
    const dest = path.join(dir, "page.html");
    const dead = async () => null;
    expect(await stagedPage(dest, dead, { sourceUrl: PAGE })).toEqual({
      text: "<html>carte 12</html>",
      fetched: true,
    });
    expect((await stagedPage(dest, dead)).text).toBe("<html>carte 12</html>");
  });

  it("sans copie relue, une source morte reste vide", async () => {
    const store = openArchiveStore();
    store.addTargets([targetOf(FACE)!]);
    store.close();
    expect(await downloadCardFaceBytes(FACE)).toBeNull();
    expect(
      http.get.mock.calls.some(([url]) => String(url).includes("archive.org")),
    ).toBe(false);
  });
});
