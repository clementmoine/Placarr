/**
 * Faces françaises Yu-Gi-Oh! qu'aucune autre source n'a : scans de la boutique
 * Le Repaire du Dragon, lus sur ses pages de série.
 *
 * Ses conditions réservent la copie des images à son accord écrit ; le
 * propriétaire a confirmé avoir l'autorisation du site (28 décembre 2026).
 * Demande faite pour ces 146 tirages : la liste ci-dessous ne s'étend pas sans
 * une nouvelle décision. Une image déjà là n'est jamais redemandée.
 */
import { load } from "cheerio";

import { sleep } from "@/lib/async";
import { fetchHtmlPage } from "@/lib/http/htmlPage";
import { packCardDir } from "@/lib/packPaths";
import { downloadCardFaceBytes } from "@/providers/shared/cardCatalogue/faceInstall";
import { probeLocalArtBasename } from "@/providers/shared/cardCatalogue/localCatalogueFace";
import type { LocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";
import { createPrintInstallBatch } from "@/providers/shared/cardCatalogue/printInstallBatch";

import { YUGIOH_PACK_ID } from "../pack";

const SHOP = "https://www.lerepairedudragon.fr";
const ART_NAME = "art.lerepairedudragon.webp";
const DELAY_MS = 1_500;

/** Série → page de la boutique et numéros convenus (`null` : toute la série). */
const AGREED: Record<string, { page: string; numbers: string[] | null }> = {
  mamo: { page: "2608-les-monstres-fantastiques", numbers: null },
  suda: {
    page: "2334-les-tenebres-supremes",
    numbers: [
      "fr000",
      "fr008",
      "fr010",
      "fr016",
      "fr017",
      "fr018",
      "fr023",
      "fr037",
      "fr039",
      "fr049",
    ],
  },
  lavd: { page: "2612-decks-legendaires-arc-v", numbers: ["frl02", "frl08"] },
  mztm: {
    page: "2356-le-labyrinthe-du-maitre",
    numbers: ["fr006", "fr009", "fr042", "fr045"],
  },
  sddl: { page: "439-sddl-legion-dragunite", numbers: ["fr001", "fr002"] },
  pp02: { page: "203-paquet-premium-2", numbers: ["fr009"] },
  ston: { page: "89-attaque-de-neos", numbers: ["fr027"] },
};

type ShopProduct = {
  /** `mamo-fr001`, suivi du code de version s'il y en a un (`mamo-fr121se`). */
  reference: string;
  pageUrl: string;
  imageUrl: string;
};

export function parseRepaireDuDragonListing(html: string): {
  products: ShopProduct[];
  lastPage: number;
} {
  const $ = load(html);
  const tiles = new Map<string, Omit<ShopProduct, "reference">>();
  $("a.product_img_link").each((_, el) => {
    const pageUrl = $(el).attr("href") ?? "";
    const id = /\/(\d+)-[^/]*$/.exec(pageUrl)?.[1];
    const image = /\/(\d+)-[a-z_]+\/[^/]+$/.exec(
      $(el).find("img").attr("src") ?? "",
    )?.[1];
    if (id && image) {
      tiles.set(id, { pageUrl, imageUrl: `${SHOP}/${image}/x.jpg` });
    }
  });
  const products = new Map<string, ShopProduct>();
  for (const [, id, reference] of html.matchAll(
    /"id_product":"(\d+)"[^{}]*?"reference":"Y([^"]+)"/g,
  )) {
    const tile = tiles.get(id!);
    if (tile) {
      products.set(id!, { reference: reference!.toLowerCase(), ...tile });
    }
  }
  const pages = [...html.matchAll(/\?p=(\d+)/g)].map((m) => Number(m[1]));
  return { products: [...products.values()], lastPage: Math.max(1, ...pages) };
}

const referenceOf = (row: { setCode: string; number: string }) =>
  `${row.setCode}-${row.number}`.toLowerCase();

/** La version simple d'abord, sinon le code de version le plus court. */
function pickVersion(products: ShopProduct[], reference: string) {
  return products
    .filter(
      (product) =>
        product.reference.startsWith(reference) &&
        /^[a-z]*$/.test(product.reference.slice(reference.length)),
    )
    .sort(
      (a, b) =>
        a.reference.length - b.reference.length ||
        a.reference.localeCompare(b.reference),
    )[0];
}

export async function fillRepaireDuDragonFrFaces(
  index: LocalPrintsIndex,
  opts: {
    limit?: number;
    delayMs?: number;
    /** Coutures de test. */
    fetchPage?: (url: string) => Promise<string | null>;
    fetchImage?: (url: string) => Promise<Buffer | null>;
  } = {},
): Promise<{ tried: number; written: number; missing: string[] }> {
  const fetchPage = opts.fetchPage ?? fetchHtmlPage;
  const pause = () => sleep(opts.delayMs ?? DELAY_MS);
  const batch = createPrintInstallBatch(index);
  const missing: string[] = [];
  const holes = index
    .listRowsForLanguage("fr")
    .filter((row) => {
      const agreed = AGREED[row.setCode.toLowerCase()];
      const number = row.number.toLowerCase();
      return agreed && (agreed.numbers?.includes(number) ?? true);
    })
    .map((row) => ({
      row,
      destDir: packCardDir(YUGIOH_PACK_ID, {
        set: row.setCode,
        lang: "fr",
        card: row.number,
      }),
    }))
    .filter(({ row, destDir }) => !probeLocalArtBasename(destDir, row.art))
    .slice(0, opts.limit);

  const bySet = Map.groupBy(holes, ({ row }) => row.setCode.toLowerCase());
  for (const [set, setHoles] of bySet) {
    const products: ShopProduct[] = [];
    for (let page = 1, last = 1; page <= last; page += 1) {
      const html = await fetchPage(`${SHOP}/${AGREED[set]!.page}?p=${page}`);
      await pause();
      if (!html) continue;
      const listing = parseRepaireDuDragonListing(html);
      products.push(...listing.products);
      last = Math.max(last, listing.lastPage);
      // Toutes les versions simples sont là : inutile de lire la suite.
      const found = new Set(products.map((product) => product.reference));
      if (setHoles.every(({ row }) => found.has(referenceOf(row)))) break;
    }
    for (const { row, destDir } of setHoles) {
      const reference = referenceOf(row);
      const product = pickVersion(products, reference);
      const installed =
        product &&
        (await batch.installFace({
          printKey: row.printKey,
          lang: "fr",
          destDir,
          artName: ART_NAME,
          url: product.imageUrl,
          sourceUrl: product.pageUrl,
          watermarked: true,
          webpQuality: 85,
          fetchImage:
            opts.fetchImage ??
            ((url) => downloadCardFaceBytes(url, { requireImage: true })),
        }));
      if (!installed) missing.push(reference.toUpperCase());
      if (product) await pause();
    }
  }
  return { tried: holes.length, written: batch.commit().faces, missing };
}
