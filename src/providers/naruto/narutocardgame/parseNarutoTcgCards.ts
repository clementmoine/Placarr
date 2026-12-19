/**
 * Parse HTML narutotcgcards.com/cards — listing + fiche (og:image).
 *
 * Identité alignée sur narutomarket (`demo` / `promo` / `premium00` / `preview`)
 * pour fusionner les faces, pas pour inventer un second corpus.
 */
import { canonicalNarutoCardgameCollector } from "./canonicalCollector";
import { normalizePrintedRef } from "@/providers/naruto/narutocardgame/printedRef";
import { load } from "cheerio";

import {
  absoluteUrlFromBase,
  elementLine,
} from "@/providers/shared/jsonLdHtml";

export type NarutoTcgCardsEntry = {
  slug: string;
  name: string;
  facePath: string;
  pagePath: string;
};

export type NarutoTcgCardsIdentity = {
  setCode: string;
  number: string;
  grouping?: string | null;
};

const ORIGIN = "https://narutotcgcards.com";

/** Aperçus gallery Bandai — ordre card01…card12. */
const PREVIEW_SLUG_TO_GALLERY: Readonly<Record<string, string>> = {
  "preview-reveals-orochimaru": "g01",
  "preview-reveals-boruto-uzumaki": "g02",
  "preview-reveals-sasuke-uchiha-special": "g03",
  "preview-reveals-naruto-uzumaki-special-hidden-leaf-village": "g04",
  "preview-reveals-jiraiya": "g05",
  "preview-reveals-itachi-uchiha": "g06",
  "preview-reveals-sasuke-uchiha-the-taka": "g07",
  "preview-reveals-naruto-uzumaki-wind": "g08",
  "preview-reveals-sakura-haruno": "g09",
  "preview-reveals-tsunade": "g10",
  "preview-reveals-sasuke-uchiha-uchiha-clan": "g11",
  "preview-reveals-naruto-uzumaki-jinchuriki": "g12",
};

/**
 * Decks démo sans n° dans le slug — refs attestées côté narutomarket
 * (Orochimaru = N-017, pas le fichier K-001.webp mal nommé du hub).
 */
const DEMO_SLUG_TO_REF: Readonly<Record<string, string>> = {
  "demo-decks-choji-akimichi": "n002",
  "demo-decks-naruto-uzumaki": "n003",
  "demo-decks-orochimaru": "n017",
  "demo-decks-hinata-hyuga": "n018",
  "demo-decks-sakura-haruno": "n020",
};

const SKIP_SLUGS = new Set(["accessories", "sets"]);

export function absoluteNarutoTcgCardsUrl(pathOrUrl: string): string {
  return absoluteUrlFromBase(ORIGIN, pathOrUrl.trim()) ?? ORIGIN;
}

/** Prefers full-size `/images/cards/X.webp` over `-w160` / `-w320` / `-w640`. */
export function pickNarutoTcgCardsFacePath(
  paths: readonly string[],
): string | null {
  const full = paths.filter(
    (p) =>
      /\/images\/cards\//i.test(p) &&
      /\.webp$/i.test(p) &&
      !/-w(?:160|320|640)\.webp$/i.test(p),
  );
  if (full[0]) return full[0];
  return paths.find((p) => /\/images\/cards\//i.test(p)) ?? null;
}

export function narutoTcgCardsListingUrl(): string {
  return `${ORIGIN}/cards`;
}

export function narutoTcgCardsDetailUrl(slug: string): string {
  return `${ORIGIN}/cards/${slug}`;
}

const LISTING_HREF = /^\/cards\/([A-Za-z0-9._-]+)$/;

export function parseNarutoTcgCardsListingSlugs(html: string): string[] {
  const $ = load(html);
  const out: string[] = [];
  const seen = new Set<string>();
  $("a[href]").each((_, a) => {
    const slug = LISTING_HREF.exec($(a).attr("href") ?? "")?.[1];
    if (!slug || SKIP_SLUGS.has(slug) || seen.has(slug)) return;
    seen.add(slug);
    out.push(slug);
  });
  return out;
}

export function parseNarutoTcgCardsDetail(
  html: string,
  slug: string,
): NarutoTcgCardsEntry | null {
  const $ = load(html);
  const h1 = elementLine($("h1").first());
  const title = $("title").first().text().trim();
  const name = h1 || title.replace(/\s*[—|].*$/, "").trim() || slug;
  const og = $('meta[property="og:image"]').attr("content");
  // Chemins de face cherchés dans toute la page (srcset, données du rendu).
  const imgPaths = [
    ...(og ? [og.replace(ORIGIN, "")] : []),
    ...Array.from(html.matchAll(/\/images\/cards\/[A-Za-z0-9._-]+\.webp/g)).map(
      (x) => x[0],
    ),
  ];
  const facePath = pickNarutoTcgCardsFacePath(imgPaths);
  if (!facePath) return null;
  return {
    slug,
    name,
    facePath: facePath.startsWith("http")
      ? new URL(facePath).pathname
      : facePath,
    pagePath: `/cards/${slug}`,
  };
}

export function narutoTcgCardsIdentity(
  slug: string,
): NarutoTcgCardsIdentity | null {
  const s = slug.trim().toLowerCase();
  if (!s || SKIP_SLUGS.has(s)) return null;

  const preview = PREVIEW_SLUG_TO_GALLERY[s];
  if (preview) return { setCode: "preview", number: preview };

  if (s.startsWith("premium-card-collection-vol-00-")) {
    const m = s.match(/\b([cs])-(\d{3})\b/);
    if (!m) return null;
    const number = normalizePrintedRef(`${m[1]}-${m[2]}`);
    if (!number) return null;
    return { setCode: "premium00", number, grouping: "premiumvol00" };
  }

  if (s === "cp-001" || s === "cp-001-chakra-card") {
    return { setCode: "promo", number: "cp001", grouping: "event" };
  }
  if (s.includes("yankee")) {
    return { setCode: "promo", number: "cp001", grouping: "yankees" };
  }
  if (s.includes("gencon") || s.includes("gen-con")) {
    if (s.startsWith("cp-001") || s.includes("chakra-card")) {
      return { setCode: "promo", number: "cp001", grouping: "gencon" };
    }
  }

  const numbered = s.match(/\b([ncks])-(\d{3})\b/);
  if (numbered) {
    const number = normalizePrintedRef(`${numbered[1]}-${numbered[2]}`);
    if (!number) return null;
    return { setCode: "demo", number };
  }

  const mapped = DEMO_SLUG_TO_REF[s];
  if (mapped) {
    const number = canonicalNarutoCardgameCollector(mapped);
    if (!number) return null;
    return { setCode: "demo", number };
  }

  return null;
}
