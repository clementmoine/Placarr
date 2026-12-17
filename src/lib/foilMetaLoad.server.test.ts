import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const root = mkdtempSync(path.join(tmpdir(), "foil-meta-"));
vi.mock("@/lib/runtimeData", async (original) => ({
  ...(await original<typeof import("@/lib/runtimeData")>()),
  dataRoot: () => root,
}));

import { loadFoilScene, resetFoilMetaCache } from "./foilMetaLoad";
import { refreshFoilMeta } from "./foilMetaLoad.server";

const file = path.join(root, "game", "foil", "scene.json");
function write(value: unknown, seconds: number) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(value));
  utimesSync(file, seconds, seconds);
}

describe("refreshFoilMeta", () => {
  beforeEach(resetFoilMetaCache);
  afterEach(resetFoilMetaCache);

  it("relit un fichier qu'un autre processus a réécrit", () => {
    write({ run: 1 }, 1_000);
    expect(loadFoilScene("game")).toEqual({ run: 1 });
    write({ run: 2 }, 2_000);
    expect(loadFoilScene("game")).toEqual({ run: 1 });
    refreshFoilMeta();
    expect(loadFoilScene("game")).toEqual({ run: 2 });
  });

  it("garde en mémoire un fichier inchangé", () => {
    write({ run: 1 }, 1_000);
    const first = loadFoilScene("game");
    refreshFoilMeta();
    expect(loadFoilScene("game")).toBe(first);
  });
});
