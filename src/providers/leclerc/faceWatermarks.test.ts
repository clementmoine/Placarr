import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { bestArtFile } from "./collexFaces";
import {
  leclercFaceWatermarked,
  leclercWatermarkCheck,
} from "./faceWatermarks";

async function face(dir: string, name: string, width: number, height: number) {
  mkdirSync(dir, { recursive: true });
  const img = sharp({
    create: { width, height, channels: 3, background: "#ccc" },
  });
  await (name.endsWith(".jpg") ? img.jpeg() : img.webp()).toFile(
    path.join(dir, name),
  );
}

describe("leclercFaceWatermarked", () => {
  it("déclare les photos eBay des Fixeez disney26, rien d'autre", () => {
    expect(leclercFaceWatermarked("disney26", "f06", "art.ebay.jpg")).toBe(
      true,
    );
    // Cartes de l'album, autre source, autre série.
    expect(leclercFaceWatermarked("disney26", "008", "art.ebay.jpg")).toBe(
      false,
    );
    expect(leclercFaceWatermarked("disney26", "f06", "art.coleka.webp")).toBe(
      false,
    );
    expect(leclercFaceWatermarked("disney25", "f06", "art.ebay.jpg")).toBe(
      false,
    );
  });
});

describe("bestArtFile avec filigrane", () => {
  it("à provenance égale, la photo filigranée perd contre une photo propre comparable", async () => {
    const dir = path.join(
      mkdtempSync(path.join(tmpdir(), "leclerc-wm-")),
      "f06",
    );
    await face(dir, "art.ebay.jpg", 1200, 1600);
    await face(dir, "art.collex.webp", 1000, 1400);
    // Sans déclaration : la plus grande photo.
    expect(await bestArtFile(dir)).toBe("art.ebay.jpg");
    expect(
      await bestArtFile(dir, leclercWatermarkCheck("disney26", "f06")),
    ).toBe("art.collex.webp");
    // Même dossier pour une carte de l'album : aucune photo filigranée.
    expect(
      await bestArtFile(dir, leclercWatermarkCheck("disney26", "008")),
    ).toBe("art.ebay.jpg");
  });

  it("un visuel catalogue exploitable passe devant la photo filigranée", async () => {
    const dir = path.join(
      mkdtempSync(path.join(tmpdir(), "leclerc-wm-")),
      "f06",
    );
    await face(dir, "art.ebay.jpg", 1200, 1600);
    await face(dir, "art.coleka.webp", 900, 900);
    expect(
      await bestArtFile(dir, leclercWatermarkCheck("disney26", "f06")),
    ).toBe("art.coleka.webp");
  });
});
