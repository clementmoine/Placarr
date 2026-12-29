import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { packCardDir } from "@/lib/packPaths";
import { createLocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";

import { YUGIOH_PACK_ID } from "../pack";
import {
  fillRepaireDuDragonFrFaces,
  parseRepaireDuDragonListing,
} from "./repaireDuDragon";

const SHOP = "https://www.lerepairedudragon.fr";

/** Page de série : les tuiles d'un côté, les références dans un script. */
function listing(
  rows: { id: number; ref: string; image: number }[],
  pages: number[] = [],
): string {
  const tiles = rows
    .map(
      (row) =>
        `<div class="product-container"><a class="product_img_link" href="${SHOP}/serie/${row.id}-carte-mamo-.html" title="Carte"><img src="${SHOP}/${row.image}-home_default/carte-mamo-.jpg"></a></div>`,
    )
    .join("");
  const products = Object.fromEntries(
    rows.map((row) => [
      `${row.id}-0`,
      { id_product: String(row.id), name: "Carte", reference: row.ref },
    ]),
  );
  return `<html><body>${tiles}${pages
    .map((page) => `<a href="/2608-les-monstres-fantastiques?p=${page}">x</a>`)
    .join(
      "",
    )}<script>var p=${JSON.stringify(products)};</script></body></html>`;
}

describe("parseRepaireDuDragonListing", () => {
  it("relie chaque référence à sa fiche et à son image entière", () => {
    const parsed = parseRepaireDuDragonListing(
      listing([{ id: 174053, ref: "YMAMO-FR001", image: 191659 }], [2, 10, 3]),
    );
    expect(parsed).toEqual({
      lastPage: 10,
      products: [
        {
          reference: "mamo-fr001",
          pageUrl: `${SHOP}/serie/174053-carte-mamo-.html`,
          imageUrl: `${SHOP}/191659/x.jpg`,
        },
      ],
    });
  });

  it("ignore un produit sans tuile ou sans image propre", () => {
    const html = listing([{ id: 1, ref: "YMAMO-FR001", image: 5 }])
      .replace("5-home_default/carte-mamo-.jpg", "fr-default-home.jpg")
      .replace(
        "</script>",
        `;var q={"id_product":"9","reference":"YMAMO-FR002"}</script>`,
      );
    expect(parseRepaireDuDragonListing(html).products).toEqual([]);
  });
});

describe("fillRepaireDuDragonFrFaces", () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(path.join(os.tmpdir(), "repaire-"));
    vi.stubEnv("PLACARR_DATA_DIR", root);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(root, { recursive: true, force: true });
  });

  const dir = (set: string, card: string) =>
    packCardDir(YUGIOH_PACK_ID, { set, lang: "fr", card });
  const seed = (refs: [set: string, number: string][]) => {
    const index = createLocalPrintsIndex(YUGIOH_PACK_ID);
    index.writePrints(
      refs.map(([setCode, number]) => ({
        printKey: `yugioh:${setCode}-${number}`,
        setCode,
        number,
        cardType: "monster",
        titles: [{ lang: "fr", fullName: number, rarity: "Rare" }],
      })),
    );
    return index;
  };
  const jpeg = () =>
    sharp({ create: { width: 8, height: 8, channels: 3, background: "#0a0" } })
      .jpeg()
      .toBuffer();

  it("ne prend que les tirages convenus encore sans image, version simple d'abord", async () => {
    const index = seed([
      ["mamo", "fr001"],
      ["mamo", "fr002"],
      ["mamo", "fr121"],
      ["mamo", "fr126"],
      // Hors de l'accord : jamais demandés, même sans image.
      ["suda", "fr001"],
      ["dr1", "fr02"],
    ]);
    mkdirSync(dir("mamo", "fr002"), { recursive: true });
    writeFileSync(path.join(dir("mamo", "fr002"), "art.scanflip.webp"), "la");
    const pages: Record<string, string> = {
      [`${SHOP}/2608-les-monstres-fantastiques?p=1`]: listing(
        [
          { id: 1, ref: "YMAMO-FR001uro", image: 11 },
          { id: 2, ref: "YMAMO-FR001", image: 12 },
          { id: 3, ref: "YMAMO-FR002", image: 13 },
        ],
        [2],
      ),
      [`${SHOP}/2608-les-monstres-fantastiques?p=2`]: listing(
        [
          { id: 4, ref: "YMAMO-FR121st", image: 14 },
          { id: 5, ref: "YMAMO-FR121se", image: 15 },
        ],
        [1],
      ),
    };
    const fetchPage = vi.fn(async (url: string) => pages[url] ?? null);
    const scan = await jpeg();
    const fetchImage = vi.fn(async () => scan);

    const filled = await fillRepaireDuDragonFrFaces(index, {
      fetchPage,
      fetchImage,
      delayMs: 0,
    });

    expect(filled).toEqual({ tried: 3, written: 2, missing: ["MAMO-FR126"] });
    expect(fetchPage.mock.calls.flat()).toEqual(Object.keys(pages));
    expect(fetchImage.mock.calls.flat()).toEqual([
      `${SHOP}/12/x.jpg`,
      `${SHOP}/15/x.jpg`,
    ]);
    const art = "art.lerepairedudragon.webp";
    expect(existsSync(path.join(dir("mamo", "fr001"), art))).toBe(true);
    expect(
      index
        .listRowsForLanguage("fr")
        .find((row) => row.printKey === "yugioh:mamo-fr001"),
    ).toMatchObject({ art, sourceUrl: `${SHOP}/serie/2-carte-mamo-.html` });
  });

  it("s'arrête à la page où tout est trouvé", async () => {
    const index = seed([["mamo", "fr001"]]);
    const scan = await jpeg();
    const fetchPage = vi.fn(async () =>
      listing([{ id: 2, ref: "YMAMO-FR001", image: 12 }], [2, 10]),
    );
    const filled = await fillRepaireDuDragonFrFaces(index, {
      fetchPage,
      fetchImage: async () => scan,
      delayMs: 0,
    });
    expect(filled.written).toBe(1);
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it("ne lit aucune page quand rien ne manque", async () => {
    const index = seed([["suda", "fr001"]]);
    const fetchPage = vi.fn(async () => null);
    await expect(
      fillRepaireDuDragonFrFaces(index, { fetchPage, delayMs: 0 }),
    ).resolves.toEqual({ tried: 0, written: 0, missing: [] });
    expect(fetchPage).not.toHaveBeenCalled();
  });
});
