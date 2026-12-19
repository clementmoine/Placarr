/**
 * ArcadeGameCards — Narutimate Ninja Fight (Data Carddass singles).
 * SKU boutique `DNI1-08` → ref imprimée `DN-008T`.
 */
import { load } from "cheerio";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { fetchTextWithFlareFallback } from "@/lib/http/scrapeFetch";
import { httpGet } from "@/lib/http/httpClient";
import { packStagingDir } from "@/lib/packPaths";

import { NARUTO_DATA_CARDDASS_PACK_ID } from "./pack";
import { parseDataCarddassPrinted } from "./printKey";
import { SAFARI_USER_AGENT } from "@/lib/http/userAgents";
import { writeJsonFile } from "@/lib/fs/jsonFile";
import { decodeHtmlEntities } from "@/lib/text/html";

export const ARCADE_DCD_CATEGORY =
  "https://www.arcadegamecards.com/product-category/naruto-narutimate-ninja-fight/";

export type ArcadeDcdRow = {
  sku: string;
  printed: string;
  title: string;
  href: string;
  imageUrl: string | null;
};

/**
 * `DNI1-08` → `DN-008T` (cabinet ナルティメットカードバトル).
 * Promos `DNI2-P01` / `DNI2-CP09` → null pour l’instant.
 */
export function arcadeDniSkuToPrinted(sku: string): string | null {
  const m = /^DNI(\d+)-(\d+)$/i.exec(sku.trim());
  if (!m) return null;
  const num = Number.parseInt(m[2]!, 10);
  if (!Number.isFinite(num)) return null;
  return `DN-${String(num).padStart(3, "0")}T`;
}

/** Prefer full-size upload URL (strip Jetpack `?fit=` size variants). */
export function arcadeNormalizeFaceUrl(
  raw: string | null | undefined,
): string | null {
  if (!raw) return null;
  const decoded = decodeHtmlEntities(raw, "attribute").trim();
  const m =
    /^(https?:\/\/(?:i\d+\.wp\.com\/)?www\.arcadegamecards\.com\/wp-content\/uploads\/\d{4}\/\d{2}\/narutimate[^?]+\.(?:jpe?g|png|webp))/i.exec(
      decoded,
    );
  if (!m) return null;
  return m[1]!.replace(/^http:\/\//i, "https://");
}

const PRODUCT_HREF = /^(?:https?:\/\/www\.arcadegamecards\.com)?\/product\//i;
const NARUTIMATE_IMAGE = /^https?:\/\/\S*narutimate\S+\.(?:jpe?g|png|webp)/i;
const IMAGE_ATTRS = new Set(["data-src", "data-large_image", "src"]);

export function parseArcadeDcdListing(html: string): ArcadeDcdRow[] {
  const $ = load(html);
  const rows: ArcadeDcdRow[] = [];
  const seen = new Set<string>();
  $('li[class*="product"]').each((_, li) => {
    const block = $(li);
    const href =
      block
        .find("a[href]")
        .toArray()
        .map((a) => $(a).attr("href") ?? "")
        .find((h) => PRODUCT_HREF.test(h)) ?? null;
    if (!href) return;
    const title =
      block.find("h2.woocommerce-loop-product__title").first().text() ||
      block
        .find("h2")
        .toArray()
        .map((h2) => $(h2).text())
        .find((t) => /DNI?\d+-[A-Z0-9]+/i.test(t)) ||
      "";
    const skuM = /\b(DNI\d+-[A-Z0-9]+)\b/i.exec(`${title} ${href}`);
    if (!skuM) return;
    const sku = skuM[1]!.toUpperCase();
    if (seen.has(sku)) return;
    seen.add(sku);
    const printed = arcadeDniSkuToPrinted(sku);
    if (!printed) return;
    // Première image Narutimate de la tuile, dans l'ordre des attributs.
    let imgRaw: string | null = null;
    for (const el of block.find("*").toArray()) {
      if (el.type !== "tag") continue;
      const hit = Object.entries(el.attribs).find(
        ([name, value]) =>
          IMAGE_ATTRS.has(name) && NARUTIMATE_IMAGE.test(value),
      );
      if (hit) {
        imgRaw = hit[1];
        break;
      }
    }
    rows.push({
      sku,
      printed,
      title: title.replace(/\s+/g, " ").trim() || sku,
      href,
      imageUrl: arcadeNormalizeFaceUrl(imgRaw),
    });
  });
  return rows;
}

const UPLOAD_FILE = /^narutimatedni(\d+)-(\d+)\.(?:jpe?g|png|webp)$/i;

/**
 * WP uploads directory listing — full-size `narutimatedni1-08.jpg` only
 * (skip `-300x450` thumbs).
 */
export function parseArcadeUploadsListing(
  html: string,
  uploadsBase = "https://www.arcadegamecards.com/wp-content/uploads/2021/03/",
): ArcadeDcdRow[] {
  const rows: ArcadeDcdRow[] = [];
  const seen = new Set<string>();
  const base = uploadsBase.endsWith("/") ? uploadsBase : `${uploadsBase}/`;
  const $ = load(html);
  for (const a of $("a[href]").toArray()) {
    const file = $(a).attr("href") ?? "";
    const match = UPLOAD_FILE.exec(file);
    if (!match) continue;
    const sku = `DNI${match[1]!}-${match[2]!}`.toUpperCase();
    if (seen.has(sku)) continue;
    seen.add(sku);
    const printed = arcadeDniSkuToPrinted(sku);
    if (!printed) continue;
    rows.push({
      sku,
      printed,
      title: sku,
      href: ARCADE_DCD_CATEGORY,
      imageUrl: `${base}${file}`,
    });
  }
  return rows;
}

function mergeArcadeRows(
  ...groups: readonly (readonly ArcadeDcdRow[])[]
): ArcadeDcdRow[] {
  const bySku = new Map<string, ArcadeDcdRow>();
  for (const group of groups) {
    for (const row of group) {
      const prev = bySku.get(row.sku);
      if (!prev) {
        bySku.set(row.sku, row);
        continue;
      }
      if (!prev.imageUrl && row.imageUrl) bySku.set(row.sku, row);
    }
  }
  return [...bySku.values()];
}

export async function harvestArcadeDataCarddass(opts?: {
  force?: boolean;
}): Promise<{ cards: number; ok: number; skip: number; fail: number }> {
  const html =
    (await fetchTextWithFlareFallback(ARCADE_DCD_CATEGORY, {
      headers: { "User-Agent": SAFARI_USER_AGENT },
    })) ?? "";
  let uploadsHtml = "";
  try {
    const res = await httpGet(
      "https://www.arcadegamecards.com/wp-content/uploads/2021/03/",
      {
        headers: { "User-Agent": SAFARI_USER_AGENT },
        responseType: "text",
        timeout: 60_000,
      },
    );
    uploadsHtml = String((res as { data?: string }).data ?? "");
  } catch {
    uploadsHtml = "";
  }
  const rows = mergeArcadeRows(
    parseArcadeDcdListing(html),
    parseArcadeUploadsListing(uploadsHtml),
  );
  const staging = path.join(
    packStagingDir(NARUTO_DATA_CARDDASS_PACK_ID),
    "arcadegamecards",
  );
  mkdirSync(staging, { recursive: true });
  writeJsonFile(path.join(staging, "listing.json"), {
    source: ARCADE_DCD_CATEGORY,
    observed: new Date().toISOString().slice(0, 10),
    rows,
  });
  let ok = 0;
  let skip = 0;
  let fail = 0;
  for (const row of rows) {
    const parsed = parseDataCarddassPrinted(row.printed);
    if (!parsed) {
      fail += 1;
      continue;
    }
    const dest = path.join(staging, `${parsed.set}-${parsed.number}.jpg`);
    if (!opts?.force && existsSync(dest)) {
      skip += 1;
      continue;
    }
    if (!row.imageUrl) {
      fail += 1;
      continue;
    }
    const imageUrl = arcadeNormalizeFaceUrl(row.imageUrl) ?? row.imageUrl;
    try {
      const res = await httpGet(imageUrl, {
        headers: {
          "User-Agent": SAFARI_USER_AGENT,
          Referer: ARCADE_DCD_CATEGORY,
        },
        responseType: "arraybuffer",
        timeout: 40_000,
      });
      const data = (res as { data?: ArrayBuffer }).data;
      if (!data || data.byteLength < 500) {
        fail += 1;
        continue;
      }
      writeFileSync(dest, Buffer.from(data));
      ok += 1;
    } catch {
      fail += 1;
    }
  }
  return { cards: rows.length, ok, skip, fail };
}

/**
 * Les cartes arcadegamecards.com appartiennent à l'édition américaine
 * "Naruto: Narutimate Ninja Fight" (DNI1 / DNI2 en anglais), dont la
 * numérotation ne correspond pas aux cartes japonaises (ex: DNI1-45 = Guy,
 * alors que DN-045T = Kankuro).
 * Pour respecter la règle d'or « pas de faux positif confiant », ces visuels
 * ne sont pas installés sous `cards/dn/ja/`.
 */
export function installArcadeDataCarddassFaces(): {
  faces: number;
  missing: string[];
} {
  return { faces: 0, missing: [] };
}
