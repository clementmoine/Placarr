import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { writeJsonFile } from "@/lib/fs/jsonFile";

import {
  clearReprintFoilsCache,
  japaneseFoilsPath,
  reprintFoilFor,
  reprintFoilsPath,
} from "./reprintFoils";

let root = "";
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "placarr-foils-"));
  vi.stubEnv("PLACARR_DATA_DIR", root);
  clearReprintFoilsCache();
});
afterEach(() => {
  clearReprintFoilsCache();
  vi.unstubAllEnvs();
  fs.rmSync(root, { recursive: true, force: true });
});

it("ne mélange pas deux cartes de même clé, l'une japonaise, l'autre non", () => {
  const index = (finish: string) => ({
    version: 1,
    observedAt: "2026-12-29T00:00:00.000Z",
    prints: {
      "pokemon:sv10-001": { finishes: [finish], sourceUrl: "https://x/1" },
    },
  });
  writeJsonFile(reprintFoilsPath(), index("holo"));
  writeJsonFile(japaneseFoilsPath(), index("normal"));
  expect(reprintFoilFor("pokemon:sv10-001", "fr")?.finishes).toEqual(["holo"]);
  expect(reprintFoilFor("pokemon:sv10-001", "ja")?.finishes).toEqual([
    "normal",
  ]);
});
