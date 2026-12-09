import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import sharp from "sharp";

import { packSealedProductsDir } from "@/lib/packPaths";
import { downloadCardFaceBytes } from "@/providers/shared/cardCatalogue/faceInstall";
import { createLocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";

import { DBS_JCC_PACK_ID } from "../pack";
import {
  DBSJCC_DETECTEUR_PRINT_KEY,
  dbsjccSetLabel,
  dbsjccStarterIncludesDetecteur,
  formatDbsjccCollectorReference,
} from "../printKey";
import {
  installDbsjccDetecteur,
  isDbsjccDetecteurSealedSlug,
} from "./detecteur";

vi.mock(
  "@/providers/shared/cardCatalogue/faceInstall",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("@/providers/shared/cardCatalogue/faceInstall")
    >()),
    downloadCardFaceBytes: vi.fn(),
  }),
);

describe("dbsjcc Détecteur", () => {
  it("recognises sealed detector slugs and starter inclusion", () => {
    expect(isDbsjccDetecteurSealedSlug("part4-d-tecteur-253")).toBe(true);
    expect(isDbsjccDetecteurSealedSlug("part7-starter-1208")).toBe(false);
    expect(dbsjccStarterIncludesDetecteur("part4-starter-1200")).toBe(true);
    expect(dbsjccStarterIncludesDetecteur("part10-starter-1219")).toBe(true);
    expect(dbsjccStarterIncludesDetecteur("part3-starter-1197")).toBe(false);
    expect(dbsjccSetLabel("accessory")).toBe("Détecteur");
    expect(dbsjccSetLabel("promo")).toBe("Promo (hors série)");
    expect(formatDbsjccCollectorReference("accessory", "detecteur")).toBe(
      "Détecteur",
    );
  });

  it("installs FR + JA faces (Hatatoy Special Scouter)", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "jcc-detecteur-"));
    vi.stubEnv("PLACARR_DATA_DIR", root);
    vi.stubEnv("PLACARR_EFFECTS_DIR", root);
    const index = createLocalPrintsIndex(DBS_JCC_PACK_ID);
    try {
      const frDir = path.join(
        packSealedProductsDir(DBS_JCC_PACK_ID),
        "part4-d-tecteur-253",
        "fr",
      );
      const image = await sharp({
        create: { width: 40, height: 56, channels: 3, background: "#123456" },
      })
        .jpeg()
        .toBuffer();
      mkdirSync(frDir, { recursive: true });
      writeFileSync(path.join(frDir, "art.dbzcollection.jpg"), image);
      vi.mocked(downloadCardFaceBytes).mockResolvedValue(image);
      const report = await installDbsjccDetecteur({ force: true });
      expect(report.print).toBe(true);
      expect(report.faceFr).toBe(true);
      expect(report.faceJa).toBe(true);
      expect(DBSJCC_DETECTEUR_PRINT_KEY).toBe("dbsjcc:accessory-detecteur");

      const ja = index.lookupRow(DBSJCC_DETECTEUR_PRINT_KEY, {
        language: "ja",
      });
      expect(ja?.fullName).toMatch(/スカウター/);
      const assets = index.lookupAssets(DBSJCC_DETECTEUR_PRINT_KEY, {
        preferLang: "ja",
      });
      expect(assets?.lang).toBe("ja");
      expect(assets?.art).toMatch(/hatatoy/);
    } finally {
      index.resetCache();
      vi.unstubAllEnvs();
      rmSync(root, { recursive: true, force: true });
    }
  });
});
