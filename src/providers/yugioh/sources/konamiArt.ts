/**
 * Illustrations officielles des pages produit de Konami : le dessin seul, sans
 * cadre ni texte. Le numéro Konami de la carte est dans le nom du fichier
 * (`Y_22952_1.webp`). Ce ne sont pas des faces de carte.
 *
 * Accord de l'éditeur, d'après le propriétaire (2026-12-29). Une requête toutes
 * les deux secondes, jamais de contournement : au premier refus, la lecture
 * s'arrête et le relevé précédent reste.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import sharp from "sharp";

import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { httpGet } from "@/lib/http/httpClient";
import { scrapeAccessBlocked } from "@/lib/http/scrapeFetch";
import { browserHeaders } from "@/lib/http/userAgents";
import { packSyncedSourcePath } from "@/lib/packPaths";

import { YUGIOH_PACK_ID } from "../pack";

const SITE = "https://www.yugioh-card.com";
const PRODUCTS = `${SITE}/eu/fr/products/`;
const PAGE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const INTERVAL_MS = 2_000;

const CATEGORY = /\/eu\/fr\/product-category\/[a-z0-9-]+\/(?=["?])/g;
const PRODUCT = /\/eu\/fr\/product\/[a-z0-9-]+(?=[/"])/g;
const ART =
  /\/eu\/wp-content\/uploads\/\d{4}\/\d{2}\/(?:US)?Y_?(\d{4,5})(?=[_.-])[^\s"'(),]*\.(?:webp|jpe?g|png)/gi;
/** Réduction ajoutée par le site : `…_1-300x300.webp`. */
const RESIZED = /-\d+x\d+(?=\.\w+$)/;

export type KonamiArt = {
  konamiId: number;
  url: string;
  /** Page produit qui la montre, et date de lecture. */
  page: string;
  observed: string;
};
type Ledger = {
  /** Illustrations de chaque page produit lue. */
  pages: Record<
    string,
    { observed: string; art: { konamiId: number; url: string }[] }
  >;
};
/** `null` = page ou image absente ; tout refus du site est une erreur. */
export type KonamiFetch = {
  page: (url: string) => Promise<string | null>;
  image: (url: string) => Promise<Buffer | null>;
};

const ledgerPath = () =>
  packSyncedSourcePath(YUGIOH_PACK_ID, "konami-art.json");
const readLedger = (): Ledger =>
  readJsonFileIfExists<Ledger>(ledgerPath()) ?? { pages: {} };

/** Fichier d'origine, gardé tel que Konami le publie. */
export function konamiArtFile({ url }: Pick<KonamiArt, "url">): string {
  return packSyncedSourcePath(
    YUGIOH_PACK_ID,
    path.join("konami-art", path.posix.basename(url)),
  );
}

export function readKonamiArt(): KonamiArt[] {
  const byUrl = new Map<string, KonamiArt>();
  for (const [page, { observed, art }] of Object.entries(readLedger().pages)) {
    for (const row of art) {
      if (!byUrl.has(row.url)) byUrl.set(row.url, { ...row, page, observed });
    }
  }
  return [...byUrl.values()];
}

export function parseKonamiArt(
  html: string,
): { konamiId: number; url: string }[] {
  const byUrl = new Map<string, number>();
  for (const [file, konamiId] of html.matchAll(ART)) {
    if (/sample/i.test(file)) continue;
    byUrl.set(SITE + file.replace(RESIZED, ""), Number(konamiId));
  }
  return [...byUrl].map(([url, konamiId]) => ({ konamiId, url }));
}

async function get<T>(url: string, responseType: "text" | "arraybuffer") {
  const { status, data } = await httpGet<T>(url, {
    headers: browserHeaders("html", "fr"),
    responseType,
    timeout: 40_000,
    minIntervalMs: INTERVAL_MS,
    challengeFallback: false,
    noDedup: true,
    validateStatus: (code) => code === 200 || code === 404 || code === 410,
  });
  return status === 200 ? data : null;
}

const site: KonamiFetch = {
  page: async (url) => {
    const html = await get<string>(url, "text");
    if (html && scrapeAccessBlocked(200, html)) {
      throw new Error(`accès refusé : ${url}`);
    }
    return html;
  },
  image: async (url) => {
    const bytes = await get<ArrayBuffer>(url, "arraybuffer");
    return bytes && Buffer.from(bytes);
  },
};

const links = (html: string | null, pattern: RegExp) =>
  (html?.match(pattern) ?? []).map((href) => SITE + href);

async function productPages(fetch: KonamiFetch): Promise<Set<string>> {
  const home = await fetch.page(PRODUCTS);
  const found = new Set(links(home, PRODUCT));
  for (const category of new Set(links(home, CATEGORY))) {
    const listed = await fetch.page(`${category}?view=all`);
    for (const page of links(listed, PRODUCT)) found.add(page);
  }
  if (!found.size) throw new Error("aucun produit sur les listes de Konami");
  return new Set([...found].map((page) => `${page}/`));
}

async function isImage(bytes: Buffer): Promise<boolean> {
  return sharp(bytes)
    .metadata()
    .then(
      () => true,
      () => false,
    );
}

export async function syncKonamiArt(
  opts: { fetch?: KonamiFetch; now?: number } = {},
): Promise<{
  pages: number;
  listed: number;
  written: number;
  missing: number;
}> {
  const { fetch = site, now = Date.now() } = opts;
  const ledger = readLedger();
  const products = await productPages(fetch);
  for (const page of products) {
    const seen = ledger.pages[page]?.observed;
    if (seen && now - Date.parse(seen) < PAGE_MAX_AGE_MS) continue;
    const html = await fetch.page(page);
    if (!html) continue;
    ledger.pages[page] = {
      observed: new Date(now).toISOString().slice(0, 10),
      art: parseKonamiArt(html),
    };
    // Écrit à chaque page : une Sync interrompue reprend où elle en était.
    writeJsonFile(ledgerPath(), ledger);
  }

  const listed = readKonamiArt();
  let written = 0;
  let missing = 0;
  for (const art of listed) {
    const file = konamiArtFile(art);
    if (existsSync(file)) continue;
    const bytes = await fetch.image(art.url);
    if (!bytes || !(await isImage(bytes))) {
      missing += 1;
      continue;
    }
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, bytes);
    written += 1;
  }
  return { pages: products.size, listed: listed.length, written, missing };
}
