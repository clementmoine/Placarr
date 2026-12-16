import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import {
  installLeclercCuratedFaces,
  leclercCuratedFaceFiles,
  readLeclercCuratedFaceSources,
} from "./curatedFaces";
import { readLeclercChecklistForSet } from "./buildFromLedgers";

async function png(file: string, width: number, height: number) {
  mkdirSync(path.dirname(file), { recursive: true });
  await sharp({
    create: { width, height, channels: 3, background: "#c00" },
  })
    .png()
    .toFile(file);
}

describe("installLeclercCuratedFaces", () => {
  it("l'arbre commande : la face posée devient candidate, citée par son ledger", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "leclerc-curated-"));
    const curated = path.join(root, "curated");
    await png(
      path.join(curated, "cards/fr/disney26/f06/art.facebook.png"),
      160,
      160,
    );
    // Autre série, fichier hors rôle, segment douteux : ignorés.
    await png(
      path.join(curated, "cards/fr/disney25/f01/art.facebook.png"),
      160,
      160,
    );
    writeFileSync(path.join(curated, "cards/fr/disney26/f06/notes.txt"), "x");
    writeFileSync(
      path.join(curated, "card-faces.json"),
      JSON.stringify({
        sources: [
          {
            setCode: "disney26",
            source: "facebook",
            url: "https://example.test/post",
          },
        ],
      }),
    );
    const cardDir = (n: string) => path.join(root, "cards", n);
    const assets: unknown[] = [];
    const index = {
      writeAssets: (rows: readonly unknown[]) => {
        assets.push(...rows);
        return { assets: rows.length };
      },
    };
    const opts = {
      curatedDir: curated,
      sourcesFile: path.join(curated, "card-faces.json"),
      cardDir,
    };

    // Seule face du dossier : elle s'affiche.
    expect(await installLeclercCuratedFaces(index, "disney26", opts)).toEqual({
      faces: 1,
      kept: 0,
      unattested: [],
    });
    expect(existsSync(path.join(cardDir("f06"), "art.facebook.png"))).toBe(
      true,
    );
    expect(existsSync(cardDir("f01"))).toBe(false);
    expect(assets).toEqual([
      {
        printKey: "leclerc:disney26-f06",
        lang: "fr",
        art: "art.facebook.png",
        sourceUrl: "https://example.test/post",
      },
    ]);

    // Une photo d'annonce bien plus grande garde l'affichage : candidate gardée.
    await sharp({
      create: { width: 1200, height: 1600, channels: 3, background: "#eee" },
    })
      .jpeg()
      .toFile(path.join(cardDir("f06"), "art.ebay.jpg"));
    assets.length = 0;
    expect(await installLeclercCuratedFaces(index, "disney26", opts)).toEqual({
      faces: 0,
      kept: 1,
      unattested: [],
    });
    expect(assets).toEqual([]);
  });

  it("face sans ligne de provenance : installée sur disque, jamais dans l'index", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "leclerc-curated-"));
    const curated = path.join(root, "curated");
    await png(
      path.join(curated, "cards/fr/disney26/f02/art.scan.png"),
      160,
      160,
    );
    const assets: unknown[] = [];
    const report = await installLeclercCuratedFaces(
      {
        writeAssets: (rows) => {
          assets.push(...rows);
          return { assets: rows.length };
        },
      },
      "disney26",
      {
        curatedDir: curated,
        sourcesFile: path.join(curated, "absent.json"),
        cardDir: (n) => path.join(root, "cards", n),
      },
    );
    expect(report).toEqual({ faces: 0, kept: 0, unattested: ["f02"] });
    expect(assets).toEqual([]);
  });
});

describe("faces curated commitées", () => {
  it("chaque face porte un numéro de la checklist et une source citée", () => {
    const sources = readLeclercCuratedFaceSources();
    const files = leclercCuratedFaceFiles("disney26");
    expect(files.map((f) => f.number)).toEqual(
      Array.from(
        { length: 24 },
        (_, i) => `f${String(i + 1).padStart(2, "0")}`,
      ),
    );
    const numbers = new Set(
      readLeclercChecklistForSet("disney26")?.cards.map((c) => c.number),
    );
    for (const file of files) {
      expect(numbers.has(file.number)).toBe(true);
      const row = sources.find(
        (s) => s.setCode === "disney26" && s.source === file.source,
      );
      expect(row?.url).toMatch(/^https:\/\/www\.facebook\.com\/.+\/posts\//);
    }
  });
});
