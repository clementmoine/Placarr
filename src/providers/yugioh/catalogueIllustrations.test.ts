import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { stampFaceArtMetaFromBasename } from "@/core/enrich/media/faceArtMeta";

import type { CataloguePrint } from "./foil/syncFoilMasks";

// Le catalogue réel lit une sqlite ; on injecte des tirages contrôlés.
const h = vi.hoisted(() => ({ prints: [] as CataloguePrint[] }));
vi.mock("./foil/syncFoilMasks", () => ({
  catalogueFoilPrints: () => h.prints,
}));

import { foilPackDir, packSyncedSourcePath } from "@/lib/packPaths";

import {
  clearMasterDuelIllustrationCache,
  masterDuelSupplementalFaces,
} from "./catalogueIllustrations";

const print = (printKey: string, passcode: string | null): CataloguePrint =>
  ({
    printKey,
    card: passcode ? { passcode } : null,
  }) as unknown as CataloguePrint;

describe("illustration Master Duel sur la fiche", () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(path.join(os.tmpdir(), "md-faces-"));
    vi.stubEnv("PLACARR_DATA_DIR", root);
    vi.stubEnv("PLACARR_EFFECTS_DIR", root);
    clearMasterDuelIllustrationCache();
    // Index : la carte passcode "PC" a le dessin Konami 100.
    mkdirSync(
      path.dirname(
        packSyncedSourcePath("yugioh", "masterduel-illustrations.json"),
      ),
      { recursive: true },
    );
    writeFileSync(
      packSyncedSourcePath("yugioh", "masterduel-illustrations.json"),
      JSON.stringify({
        capture: "2026-12-27",
        illustrations: {
          "100": {
            konamiId: 100,
            passcode: "PC",
            version: "1.1.631",
            sha256: "abc",
            observed: "2026-12-29",
            art: "textures/illust/100.webp",
          },
        },
      }),
    );
    const illust = path.join(foilPackDir("yugioh"), "textures", "illust");
    mkdirSync(illust, { recursive: true });
    writeFileSync(path.join(illust, "100.webp"), "webp");
    h.prints = [print("yugioh:set-fr001", "PC")];
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    clearMasterDuelIllustrationCache();
    rmSync(root, { recursive: true, force: true });
  });

  it("ajoute une illustration sourcée, non possédée, jamais la face", () => {
    const faces = masterDuelSupplementalFaces({
      printKey: "yugioh:set-fr001",
      lang: "fr",
    });
    expect(faces).toEqual([
      {
        lang: "fr",
        role: "face",
        file: "art.masterduel.illustration.webp",
        source: "masterduel",
        url: "/assets/yugioh/textures/illust/100.webp",
        shown: false,
        borrowedFrom: "yugioh:set-fr001",
      },
    ]);
    // basename → artKind illustration : jamais la face par défaut.
    expect(stampFaceArtMetaFromBasename(faces[0]!.file).artKind).toBe(
      "illustration",
    );
    // borrowedFrom posé → exclue des faces possédées.
    expect(faces[0]!.borrowedFrom).toBe("yugioh:set-fr001");
  });

  it("ne donne rien pour un tirage sans dessin", () => {
    expect(
      masterDuelSupplementalFaces({
        printKey: "yugioh:autre-fr999",
        lang: "fr",
      }),
    ).toEqual([]);
  });

  it("ne donne rien quand le fichier du dessin manque", () => {
    rmSync(path.join(foilPackDir("yugioh"), "textures", "illust", "100.webp"));
    clearMasterDuelIllustrationCache();
    expect(
      masterDuelSupplementalFaces({ printKey: "yugioh:set-fr001", lang: "fr" }),
    ).toEqual([]);
  });

  it("ne relie pas un tirage dont la carte n'a pas de dessin", () => {
    h.prints = [print("yugioh:set-fr001", "AUTRE")];
    clearMasterDuelIllustrationCache();
    expect(
      masterDuelSupplementalFaces({ printKey: "yugioh:set-fr001", lang: "fr" }),
    ).toEqual([]);
  });
});
