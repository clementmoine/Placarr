import { existsSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  type KonamiFetch,
  konamiArtFile,
  parseKonamiArt,
  readKonamiArt,
  syncKonamiArt,
} from "./konamiArt";

const SITE = "https://www.yugioh-card.com";
const UPLOADS = `${SITE}/eu/wp-content/uploads`;
const PRODUCT = `${SITE}/eu/fr/product/chaos-origins/`;

describe("illustrations d'une page produit", () => {
  it("prend la pleine taille et le numéro Konami du nom de fichier", () => {
    const html = `
      <img src="/eu/wp-content/uploads/2026/03/USY_22976_1-1024x1024.webp"
        srcset="/eu/wp-content/uploads/2026/03/USY_22976_1.webp 1024w, /eu/wp-content/uploads/2026/03/USY_22976_1-300x300.webp 300w">
      <img src="/eu/wp-content/uploads/2025/11/Y_19011_1-2.jpg">
      <img src="/eu/wp-content/uploads/2026/07/Y21610_Art_And_Etch_06-08-2026-150x150.webp">`;
    expect(parseKonamiArt(html)).toEqual([
      { konamiId: 22976, url: `${UPLOADS}/2026/03/USY_22976_1.webp` },
      { konamiId: 19011, url: `${UPLOADS}/2025/11/Y_19011_1-2.jpg` },
      {
        konamiId: 21610,
        url: `${UPLOADS}/2026/07/Y21610_Art_And_Etch_06-08-2026.webp`,
      },
    ]);
  });

  it("laisse les faces « SAMPLE » et les images sans numéro", () => {
    const html = `
      <img src="/eu/wp-content/uploads/2026/03/Y_22976_SAMPLE.png">
      <img src="/eu/wp-content/uploads/2026/03/CORI-FR001.webp">
      <img src="/eu/wp-content/uploads/2026/03/CORI_Booster_FR.webp">`;
    expect(parseKonamiArt(html)).toEqual([]);
  });
});

describe("lecture des pages produit de Konami", () => {
  let root: string;
  let pages: Record<string, string>;
  let asked: string[];
  let image: Buffer;
  const fetch: KonamiFetch = {
    page: async (url) => {
      asked.push(url);
      return pages[url] ?? null;
    },
    image: async (url) => {
      asked.push(url);
      return image;
    },
  };

  beforeEach(async () => {
    root = mkdtempSync(path.join(os.tmpdir(), "konami-art-"));
    vi.stubEnv("PLACARR_DATA_DIR", root);
    asked = [];
    image = await sharp({
      create: { width: 8, height: 8, channels: 3, background: "#a33" },
    })
      .webp()
      .toBuffer();
    pages = {
      [`${SITE}/eu/fr/products/`]: `<a href="/eu/fr/product-category/boosters/">Boosters</a>`,
      [`${SITE}/eu/fr/product-category/boosters/?view=all`]: `<a href="/eu/fr/product/chaos-origins/">Chaos Origins</a>`,
      [PRODUCT]: `<img src="/eu/wp-content/uploads/2026/03/Y_22952_1-300x300.webp">`,
    };
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(root, { recursive: true, force: true });
  });

  it("garde chaque image avec sa page et sa date", async () => {
    const run = await syncKonamiArt({ fetch, now: Date.parse("2026-12-29") });
    expect(run).toEqual({ pages: 1, listed: 1, written: 1, missing: 0 });
    const [art] = readKonamiArt();
    expect(art).toEqual({
      konamiId: 22952,
      url: `${UPLOADS}/2026/03/Y_22952_1.webp`,
      page: PRODUCT,
      observed: "2026-12-29",
    });
    expect(existsSync(konamiArtFile(art!))).toBe(true);
  });

  it("ne redemande ni une page récente ni une image déjà là", async () => {
    await syncKonamiArt({ fetch, now: Date.parse("2026-12-29") });
    asked = [];
    await syncKonamiArt({ fetch, now: Date.parse("2027-01-10") });
    expect(asked.filter((url) => /\/product\/|uploads/.test(url))).toEqual([]);
    await syncKonamiArt({ fetch, now: Date.parse("2027-02-10") });
    expect(asked).toContain(PRODUCT);
  });

  it("s'arrête au premier refus et garde ce qui est connu", async () => {
    await syncKonamiArt({ fetch, now: Date.parse("2026-12-29") });
    await expect(
      syncKonamiArt({
        fetch: {
          ...fetch,
          page: async () => {
            throw new Error("HTTP 403");
          },
        },
      }),
    ).rejects.toThrow("403");
    expect(readKonamiArt()).toHaveLength(1);
  });

  it("refuse une liste devenue vide plutôt que de tout croire disparu", async () => {
    pages[`${SITE}/eu/fr/product-category/boosters/?view=all`] = "";
    await expect(syncKonamiArt({ fetch })).rejects.toThrow("aucun produit");
  });

  it("n'écrit pas une réponse qui n'est pas une image", async () => {
    image = Buffer.from("<html>erreur</html>");
    const run = await syncKonamiArt({ fetch });
    expect(run).toMatchObject({ written: 0, missing: 1 });
  });
});
