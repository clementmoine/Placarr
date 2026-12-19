/**
 * Site marketing officiel Disney Lorcana (`disneylorcana.com`, WordPress
 * depuis décembre 2026).
 *
 * Menu Produits de l'accueil `/<lang>/` + sitemap Jetpack (anciennes
 * extensions absentes du menu) → fiches `/<lang>/product/<slug>/` : logos
 * wordmark sur fond transparent (meilleure qualité que les thumbs API
 * 512×288), packshots absents de lorcards, spoilers et « Contents Include ».
 * Les images passent par le CDN Jetpack (`i0.wp.com/…?fit=`) ; on garde
 * l'original `wp-content/uploads/…`. Lecture en Cheerio.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { load, type CheerioAPI } from "cheerio";

import { httpGet } from "@/lib/http/httpClient";
import { packLogsDir, packStagingDir } from "@/lib/packPaths";
import type { SealedKind } from "@/providers/shared/sealedProducts/kinds";
import {
  catalogArtefactIsFresh,
  catalogArtefactIsFreshWithin,
  hashCatalogArtefactBytes,
  packCatalogIngestLedgerPath,
  readCatalogIngestLedger,
  recordCatalogPromoteAndPurgeStaging,
} from "@/providers/shared/catalogIngestLedger";
import { TCG_CARDS_PRODUCTS_MAX_AGE_MS } from "@/providers/shared/tcgcards/productsStagingLifecycle";
import { decodeHtmlLine as decodeEntities } from "@/lib/text/html";
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";
import { sleep } from "@/lib/async";

export const OFFICIAL_SITE_ORIGIN = "https://disneylorcana.com";
/** Default locale (legacy FR harvest paths). */
export const OFFICIAL_SITE_LOCALE = "fr-FR";
/** Locales whose card catalogues we also want sealed SKUs for. */
export const OFFICIAL_SITE_LOCALES = [
  "fr-FR",
  "en-US",
  "de-DE",
  "it-IT",
] as const;
export const OFFICIAL_SITE_UA = "Placarr-lorcana-official/1.0";
const STAGING_FOLDER = "official-site";
const OFFICIAL_SITE_ARTEFACT_ID = "lorcana:official-site";

const LOCALE_TO_LANG: Readonly<Record<string, string>> = {
  "fr-FR": "fr",
  "en-US": "en",
  "de-DE": "de",
  "it-IT": "it",
};

export function officialSiteLocaleToLang(locale: string): string {
  return LOCALE_TO_LANG[locale] ?? locale.slice(0, 2).toLowerCase();
}

/** CDN filenames often start with `fr_trove.png` / `en_box.png`. */
export function inferLangFromPackshotUrl(url: string): string | null {
  const file = (url.split("/").pop() ?? "").toLowerCase();
  const prefix = /^(fr|en|de|it)[_-]/.exec(file);
  if (prefix) return prefix[1]!;
  // Flat stems: `svvuwbf6ph_de.png`, `dlc_s10_boosterdisplay-it.png`.
  const suffix = /[_-](fr|en|de|it)(?:\.[a-z0-9]+)+$/i.exec(file);
  if (suffix) return suffix[1]!.toLowerCase();
  if (/\/(fr|en|de|it)\//i.test(url)) {
    return /\/(fr|en|de|it)\//i.exec(url)![1]!.toLowerCase();
  }
  return null;
}

export type OfficialMenuEntry = {
  slug: string;
  title: string;
};

export type OfficialPackshot = {
  url: string;
  alt: string;
  kind: SealedKind | null;
};

/**
 * Carte spoilée sur la page marketing (first-look / D23 / carousel), distincte
 * des packshots scellés. Pas de numéro collection dans l'URL — l'ancrage se
 * fait ensuite par set + titre normalisé.
 */
export type OfficialSpoilerCard = {
  url: string;
  /** Alt nettoyé (`Miguel Rivera - Musicien de rue`). */
  title: string;
  /** `first-look` | `d23` | `reveal` — provenance CDN. */
  kind: "first-look" | "d23" | "reveal";
};

/** Contenu déclaré sous « Contents Include » (ou corps de page). */
export type OfficialProductContents = {
  packsContained: number | null;
  cardsPerPack: number | null;
  bullets: string[];
  /** false si le CMS a collé la fiche d'un autre produit (ex. Mickey sur /elsa-gift-box). */
  trusted: boolean;
  /** Decks / reward packs annoncés (Gateway, 2-Player Starter) — pas des boosters. */
  declaredCardCount?: number | null;
};

export type OfficialProductPage = {
  slug: string;
  title: string | null;
  /** Wordmark d'extension (alt contient « Logo », hors chrome site). */
  logoUrl: string | null;
  logoAlt: string | null;
  /** `set14` / `quest3` / `gateway1` — null si non résolu. */
  setId: string | null;
  packshots: OfficialPackshot[];
  /** Cartes spoilées (ignorées des packshots à dessein). */
  spoilers: OfficialSpoilerCard[];
  /** Packs / cartes annoncés sur la page marketing (null si absent). */
  contents: OfficialProductContents | null;
  sourceUrl: string;
  /** Print language for sealed SKUs (`fr`, `en`, …). */
  lang: string;
};

const SKIP_MENU_SLUGS = new Set(["books"]);

/** Pages historiques dont le CDN ne porte pas `sN-`. */
const SLUG_SET_IDS: Record<string, string> = {
  "the-first-chapter": "set1",
  "rise-of-the-floodborn": "set2",
  "into-the-inklands": "set3",
  "ursulas-return": "set4",
  "shimmering-skies": "set5",
  "azurite-sea": "set6",
  "archazias-island": "set7",
  "reign-of-jafar": "set8",
  fabled: "set9",
  whispers: "set10",
  winterspell: "set11",
  "wilds-unknown": "set12",
  "attack-of-the-vine": "set13",
  "hyperia-city": "set14",
  "into-the-inkdark": "set15",
  "cosmic-quest": "set16",
  "deep-trouble": "quest1",
  "palace-heist": "quest2",
  "great-hunny-rescue": "quest3",
  gateway: "gateway1",
};

/** Segment de langue WordPress (`fr-FR` → `fr`). */
function officialSitePathLang(locale: string): string {
  return officialSiteLocaleToLang(locale);
}

export function officialSiteHomeUrl(locale = OFFICIAL_SITE_LOCALE): string {
  return `${OFFICIAL_SITE_ORIGIN}/${officialSitePathLang(locale)}/`;
}

/** Fiche canonique (`/fr/product/<slug>/`) — lien de provenance ouvrable. */
export function officialSiteProductUrl(
  slug: string,
  locale = OFFICIAL_SITE_LOCALE,
): string {
  return `${OFFICIAL_SITE_ORIGIN}/${officialSitePathLang(locale)}/product/${slug}/`;
}

/** Index Jetpack : un seul jeu de sitemaps (EN) pour toutes les langues. */
export function officialSiteSitemapUrl(): string {
  return `${OFFICIAL_SITE_ORIGIN}/en/sitemap.xml`;
}

const WP_UPLOADS_RE = /^https:\/\/(?:www\.)?disneylorcana\.com\/wp-content\//i;

/** Image servie par le site officiel (WordPress) ou l'ancien CDN Nuxt. */
function isOfficialImageHost(url: string): boolean {
  return WP_UPLOADS_RE.test(url) || /ravensburger\.cloud/i.test(url);
}

/**
 * `src` → URL de l'image originale. Jetpack Photon (`iN.wp.com/<host>/<path>
 * ?fit=W,H`) est ramené au fichier `wp-content/uploads` d'origine, sans
 * redimensionnement ; l'ancien CDN reste tel quel.
 */
export function officialSiteImageUrl(src: string): string | null {
  const t = src.trim();
  if (!t || t.startsWith("data:")) return null;
  let url: URL;
  try {
    url = new URL(t.startsWith("//") ? `https:${t}` : t, OFFICIAL_SITE_ORIGIN);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const photon = /^i\d\.wp\.com$/i.test(url.hostname)
    ? /^\/((?:www\.)?disneylorcana\.com)(\/wp-content\/.+)$/i.exec(url.pathname)
    : null;
  if (photon) return `${OFFICIAL_SITE_ORIGIN}${photon[2]}`;
  if (/^(?:www\.)?disneylorcana\.com$/i.test(url.hostname)) {
    return `${OFFICIAL_SITE_ORIGIN}${url.pathname}`;
  }
  return url.toString();
}

export function officialSiteStagingDir(packId = "lorcana"): string {
  return path.join(packStagingDir(packId), STAGING_FOLDER);
}

/** Durable pages ledger — outside staging so purge does not erase it. */
export function officialSiteDurablePagesPath(packId = "lorcana"): string {
  return path.join(packLogsDir(packId), "official-site-pages.json");
}

export function officialSiteContentHashFromPages(
  pages: readonly OfficialProductPage[],
): string {
  const lines: string[] = ["schema|spoilers-v1"];
  for (const page of pages) {
    if (page.logoUrl) lines.push(`logo|${page.slug}|${page.logoUrl}`);
    for (const shot of page.packshots) {
      lines.push(`shot|${page.slug}|${shot.kind ?? "?"}|${shot.url}`);
    }
    for (const spoiler of page.spoilers ?? []) {
      lines.push(`spoiler|${page.slug}|${spoiler.kind}|${spoiler.url}`);
    }
  }
  lines.sort();
  return hashCatalogArtefactBytes(lines.join("\n"));
}

/** `set14` → `14`, `quest3` → `Q3`, `gateway1` → `G1`. */
export function officialSetIdToSetCode(setId: string | null): string | null {
  if (!setId) return null;
  const m = /^(set|quest|gateway)(\d+)$/i.exec(setId.trim());
  if (!m) return null;
  const kind = m[1]!.toLowerCase();
  const n = m[2]!;
  if (kind === "set") return n;
  if (kind === "quest") return `Q${n}`;
  return `G${n}`;
}

/**
 * Alt marketing → titre imprimable.
 * `Disney Lorcana Miguel Rivera - Musicien de rue` → `Miguel Rivera - Musicien de rue`.
 */
export function parseOfficialSpoilerTitle(alt: string): string | null {
  let title = decodeEntities(alt)
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!title) return null;
  title = title
    .replace(/^disney\s+lorcana(?:\s+tcg)?\s*[–—:-]?\s*/i, "")
    .replace(/^lorcana\s*[–—:-]?\s*/i, "")
    // WordPress : « Carte Disney Lorcana : », « Karte: », « carta di »,
    // « Image of » devant le titre ; « … card from the … » / « … karte » après.
    .replace(
      /^(?:[-–—]\s*|image\s+of\s+|(?:card|carte|karte|carta)\b(?:\s+disney\s+lorcana)?\s*(?:[:：–—-]\s*|(?:de|du|des|von|aus|di)\s+)?)/i,
      "",
    )
    .replace(/\s+(?:card|carte|karte|carta)\b(?:\s+(?:from|for)\b.*)?$/i, "")
    .trim();
  // Refuse chrome / produits / playmats.
  if (
    /^(logo|hyperia city|playmat|trove|booster|prerelease|illumineer|companion\s*app|teaser)/i.test(
      title,
    )
  ) {
    return null;
  }
  if (/playmat|product image|header|map_|teaser-double|banner/i.test(title)) {
    return null;
  }
  // Une vraie carte spoile un personnage / sort : tiret version ou nom composé.
  if (!/[–—-]/.test(title) && title.split(/\s+/).length < 2) return null;
  // Collage fréquent `Aurora -Delightful` → espace après tiret.
  title = title
    .replace(/\s*([–—-])\s*/g, " - ")
    .replace(/\s+/g, " ")
    .trim();
  if (title.length < 4 || title.length > 120) return null;
  return title;
}

export function classifyOfficialSpoilerUrl(
  url: string,
): OfficialSpoilerCard["kind"] | null {
  if (/\/first-look\//i.test(url)) return "first-look";
  if (/\/d23-card-reveal\/|\/card-reveal\//i.test(url)) return "d23";
  // PNG carte hors packshots scellés. Le CMS range tout sous
  // `…/products/s14-…/` ; les scellés sont en `…/products/s14-…/products/…`.
  if (
    /ravensburger\.cloud/i.test(url) &&
    /\.png(?:\.png)?$/i.test(url) &&
    !/\/products\/[^/]+\/products\//i.test(url) &&
    !/\/products\/(?:trove|booster|pre-release|iq)\//i.test(url) &&
    !/logo|header|map_|teaser-double|playmat|1920x1080|1080x1920/i.test(url)
  ) {
    return "reveal";
  }
  return null;
}

/** Cartes de rencontre (quêtes) : ni SKU ni spoiler de collection. */
const ENCOUNTER_CARD_RE =
  /encounter[-_\s]?cards?|\/encounter-cards\/|cartes?\s+(?:de\s+)?rencontre/i;

export function isOfficialSpoilerImage(alt: string, url: string): boolean {
  if (!/ravensburger\.cloud/i.test(url)) return false;
  if (/\/cards\/|\/glimmers\/|\/vinelings\//i.test(url)) return true;
  if (ENCOUNTER_CARD_RE.test(url) || ENCOUNTER_CARD_RE.test(alt)) {
    return true;
  }
  /*
    Flat CMS paths (`…/s12-…/svvuw….png`) look like card reveals, but alts /
    filenames for displays / troves / booster boxes are sealed packshots —
    never spoilers. Check before the reveal heuristic.
  */
  if (inferPackshotKind(alt, url)) return false;
  const kind = classifyOfficialSpoilerUrl(url);
  if (!kind) return false;
  return Boolean(parseOfficialSpoilerTitle(alt));
}

/**
 * Écrit le ledger durable. Refuse un payload sans page : une moisson vide ne
 * remplace jamais un ledger (voir `judgeOfficialSiteHarvest`).
 */
export function persistOfficialSitePagesDurable(
  payload: { pages?: readonly unknown[] },
  packId = "lorcana",
): string | null {
  if (!payload.pages?.length) return null;
  const dest = officialSiteDurablePagesPath(packId);
  writeJsonFile(dest, payload);
  return dest;
}

export function promoteOfficialSiteAndPurgeStaging(
  opts: {
    packId?: string;
    pages?: readonly OfficialProductPage[];
    force?: boolean;
  } = {},
): boolean {
  const packId = opts.packId ?? "lorcana";
  const staging = officialSiteStagingDir(packId);
  const pages =
    opts.pages ??
    readOfficialSiteLedger(staging)?.pages ??
    readOfficialSiteLedger(undefined, packId)?.pages ??
    [];
  if (!pages.length) return false;
  const contentHash = officialSiteContentHashFromPages(pages);
  if (
    !opts.force &&
    catalogArtefactIsFresh(
      readCatalogIngestLedger(packCatalogIngestLedgerPath(packId)),
      OFFICIAL_SITE_ARTEFACT_ID,
      contentHash,
    ) &&
    !existsSync(staging)
  ) {
    return false;
  }
  recordCatalogPromoteAndPurgeStaging({
    ledgerPath: packCatalogIngestLedgerPath(packId),
    artefactId: OFFICIAL_SITE_ARTEFACT_ID,
    contentHash,
    stagingPath: staging,
  });
  return true;
}

export function cleanOfficialProductTitle(raw: string | null): string | null {
  if (!raw) return null;
  // WordPress double-encode l'og:title (`&amp;#8211;`) : une passe de plus.
  const title = decodeEntities(raw)
    .replace(/\s*[|–-]\s*Disney Lorcana.*$/i, "")
    .replace(/\s+by Ravensburger.*$/i, "")
    .trim();
  return title || null;
}

const PRODUCT_PATH_RE =
  /^\/(?:fr|en|de|it|fr-FR|en-US|en-GB|de-DE|it-IT)\/product\/([a-z0-9-]+)\/?$/i;

/** Slug d'une fiche produit (une seule profondeur), sinon null. */
function officialProductSlugFromHref(href: string | undefined): string | null {
  if (!href) return null;
  let url: URL;
  try {
    url = new URL(href, OFFICIAL_SITE_ORIGIN);
  } catch {
    return null;
  }
  if (!/^(?:www\.)?disneylorcana\.com$/i.test(url.hostname)) return null;
  const slug = PRODUCT_PATH_RE.exec(url.pathname)?.[1]?.toLowerCase();
  if (!slug || SKIP_MENU_SLUGS.has(slug)) return null;
  return slug;
}

function collapse(text: string): string {
  return text
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Entrées du sous-menu Produits (accueil) : tout lien vers une fiche
 * `/<lang>/product/<slug>/`, libellé = texte du lien (localisé).
 */
export function parseOfficialProductMenu(html: string): OfficialMenuEntry[] {
  const $ = load(html);
  const bySlug = new Map<string, OfficialMenuEntry>();
  $("a[href]").each((_, el) => {
    const slug = officialProductSlugFromHref($(el).attr("href"));
    if (!slug) return;
    const title = collapse($(el).text());
    const prev = bySlug.get(slug);
    if (!prev) bySlug.set(slug, { slug, title: title || slug });
    else if (prev.title === slug && title) prev.title = title;
  });
  return [...bySlug.values()];
}

/**
 * Sitemap Jetpack : index → sitemaps de pages (hors images / news), et fiches
 * produit listées (anciennes extensions absentes du menu).
 */
export function parseOfficialSitemap(xml: string): {
  childSitemaps: string[];
  productSlugs: string[];
} {
  const $ = load(xml, { xml: true });
  const childSitemaps: string[] = [];
  $("sitemap > loc").each((_, el) => {
    const loc = $(el).text().trim();
    if (/\/sitemap-\d+\.xml$/i.test(loc)) childSitemaps.push(loc);
  });
  const productSlugs: string[] = [];
  $("url > loc").each((_, el) => {
    const slug = officialProductSlugFromHref($(el).text().trim());
    if (slug && !productSlugs.includes(slug)) productSlugs.push(slug);
  });
  return { childSitemaps, productSlugs };
}

/**
 * Heroes / banners CMS — never sealed packshots. Gift-box pages nest real
 * product shots under the same folder as a 1920×1080 header.
 */
export function isDecorativeHeroImage(alt: string, url: string): boolean {
  const hay = `${alt} ${url}`.toLowerCase();
  // Keep true sealed packshots even when the CDN folder is noisy.
  if (
    /product[-_]?shot|components|product\s*image|packshot|box\s*shot|gift[-_]?set|booster[-_]?display|booster[-_]?box/i.test(
      hay,
    )
  ) {
    return false;
  }
  if (
    /website\s*header|en-t[eê]te\s*web|key\s*art|image\s+cl[eé]|banner|spill-photo|pack-rush|double[-_]?teaser/i.test(
      hay,
    )
  ) {
    return true;
  }
  if (
    /giftbox_headers?|_1920x1080|_1080x1920|_1080x1375|_1080x1350|\/headers?\//i.test(
      url,
    )
  ) {
    return true;
  }
  if (/thumbnail-\d/i.test(url) && !/product[-_]?shot/i.test(url)) {
    return true;
  }
  return false;
}

/** Higher = prefer when several candidates share kind×lang. */
export function packshotQuality(alt: string, url: string): number {
  if (isDecorativeHeroImage(alt, url)) return -1;
  if (isNonCardOfficialAccessory(alt, url)) return -1;
  const hay = `${alt} ${url}`.toLowerCase();
  let score = 1;
  if (
    /product[-_]?shot|components|product\s*image|packshot|photo\s+d[ue]\s+produit/i.test(
      hay,
    )
  ) {
    score += 50;
  }
  if (/gift\s*box|coffret|gift[-_]?set/i.test(hay)) score += 20;
  if (/trove|display|booster/i.test(hay)) score += 10;
  /*
    Penalize wordmarks / teasers — but IQ3 box art lives under `…/logo/en_….png`
    with alt « great hunny rescue », so only punish when alt/filename say logo.
  */
  if (
    /\blogo\b/i.test(alt) ||
    /(?:^|[_/-])logo(?:[_./-]|$)/i.test(url.split("/").pop() ?? "")
  ) {
    score -= 40;
  }
  if (/teaser|double[-_]?teaser/i.test(hay)) score -= 40;
  if (ENCOUNTER_CARD_RE.test(hay)) score -= 50;
  return score;
}

/** En-têtes de la liste de contenu (EN / FR vérifiés sur le site). */
const CONTENTS_HEADER_RE =
  /(?:Contents Include|Gateway Includes|Here'?s what you'?ll find inside|Contenu)\s*:/i;
const CONTENTS_STOP_RE =
  /Welcome to the story|Bienvenue dans l'histoire|How To Play|Store Locator/i;
const BLOCK_TAGS = "p, li, ul, ol, div, section, h1, h2, h3, h4, h5, h6, tr";

/** Texte de page, une ligne par bloc (p / li / br / titres). */
function pageTextLines($: CheerioAPI): string[] {
  // `load()` enveloppe toujours le fragment dans html > body.
  const clone = $("body").clone();
  clone.find("script, style, noscript, svg, nav, header, footer").remove();
  clone.find("br").replaceWith("\n");
  clone.find(BLOCK_TAGS).each((_, el) => {
    $(el).prepend("\n").append("\n");
  });
  return clone
    .text()
    .split("\n")
    .map((line) => collapse(decodeEntities(line)))
    .filter(Boolean);
}

/** `(5) Booster packs …` / `✦ 8 Booster packs …` → `5 Booster packs …`. */
function contentsBullet(line: string): string | null {
  const t = line
    .replace(/^[✦•·*-]\s*/, "")
    .replace(/^\((\d+)\)\s*/, "$1 ")
    .trim();
  if (!/^\d+\s+\S/.test(t) || t.length >= 200) return null;
  return t;
}

/**
 * « Contents Include » + filet corps de page. Détecte les fiches CMS collées
 * (Elsa FR annonçait Mickey / Tinker Bell / 4 Fabled).
 */
export function parseOfficialProductContents(
  html: string | CheerioAPI,
  opts: { slug: string; title: string | null },
): OfficialProductContents | null {
  const $ = typeof html === "string" ? load(html) : html;
  const lines = pageTextLines($);
  const plain = lines.join(" ");

  /*
    La liste suit l'en-tête, sur la même ligne (« … find inside: 2 decks »)
    ou dans les blocs suivants ; elle s'arrête au premier bloc qui n'est plus
    une puce, ou à la section suivante de la page.
  */
  const bullets: string[] = [];
  const headerAt = lines.findIndex((line) => CONTENTS_HEADER_RE.test(line));
  if (headerAt >= 0) {
    const header = lines[headerAt]!;
    const tail = header
      .slice(header.search(CONTENTS_HEADER_RE))
      .replace(CONTENTS_HEADER_RE, "")
      .trim();
    const following = [tail, ...lines.slice(headerAt + 1)].filter(Boolean);
    for (const line of following) {
      if (CONTENTS_STOP_RE.test(line)) break;
      // Liste aplatie sur une ligne : `(1) … (5) …`.
      const parts = line.split(/(?=\(\d+\)\s)/).filter((p) => p.trim());
      const items = parts.map(contentsBullet);
      if (items.some((item) => !item)) {
        if (bullets.length) break;
        continue;
      }
      bullets.push(...(items as string[]));
    }
  }

  const identity = `${opts.slug} ${opts.title ?? ""}`.toLowerCase();
  const blob = bullets.join(" ").toLowerCase();
  let trusted = bullets.length > 0;
  if (
    trusted &&
    /elsa/.test(identity) &&
    /mickey|tinker\s*bell/.test(blob) &&
    !/elsa/.test(blob)
  ) {
    trusted = false;
  }
  if (
    trusted &&
    /scrooge|picsou/.test(identity) &&
    /mickey|tinker|elsa/.test(blob) &&
    !/scrooge|picsou/.test(blob)
  ) {
    trusted = false;
  }

  let packsContained: number | null = null;
  let cardsPerPack: number | null = null;
  if (trusted) {
    const packs =
      /(\d+)\s*(?:fabled\s+)?booster packs/i.exec(blob) ||
      /\((\d+)\)\s*Booster packs/i.exec(blob) ||
      /contient\s+(\d+)\s+boosters?/i.exec(plain) ||
      /contains\s+(\d+)\s+booster packs/i.exec(plain);
    if (packs) packsContained = Number(packs[1]);
  } else {
    // Prefer narrative body — Contents Include may still sit in `plain`.
    const packs =
      /contient\s+(\d+)\s+boosters?/i.exec(plain) ||
      /(?:box\s+)?contains\s+(\d+)\s+booster packs/i.exec(plain) ||
      /this box contains\s+(\d+)\s+booster/i.exec(plain);
    if (packs) packsContained = Number(packs[1]);
  }
  const cards =
    /each with\s+(\d+)\s+randomized cards/i.exec(trusted ? blob : plain) ||
    /(\d+)\s+cartes\s+al[eé]atoires/i.exec(plain);
  if (cards) cardsPerPack = Number(cards[1]);

  // 2-player starter / Gateway: fixed decks, no boosters — surface size only.
  let declaredFromDecks: number | null = null;
  const ready =
    /(\d+)\s+ready-to-play decks?\s*\((\d+)\s+cards?\s+each\)/i.exec(
      trusted ? blob : plain,
    ) ||
    /(\d+)\s+starter decks?\s*\((\d+)\s+cards?\s+each\)/i.exec(
      trusted ? blob : plain,
    ) ||
    /(\d+)\s+starting decks?\s*\((\d+)\s+cards?\s+each\)/i.exec(
      trusted ? blob : plain,
    );
  if (ready) {
    declaredFromDecks = Number(ready[1]) * Number(ready[2]);
  }
  const reward = /(\d+)\s+reward packs?\s*\((\d+)\s+cards?\s+each\)/i.exec(
    trusted ? blob : plain,
  );
  if (reward) {
    declaredFromDecks =
      (declaredFromDecks ?? 0) + Number(reward[1]) * Number(reward[2]);
  }

  if (packsContained == null && !bullets.length && declaredFromDecks == null) {
    return null;
  }
  return {
    packsContained,
    cardsPerPack,
    bullets,
    trusted,
    ...(declaredFromDecks != null
      ? { declaredCardCount: declaredFromDecks }
      : {}),
  };
}

function isSiteChromeLogo(alt: string, url: string): boolean {
  if (/\/_nuxt\//i.test(url)) return true;
  if (/^lorcana logo$/i.test(alt.trim())) return true;
  if (/rph logo/i.test(alt)) return true;
  return false;
}

function isSetWordmark(alt: string, url: string): boolean {
  if (isSiteChromeLogo(alt, url)) return false;
  if (!/\.png(?:\.png)?$/i.test(url) && !/\.webp$/i.test(url)) return false;
  if (!isOfficialImageHost(url)) return false;

  // Headers décoratifs (souvent « … and a logo that says … » dans l'alt).
  if (
    /header|d[ée]corative|en-t[eê]te|key\s*art|thumbnail|stub-page|teaser|banner/i.test(
      alt,
    )
  ) {
    return false;
  }
  if (
    /\/(?:header|backgrounds?|key-art|stub-page|teaser-double)\//i.test(url) ||
    /_header_|products_header|_1920|\/product-s\d+\//i.test(url) ||
    /stub-page|double_teaser|teaser/i.test(url)
  ) {
    return false;
  }

  const altHasLogo = /logo/i.test(alt);
  const file = url.split("/").pop() ?? "";
  /*
    Inkdark : alt sans « logo », chemin `/s15-logo/` ; Azurite : `dlc_s6_logo_fr.png`.
    Bare folder `…/logo/en_….png` (IQ3 box art) is NOT a wordmark — require
    `/logos/`, `/sN-logo/`, or logo in the filename.
  */
  const urlHasLogo =
    /\/logos\//i.test(url) ||
    /\/s\d+-logo\//i.test(url) ||
    /(?:^|[_/-])logo(?:[_./-]|$)/i.test(file);
  if (!altHasLogo && !urlHasLogo) return false;
  return true;
}

export function inferOfficialSetId(
  slug: string,
  urls: readonly string[],
): string | null {
  const mapped = SLUG_SET_IDS[slug.trim().toLowerCase()];
  if (mapped) return mapped;
  /*
    Dossiers `sN-…/` / `iqN-…/` de l'ancien CDN seulement : sous WordPress
    tout est dans `uploads/AAAA/MM/` et un nom de fichier (`S14-Two-Player_…`)
    n'atteste pas l'extension d'une fiche.
  */
  const blob = urls.filter((u) => /ravensburger\.cloud/i.test(u)).join(" ");
  const set = blob.match(/\/s(\d+)(?:-|\/|_|$)/i);
  if (set) return `set${Number(set[1])}`;
  const quest = blob.match(/\/iq(\d+)(?:-|\/|_)/i);
  if (quest) return `quest${Number(quest[1])}`;
  if (/\/gateway\//i.test(blob)) return "gateway1";
  return null;
}

/**
 * Accessoires CMS sans cartes (tapis, deck boxes) — ne pas minter un SKU scellé.
 * Le catch-all `product-photography` les classait sinon en `collector_box`.
 */
export function isNonCardOfficialAccessory(alt: string, url: string): boolean {
  const hay = `${alt} ${url}`.toLowerCase();
  if (
    /playmat|tapis\s*de\s*jeu|spielmatte|tappetini|game\s*mat|\/playmats?[/_-]/i.test(
      hay,
    )
  ) {
    return true;
  }
  if (
    /deck\s*box(?:es)?|bo[iî]tes?\s*(?:[àa]\s*)?deck|\/deck[-_]?box/i.test(hay)
  ) {
    return true;
  }
  return false;
}

/**
 * Titre produit pour un packshot official-site.
 * Sur une page set, le CMS colle souvent le titre du chapitre alors que le
 * shot est le starter 2 joueurs (« Two Player Starter Decks »).
 */
export function officialProductDisplayName(input: {
  pageTitle: string | null | undefined;
  packshotAlt: string | null | undefined;
  pageSlug: string;
}): string {
  const title = input.pageTitle?.trim() || "";
  const alt = input.packshotAlt?.trim() || "";
  const slug = input.pageSlug.trim().toLowerCase();

  if (
    slug !== "2-player-starter-set" &&
    /(?:two|2)[- ]?player\s+starter/i.test(alt)
  ) {
    const setName = title || slug.replace(/-/g, " ");
    return `${setName} 2-Player Starter Set`;
  }

  if (
    slug !== "2-player-starter-set" &&
    /starter\s+decks?/i.test(alt) &&
    !/gift|collection\s*starter|components/i.test(alt)
  ) {
    const setName = title || slug.replace(/-/g, " ");
    return `${setName} Starter Decks`;
  }

  return title || alt || slug.replace(/-/g, " ");
}

export function inferPackshotKind(
  alt: string,
  url: string,
  opts: { setId?: string | null } = {},
): SealedKind | null {
  const hay = `${alt} ${url}`.toLowerCase();
  const setId = (opts.setId ?? "").toLowerCase();
  if (isNonCardOfficialAccessory(alt, url)) return null;
  /*
    Quest product pages: lifestyle alts often say « trove » / spill-photo for
    the IQ box itself — never mint a parallel Illumineer's Trove SKU.
  */
  if (setId.startsWith("quest")) {
    if (
      /key\s*art|hero_|-hero|spill-photo|pack-rush|double[-_]?teaser|background/i.test(
        hay,
      ) ||
      ENCOUNTER_CARD_RE.test(hay)
    ) {
      return null;
    }
    // Card spoilers (Name - Title) — never the sealed SKU.
    if (/^\s*[A-Z][A-Za-z0-9' .]{1,40}\s*[-–—]\s*\S/.test(alt.trim())) {
      return null;
    }
    if (
      /quest|rescue|heist|trouble|hunny|miel|palais|profondeur|illumineer|\/iq\d/i.test(
        hay,
      )
    ) {
      return "quest";
    }
  }
  // Quest before trove — CMS packshots often live under …/trove/ for IQ boxes.
  if (
    /illumineer['’]?s?\s*quest|qu[eê]te\s+des\s+illumineurs|[/_-]iq\d(?:[_/-]|$)|\/products\/iq/i.test(
      hay,
    )
  ) {
    return "quest";
  }
  // Avant-première : alt seul sur WordPress (EN / FR / DE / IT relevés).
  if (/pr[eé][-\s]?release|avant[-\s]premi[eè]re|pre[-\s]?rilascio/.test(hay)) {
    return "prerelease";
  }
  if (/trove|tr[eé]sor|schatzkiste/.test(hay)) return "trove";
  if (/gift\s*box|coffret\s*cadeau|gift-set|giftset/.test(hay)) {
    return "collector_box";
  }
  /*
    Coffret « Collection Starter » : son alt énumère les boosters inclus
    (« incluant … des boosters », « bustine di espansione ») — avant booster.
  */
  if (
    /collection\s+starter|starter\s*set|starterset|coffret\s+de\s+d[ée]marrage|set\s+introduttivo/.test(
      hay,
    )
  ) {
    return "collector_box";
  }
  /*
    Display / booster box before bare « booster » — otherwise
    « Booster Box » / « Box of 24 booster packs » become random_pack SKUs.
  */
  if (
    /booster\s*display|boosterdisplay|booster[-_ ]?box/.test(hay) ||
    /\bdisplay\s*packs?\b|\bdisplay\b/.test(hay) ||
    /box\s+of\s+\d*\s*booster|bo[iî]te\s+de\s+\d*\s*(?:boosters?|paquets?\s+d['’]extension)/.test(
      hay,
    ) ||
    // IT : « bustine e i box » = boosters + display.
    /bustin[ae]\b.*\bbox\b|\bbox\b.*\bbustin[ae]\b/.test(hay)
  ) {
    return "display";
  }
  if (/booster|wrap|bustin[ae]\b|paquets?\s+d['’]extension/.test(hay)) {
    return "booster";
  }
  if (/starter|démarrage|gateway.*box\s*(?:shot|photo)|box\s*shot/.test(hay)) {
    return "collector_box";
  }
  if (/\/products\/(?:trove|booster-display|pre-release|iq)/i.test(url)) {
    if (/booster-display/i.test(url)) return "display";
    if (/\/iq/i.test(url)) return "quest";
    if (/trove/i.test(url)) return "trove";
    if (/pre-release/i.test(url)) return "prerelease";
    return "collector_box";
  }
  if (/product[-_ ]?(?:image|shot|photo)/i.test(hay)) return "collector_box";
  return null;
}

function pickPreferredLogo(
  candidates: readonly { alt: string; url: string }[],
  setId: string | null,
): { alt: string; url: string } | null {
  if (!candidates.length) return null;
  const fr = candidates.filter(
    (c) =>
      /(?:^|[/_-])fr(?:[/_.-]|$)|logo_fr|logos_fr|_fr\./i.test(c.url) ||
      /\bfr\b/i.test(c.alt),
  );
  const pool = fr.length ? fr : candidates;
  const setNeedle = setId
    ? setId.replace(/^set/, "s").replace(/^quest/, "iq")
    : null;
  const ranked = [...pool].sort((a, b) => {
    const score = (u: string) =>
      (setNeedle && new RegExp(`(?:^|/)${setNeedle}(?:-|_|/)`, "i").test(u)
        ? 10
        : 0) +
      (/dlc_.*logo/i.test(u) ? 4 : 0) +
      (/\/(?:s\d+-)?logos?\//i.test(u) ? 3 : 0) +
      (/_logo_/i.test(u) ? 2 : 0) +
      (/logo/i.test(u) ? 1 : 0);
    return score(b.url) - score(a.url);
  });
  return ranked[0] ?? null;
}

type PageImage = {
  alt: string;
  url: string;
  /** Dimensions déclarées (`width`/`height`, sinon `?fit=W,H` Jetpack). */
  width: number | null;
  height: number | null;
  /** Dans la navigation / l'en-tête / le pied du site. */
  chrome: boolean;
};

function positiveInt(value: string | undefined): number | null {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function readPageImages($: CheerioAPI): PageImage[] {
  const out: PageImage[] = [];
  $("img").each((_, el) => {
    const img = $(el);
    const raw = [img.attr("src"), img.attr("data-src")].find(
      (src) => src && !src.trim().startsWith("data:"),
    );
    const url = raw ? officialSiteImageUrl(raw) : null;
    if (!url) return;
    const fit = /[?&]fit=(\d+)(?:%2C|,)(\d+)/i.exec(raw ?? "");
    out.push({
      alt: collapse(img.attr("alt") ?? ""),
      url,
      width: positiveInt(img.attr("width")) ?? positiveInt(fit?.[1]),
      height: positiveInt(img.attr("height")) ?? positiveInt(fit?.[2]),
      chrome: img.closest("nav, header, footer").length > 0,
    });
  });
  return out;
}

/**
 * Face de carte : portrait au format carte (537×750, 299×500). Les
 * illustrations recadrées 400×500 et les teasers carrés n'en sont pas.
 */
function hasCardFaceRatio(img: PageImage): boolean {
  if (!img.width || !img.height) return false;
  const ratio = img.width / img.height;
  // 0.58 : les fonds mobiles 1080×1920 (0.5625) restent dehors.
  return ratio >= 0.58 && ratio <= 0.78;
}

/**
 * Logos wordmark + packshots utiles d'une page `/product/{slug}`.
 */
export function parseOfficialProductPage(
  html: string,
  slug: string,
  opts: { sourceUrl?: string; locale?: string; lang?: string } = {},
): OfficialProductPage {
  const locale = opts.locale ?? OFFICIAL_SITE_LOCALE;
  const lang = opts.lang ?? officialSiteLocaleToLang(locale);
  const $ = load(html);
  const imgs = readPageImages($).filter((img) => !img.chrome);

  const allUrls = imgs.map((i) => i.url);
  const setId = inferOfficialSetId(slug, allUrls);

  const logoCandidates = imgs.filter((img) => isSetWordmark(img.alt, img.url));
  const logo = pickPreferredLogo(logoCandidates, setId);

  const spoilers: OfficialSpoilerCard[] = [];
  const spoilerSeen = new Set<string>();
  type RankedShot = OfficialPackshot & { quality: number; shotLang: string };
  const ranked: RankedShot[] = [];
  for (const img of imgs) {
    if (logo && img.url === logo.url) continue;
    if (isSiteChromeLogo(img.alt, img.url)) continue;
    if (!isOfficialImageHost(img.url)) continue;

    /*
      Spoilers d'abord — jamais des packshots. Ancien CDN : chemins
      first-look / D23 / PNG carte ; WordPress : face au format carte dont
      l'alt est un titre de carte.
    */
    const legacySpoiler = isOfficialSpoilerImage(img.alt, img.url);
    const wpSpoiler =
      !legacySpoiler &&
      WP_UPLOADS_RE.test(img.url) &&
      hasCardFaceRatio(img) &&
      !inferPackshotKind(img.alt, img.url, { setId }) &&
      !isNonCardOfficialAccessory(img.alt, img.url) &&
      Boolean(parseOfficialSpoilerTitle(img.alt));
    if (legacySpoiler || wpSpoiler) {
      const spoilerKind = legacySpoiler
        ? classifyOfficialSpoilerUrl(img.url)
        : "reveal";
      const title = parseOfficialSpoilerTitle(img.alt);
      if (spoilerKind && title && !spoilerSeen.has(img.url)) {
        spoilerSeen.add(img.url);
        spoilers.push({ url: img.url, title, kind: spoilerKind });
      }
      continue;
    }

    if (isDecorativeHeroImage(img.alt, img.url)) continue;
    const quality = packshotQuality(img.alt, img.url);
    if (quality < 0) continue;

    const kind = inferPackshotKind(img.alt, img.url, { setId });
    if (!kind) continue;
    // Skip tiny card / glimmer art (déjà couvert ci-dessus ; ce filet évite
    // qu'un alt produit ambigu tombe en packshot).
    if (
      /\/cards\/|\/glimmers\/|\/vinelings\/|card-reveal|first-look/i.test(
        img.url,
      )
    )
      continue;
    /*
      Une variante par kind×langue — une page EN liste souvent en/de/it box
      art ; un seul slot `display` jetait les DE/IT. Prefer product-shot over
      a same-kind hero that slipped through.
    */
    const shotLang = inferLangFromPackshotUrl(img.url) ?? lang;
    ranked.push({
      url: img.url,
      alt: img.alt,
      kind,
      quality,
      shotLang,
    });
  }
  const packshots: OfficialPackshot[] = [];
  const kindBest = new Map<string, RankedShot>();
  for (const shot of ranked) {
    const kindKey = `${shot.kind}:${shot.shotLang}`;
    const prev = kindBest.get(kindKey);
    if (prev && prev.quality >= shot.quality) continue;
    kindBest.set(kindKey, shot);
  }
  for (const shot of kindBest.values()) {
    packshots.push({ url: shot.url, alt: shot.alt, kind: shot.kind });
  }

  // Title: og:title first, but never keep a truncated apostrophe cut
  // (`Illumineer` from `Illumineer's Quest…`). Prefer the longer <title>.
  const ogTitle = cleanOfficialProductTitle(
    $('meta[property="og:title"]').first().attr("content") ?? null,
  );
  const docTitle = cleanOfficialProductTitle($("title").first().text() || null);
  let title = ogTitle;
  if (
    docTitle &&
    (!title ||
      title.length + 8 < docTitle.length ||
      /^illumineer$/i.test(title))
  ) {
    title = docTitle;
  }

  const contents = parseOfficialProductContents($, { slug, title });

  return {
    slug,
    title,
    logoUrl: logo?.url ?? null,
    logoAlt: logo?.alt ?? null,
    setId,
    packshots,
    spoilers,
    contents,
    sourceUrl: opts.sourceUrl ?? officialSiteProductUrl(slug, locale),
    lang,
  };
}

async function fetchText(url: string): Promise<string | null> {
  try {
    const res = await httpGet<ArrayBuffer>(url, {
      headers: {
        "User-Agent": OFFICIAL_SITE_UA,
        Accept: "text/html,application/xhtml+xml",
      },
      timeout: 60_000,
      responseType: "arraybuffer",
      validateStatus: (s: number) => s === 200,
    });
    if (!res.data) return null;
    return Buffer.from(res.data).toString("utf8");
  } catch {
    return null;
  }
}

async function fetchBytes(url: string): Promise<Buffer | null> {
  try {
    const res = await httpGet<ArrayBuffer>(url, {
      headers: { "User-Agent": OFFICIAL_SITE_UA },
      timeout: 45_000,
      responseType: "arraybuffer",
      validateStatus: (s: number) => s === 200,
    });
    if (!res.data || res.data.byteLength < 200) return null;
    return Buffer.from(res.data);
  } catch {
    return null;
  }
}

export type OfficialSiteHarvest = {
  menu: number;
  pages: number;
  logos: number;
  packshots: number;
  spoilers: number;
  fail: number;
  pagesParsed: OfficialProductPage[];
  /**
   * Moisson vide ou partielle : ni le ledger durable ni le staging n'ont été
   * réécrits, `pagesParsed` est le ledger durable précédent, et l'étape ne
   * doit pas purger le staging.
   */
  rejected?: string;
};

export type OfficialSiteHarvestVerdict =
  { accept: true } | { accept: false; reason: string };

function officialSiteAssetCount(pages: readonly OfficialProductPage[]): number {
  return pages.reduce(
    (n, page) => n + (page.logoUrl ? 1 : 0) + page.packshots.length,
    0,
  );
}

/**
 * Une moisson ne remplace le ledger durable que si elle est au moins aussi
 * riche à moitié : sans page, sans aucun logo ni packshot, ou avec moins de
 * la moitié des pages / images du ledger précédent, elle est refusée (le
 * passage à WordPress avait réécrit le ledger vide le 17 décembre 2026).
 */
export function judgeOfficialSiteHarvest(
  next: readonly OfficialProductPage[],
  previous: readonly OfficialProductPage[] | null,
): OfficialSiteHarvestVerdict {
  if (!next.length) return { accept: false, reason: "aucune page produit lue" };
  const nextAssets = officialSiteAssetCount(next);
  if (!nextAssets) {
    return {
      accept: false,
      reason: `${next.length} pages sans aucun logo ni packshot`,
    };
  }
  if (previous?.length) {
    if (next.length * 2 < previous.length) {
      return {
        accept: false,
        reason: `moisson partielle : ${next.length} pages contre ${previous.length} au ledger`,
      };
    }
    const previousAssets = officialSiteAssetCount(previous);
    if (nextAssets * 2 < previousAssets) {
      return {
        accept: false,
        reason: `moisson partielle : ${nextAssets} logos + packshots contre ${previousAssets} au ledger`,
      };
    }
  }
  return { accept: true };
}

/** Ledger durable seul (pas le `pages.json` du staging). */
function readDurableOfficialSitePages(
  packId: string,
): OfficialProductPage[] | null {
  const file = officialSiteDurablePagesPath(packId);
  if (!existsSync(file)) return null;
  try {
    return (
      readJsonFile<{ pages?: OfficialProductPage[] }>(file).pages ?? []
    ).map((page) => ({
      ...page,
      lang: page.lang ?? "fr",
      spoilers: page.spoilers ?? [],
      contents: page.contents ?? null,
    }));
  } catch {
    return null;
  }
}

/** Fiches listées par le sitemap Jetpack (index → sitemaps de pages). */
async function fetchOfficialSitemapSlugs(delayMs: number): Promise<string[]> {
  const root = await fetchText(officialSiteSitemapUrl());
  if (!root) return [];
  const parsed = parseOfficialSitemap(root);
  const slugs = [...parsed.productSlugs];
  for (const child of parsed.childSitemaps) {
    if (delayMs > 0) await sleep(delayMs);
    const xml = await fetchText(child);
    if (!xml) continue;
    for (const slug of parseOfficialSitemap(xml).productSlugs) {
      if (!slugs.includes(slug)) slugs.push(slug);
    }
  }
  return slugs;
}

function readCachedHtml(file: string | null): string | null {
  if (!file || !existsSync(file)) return null;
  return readFileSync(file).byteLength > 1000
    ? readFileSync(file, "utf8")
    : null;
}

/**
 * Home + sitemap + chaque fiche produit (toutes les locales catalogue) →
 * staging + ledger, si la moisson passe `judgeOfficialSiteHarvest`.
 */
export async function harvestOfficialLorcanaSite(
  opts: {
    force?: boolean;
    stagingDir?: string;
    delayMs?: number;
    limit?: number;
    locales?: readonly string[];
    onProgress?: (message: string) => void;
    packId?: string;
  } = {},
): Promise<OfficialSiteHarvest> {
  const packId = opts.packId ?? "lorcana";
  const staging = opts.stagingDir ?? officialSiteStagingDir(packId);
  const durablePages = readDurableOfficialSitePages(packId);

  if (!opts.force && durablePages?.length) {
    const contentHash = officialSiteContentHashFromPages(durablePages);
    if (
      // Hash is of our own durable pages.json (self-hash): TTL is what lets
      // a later Sync re-harvest and discover new SKUs.
      catalogArtefactIsFreshWithin(
        readCatalogIngestLedger(packCatalogIngestLedgerPath(packId)),
        OFFICIAL_SITE_ARTEFACT_ID,
        contentHash,
        TCG_CARDS_PRODUCTS_MAX_AGE_MS,
      )
    ) {
      opts.onProgress?.("ledger frais — skip harvest HTTP");
      return {
        menu: readOfficialSiteLedger(undefined, packId)?.menu.length ?? 0,
        pages: durablePages.length,
        logos: 0,
        packshots: 0,
        spoilers: durablePages.reduce(
          (n, p) => n + (p.spoilers?.length ?? 0),
          0,
        ),
        fail: 0,
        pagesParsed: durablePages,
      };
    }
  }

  const pagesDir = path.join(staging, "pages");
  const logosDir = path.join(staging, "logos");
  const shotsDir = path.join(staging, "packshots");
  mkdirSync(pagesDir, { recursive: true });
  mkdirSync(logosDir, { recursive: true });
  mkdirSync(shotsDir, { recursive: true });

  const locales = opts.locales?.length
    ? opts.locales
    : [...OFFICIAL_SITE_LOCALES];
  const delayMs = opts.delayMs ?? 80;

  const pagesParsed: OfficialProductPage[] = [];
  const menuBySlug = new Map<string, OfficialMenuEntry>();
  let logos = 0;
  let packshots = 0;
  let spoilers = 0;
  let fail = 0;

  /*
    Le menu Produits ne montre que les sorties récentes ; le sitemap (EN, le
    même pour toutes les langues) liste aussi les anciennes extensions.
  */
  const sitemapSlugs = await fetchOfficialSitemapSlugs(delayMs);
  opts.onProgress?.(`sitemap — ${sitemapSlugs.length} fiches produit`);

  for (const locale of locales) {
    const lang = officialSiteLocaleToLang(locale);
    const homePath = path.join(staging, `home.${locale}.html`);
    let homeHtml = opts.force ? null : readCachedHtml(homePath);
    if (!homeHtml) {
      homeHtml = await fetchText(officialSiteHomeUrl(locale));
      if (homeHtml) writeFileSync(homePath, homeHtml, "utf8");
      if (delayMs > 0) await sleep(delayMs);
    }
    if (!homeHtml) {
      fail += 1;
      opts.onProgress?.(`${locale} — home inaccessible`);
    }

    const localeMenu = homeHtml ? parseOfficialProductMenu(homeHtml) : [];
    let menu = [...localeMenu];
    for (const slug of sitemapSlugs) {
      if (!menu.some((entry) => entry.slug === slug)) {
        menu.push({ slug, title: slug });
      }
    }
    if (opts.limit && opts.limit > 0) menu = menu.slice(0, opts.limit);
    for (const entry of menu) {
      if (!menuBySlug.has(entry.slug)) menuBySlug.set(entry.slug, entry);
    }
    opts.onProgress?.(
      `${locale} — ${menu.length} pages produit (${localeMenu.length} au menu)`,
    );

    for (const entry of menu) {
      const pageFile = path.join(pagesDir, `${entry.slug}.${locale}.html`);
      // Legacy FR path without locale suffix.
      const legacyFr =
        locale === "fr-FR" ? path.join(pagesDir, `${entry.slug}.html`) : null;
      let html = opts.force
        ? null
        : (readCachedHtml(pageFile) ?? readCachedHtml(legacyFr));
      if (!html) {
        html = await fetchText(officialSiteProductUrl(entry.slug, locale));
        if (html) writeFileSync(pageFile, html, "utf8");
        if (delayMs > 0) await sleep(delayMs);
      }
      if (!html) {
        fail += 1;
        continue;
      }
      const parsed = parseOfficialProductPage(html, entry.slug, {
        locale,
        lang,
        sourceUrl: officialSiteProductUrl(entry.slug, locale),
      });
      /*
        WordPress sert l'og:title anglais sur toutes les langues : le libellé
        du menu de la locale (« Invasion épineuse! ») est le nom localisé.
        Ailleurs, il ne remplace qu'un og:title tronqué (`Illumineer`).
      */
      const menuTitle = entry.title.trim();
      const localized = Boolean(menuTitle) && menuTitle !== entry.slug;
      const ogTruncated =
        !parsed.title ||
        parsed.title.length < 12 ||
        /^illumineer$/i.test(parsed.title);
      if (localized && (lang !== "en" || ogTruncated)) {
        parsed.title = menuTitle;
      }
      pagesParsed.push(parsed);

      if (parsed.logoUrl && parsed.setId && lang === "fr") {
        const ext =
          path.extname(new URL(parsed.logoUrl).pathname).toLowerCase() ||
          ".png";
        const dest = path.join(
          logosDir,
          `${parsed.setId}${ext === ".jpeg" ? ".jpg" : ext}`,
        );
        if (opts.force || !existsSync(dest)) {
          const buf = await fetchBytes(parsed.logoUrl);
          if (buf) {
            writeFileSync(dest, buf);
            logos += 1;
          } else fail += 1;
          if (delayMs > 0) await sleep(delayMs);
        }
      }

      for (const [i, shot] of parsed.packshots.entries()) {
        if (!shot.kind) continue;
        const shotLang = inferLangFromPackshotUrl(shot.url) ?? lang;
        const ext =
          path.extname(new URL(shot.url).pathname).replace(/\.png$/i, ".png") ||
          ".png";
        const safeExt =
          ext.toLowerCase() === ".jpeg" ? ".jpg" : ext.toLowerCase();
        const destName = `${entry.slug}.${shot.kind}.${i}.${shotLang}${
          safeExt.endsWith(".png") ? ".png" : safeExt
        }`;
        const dest = path.join(shotsDir, destName);
        // Legacy FR filename without lang segment.
        const legacyDest =
          shotLang === "fr"
            ? path.join(
                shotsDir,
                `${entry.slug}.${shot.kind}.${i}${
                  safeExt.endsWith(".png") ? ".png" : safeExt
                }`,
              )
            : null;
        if (
          !opts.force &&
          (existsSync(dest) || (legacyDest && existsSync(legacyDest)))
        ) {
          continue;
        }
        const buf = await fetchBytes(shot.url);
        if (buf) {
          writeFileSync(dest, buf);
          packshots += 1;
        }
        if (delayMs > 0) await sleep(delayMs);
      }

      // Compte les spoilers (téléchargement face → applyOfficialSiteSpoilerFaces).
      spoilers += parsed.spoilers.length;
    }
  }

  const menu = [...menuBySlug.values()];
  const verdict = judgeOfficialSiteHarvest(pagesParsed, durablePages);
  if (!verdict.accept) {
    opts.onProgress?.(
      `moisson refusée (${verdict.reason}) — ledger durable conservé, staging non purgé`,
    );
    return {
      menu: menu.length,
      pages: pagesParsed.length,
      logos,
      packshots,
      spoilers,
      fail,
      pagesParsed: durablePages ?? [],
      rejected: verdict.reason,
    };
  }

  const payload = {
    source: officialSiteHomeUrl(),
    locales,
    fetchedAt: new Date().toISOString(),
    menu,
    pages: pagesParsed,
  };
  writeJsonFile(path.join(staging, "pages.json"), payload);
  persistOfficialSitePagesDurable(payload, packId);

  return {
    menu: menu.length,
    pages: pagesParsed.length,
    logos,
    packshots,
    spoilers,
    fail,
    pagesParsed,
  };
}

export function readOfficialSiteLedger(
  stagingDir?: string,
  packId = "lorcana",
): {
  menu: OfficialMenuEntry[];
  pages: OfficialProductPage[];
} | null {
  const candidates = [
    stagingDir ? path.join(stagingDir, "pages.json") : null,
    path.join(officialSiteStagingDir(packId), "pages.json"),
    officialSiteDurablePagesPath(packId),
  ].filter(Boolean) as string[];

  for (const file of candidates) {
    if (!existsSync(file)) continue;
    try {
      const raw = readJsonFile<{
        menu?: OfficialMenuEntry[];
        pages?: OfficialProductPage[];
      }>(file);
      const pages = (raw.pages ?? []).map((page) => ({
        ...page,
        lang: page.lang ?? "fr",
        spoilers: page.spoilers ?? [],
        contents: page.contents ?? null,
      }));
      return {
        menu: raw.menu ?? [],
        pages,
      };
    } catch {
      /* try next */
    }
  }
  return null;
}
