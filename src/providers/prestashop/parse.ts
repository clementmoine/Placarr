import { pickDiscoveredBarcode } from "@/core/identify/normalize";
import {
  formatBoardGamePlayerCount,
  normalizeBoardGamePlayerCount,
} from "@/core/enrich/boardGame";

import type { PrestashopSearchProduct } from "./types";
import { load, type CheerioAPI } from "cheerio";

import { htmlToLine as stripHtml } from "@/lib/text/html";
import { elementLine } from "@/providers/shared/jsonLdHtml";
import { parseEuroPriceCents } from "@/lib/money/parsePrice";

/** Prix PrestaShop : montant numérique s'il est donné, sinon le libellé. */
export function parseFrenchPriceCents(
  priceAmount?: number,
  priceLabel?: string,
): number | undefined {
  return parseEuroPriceCents(priceAmount ?? priceLabel);
}

export function extractEditionYearFromProductName(
  name?: string,
): string | undefined {
  if (!name) return undefined;
  const trimmed = stripHtml(name);
  const parenthetical = trimmed.match(/\((\d{4})\)/);
  if (parenthetical) {
    return `${parenthetical[1]}-01-01`;
  }
  const suffix = trimmed.match(
    /\b(19\d{2}|20\d{2})\b(?!.*\b(19\d{2}|20\d{2})\b)/,
  );
  if (suffix) {
    return `${suffix[1]}-01-01`;
  }
  return undefined;
}

export function extractBarcodeFromProductUrl(url?: string): string | undefined {
  if (!url) return undefined;
  const match = url.match(/(?:^|[-_/])(\d{12,13})(?:\.html|$)/i);
  return match?.[1];
}

/** Résout l'EAN d'un hit AJAX sans confondre référence interne et code produit. */
export function resolvePrestashopSearchProductBarcode(
  product: PrestashopSearchProduct,
): string | undefined {
  return (
    pickDiscoveredBarcode([
      product.ean13,
      extractBarcodeFromProductUrl(product.link),
      product.reference,
    ]) ?? undefined
  );
}

export function pickPrestashopCoverUrl(
  product: PrestashopSearchProduct,
): string | undefined {
  const bySize = product.cover?.bySize;
  let url: string | undefined;
  if (bySize) {
    for (const key of [
      "large_default",
      "home_default",
      "medium_default",
      "small_default",
    ]) {
      const candidate = bySize[key]?.url;
      if (candidate) {
        url = candidate;
        break;
      }
    }
  }
  url = url || product.cover?.large?.url;
  if (!url) return undefined;
  return url.replace(/-home_default\//, "-large_default/");
}

export function parsePrestashopShortDescription(html: string): {
  description?: string;
  players?: string;
  playtime?: string;
  ageRating?: string;
} {
  const plain = stripHtml(html);
  const result: {
    description?: string;
    players?: string;
    playtime?: string;
    ageRating?: string;
  } = {};

  const playersMatch = plain.match(
    /(?:de\s+)?(\d+)\s*(?:à|a|-)\s*(\d+)\s*joueurs?/i,
  );
  if (playersMatch) {
    result.players = formatBoardGamePlayerCount(
      playersMatch[1],
      playersMatch[2],
    );
  } else {
    const singlePlayersMatch = plain.match(/(\d+)\s*joueurs?/i);
    if (singlePlayersMatch) {
      result.players = normalizeBoardGamePlayerCount(singlePlayersMatch[1]);
    }
  }

  const ageMatch = plain.match(/(?:à partir de|des?|dès)\s*(\d+)\s*ans?/i);
  if (ageMatch) {
    result.ageRating = `${ageMatch[1]}+`;
  }

  const minutesMatch = plain.match(/(\d+)\s*minutes?/i);
  if (minutesMatch) {
    result.playtime = `${minutesMatch[1]} min`;
  } else {
    const hoursMatch = plain.match(
      /(\d+(?:[.,]\d+)?)\s*(?:à|a|-)\s*(\d+(?:[.,]\d+)?)\s*h(?:eures?)?/i,
    );
    if (hoursMatch) {
      result.playtime = `${hoursMatch[1].replace(".", ",")} à ${hoursMatch[2].replace(".", ",")}h`;
    } else {
      const singleHourMatch = plain.match(/(\d+(?:[.,]\d+)?)\s*h(?:eures?)?/i);
      if (singleHourMatch) {
        result.playtime = `${singleHourMatch[1].replace(".", ",")}h`;
      }
    }
  }

  const description = plain
    .replace(/(?:de\s+)?\d+\s*(?:à|a|-)\s*\d+\s*joueurs?\.?/gi, "")
    .replace(/(?:à partir de|des?|dès)\s*\d+\s*ans?\.?/gi, "")
    .replace(/\d+\s*minutes?\.?/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  if (description.length >= 20) {
    result.description = description;
  }

  return result;
}

/**
 * Description longue d'une page produit PrestaShop (`div.product-description`,
 * onglet « Description » du thème standard). Beaucoup de boutiques laissent la
 * description courte vide et mettent le texte ici. Le premier bloc est celui du
 * produit courant ; les suivants appartiennent aux produits associés.
 */
export function parsePrestashopProductPageDescription(
  html: string,
): string | undefined {
  const $ = load(html);
  const text = elementLine($("div.product-description").first()) ?? "";
  return text.length >= 20 ? text : undefined;
}

/** EAN / GTIN from a PrestaShop product page (JSON-LD or `data-product` reference). */
export function parsePrestashopProductPageBarcode(
  html: string,
): string | undefined {
  const gtinMatch = html.match(/"gtin13"\s*:\s*"(\d{12,13})"/i);
  if (gtinMatch) return gtinMatch[1];

  const referenceMatch = html.match(/"reference"\s*:\s*"(\d{12,13})/i);
  return referenceMatch?.[1];
}

type Node = ReturnType<CheerioAPI>;

function parseIqitProductId(miniature: Node): number | undefined {
  const raw = miniature.is("[data-id-product]")
    ? miniature.attr("data-id-product")
    : miniature.find("[data-id-product]").first().attr("data-id-product");
  const id = raw && /^\d+$/.test(raw) ? Number.parseInt(raw, 10) : Number.NaN;
  return Number.isFinite(id) ? id : undefined;
}

function parseIqitMiniature(
  $: CheerioAPI,
  miniature: Node,
): PrestashopSearchProduct | null {
  const id_product = parseIqitProductId(miniature);
  const titleLink = miniature
    .find("h5.product-name > a[href], h3.product-title > a[href]")
    .first();
  const link =
    titleLink.attr("href")?.trim() ||
    miniature.find("a.product-cover-link[href]").first().attr("href")?.trim() ||
    miniature
      .find("a.thumbnail.product-thumbnail[href]")
      .first()
      .attr("href")
      ?.trim();
  if (!link) return null;

  const name =
    elementLine(titleLink) ||
    miniature.find("img[alt]").first().attr("alt")?.trim();
  if (!name) return null;

  // Libellé décodé, espace insécable comprise (« 19,90 € »).
  const priceLabel =
    miniature.find("span.price").first().text().replace(/\s+/g, " ").trim() ||
    undefined;
  const priceCents = parseFrenchPriceCents(undefined, priceLabel);

  const largeImage =
    miniature
      .find("[data-full-size-image-url]")
      .first()
      .attr("data-full-size-image-url") ||
    miniature
      .find("[data-image-large-src]")
      .first()
      .attr("data-image-large-src");
  const thumbImage = miniature
    .find("img[src]")
    .toArray()
    .map((img) => $(img).attr("src") ?? "")
    .find((src) => /-(?:home|large)_default/.test(src));

  const bySize: Record<string, { url?: string }> = {};
  if (largeImage) bySize.large_default = { url: largeImage };
  if (thumbImage) {
    if (thumbImage.includes("large_default")) {
      bySize.large_default = { url: thumbImage };
    } else {
      bySize.home_default = { url: thumbImage };
    }
  }

  return {
    id_product,
    name,
    link,
    price: priceLabel,
    price_amount: priceCents != null ? priceCents / 100 : undefined,
    cover: Object.keys(bySize).length > 0 ? { bySize } : undefined,
  };
}

/**
 * Parses IQIT / ZOne theme search fragments (`rendered_products` AJAX field).
 * Native PrestaShop exposes structured `products[]`; IQIT embeds miniatures in
 * HTML (`div` or `article` `.product-miniature`).
 */
export function parseIqitRenderedProducts(
  renderedHtml: string,
): PrestashopSearchProduct[] {
  if (!renderedHtml.trim()) return [];

  const $ = load(renderedHtml);
  const products: PrestashopSearchProduct[] = [];
  const seenLinks = new Set<string>();

  for (const element of $(".product-miniature")) {
    const miniature = $(element);
    if (miniature.parents(".product-miniature").length > 0) continue;
    const product = parseIqitMiniature($, miniature);
    if (!product?.link || seenLinks.has(product.link)) continue;
    seenLinks.add(product.link);
    products.push(product);
  }

  return products;
}

export { stripHtml };
