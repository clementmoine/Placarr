import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { masterDuelAssetName } from "./masterduel";
import {
  masterDuelIllustFile,
  readMasterDuelIllustrations,
  syncMasterDuelIllustrations,
} from "./masterDuelIllustrations";

const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const nameOf = (id: number) =>
  masterDuelAssetName(`Card/Images/Illust/tcg/${id}`);

describe("dessins partagés de Master Duel", () => {
  let root: string;
  // Un faux décodeur : pas d'UnityFS réel ni de réseau dans les tests.
  const decode = () => ({
    width: 256,
    height: 256,
    rgba: Buffer.alloc(256 * 256 * 4, 200),
  });
  const bytes100 = Buffer.from("unityfs-100");
  const bytes200 = Buffer.from("unityfs-200");
  const files = new Map([
    [
      nameOf(100),
      { url: "x://100", version: "1.1.631", sha256: sha(bytes100) },
    ],
  ]);
  const bytesOf = async (an: string) =>
    an === nameOf(100) ? bytes100 : an === nameOf(200) ? bytes200 : null;
  const passcodeOf = new Map([[100, "88888888"]]);
  const base = {
    files,
    bytesOf,
    passcodeOf,
    decode,
    capture: "2026-12-27",
    now: Date.parse("2026-12-29"),
  };

  beforeEach(() => {
    root = mkdtempSync(path.join(os.tmpdir(), "md-illust-"));
    vi.stubEnv("PLACARR_DATA_DIR", root);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(root, { recursive: true, force: true });
  });

  it("écrit un fichier par dessin et note sa provenance", async () => {
    const run = await syncMasterDuelIllustrations({
      ...base,
      ids: [100, 200, 300],
    });
    expect(run).toEqual({
      listed: 2,
      written: 2,
      kept: 0,
      missing: 0,
      withPasscode: 1,
    });
    const index = readMasterDuelIllustrations();
    expect(index["100"]).toEqual({
      konamiId: 100,
      passcode: "88888888",
      version: "1.1.631",
      sha256: sha(bytes100),
      observed: "2026-12-29",
      art: "textures/illust/100.webp",
    });
    // Hors liste : gardé quand même, sans version, avec sa propre empreinte.
    expect(index["200"]).toMatchObject({
      konamiId: 200,
      passcode: null,
      version: null,
      sha256: sha(bytes200),
    });
    expect(existsSync(masterDuelIllustFile(100))).toBe(true);
    // Rangé sous foil/, jamais dans le dossier d'une carte.
    expect(index["100"]!.art.startsWith("textures/illust/")).toBe(true);
    expect(masterDuelIllustFile(100)).not.toMatch(/\/cards\//);
  });

  it("ne réécrit pas un dessin déjà sur le disque", async () => {
    await syncMasterDuelIllustrations({ ...base, ids: [100] });
    const again = await syncMasterDuelIllustrations({ ...base, ids: [100] });
    expect(again).toMatchObject({ listed: 1, written: 0, kept: 1 });
  });

  it("rejette un contenu dont l'empreinte ne correspond pas à la liste", async () => {
    const badFiles = new Map([
      [nameOf(100), { url: "x://100", version: "v", sha256: "deadbeef" }],
    ]);
    const run = await syncMasterDuelIllustrations({
      ...base,
      files: badFiles,
      ids: [100],
    });
    expect(run).toMatchObject({ listed: 0, written: 0, missing: 1 });
    expect(readMasterDuelIllustrations()["100"]).toBeUndefined();
    expect(existsSync(masterDuelIllustFile(100))).toBe(false);
  });

  it("ignore un dessin qui ne se décode pas", async () => {
    const run = await syncMasterDuelIllustrations({
      ...base,
      decode: () => null,
      ids: [200],
    });
    expect(run).toMatchObject({ listed: 0, written: 0, missing: 1 });
  });

  it("écarte un placeholder trop petit (16×16)", async () => {
    const run = await syncMasterDuelIllustrations({
      ...base,
      decode: () => ({
        width: 16,
        height: 16,
        rgba: Buffer.alloc(16 * 16 * 4),
      }),
      ids: [100],
    });
    expect(run).toMatchObject({ listed: 0, written: 0, missing: 1 });
    expect(existsSync(masterDuelIllustFile(100))).toBe(false);
  });
});
