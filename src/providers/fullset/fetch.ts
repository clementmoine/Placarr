import { logHttpFailure } from "@/lib/http/failureLog";
import { httpGet } from "@/lib/http/httpClient";

import {
  fullSetSearchEvidenceUrl,
  fullSetSearchEvidence,
} from "./durableEvidence";
import { elementLine } from "@/providers/shared/jsonLdHtml";
import { load } from "cheerio";
import { browserHeaders } from "@/lib/http/userAgents";
import { createLog } from "@/lib/log";

const fullSetLog = createLog("FullSet");

const BASE_URL = "https://full-set.net";
const HEADERS = { ...browserHeaders("html"), Referer: `${BASE_URL}/` };

export interface FullSetSearchHit {
  url: string;
  title: string;
  /** Category label from the search card ("Jeux", "Consoles", …). */
  category?: string;
  /** Platform display label from the search card ("Playstation", …). */
  platformLabel?: string;
  year?: string;
  /** Console segment of the item URL (`psx`, `ps2_pal`, `atari2600`, …). */
  consoleSlug?: string;
}

export interface FullSetItem {
  title: string;
  productUrl: string;
  consoleLabel?: string;
  supportLabel?: string;
  genre?: string;
  releaseYear?: string;
  developer?: string;
  publisher?: string;
  /** Full Set rarity index, 0 (common) to 100 (rare). */
  rarityScore?: number;
  /** Indicative median market price as displayed ("15,00 €"). */
  medianPrice?: string;
  /** Number of marketplace listings behind the median price. */
  listingCount?: number;
}

export function fullSetConsoleSlugFromUrl(url: string): string | undefined {
  return url.match(/(?:^|\/)([^/]+)\/item\/[^/]+\.html/i)?.[1]?.toLowerCase();
}

const ITEM_PATH = /^\/[^/]+\/item\/[^/]+\.html$/i;

export function parseFullSetSearchHtml(
  html: string,
  limit = 8,
): FullSetSearchHit[] {
  const $ = load(html);
  const hits: FullSetSearchHit[] = [];

  for (const el of $("a.fs-search-card[href]").toArray()) {
    const card = $(el);
    const path = card.attr("href") ?? "";
    if (!ITEM_PATH.test(path)) continue;
    const title = elementLine(card.find("strong").first());
    if (!title) continue;
    const [category, year] = (
      elementLine(card.find(".fs-search-card__meta").first()) ?? ""
    )
      .split("•")
      .map((part) => part.trim());

    hits.push({
      url: `${BASE_URL}${path}`,
      title,
      category: category || undefined,
      platformLabel: elementLine(card.find(".fs-search-card__support").first()),
      year: year || undefined,
      consoleSlug: fullSetConsoleSlugFromUrl(path),
    });
    if (hits.length >= limit) break;
  }

  return hits;
}

const ITEM_FACT_LABELS = {
  console: /^console$/i,
  support: /^support$/i,
  genre: /^genre$/i,
  releaseYear: /^sortie$/i,
  developer: /^d[ée]veloppeur$/i,
  publisher: /^[ée]diteur$/i,
} as const;

export function parseFullSetItemHtml(
  html: string,
  productUrl: string,
): FullSetItem | null {
  const $ = load(html);
  const title = elementLine($("h1").first());
  if (!title) return null;

  const item: FullSetItem = { title, productUrl };

  $(".fs-item-qw__fact-copy").each((_, el) => {
    const label = elementLine($(el).children("small").first());
    const value = elementLine($(el).children("strong").first());
    if (!label || !value) return;
    if (ITEM_FACT_LABELS.console.test(label)) item.consoleLabel = value;
    else if (ITEM_FACT_LABELS.support.test(label)) item.supportLabel = value;
    else if (ITEM_FACT_LABELS.genre.test(label)) item.genre = value;
    else if (ITEM_FACT_LABELS.releaseYear.test(label)) {
      item.releaseYear = value.match(/\d{4}/)?.[0] ?? value;
    } else if (ITEM_FACT_LABELS.developer.test(label)) item.developer = value;
    else if (ITEM_FACT_LABELS.publisher.test(label)) item.publisher = value;
  });

  const rarity = $('[style*="--fs-rarity"]')
    .first()
    .attr("style")
    ?.match(/--fs-rarity:\s*(\d{1,3})/)?.[1];
  if (rarity != null) {
    const score = Number(rarity);
    if (Number.isFinite(score) && score >= 0 && score <= 100) {
      item.rarityScore = score;
    }
  }

  const headline = $(".fs-market__headline-price").first();
  const medianPrice = elementLine(headline.children("strong").first());
  if (medianPrice && /\d/.test(medianPrice)) item.medianPrice = medianPrice;

  const listingCount = (headline.find("small").first().text() || "").match(
    /(\d+)\s*annonces?\s+d[ée]tect[ée]es?/i,
  )?.[1];
  if (listingCount != null) item.listingCount = Number(listingCount);

  return item;
}

export async function searchFullSet(
  query: string,
  options: { limit?: number; signal?: AbortSignal } = {},
): Promise<FullSetSearchHit[]> {
  const cleaned = query.trim();
  if (!cleaned) return [];

  const limit = options.limit ?? 8;
  const searchUrl = fullSetSearchEvidenceUrl(cleaned);
  const found = await fullSetSearchEvidence.readOrSearch(
    searchUrl,
    fullSetLog,
    async () => {
      try {
        const response = await httpGet(`${BASE_URL}/recherche.php`, {
          params: { q: cleaned },
          headers: HEADERS,
          timeout: 12_000,
          signal: options.signal,
        });
        return parseFullSetSearchHtml(String(response.data), limit);
      } catch (error) {
        logHttpFailure("[FullSet] Search request failed", error);
        return [];
      }
    },
  );
  return found.slice(0, limit);
}

export async function fetchFullSetItem(
  url: string,
  signal?: AbortSignal,
): Promise<FullSetItem | null> {
  try {
    const response = await httpGet(url, {
      headers: HEADERS,
      timeout: 12_000,
      signal,
    });
    return parseFullSetItemHtml(String(response.data), url);
  } catch (error) {
    logHttpFailure("[FullSet] Item request failed", error);
    return null;
  }
}
