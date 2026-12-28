/**
 * Chaque `extract.ts` se charge sans `data/` : une liste absente se refait
 * pendant la Sync, elle n'empêche jamais le module de démarrer.
 */
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const REPO = process.cwd();
const PROVIDERS = path.join(REPO, "src", "providers");

function extractModules(): string[] {
  return readdirSync(PROVIDERS, { recursive: true, encoding: "utf8" })
    .filter((file) => path.basename(file) === "extract.ts")
    .sort();
}

describe("chargement des extract.ts sans data/", () => {
  let root: string;
  beforeAll(() => {
    // Même dépôt vu sans `data/` : les chemins `curated/` restent lisibles.
    root = mkdtempSync(path.join(os.tmpdir(), "placarr-sans-data-"));
    for (const entry of ["src", "public", "package.json"]) {
      const target = path.join(REPO, entry);
      if (existsSync(target)) symlinkSync(target, path.join(root, entry));
    }
    vi.spyOn(process, "cwd").mockReturnValue(root);
    vi.stubEnv("PLACARR_DATA_DIR", path.join(root, "data"));
  });
  afterAll(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    rmSync(root, { recursive: true, force: true });
  });

  it.each(extractModules())(
    "%s",
    async (file) => {
      await expect(
        import(/* @vite-ignore */ path.join(PROVIDERS, file)),
      ).resolves.toBeTruthy();
    },
    60_000,
  );
});
