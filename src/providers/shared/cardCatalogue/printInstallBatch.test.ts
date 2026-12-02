import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import type { LocalPrintsIndex } from "./localPrintsIndex";
import { createPrintInstallBatch } from "./printInstallBatch";

let dir: string | null = null;
const tmp = () => (dir ??= mkdtempSync(path.join(tmpdir(), "print-batch-")));
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = null;
});

function fakeIndex() {
  const writePrints = vi.fn((rows: readonly unknown[]) => ({
    prints: rows.length,
    titles: rows.length * 2,
  }));
  const writeAssets = vi.fn((rows: readonly unknown[]) => ({
    assets: rows.length,
  }));
  return {
    index: { writePrints, writeAssets } as unknown as LocalPrintsIndex,
    writePrints,
    writeAssets,
  };
}

describe("createPrintInstallBatch", () => {
  it("cumule impressions et faces puis écrit une seule fois", async () => {
    const { index, writePrints, writeAssets } = fakeIndex();
    const batch = createPrintInstallBatch(index);
    batch.addPrint({
      printKey: "s:001",
      setCode: "s",
      number: "001",
      cardType: "card",
      titles: [],
    });

    const kept = path.join(tmp(), "en");
    const fetchImage = vi.fn().mockResolvedValue(Buffer.alloc(10));
    await batch.installFace({
      printKey: "s:001",
      lang: "en",
      destDir: kept,
      artName: "art.src.webp",
      url: "https://cdn.test/1.png",
      fetchImage,
    });
    // déjà sur disque : référencé sans être recompté comme téléchargé
    const existing = path.join(tmp(), "fr");
    mkdirSync(existing, { recursive: true });
    writeFileSync(path.join(existing, "art.src.webp"), "x");
    await batch.installFace({
      printKey: "s:001",
      lang: "fr",
      destDir: existing,
      artName: "art.src.webp",
      url: "https://cdn.test/1.png",
      fetchImage,
    });

    expect(fetchImage).toHaveBeenCalledOnce();
    expect(batch.commit()).toEqual({ prints: 1, titles: 2, faces: 1 });
    expect(writePrints).toHaveBeenCalledOnce();
    expect(writeAssets).toHaveBeenCalledWith([
      {
        printKey: "s:001",
        lang: "en",
        art: "art.src.webp",
        sourceUrl: "https://cdn.test/1.png",
      },
      {
        printKey: "s:001",
        lang: "fr",
        art: "art.src.webp",
        sourceUrl: "https://cdn.test/1.png",
      },
    ]);
  });

  it("une face introuvable n'ajoute rien ; rien à écrire = pas d'écriture", async () => {
    const { index, writePrints, writeAssets } = fakeIndex();
    const batch = createPrintInstallBatch(index);
    const ok = await batch.installFace({
      printKey: "s:002",
      lang: "ja",
      destDir: path.join(tmp(), "ja"),
      artName: "art.src.webp",
      url: "https://cdn.test/404.png",
      fetchImage: async () => null,
    });
    expect(ok).toBeNull();
    expect(batch.commit()).toEqual({ prints: 0, titles: 0, faces: 0 });
    expect(writePrints).not.toHaveBeenCalled();
    expect(writeAssets).not.toHaveBeenCalled();
  });
});
