import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { cardArt } from "../../../../tests/helpers/cardArt";

import {
  hashCatalogArtefactBytes,
  packCatalogIngestLedgerPath,
  recordCatalogPromoteAndPurgeStaging,
} from "../catalogIngestLedger";

import {
  assertSignedBy,
  installAppCardFaces,
  placeAppCardFaces,
  unsquashCard,
} from "./cardFaces";

const verifyApkSignature = vi.hoisted(() => vi.fn());
vi.mock("@/lib/admin/apkSignature", async (original) => {
  const real = await original<typeof import("@/lib/admin/apkSignature")>();
  verifyApkSignature.mockImplementation(real.verifyApkSignature);
  return { ...real, verifyApkSignature };
});

let tmp: string;
beforeEach(() => {
  tmp = mkdtempSync(path.join(os.tmpdir(), "app-faces-"));
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(tmp, { recursive: true, force: true });
});

async function target(card: string, seed: number) {
  const cardDir = path.join(tmp, card);
  mkdirSync(cardDir);
  const reference = path.join(cardDir, "art.official.webp");
  writeFileSync(reference, await cardArt(seed));
  return { cardDir, reference };
}
const image = async (key: string, seed: number) => ({
  key,
  role: "art" as const,
  image: await cardArt(seed, { width: 512, height: 715 }),
});

describe("assertSignedBy", () => {
  const signer = "ab".repeat(32);
  const verdict = (ok: boolean, actual: string | null, reason: string) =>
    verifyApkSignature.mockReturnValueOnce({
      ok,
      actual,
      reason,
      expected: signer,
    });

  it("laisse passer le signataire attendu", () => {
    verdict(true, signer, "ok");
    expect(() => assertSignedBy("a.apk", signer)).not.toThrow();
  });

  it("refuse un autre signataire, un contrôle impossible, aucun signataire", () => {
    verdict(false, "00", "signer mismatch");
    expect(() => assertSignedBy("a.apk", signer)).toThrow("signer mismatch");
    verdict(true, null, "apksigner-unavailable (skipped)");
    expect(() => assertSignedBy("a.apk", signer)).toThrow("unavailable");
    expect(() => assertSignedBy("a.apk", undefined)).toThrow("non déclaré");
  });
});

describe("unsquashCard", () => {
  it("rend sa forme de carte à une image carrée, laisse les autres", async () => {
    const pixels = (width: number, height: number) => ({
      width,
      height,
      rgba: Buffer.alloc(width * height * 4, 200),
    });
    const size = async (width: number, height: number) => {
      const meta = await sharp(
        await unsquashCard(pixels(width, height)),
      ).metadata();
      return [meta.width, meta.height];
    };
    expect(await size(512, 512)).toEqual([512, 715]);
    expect(await size(868, 1213)).toEqual([868, 1213]);
  });
});

describe("placeAppCardFaces", () => {
  it("donne à chaque tirage l'image qui le montre", async () => {
    const base = await target("073", 1);
    const gold = await target("073-spr", 2);
    const plain = await image("bt1-073", 1);
    const golden = await image("bt1-073", 2);
    const done = await placeAppCardFaces({
      source: "app",
      proof: "whole-card",
      images: [golden, plain],
      targets: () => [base, gold],
    });
    expect(done).toEqual({ textures: 2, written: 2, unlinked: [] });
    expect(readdirSync(gold.cardDir)).toContain("art.app.webp");
  });

  it("ne pose pas une image mal nommée", async () => {
    const card = await target("028", 1);
    const done = await placeAppCardFaces({
      source: "app",
      proof: "whole-card",
      images: [await image("bt1-028", 9)],
      targets: () => [card],
    });
    expect(done).toEqual({
      textures: 1,
      written: 0,
      unlinked: ["bt1-028 art"],
    });
    expect(readdirSync(card.cardDir)).toEqual(["art.official.webp"]);
  });

  it("ne se laisse pas brouiller par une mention en travers de la face tenue", async () => {
    const card = await target("089", 1);
    const plain = await cardArt(1);
    const { width, height } = await sharp(plain).metadata();
    const stamp = {
      width: Math.round(width * 0.8),
      height: Math.round(height * 0.15),
      channels: 3 as const,
      background: "#fff",
    };
    writeFileSync(
      card.reference,
      await sharp(plain)
        .composite([
          {
            input: await sharp({ create: stamp }).png().toBuffer(),
            left: Math.round(width * 0.1),
            top: Math.round(height * 0.4),
          },
        ])
        .png()
        .toBuffer(),
    );
    const images = [await image("op13-089", 1)];
    const place = (proof: "whole-card" | "above-stamp") =>
      placeAppCardFaces({
        source: "app",
        proof,
        images,
        targets: () => [card],
      });
    expect((await place("whole-card")).written).toBe(0);
    expect((await place("above-stamp")).written).toBe(1);
  });
});

describe("installAppCardFaces", () => {
  const install = () =>
    installAppCardFaces({
      packId: "demo",
      signer: "00".repeat(32),
      source: "app",
      proof: "whole-card",
      textureOf: () => null,
      targets: () => [],
    });

  it("ne relit ni ne supprime une application déjà lue", async () => {
    vi.stubEnv("PLACARR_DATA_DIR", tmp);
    expect(await install()).toBeNull();
    const apk = path.join(tmp, "demo/staging/apks/base.apk");
    mkdirSync(path.dirname(apk), { recursive: true });
    writeFileSync(apk, "déjà lue");
    recordCatalogPromoteAndPurgeStaging({
      ledgerPath: packCatalogIngestLedgerPath("demo"),
      artefactId: "demo:app",
      contentHash: hashCatalogArtefactBytes(Buffer.from("déjà lue")),
      stagingPath: apk,
      purge: false,
    });
    expect(await install()).toBeNull();
    expect(existsSync(apk)).toBe(true);
    // Une nouvelle version est contrôlée avant d'être ouverte.
    writeFileSync(apk, "nouvelle");
    await expect(install()).rejects.toThrow("signature refusée");
  });
});
