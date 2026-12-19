import { normalizePrintedRef } from "@/providers/naruto/narutocardgame/printedRef";
import { load, type CheerioAPI } from "cheerio";

import {
  absoluteUrlFromBase,
  elementLine,
} from "@/providers/shared/jsonLdHtml";

export type NarutoNindoCard = {
  slug: string;
  name: string;
  code: string;
  setSlug: string;
  type: string;
  rarity: string;
  color: string;
  illustrator: string;
  firstShown: string;
  faceUrl: string;
  pagePath: string;
  stats: Record<string, string>;
};

export type NarutoNindoIdentity = {
  setCode: string;
  number: string;
  grouping?: string | null;
};

const ORIGIN = "https://nindodb.com";

export function absoluteNarutoNindoUrl(pathOrUrl: string): string {
  return absoluteUrlFromBase(ORIGIN, pathOrUrl.trim()) ?? ORIGIN;
}

export function narutoNindoListingUrl(locale = "fr"): string {
  const code = locale.trim().toLowerCase() || "fr";
  return `${ORIGIN}/${code}/cards`;
}

export function narutoNindoDetailUrl(slug: string, locale = "fr"): string {
  const code = locale.trim().toLowerCase() || "fr";
  const s = slug.trim().toLowerCase();
  return `${ORIGIN}/${code}/cards/${s}`;
}

const CARD_HREF = /^\/(?:en|fr|it|es)\/cards\/([a-z0-9-]+)$/i;
const SET_HREF = /^\/(?:en|fr|it|es)\/sets\/([a-z0-9-]+)$/i;

export function parseNarutoNindoListingSlugs(html: string): string[] {
  const $ = load(html);
  const out: string[] = [];
  const seen = new Set<string>();
  $("[href]").each((_, el) => {
    const slug = CARD_HREF.exec($(el).attr("href") ?? "")?.[1]?.toLowerCase();
    if (!slug || seen.has(slug)) return;
    seen.add(slug);
    out.push(slug);
  });
  return out;
}

/** Couples `<dt>` / `<dd>` de la fiche, libellé → valeur. */
function parseDtDd($: CheerioAPI): Record<string, string> {
  const out: Record<string, string> = {};
  $("dt").each((_, dt) => {
    const dd = $(dt).next();
    if (!dd.is("dd")) return;
    const key = elementLine($(dt));
    const value = elementLine(dd);
    if (key && value) out[key] = value;
  });
  return out;
}

const STAT_KEYS = new Set(["DMG", "POW", "HP", "LIFE", "Chakra", "CHAKRA"]);

export function parseNarutoNindoDetail(
  html: string,
  slug: string,
  locale = "fr",
): NarutoNindoCard | null {
  const s = slug.trim().toLowerCase();
  if (!s) return null;

  const $ = load(html);
  const fields = parseDtDd($);
  const h1 = elementLine($("h1").first());
  const code = fields.Code || fields.Código || fields.Codice || "";
  const name =
    h1 ||
    $('meta[property="og:title"]')
      .attr("content")
      ?.replace(/\s*[·|].*$/, "")
      .trim() ||
    s;
  const faceUrl = $('meta[property="og:image"]').attr("content")?.trim() || "";
  const setSlug =
    $("[href]")
      .map((_, el) => SET_HREF.exec($(el).attr("href") ?? "")?.[1])
      .get()[0]
      ?.toLowerCase() || "";

  const stats: Record<string, string> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (STAT_KEYS.has(k)) stats[k.toUpperCase()] = v;
  }

  return {
    slug: s,
    name,
    code: code || s.toUpperCase(),
    setSlug,
    type: fields.Type || fields.Tipo || "",
    rarity:
      fields["Rareté"] || fields.Rarity || fields.Rareza || fields.Rarità || "",
    color:
      fields.Couleur || fields.Color || fields.Colore || fields.Colour || "",
    illustrator:
      fields.Illustrateur ||
      fields.Illustrator ||
      fields.Ilustrador ||
      fields.Illustratore ||
      "",
    firstShown:
      fields["Montrée pour la première fois"] ||
      fields["First shown"] ||
      fields["Mostrada por primera vez"] ||
      fields["Mostrata per la prima volta"] ||
      "",
    faceUrl,
    pagePath: `/${(locale || "fr").trim().toLowerCase()}/cards/${s}`,
    stats,
  };
}

/**
 * `n-009` / `N-009` → demo/n009.
 * `sample-01` → preview/g01 (galerie Bandai card01…card12).
 * `c-001` + set pcc00 → premium00/c001.
 * `cp-001-con` → promo/cp001 gencon ; yankees / event idem.
 */
export function narutoNindoIdentity(
  card: Pick<NarutoNindoCard, "slug" | "code" | "setSlug">,
): NarutoNindoIdentity | null {
  const slug = card.slug.trim().toLowerCase();
  const setSlug = card.setSlug.trim().toLowerCase();
  const code = (card.code || slug).trim().toUpperCase();

  const sample = slug.match(/^sample-(\d{1,2})$/);
  if (sample || setSlug === "sample") {
    const n = sample?.[1] ?? code.match(/SAMPLE-?(\d{1,2})/i)?.[1];
    if (!n) return null;
    return {
      setCode: "preview",
      number: `g${n.padStart(2, "0")}`,
    };
  }

  if (slug === "cp-001-yankees" || /yankee/i.test(code)) {
    return { setCode: "promo", number: "cp001", grouping: "yankees" };
  }
  if (slug === "cp-001-con" || /cp-001-con/i.test(code)) {
    return { setCode: "promo", number: "cp001", grouping: "gencon" };
  }
  if (slug === "cp-001" || code === "CP-001") {
    return { setCode: "promo", number: "cp001", grouping: "event" };
  }

  const number = normalizePrintedRef(
    code.replace(/-CON$/i, "").replace(/-YANKEES$/i, ""),
  );
  if (!number) return null;

  if (setSlug === "pcc00" || setSlug === "premium00") {
    return { setCode: "premium00", number, grouping: "premiumvol00" };
  }
  if (setSlug === "promo") {
    return { setCode: "promo", number, grouping: "event" };
  }

  return { setCode: "demo", number };
}

/**
 * Correction curée d'une fiche NindoDB (`curated/sources/nindodb-face-overrides.json`).
 * La source a parfois rangé l'image d'une variante sur la page d'une autre :
 * on prend alors la face de la page sœur, avec la preuve en note.
 */
export type NarutoNindoFaceOverride = {
  /** Slug de la page NindoDB dont l'image est en réalité celle-ci. */
  faceFromSlug?: string;
  /** Ne pas installer la face de cette page (image fausse, pas de sœur). */
  skipFace?: boolean;
  /** Pourquoi — et ce qui le montre. */
  note: string;
};

/**
 * URL de face à installer pour une fiche, corrections curées appliquées.
 * Une correction qui pointe vers une page absente n'invente rien : pas de face.
 */
export function narutoNindoFaceUrlFor(
  card: Pick<NarutoNindoCard, "slug" | "faceUrl">,
  cardsBySlug: ReadonlyMap<string, Pick<NarutoNindoCard, "faceUrl">>,
  overrides: Readonly<Record<string, NarutoNindoFaceOverride>>,
): string {
  const override = overrides[card.slug.trim().toLowerCase()];
  if (!override) return card.faceUrl;
  if (override.skipFace) return "";
  const from = override.faceFromSlug?.trim().toLowerCase();
  if (!from) return card.faceUrl;
  return cardsBySlug.get(from)?.faceUrl ?? "";
}
