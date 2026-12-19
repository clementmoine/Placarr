import path from "node:path";
import { pathToFileURL } from "node:url";

import { isChallengePage } from "@/lib/http/challengeSolver";
import { httpGet } from "@/lib/http/httpClient";
import { load, type CheerioAPI } from "cheerio";

import { decodeHtmlEntities as decodeEntities } from "@/lib/text/html";
import { elementLine } from "@/providers/shared/jsonLdHtml";
import { CHROME_USER_AGENT } from "@/lib/http/userAgents";
import { writeJsonFile } from "@/lib/fs/jsonFile";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

export type HarvestedCard = {
  number: string;
  name: string;
  rarity?: string;
  href?: string;
};

export type TcdbSetSpec = {
  code: string;
  sid: number;
  slug: string;
  pages?: number;
};

export const LECLERC_TCDB_SETS: readonly TcdbSetSpec[] = [
  {
    code: "marvel21",
    sid: 454652,
    slug: "2021-E-Leclerc-Marvel-R-v-le-ton-Pouvoir",
  },
  {
    code: "marvel22",
    sid: 454491,
    slug: "2022-E-Leclerc-Marvel-Pars-en-Mission",
  },
  {
    code: "marvel23",
    sid: 454641,
    slug: "2023-E-Leclerc-Marvel-D-fie-tes-H-ros",
  },
  {
    code: "marvel24",
    sid: 463876,
    slug: "2024-E-Leclerc-Marvel-Explore-L-Univers-Marvel-avec-Groot",
  },
] as const;

const COLEKA_DISNEY25 =
  "https://www.coleka.com/fr/cartes-de-collection/cartes-de-supermarche/decouvre-la-magie-de-disney-leclerc_r46879";

const TCDB_RARITY: Record<string, string> = {
  GOLD: "gold",
  GLIT: "pailletee",
  FOIL: "holographique",
};

const VIEW_CARD_HREF = /\/ViewCard\.cfm\/sid\/\d+\/cid\/\d+\/([^?#]+)/i;
const RARITY_SUFFIX = /\s+(GOLD|GLIT|FOIL)$/i;

/**
 * Printed name and rarity of a checklist row: the description cell
 * (`td[width="90%"]`, else the cell holding a character link), without its
 * English caption (`<figcaption>`). « Courage +1 GLIT » → name + `pailletee`.
 */
function rowNameAndRarity(
  $: CheerioAPI,
  row: ReturnType<CheerioAPI>,
): { name?: string; rarity?: string } {
  let cell: ReturnType<CheerioAPI> = row.find('td[width="90%"]').first();
  if (!cell.length) {
    cell = row.find('a[href*="/Person.cfm/"]').first().closest("td");
  }
  if (!cell.length) return {};
  const own = cell.clone();
  own.find("figcaption").remove();
  const text = elementLine(own) ?? "";
  const rarityCode = text.match(RARITY_SUFFIX)?.[1]?.toUpperCase();
  const name = text.replace(RARITY_SUFFIX, "").trim();
  return {
    name: name || undefined,
    rarity: rarityCode ? TCDB_RARITY[rarityCode] : undefined,
  };
}

/**
 * Parse TCDB checklist HTML (page 1 or 2).
 * Card identity comes from the ViewCard slug of each `<tr>`
 * (`…/Set-Slug-{n}-{Name}`); the printed name and the rarity (`FOIL`,
 * `GLIT`, `GOLD`) from the row's description cell, the slug name staying the
 * fallback.
 */
export function parseTcdbChecklistHtml(html: string): HarvestedCard[] {
  const $ = load(html);
  const byNum = new Map<string, HarvestedCard>();

  for (const element of $("tr").toArray()) {
    const row = $(element);
    const link = row.find('a[href*="/ViewCard.cfm/"]').first();
    // Lien de la carte, sans la page de liste (`?PageIndex=1`) d'où on vient.
    const rawHref = link.attr("href")?.trim().split(/[?#]/)[0];
    const slug = rawHref?.match(VIEW_CARD_HREF)?.[1];
    if (!rawHref || !slug) continue;
    const cardMatch = slug.match(/-(\d+)-([A-Za-z].*)$/);
    if (!cardMatch) continue;
    const number = String(Number(cardMatch[1])).padStart(3, "0");
    const slugName = cardMatch[2]!
      .replace(/-/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const printed = rowNameAndRarity($, row);
    const name = printed.name ?? slugName;
    if (!name || /^nbsp$/i.test(name)) continue;
    const rarity = printed.rarity;
    const href = rawHref.startsWith("http")
      ? rawHref
      : `https://www.tcdb.com${rawHref}`;

    const prev = byNum.get(number);
    if (!prev || name.length >= prev.name.length) {
      byNum.set(number, {
        number,
        name,
        rarity: rarity ?? prev?.rarity,
        href,
      });
    } else if (rarity && !prev.rarity) {
      byNum.set(number, { ...prev, rarity, href: prev.href ?? href });
    }
  }

  return [...byNum.values()].sort((a, b) => a.number.localeCompare(b.number));
}

/** Parse Coleka rubrique listing (page without `?p=`). */
export function parseColekaListingHtml(html: string): HarvestedCard[] {
  const byNum = new Map<string, HarvestedCard>();
  const re =
    /<h3 class="product-title">([^<]+)<\/h3>\s*<span>\s*<span class="ref">Ref\.\s*(\d+)<\/span>/g;
  for (const m of html.matchAll(re)) {
    const name = decodeEntities(m[1] ?? "").trim();
    const number = String(Number(m[2])).padStart(3, "0");
    if (!name || /^Fixeez\b/i.test(name) || /^Album$/i.test(name)) continue;
    byNum.set(number, { number, name });
  }
  return [...byNum.values()].sort((a, b) => a.number.localeCompare(b.number));
}

export async function harvestTcdbSet(
  spec: TcdbSetSpec,
  opts: { maxTimeoutMs?: number } = {},
): Promise<HarvestedCard[]> {
  const pages = spec.pages ?? 2;
  const byNum = new Map<string, HarvestedCard>();
  const maxTimeoutMs = opts.maxTimeoutMs ?? 120_000;

  for (let page = 1; page <= pages; page += 1) {
    const url =
      page === 1
        ? `https://www.tcdb.com/Checklist.cfm/sid/${spec.sid}/${spec.slug}`
        : `https://www.tcdb.com/Checklist.cfm/sid/${spec.sid}/${spec.slug}?PageIndex=${page}`;
    const response = await httpGet<string>(url, {
      responseType: "text",
      transformResponse: [(data) => data],
      timeout: maxTimeoutMs + 5_000,
      validateStatus: () => true,
      hostProfile: "scrape",
      headers: {
        "User-Agent": CHROME_USER_AGENT,
      },
    });
    const html = String(response.data ?? "");
    if (
      response.status < 200 ||
      response.status >= 300 ||
      !html ||
      isChallengePage(html)
    ) {
      throw new Error(
        `TCDB ${spec.code} p${page}: HTTP ${response.status} or unresolved challenge`,
      );
    }
    const cardsOnPage = parseTcdbChecklistHtml(html);
    if (cardsOnPage.length === 0) {
      throw new Error(
        `TCDB ${spec.code} p${page}: checklist vide ou HTML modifié`,
      );
    }
    for (const card of cardsOnPage) {
      const prev = byNum.get(card.number);
      if (!prev || card.name.length >= prev.name.length) {
        byNum.set(card.number, { ...prev, ...card });
      }
    }
  }

  return [...byNum.values()].sort((a, b) => a.number.localeCompare(b.number));
}

/** Coleka Disney 2025 — page 1 only (pagination is Turnstile-gated). */
export async function harvestColekaDisney25Page1(
  opts: { maxTimeoutMs?: number } = {},
): Promise<HarvestedCard[]> {
  const response = await httpGet<string>(COLEKA_DISNEY25, {
    responseType: "text",
    transformResponse: [(data) => data],
    timeout: (opts.maxTimeoutMs ?? 120_000) + 5_000,
    validateStatus: () => true,
    hostProfile: "scrape",
  });
  const html = String(response.data ?? "");
  if (
    response.status < 200 ||
    response.status >= 300 ||
    !html ||
    isChallengePage(html)
  ) {
    throw new Error(
      `Coleka disney25: HTTP ${response.status} or unresolved challenge`,
    );
  }
  return parseColekaListingHtml(html);
}

async function main(): Promise<void> {
  const out: Record<string, unknown> = {};

  rawLog.info("── Coleka disney25 (page 1)…");
  try {
    const disney = await harvestColekaDisney25Page1();
    out.disney25 = { count: disney.length, cards: disney };
    rawLog.info(`   ${disney.length} cards`);
  } catch (e) {
    rawLog.error("   fail", e);
  }

  for (const spec of LECLERC_TCDB_SETS) {
    rawLog.info(`── TCDB ${spec.code}…`);
    try {
      const cards = await harvestTcdbSet(spec);
      out[spec.code] = { count: cards.length, cards };
      rawLog.info(`   ${cards.length} cards`);
    } catch (e) {
      rawLog.error("   fail", e);
    }
  }

  const dest = path.join("/tmp", "leclerc-flare-harvest.json");
  writeJsonFile(dest, out);
  rawLog.info(`── wrote ${dest}`);
}

const isMain =
  typeof process.argv[1] === "string" &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isMain) {
  main().catch((e) => {
    rawLog.error(e);
    process.exit(1);
  });
}
