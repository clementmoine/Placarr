import { existsSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { fillTcgplayerGapFaces } from "./fillGapFaces";

let root: string;
beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), "tcgp-gaps-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const gap = (setId: string, localId: string, lang = "en") => ({
  printKey: `pokemon:${setId}-${localId}`,
  setId,
  localId,
  lang,
});
const face = (setId: string, folder: string) =>
  path.join(root, "en", setId, folder, "art.tcgplayer.jpg");

/** Fiche TCGdex avec l'identifiant TCGplayer attendu pour chaque carte. */
function run(
  prints: ReturnType<typeof gap>[],
  ids: Record<string, number>,
  catalogueSets: {
    setId: string;
    cards: { localId: string; title: string }[];
  }[] = [],
) {
  const images: string[] = [];
  const report = fillTcgplayerGapFaces({
    cardsRoot: root,
    prints,
    catalogueSets,
    fetchCard: async (id) => {
      if (!(id in ids)) throw new Error("404");
      return { pricing: { tcgplayer: { normal: { productId: ids[id] } } } };
    },
    downloadImage: async (url) => {
      images.push(url);
      return Buffer.alloc(600, 1);
    },
  });
  return report.then((r) => ({ ...r, images }));
}

describe("fillTcgplayerGapFaces", () => {
  it("remplit un kit par l'identifiant de la fiche TCGdex", async () => {
    const report = await run([gap("tk-xy-n", "1"), gap("tk-xy-n", "2")], {
      "tk-xy-n-1": 97996,
    });
    expect(report).toMatchObject({ prints: 2, written: 1, unmapped: 1 });
    expect(report.images).toEqual([
      "https://product-images.tcgplayer.com/fit-in/1000x1000/97996.jpg",
    ]);
    expect(existsSync(face("tk-xy-n", "001"))).toBe(true);
  });

  it("laisse vides deux tirages qui réclament le même produit", async () => {
    const report = await run([gap("ecard2", "50a"), gap("ecard2", "50b")], {
      "ecard2-50a": 85813,
      "ecard2-50b": 85813,
    });
    expect(report).toMatchObject({ written: 0, ambiguous: 2 });
    expect(report.images).toEqual([]);
  });

  it("compte aussi la carte jumelle qui a déjà une image", async () => {
    const report = await run(
      [gap("ecard2", "50b")],
      { "ecard2-50a": 85813, "ecard2-50b": 85813 },
      [
        {
          setId: "ecard2",
          cards: [
            { localId: "50a", title: "Golduck" },
            { localId: "50b", title: "Golduck" },
          ],
        },
      ],
    );
    expect(report).toMatchObject({ prints: 1, written: 0, ambiguous: 1 });
  });

  it("ne donne jamais un scan anglais à un tirage français", async () => {
    const report = await run([gap("tk-hs-r", "1", "fr")], {
      "tk-hs-r-1": 87577,
    });
    expect(report).toMatchObject({ prints: 0, written: 0 });
  });
});
