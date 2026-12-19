import { load, type CheerioAPI } from "cheerio";

import { resolveLocaleRegion } from "@/core/locale/preference";

import { lddbCoverUrls, lddbRefFromPath } from "./coverUrl";
import {
  LDDB_PATH_SEGMENT_RE,
  type LddbFormat,
  type LddbFormatId,
} from "./formats";
import { foldDiacritics } from "@/lib/text/fold";
import { cleanHtmlLine as cleanText } from "@/lib/text/html";
import { escapeRegExp } from "@/lib/text/regex";
import {
  absoluteUrlFromBase,
  elementLine,
} from "@/providers/shared/jsonLdHtml";

const LDDB_ORIGIN = "https://www.lddb.com";

export type LddbSearchHit = {
  id: string;
  format: LddbFormatId;
  title: string;
  url: string;
  reference?: string;
  country?: string;
  year?: number;
  thumbUrl?: string;
  /** LDDb release-date cell is literally `<b>Cancelled</b>` for unreleased SKUs. */
  cancelled?: boolean;
};

export type LddbTitle = {
  id: string;
  format: LddbFormatId;
  formatLabel: string;
  title: string;
  sourceUrl: string;
  year?: number;
  reference?: string;
  country?: string;
  barcode?: string;
  video?: string;
  specs?: string;
  category?: string;
  imdbId?: string;
  frontUrl?: string;
  backUrl?: string;
  thumbUrl?: string;
  /** Localized sibling rows from the same search (often Cancelled FR titles). */
  aliases?: string[];
};

/** LDDb / Anubis challenge page — treat as no data. */
export function isLddbBlockedHtml(html: string): boolean {
  return (
    /making sure you're not a bot/i.test(html) ||
    /techaro\.lol-anubis/i.test(html) ||
    /\/\.within\.website\/x\/cmd\/anubis/i.test(html)
  );
}

/** LDDb result rows link the catalog ref (`22/7610`); the title lives in the slug / `<b>`. */
function titleFromLddbPath(href: string): string | undefined {
  try {
    const path = new URL(href, LDDB_ORIGIN).pathname;
    if (
      new RegExp(`\\/(?:${LDDB_PATH_SEGMENT_RE})\\/shop\\/`, "i").test(path)
    ) {
      return undefined;
    }
    const parts = path.split("/").filter(Boolean);
    // /{format}/{id}/{ref…}/{Title-Slug}
    if (parts.length < 3) return undefined;
    const slug = parts[parts.length - 1];
    if (!slug) return undefined;
    const decoded = decodeURIComponent(slug)
      .replace(/:-/g, ": ")
      .replace(/[-_]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!decoded || /^[\d\W]+$/.test(decoded)) return undefined;
    // Bare catalog tokens masquerading as slug (TOYSTORY, PILA-1388).
    if (/^[A-Z0-9][A-Z0-9._/-]*$/i.test(decoded) && !/\s/.test(decoded)) {
      // Keep multi-word-looking Camel titles; drop pure catalog codes.
      if (!/[a-z][A-Z]/.test(slug) && decoded.length < 24) return undefined;
    }
    return decoded;
  } catch {
    return undefined;
  }
}

type Node = ReturnType<CheerioAPI>;

/** Texte déjà décodé par Cheerio : espaces regroupés, vide → `undefined`. */
function textLine(node: Node): string | undefined {
  return node.text().replace(/\s+/g, " ").trim() || undefined;
}

/**
 * Titre et année d'une ligne : `<b>Toy Story</b><span id="year_33828"> (1995)</span>`.
 * Le titre en gras peut contenir le surlignage de la recherche
 * (`<span class="found">`).
 */
function titleAndYearFromResultRow(row: Node): {
  title?: string;
  year?: number;
} {
  const yearSpan = row.find('span[id^="year_"]').first();
  if (!yearSpan.length) return {};
  const bold = yearSpan.prev("b");
  const title = bold.length ? textLine(bold) : undefined;
  const year = /^\s*\((\d{4})\)/.exec(yearSpan.text())?.[1];
  return {
    ...(title && title.length >= 2 && title.length <= 120 ? { title } : {}),
    ...(year ? { year: Number(year) } : {}),
  };
}

/** Release cell is literally `<b>Cancelled</b>` for unreleased LDDb SKUs. */
function isCancelledResultRow($: CheerioAPI, row: Node): boolean {
  return row
    .find("b")
    .toArray()
    .some((bold) => /^cancelled$/i.test($(bold).text().trim()));
}

function countryFromResultRow($: CheerioAPI, row: Node): string | undefined {
  // … PAL | France | IMDb icons — country is a short locale-resolvable cell.
  // Skip video standards (PAL/NTSC) which `resolveLocaleRegion` may misread.
  for (const element of row.children("td")) {
    const cell = $(element);
    if (cell.children().length > 0) continue;
    const text = textLine(cell);
    if (!text || text.length < 2 || text.length > 40) continue;
    if (/^(?:cancelled|pal|ntsc|secam)$/i.test(text)) continue;
    if (/^\d{4}(?:-\d{2}-\d{2})?$/.test(text)) continue;
    if (resolveLocaleRegion(text)) return text;
  }
  return undefined;
}

function isCatalogReferenceLabel(value: string): boolean {
  const t = value.trim();
  if (!t) return true;
  // `22/7610`, `27951.030`, `12153 AS`, `PILA-1388`, `EE 1183`
  if (/^[\d\W]+$/.test(t)) return true;
  if (/^[A-Z]{1,6}[\s._/-]?\d[\dA-Z._/-]*$/i.test(t) && t.length <= 20) {
    return true;
  }
  if (/^\d{2,6}(\s*[A-Z]{1,4})?$/i.test(t)) return true;
  return false;
}

/**
 * Parse search results: links `/laserdisc|vhd|ced|dvhs|hddvd/{id}/…`.
 * Anchor text is usually the catalog reference — title comes from the URL slug
 * or the bold name in the result row.
 */
export function parseLddbSearchHits(
  html: string,
  preferredFormat?: LddbFormat | null,
): LddbSearchHit[] {
  if (!html || isLddbBlockedHtml(html)) return [];

  const $ = load(html);
  const hits: LddbSearchHit[] = [];
  const seen = new Set<string>();
  const linkRe = new RegExp(
    `\\/(${LDDB_PATH_SEGMENT_RE})\\/(\\d+)\\/[^"']+`,
    "i",
  );

  for (const element of $("a[href]")) {
    const anchor = $(element);
    const rawHref = anchor.attr("href") ?? "";
    const match = linkRe.exec(rawHref);
    const pathSeg = match?.[1];
    const id = match?.[2];
    if (!pathSeg || !id) continue;
    if (new RegExp(`\\/${pathSeg}\\/shop\\/`, "i").test(rawHref)) continue;
    const ref = lddbRefFromPath(`/${pathSeg}/${id}/`);
    if (!ref) continue;
    const key = `${ref.format.id}:${id}`;
    if (seen.has(key)) continue;
    const href = absoluteUrlFromBase(LDDB_ORIGIN, rawHref);
    if (!href) continue;
    if (preferredFormat && ref.format.id !== preferredFormat.id) continue;

    // La ligne du résultat est celle du lien : ses marqueurs (`year_7906`,
    // `collwish_7906`) portent l'identifiant sans les zéros du lien (07906).
    const row = anchor.closest("tr");
    const fromRow = row.length ? titleAndYearFromResultRow(row) : {};
    const anchorText = elementLine(anchor) || "";
    const title =
      fromRow.title ||
      titleFromLddbPath(href) ||
      (!isCatalogReferenceLabel(anchorText) ? anchorText : undefined);
    if (!title || title.length < 2) continue;
    seen.add(key);

    const year =
      fromRow.year ||
      (() => {
        const y = /\((\d{4})\)/.exec(anchorText);
        return y ? Number(y[1]) : undefined;
      })();
    const covers = lddbCoverUrls(id, ref.format);
    // Only advertise a thumb when the result HTML actually embeds one —
    // inventing `/cover/…/thumb/{id}.jpg` for every id produced Affiche
    // tiles that 404 (Nightmare Before Christmas LD 27959, etc.).
    const thumbMentioned = new RegExp(
      `\\/cover\\/[^"'\\s]+\\/thumb\\/${id}(?:_back)?\\.jpg`,
      "i",
    ).test(html);
    const cancelled = row.length ? isCancelledResultRow($, row) : false;
    // Pays : une cellule courte de la ligne ; sinon la cellule qui suit
    // celle du lien (fixtures minimales).
    let country = row.length ? countryFromResultRow($, row) : undefined;
    if (!country) {
      const nextCell = textLine(anchor.closest("td").next("td"));
      if (nextCell && resolveLocaleRegion(nextCell)) country = nextCell;
    }
    hits.push({
      id,
      format: ref.format.id,
      title:
        title
          .replace(/\s*\(\d{4}\)\s*/, " ")
          .replace(/\s*\[[^\]]+\]\s*$/, "")
          .trim() || title,
      url: href,
      year,
      country,
      ...(cancelled ? { cancelled: true } : {}),
      ...(thumbMentioned && covers?.thumb ? { thumbUrl: covers.thumb } : {}),
    });
  }

  return hits;
}

/** Cellule `td.data` qui suit le libellé `td.field` « Nom&nbsp; ». */
function fieldCell($: CheerioAPI, fieldName: string): Node {
  const label = new RegExp(`^${fieldName}\\s*:?$`, "i");
  return $('td[class="field"]')
    .filter((_, cell) =>
      label.test(
        $(cell)
          .text()
          .replace(/\u00a0/g, " ")
          .trim(),
      ),
    )
    .first()
    .next('td[class="data"]');
}

function fieldValue($: CheerioAPI, fieldName: string): string | undefined {
  return elementLine(fieldCell($, fieldName));
}

function fieldLinkHref($: CheerioAPI, fieldName: string): string | undefined {
  const href = fieldCell($, fieldName).find("[href]").first().attr("href");
  return href ? absoluteUrlFromBase(LDDB_ORIGIN, href) : undefined;
}

/**
 * Parse a title detail page (`/laserdisc|vhd|ced|dvhs|hddvd/{id}/…`).
 */
export function parseLddbTitlePage(
  html: string,
  sourceUrl: string,
): LddbTitle | null {
  if (!html || isLddbBlockedHtml(html)) return null;

  const ref = lddbRefFromPath(sourceUrl) || lddbRefFromPath(html) || null;
  if (!ref) return null;
  const { id, format } = ref;

  let title: string | undefined;
  let year: number | undefined;
  const $ = load(html);
  const heading = elementLine($('h2[class*="lddb"]').first());
  if (heading) {
    const full = /^(.+?)\s*\((\d{4})\)\s*(?:\[[^\]]*\])?$/.exec(heading);
    if (full) {
      title = full[1].trim();
      year = Number(full[2]);
    } else {
      title = heading.replace(/\s*\[[^\]]+\]\s*$/, "").trim();
    }
  }

  if (!title) {
    title = cleanText($('meta[property="og:title"]').first().attr("content"));
  }
  if (!title) return null;

  const reference = fieldValue($, "Reference") || fieldValue($, "Cat\\. No");
  const country = fieldValue($, "Country");
  const video = fieldValue($, "Video");
  const specs = fieldValue($, "Specs") || fieldValue($, "Sound");
  const category = fieldValue($, "Category");
  const barcode =
    fieldValue($, "UPC") || fieldValue($, "EAN") || fieldValue($, "Barcode");
  const released = fieldValue($, "Released") || fieldValue($, "Release Date");
  const status = fieldValue($, "Status");
  // Detail pages for cancelled SKUs — refuse rather than ship a ghost sleeve.
  if (
    (released && /^cancelled$/i.test(released.trim())) ||
    (status && /cancel/i.test(status))
  ) {
    return null;
  }
  if (!year && released) {
    const y = /\b(19|20)\d{2}\b/.exec(released);
    if (y) year = Number(y[0]);
  }

  const imdbHref = fieldLinkHref($, "IMDb");
  const imdbId = imdbHref
    ? /(?:title\/)?(tt\d+)/i.exec(imdbHref)?.[1]
    : undefined;

  const covers = lddbCoverUrls(id, format);
  const coverPrefix = escapeRegExp(format.coverPrefix);
  const paddedId = String(Number.parseInt(id, 10) || id).padStart(5, "0");
  // Le verso n'est pas dans le DOM : le script qui retourne la pochette le
  // porte en HTML dans une chaîne (`verso:'<a …><img src="…_back.jpg">'`).
  const sources = [
    ...$("[src]")
      .toArray()
      .map((element) => $(element).attr("src") ?? ""),
    ...$("script")
      .toArray()
      .flatMap((script) =>
        [
          ...$(script)
            .text()
            .matchAll(/\bsrc=["']([^"']+)["']/g),
        ].map((match) => match[1]),
      ),
  ];
  const coverSource = (pattern: string): string | undefined => {
    const re = new RegExp(
      `^[^"']*\\/cover\\/${coverPrefix}\\/${pattern}$`,
      "i",
    );
    return sources.find((source) => re.test(source));
  };
  // Prefer full-size covers — page HTML often lists `/thumb/` first.
  const pageFront = coverSource(`(?!thumb\\/)[^"']*\\/${paddedId}\\.jpg`);
  const pageBack = coverSource(`(?!thumb\\/)[^"']*\\/${paddedId}_back\\.jpg`);
  const pageFrontThumb = Boolean(
    coverSource(`[^"']*\\/thumb\\/${paddedId}\\.jpg`),
  );
  const pageBackThumb = Boolean(
    coverSource(`[^"']*\\/thumb\\/${paddedId}_back\\.jpg`),
  );

  // Never invent cover URLs when the detail page shows no artwork — synthetic
  // `/cover/…/{id}.jpg` 404s and pollute Affiche as broken LDDb tiles.
  const frontUrl = (() => {
    const fromPage = absoluteUrlFromBase(LDDB_ORIGIN, pageFront);
    if (fromPage && !/\/thumb\//i.test(fromPage)) return fromPage;
    if (pageFrontThumb) return covers?.front;
    return undefined;
  })();
  const backUrl = (() => {
    const fromPage = absoluteUrlFromBase(LDDB_ORIGIN, pageBack);
    if (fromPage && !/\/thumb\//i.test(fromPage)) return fromPage;
    if (pageBackThumb) return covers?.back;
    return undefined;
  })();
  const thumbUrl = pageFrontThumb || pageFront ? covers?.thumb : undefined;

  return {
    id,
    format: format.id,
    formatLabel: format.label,
    title,
    sourceUrl: absoluteUrlFromBase(LDDB_ORIGIN, sourceUrl) || sourceUrl,
    year,
    reference: reference || undefined,
    country: country || undefined,
    barcode: barcode?.replace(/[^\d]/g, "") || undefined,
    video: video || undefined,
    specs: specs || undefined,
    category: category || undefined,
    imdbId,
    frontUrl,
    backUrl,
    thumbUrl,
  };
}

export function pickBestLddbHit(
  hits: LddbSearchHit[],
  query: string,
): LddbSearchHit | null {
  if (hits.length === 0) return null;
  // Cancelled SKUs (e.g. FR “L'Étrange Noël…” 27959) must not win over a
  // released sibling (27958 / 22/4193) that shares the same IMDb title.
  const pool = hits.filter((hit) => !hit.cancelled);
  if (pool.length === 0) return null;

  const q = foldDiacritics(query)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  if (!q) return pool[0] ?? null;

  const tokens = q.split(/\s+/).filter((t) => t.length > 1);
  const queryLooksFrench = /[àâäéèêëïîôùûç]|noe?l|etrange|monsieur/i.test(
    query,
  );
  let best: LddbSearchHit | null = null;
  let bestScore = -1;
  for (const hit of pool) {
    const title = foldDiacritics(hit.title)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ");
    let score = 0;
    if (title.includes(q)) score += 10;
    for (const token of tokens) {
      if (title.includes(token)) score += 2;
    }
    if (hit.thumbUrl) score += 1;
    if (
      queryLooksFrench &&
      hit.country &&
      /^france$/i.test(hit.country.trim())
    ) {
      score += 3;
    }
    if (score > bestScore) {
      bestScore = score;
      best = hit;
    }
  }
  return bestScore > 0 ? best : (pool[0] ?? null);
}

function normalizeLddbMatchText(value: string): string {
  return foldDiacritics(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function lddbSignificantTokens(value: string): string[] {
  return normalizeLddbMatchText(value)
    .split(/\s+/)
    .filter((token) => token.length > 2);
}

/** Exact or truncation stem ("Jac" covers "Jack") — LDDb-local only. */
function lddbTokenCovers(queryToken: string, titleToken: string): boolean {
  if (queryToken === titleToken) return true;
  if (queryToken.length >= 3 && titleToken.startsWith(queryToken)) return true;
  if (titleToken.length >= 3 && queryToken.startsWith(titleToken)) return true;
  return false;
}

/**
 * LDDb IMDb index paths use bare digits, zero-padded to ≥7
 * (`tt0107688` → `0107688` → `/search/IMDb/0107688`).
 */
export function normalizeLddbImdbId(
  raw: string | null | undefined,
): string | null {
  if (!raw?.trim()) return null;
  const match = /(?:tt)?(\d{1,10})/i.exec(raw.trim());
  if (!match?.[1]) return null;
  const digits = match[1];
  return digits.length >= 7 ? digits : digits.padStart(7, "0");
}

/** Other search rows (incl. Cancelled localized titles) for alias / locale. */
export function lddbSiblingTitles(
  hits: LddbSearchHit[],
  selectedId: string,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const hit of hits) {
    if (hit.id === selectedId) continue;
    const title = hit.title?.trim();
    if (!title || seen.has(title)) continue;
    seen.add(title);
    out.push(title);
  }
  return out;
}

/**
 * True when any LDDb hit for this query names the film — including Cancelled
 * FR rows whose English released sibling `pickBest` prefers. Tolerates a
 * truncated last token ("… Jac" vs "… Jack") that residual identity rejects.
 */
export function lddbHitListCoversQuery(
  query: string,
  hits: LddbSearchHit[],
): boolean {
  const qTokens = lddbSignificantTokens(query);
  if (qTokens.length < 2 || hits.length === 0) return false;

  for (const hit of hits) {
    const titleTokens = lddbSignificantTokens(hit.title);
    if (titleTokens.length === 0) continue;
    let matched = 0;
    for (const qt of qTokens) {
      if (titleTokens.some((tt) => lddbTokenCovers(qt, tt))) matched += 1;
    }
    if (matched / qTokens.length >= 0.6) return true;
  }
  return false;
}
