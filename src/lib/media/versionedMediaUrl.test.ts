import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { versionedLocalMediaUrl } from "./versionedMediaUrl";

describe("versionedLocalMediaUrl", () => {
  let dataRoot: string;

  beforeEach(() => {
    dataRoot = mkdtempSync(path.join(os.tmpdir(), "placarr-versioned-"));
    vi.stubEnv("PLACARR_DATA_DIR", dataRoot);
    const dir = path.join(dataRoot, "lorcana", "cards", "fr", "1", "001");
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "art.ebay.jpg"), "img");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(dataRoot, { recursive: true, force: true });
  });

  const url = "/assets/lorcana/cards/fr/1/001/art.ebay.jpg";
  const file = () =>
    path.join(dataRoot, "lorcana", "cards", "fr", "1", "001", "art.ebay.jpg");

  it("ajoute la date du fichier : un fichier réécrit sous le même nom change d'URL", () => {
    utimesSync(file(), new Date(1_000_000), new Date(1_000_000));
    const before = versionedLocalMediaUrl(url);
    expect(before).toMatch(
      /^\/assets\/lorcana\/cards\/fr\/1\/001\/art\.ebay\.jpg\?v=[a-z0-9]+$/,
    );
    utimesSync(file(), new Date(2_000_000), new Date(2_000_000));
    expect(versionedLocalMediaUrl(url)).not.toBe(before);
  });

  it("laisse intactes les URL distantes, absentes ou vides", () => {
    expect(versionedLocalMediaUrl("https://cdn.example/a.jpg")).toBe(
      "https://cdn.example/a.jpg",
    );
    expect(
      versionedLocalMediaUrl("/assets/lorcana/cards/fr/1/002/art.jpg"),
    ).toBe("/assets/lorcana/cards/fr/1/002/art.jpg");
    expect(versionedLocalMediaUrl("")).toBe("");
  });

  it("remplace une version déjà posée plutôt que d'en empiler deux", () => {
    const once = versionedLocalMediaUrl(url);
    expect(versionedLocalMediaUrl(once)).toBe(once);
  });
});
