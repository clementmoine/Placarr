/**
 * Harvest DeckCardMania Dragon Ball set fiches (idf=3 albums) → curated ledger.
 *
 * Honest scope: album pages are **set sheets**, not a per-card face dump.
 * Capture packshot + gallery URLs, Bandai ranges, rare/holo D-lists, and
 * only gallery images whose title clearly names a card (Carte SP01 / D-###).
 */
import { existsSync } from "node:fs";

import { httpGet } from "@/lib/http/httpClient";

import { dbsJccSyncedSourcePath } from "../pack";
import { parseDbsjccNumber } from "../printKey";
import { SAFARI_USER_AGENT } from "@/lib/http/userAgents";
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";
import { sleep } from "@/lib/async";
import { load, type CheerioAPI } from "cheerio";

import { decodeHtmlEntities } from "@/lib/text/html";
import { elementLine } from "@/providers/shared/jsonLdHtml";

export const DECKCARDMANIA_ORIGIN = "https://www.deckcardmania.com";
export const DECKCARDMANIA_IDF = 3;
/** Hub listing for Dragon Ball grandes séries (idd=125). */
export const DECKCARDMANIA_HUB = `${DECKCARDMANIA_ORIGIN}/?pag=cid508&idf=${DECKCARDMANIA_IDF}&idd=125`;

/**
 * Attested Dragon Ball albums under idf=3 (user-curated crawl list).
 * Mix of FR JCC séries 1–10 / SP / Promo, Super Séries, DBS CG, Zenzu Blast.
 */
export const DECKCARDMANIA_ALBUM_IDS: readonly number[] = [
  120, 119, 118, 117, 113, 112, 111, 110, 148, 81, 86, 85, 7, 6, 4, 150, 247,
  246, 248, 558, 512, 559, 517, 84,
];

export type DeckcardmaniaLine =
  "jcc-serie" | "jcc-sp" | "jcc-promo" | "super-serie" | "dbs-cg" | "other";

export type DeckcardmaniaGalleryKind =
  "packshot" | "dos" | "liste" | "exemple" | "named" | "other";

export type DeckcardmaniaGalleryImage = {
  title: string;
  url: string;
  thumbUrl: string | null;
  kind: DeckcardmaniaGalleryKind;
  /** Printed when title clearly names a card (`Carte SP01`, `D-86`, …). */
  printed: string | null;
  number: string | null;
};

export type DeckcardmaniaAlbum = {
  idm: number;
  title: string;
  albumUrl: string;
  /** `partN` / `ssN` / `tinbox` / `sp` / `promo` when dbsjcc corpus applies; else null. */
  setHint: string | null;
  line: DeckcardmaniaLine;
  bandaiRange: string | null;
  releaseText: string | null;
  rares: string[];
  holos: string[];
  /**
   * Super Série full pool (`DB001`, `DB189-1`… / ranges). Empty for Série 1–10
   * (Bandai range + rares/holos only). Printed as `D-N` / `D-Na`.
   */
  checklist: string[];
  packshotUrl: string | null;
  gallery: DeckcardmaniaGalleryImage[];
};

export type DeckcardmaniaLedger = {
  source: string;
  observed: string;
  ingest: string;
  crawl: boolean;
  note: string;
  hub: string;
  listed: number;
  albums: DeckcardmaniaAlbum[];
};

/** Decode the ISO-8859-1 body DeckCardMania serves. */
export function decodeDeckcardmaniaHtml(bytes: Uint8Array): string {
  return new TextDecoder("iso-8859-1").decode(bytes);
}

export function deckcardmaniaAlbumUrl(idm: number): string {
  return `${DECKCARDMANIA_ORIGIN}/?pag=cid508_alb&idf=${DECKCARDMANIA_IDF}&idm=${idm}`;
}

export function deckcardmaniaAbsoluteFileUrl(src: string): string | null {
  const trimmed = decodeHtmlEntities(src, "attribute").trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("//")) return `https:${trimmed}`;
  const pathPart = trimmed.replace(/^\.\//, "").replace(/^\//, "");
  return `${DECKCARDMANIA_ORIGIN}/${pathPart}`;
}

/**
 * Prefer the largest DCM file DCM actually hosts.
 * Gallery: `_iNs.jpg` (thumb) → `_iNb.jpg` (big). Album: `{idm}s.jpg` → `{idm}b.jpg`.
 * No higher “raw/ori/hd” tier exists on deckcardmania.com (probed 2026-10-15).
 */
export function preferDeckcardmaniaBigImage(src: string): string {
  return src
    .replace(/(_i\d+)s\.(jpe?g|png|gif|webp)$/i, "$1b.$2")
    .replace(/(\/\d+)s\.(jpe?g|png|gif|webp)$/i, "$1b.$2");
}

type Nodes = ReturnType<CheerioAPI>;

/** Texte d'un bloc, `<br>` lus comme `sep`, balises comme des espaces. */
function blockText($: CheerioAPI, block: Nodes, sep = " "): string {
  const own = block.clone();
  own.find("br").replaceWith(sep);
  return (elementLine(own) ?? "").replace(/\s+/g, " ").trim();
}

/** Les nœuds texte de la page, dans l'ordre du document. */
function textNodesAfter($: CheerioAPI, start: Nodes): string[] {
  const out: string[] = [];
  let seen = start.length === 0;
  const walk = (node: Nodes[number]) => {
    if (start.length && node === start[0]) {
      seen = true;
      return;
    }
    if (node.type === "text") {
      if (seen) out.push(decodeHtmlEntities(node.data));
      return;
    }
    if ("children" in node) for (const child of node.children) walk(child);
  };
  for (const node of $.root().contents().toArray()) walk(node);
  return out;
}

/**
 * Map album title → FR JCC setHint when attested.
 * `Série 1`…`Série 10` → partN ; Super Série N → ssN ; Tin box → tinbox ;
 * SP → sp ; Promo → promo. DBS Super Card Game / Zenzu → null.
 * DCM typo « Tim box » (idm=248) = Tin box métal Bandai — même setHint.
 */
export function extractSetHintFromDeckcardmaniaTitle(title: string): {
  setHint: string | null;
  line: DeckcardmaniaLine;
} {
  const t = title.replace(/\s+/g, " ").trim();
  if (/super\s+card\s+game/i.test(t) || /\bDBS\b.*\bCard\s+Game\b/i.test(t)) {
    return { setHint: null, line: "dbs-cg" };
  }
  if (/zenzu\s+blast/i.test(t)) {
    return { setHint: null, line: "other" };
  }
  if (/\bti[mn]\s*box\b/i.test(t)) {
    return { setHint: "tinbox", line: "other" };
  }
  const superSerie = t.match(/\bsuper\s+s[eé]rie\s+(\d{1,2})\b/i);
  if (superSerie) {
    const n = Number.parseInt(superSerie[1]!, 10);
    if (Number.isFinite(n) && n >= 1 && n <= 6) {
      return { setHint: `ss${n}`, line: "super-serie" };
    }
    return { setHint: null, line: "super-serie" };
  }
  if (/\bs[eé]rie\s+promo\b/i.test(t)) {
    return { setHint: "promo", line: "jcc-promo" };
  }
  if (/\bs[eé]rie\s+sp\b/i.test(t) || /\bhors[-\s]?s[eé]rie\b/i.test(t)) {
    return { setHint: "sp", line: "jcc-sp" };
  }
  const serie = t.match(/\bs[eé]rie\s+(\d{1,2})\b/i);
  if (serie) {
    const n = Number.parseInt(serie[1]!, 10);
    if (Number.isFinite(n) && n >= 1 && n <= 10) {
      return { setHint: `part${n}`, line: "jcc-serie" };
    }
  }
  return { setHint: null, line: "other" };
}

/** `1` → `a`, `2` → `b` … for DCM art variants (`189-1`, `DB189-2`). */
export function deckcardmaniaArtLetterFromIndex(index: number): string | null {
  if (!Number.isFinite(index) || index < 1 || index > 26) return null;
  return String.fromCharCode("a".charCodeAt(0) + index - 1);
}

/**
 * Normalise a D/SP/DB token from DCM lists → `D-12` / `D-189a` / `SP-1`.
 * `DB001`, `DB-102`, `DB189-1` (Super Série) need `allowArtVariants` for `-N`.
 */
export function normalizeDeckcardmaniaPrinted(
  raw: string,
  opts: { allowArtVariants?: boolean } = {},
): string | null {
  let clean = raw.trim().replace(/\*+$/, "");
  // Strip trailing pouvoir / grouping suffixes DCM glues on (enf, mai, mdk, nc6…).
  clean = clean.replace(
    /^(D\s*[-_]?\s*\d+)(?:enf|mai|mdk|main|nc\d+|kaio|holo|prism).*$/i,
    "$1",
  );

  const db = clean.match(/^DB\s*[-_]?\s*0*(\d+)(?:\s*[-–]\s*(\d+))?$/i);
  if (db) {
    const n = Number.parseInt(db[1]!, 10);
    if (!Number.isFinite(n) || n < 1) return null;
    if (db[2]) {
      if (!opts.allowArtVariants) return null;
      const letter = deckcardmaniaArtLetterFromIndex(
        Number.parseInt(db[2]!, 10),
      );
      if (!letter) return null;
      return `D-${n}${letter}`;
    }
    return `D-${n}`;
  }

  const dArt = clean.match(/^D\s*[-_]?\s*0*(\d+)\s*[-–]\s*(\d+)$/i);
  if (dArt) {
    if (!opts.allowArtVariants) return null;
    const n = Number.parseInt(dArt[1]!, 10);
    const letter = deckcardmaniaArtLetterFromIndex(
      Number.parseInt(dArt[2]!, 10),
    );
    if (!Number.isFinite(n) || n < 1 || !letter) return null;
    return `D-${n}${letter}`;
  }

  if (!/^(?:SP|D)\s*[-_]?\s*\d+[A-Z]?$/i.test(clean)) return null;
  const number = parseDbsjccNumber(clean);
  if (!number) return null;
  const split = number.match(/^(sp|d)(\d+)([a-z]?)$/i);
  if (!split) return null;
  const prefix = split[1]!.toLowerCase() === "sp" ? "SP" : "D";
  const n = Number.parseInt(split[2]!, 10);
  const letter = split[3]?.toLowerCase() ?? "";
  return `${prefix}-${n}${letter}`;
}

export type ParseDeckcardmaniaPrintedListOpts = {
  /** Bare `17` → `D-17` (Super Série holos / checklists). */
  assumeDPrefix?: boolean;
  /** `189-1` / `DB189-2` → `D-189a` / `D-189b`. */
  allowArtVariants?: boolean;
  /** Expand `DB-365 à DB-366` / `365 à 366`. */
  expandRanges?: boolean;
};

/**
 * Parse `D12, D26, D-30`, Super Série `DB001` / bare holos, optional ranges.
 * Plain integers alone need `assumeDPrefix`.
 */
export function parseDeckcardmaniaPrintedList(
  raw: string,
  opts: ParseDeckcardmaniaPrintedListOpts = {},
): string[] {
  let text = raw.replace(/\s+/g, " ").trim();
  if (opts.expandRanges) {
    text = text.replace(
      /(?:DB\s*[-_]?\s*)?(\d+)\s*(?:à|a)\s*(?:DB\s*[-_]?\s*)?(\d+)/gi,
      (full, a, b) => {
        const lo = Number.parseInt(a, 10);
        const hi = Number.parseInt(b, 10);
        if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi < lo)
          return full;
        if (hi - lo > 200) return full;
        return Array.from(
          { length: hi - lo + 1 },
          (_, i) => `D-${lo + i}`,
        ).join(", ");
      },
    );
  }

  const out: string[] = [];
  const seen = new Set<string>();
  const tokens = text
    .split(/[,;]/)
    .map((t) => t.trim())
    .filter(Boolean);
  const normOpts = { allowArtVariants: opts.allowArtVariants === true };
  for (const token of tokens) {
    const cleaned = token
      .replace(/\*+$/, "")
      .replace(/[.:;]+$/g, "")
      .trim();
    if (!cleaned) continue;
    // Skip ambiguous variants unless Super Série art letters are enabled.
    if (
      !opts.allowArtVariants &&
      /(?:^|DB?\s*[-_]?\s*)\d+\s*[-–]\s*\d+/i.test(cleaned)
    ) {
      continue;
    }
    let printed = normalizeDeckcardmaniaPrinted(cleaned, normOpts);
    if (!printed && opts.assumeDPrefix) {
      const bareArt = cleaned.match(/^(\d+)\s*[-–]\s*(\d+)$/);
      if (bareArt && opts.allowArtVariants) {
        printed = normalizeDeckcardmaniaPrinted(
          `D-${bareArt[1]}-${bareArt[2]}`,
          normOpts,
        );
      } else {
        const bare = cleaned.match(/^(\d+)$/);
        if (bare) {
          printed = normalizeDeckcardmaniaPrinted(`D-${bare[1]}`, normOpts);
        }
      }
    }
    if (!printed || seen.has(printed)) continue;
    seen.add(printed);
    out.push(printed);
  }
  return out;
}

/**
 * Full Super Série pool from the fiche body (`DB001…` or `Liste des cartes:`).
 */
export function extractDeckcardmaniaSuperSerieChecklist(
  html: string | CheerioAPI,
): string[] {
  const $ = typeof html === "string" ? load(html) : html;
  // Le pool suit le bloc « Cartes Holographiques » : premier `div.g0` du
  // `.d2` voisin. Il commence par « Liste des cartes », ou directement par
  // les codes (`DB001…`) après une légende (« Carte :DB001 = 1 »).
  const holoBlock = $("div.g0")
    .filter((_, block) =>
      /^\s*Cartes\s+Holographiques/i.test(
        $(block).children("b").first().text(),
      ),
    )
    .first();
  // Le `.d2` suit le bloc lui-même ou son conteneur, selon la mise en page.
  const sibling = holoBlock.nextAll(".d2").first();
  const pool = (
    sibling.length ? sibling : holoBlock.parent().nextAll(".d2").first()
  )
    .find("div.g0")
    .first();
  const text = pool.length ? blockText($, pool, ",") : "";
  const liste = text.match(
    /Liste\s+des\s+cartes\s*:?\s*([\s\S]+?)(?:Exemple|Deck\s+de|Booster|Avis\s+des|$)/i,
  );
  let blob = liste?.[1] ?? "";
  if (!blob) {
    const dbStart = text.search(/\bDB\s*[-_]?\s*\d/i);
    const fromDb = dbStart >= 0 ? text.slice(dbStart) : text;
    blob =
      fromDb.split(/Exemple\s+de|Avis\s+des|Deck\s+de|Booster\s+de/i)[0] ??
      fromDb;
  }
  return parseDeckcardmaniaPrintedList(blob, {
    assumeDPrefix: true,
    allowArtVariants: true,
    expandRanges: true,
  });
}

/**
 * Extract a clearly named card from a gallery title/alt.
 * Accepts `Carte SP01`, `Carte D-86`, `Cartes N°: D-891`, plain `D-86`.
 * Rejects ambiguous variant suffixes (`D 933-1`, `Carte 189-1` without D/SP).
 */
export function extractNamedCardFromDeckcardmaniaTitle(
  title: string,
): { printed: string; number: string } | null {
  const t = title.replace(/\s+/g, " ").trim();
  if (!t) return null;

  const sp = t.match(
    /(?:carte|cartes?\s*n[°o.]?:?\s*)?\s*(SP)\s*[-_]?\s*(\d+)\b/i,
  );
  if (sp) {
    const printed = normalizeDeckcardmaniaPrinted(`${sp[1]}-${sp[2]}`);
    const number = printed ? parseDbsjccNumber(printed) : null;
    if (printed && number) return { printed, number };
  }

  const d = t.match(
    /(?:carte|cartes?\s*n[°o.]?:?\s*)?\s*(D)\s*[-_]?\s*(\d+)\b(?!\s*[-–]\s*\d)/i,
  );
  if (d) {
    // Reject leftover variant markers: "D 933-1", "D-891-2 Holo"
    const after = t.slice(d.index! + d[0].length);
    if (/^\s*[-–]\s*\d/.test(after)) return null;
    const printed = normalizeDeckcardmaniaPrinted(`${d[1]}-${d[2]}`);
    const number = printed ? parseDbsjccNumber(printed) : null;
    if (printed && number) return { printed, number };
  }

  return null;
}

function classifyGalleryTitle(title: string): DeckcardmaniaGalleryKind {
  const t = title.toLowerCase();
  if (/dos\s+de\s+card/.test(t)) return "dos";
  if (/liste\s+des\s+cartes/.test(t)) return "liste";
  if (/exemple/.test(t)) return "exemple";
  if (extractNamedCardFromDeckcardmaniaTitle(title)) return "named";
  if (/pochette|bo[iî]te|booster|deck|packshot/.test(t)) return "other";
  return "other";
}

function extractBandaiRange($: CheerioAPI): string | null {
  // Après le titre : la meta description dit aussi « Bandaï : … ».
  for (const chunk of textNodesAfter($, $("h1").first())) {
    const m = chunk.match(
      /(?:Banda[iïî]|Bandai|Carddass(?:\/Banda[iïî])?)\s*:\s*([^\n]{2,60})/i,
    );
    if (!m) continue;
    let text = m[1]!.replace(/\s+/g, " ").trim();
    // Cut meta bleed ("D1 à D134. Fiche N° …")
    text = text.replace(/\.\s*Fiche\s*N.*$/i, "").trim();
    if (
      !text ||
      /voir\s+(la\s+)?liste/i.test(text) ||
      /voir\s+le\s+d[eé]tail/i.test(text) ||
      /^BT\d/i.test(text)
    ) {
      return null;
    }
    return text;
  }
  return null;
}

/**
 * Valeur d'un libellé en gras : `<b>Première parution : </b>avril 2009` ou
 * `<b>Cartes Rares </b><em>*rar</em><b> : </b>D545, …` — le premier texte
 * après le libellé, le code en italique et le « : » en gras passés.
 */
function labeledText($: CheerioAPI, label: RegExp): string | null {
  for (const node of $("b").toArray()) {
    if (!new RegExp(`^\\s*${label.source}`, "i").test($(node).text())) {
      continue;
    }
    let next = node.nextSibling;
    while (next) {
      if (next.type === "text") {
        const value = decodeHtmlEntities(next.data).split("\n")[0]!.trim();
        if (value) return value;
      } else if (
        next.type === "tag" &&
        (next.name === "em" ||
          (next.name === "b" && /^\s*:\s*$/.test($(next).text())))
      ) {
        // code italique, « : » en gras
      } else {
        break;
      }
      next = next.nextSibling;
    }
  }
  return null;
}

function extractReleaseText($: CheerioAPI): string | null {
  return labeledText($, /Premi[eè]re\s+parution\s*:/);
}

function extractLabeledList(
  $: CheerioAPI,
  label: RegExp,
  opts: ParseDeckcardmaniaPrintedListOpts,
): string[] {
  const value = labeledText($, label);
  return value ? parseDeckcardmaniaPrintedList(value, opts) : [];
}

/**
 * Parse one album fiche HTML into a structured album row.
 */
export function parseDeckcardmaniaAlbumHtml(
  html: string,
  idm: number,
): DeckcardmaniaAlbum {
  const $ = load(html);
  const title = elementLine($("h1").first()) || `Album ${idm}`;
  const { setHint, line } = extractSetHintFromDeckcardmaniaTitle(title);
  const assumeD =
    line === "jcc-serie" ||
    line === "jcc-sp" ||
    line === "jcc-promo" ||
    line === "super-serie";
  const listOpts = {
    assumeDPrefix: assumeD,
    allowArtVariants: line === "super-serie",
    expandRanges: line === "super-serie",
  };

  const fileRe = (suffix: string) =>
    new RegExp(
      `^files/${DECKCARDMANIA_IDF}/${idm}${suffix}\\.(?:jpe?g|png|gif)$`,
      "i",
    );
  const packshotRel = $("[src], [href]")
    .toArray()
    .map((node) => $(node).attr("src") ?? $(node).attr("href") ?? "")
    .find((value) => fileRe("b").test(value.trim()));
  const packshotAbs = packshotRel
    ? deckcardmaniaAbsoluteFileUrl(packshotRel)
    : null;
  const packshotUrl = packshotAbs
    ? preferDeckcardmaniaBigImage(packshotAbs)
    : null;

  const gallery: DeckcardmaniaGalleryImage[] = [];
  const seen = new Set<string>();
  const bigRe = fileRe("_i(\\d+)b");
  const looseRe = fileRe("_i(\\d+)[sb]?");
  const thumbRe = fileRe("_i\\d+s");
  const pushImage = (href: string, titleAttr: string, thumb: string | null) => {
    const bigRaw = deckcardmaniaAbsoluteFileUrl(href);
    const big = bigRaw ? preferDeckcardmaniaBigImage(bigRaw) : null;
    if (!big || seen.has(big)) return;
    seen.add(big);
    const named = extractNamedCardFromDeckcardmaniaTitle(titleAttr);
    gallery.push({
      title: titleAttr,
      url: big,
      thumbUrl: thumb ? deckcardmaniaAbsoluteFileUrl(thumb) : null,
      kind: named ? "named" : classifyGalleryTitle(titleAttr),
      printed: named?.printed ?? null,
      number: named?.number ?? null,
    });
  };
  const links = $("a[href][title]").toArray();
  // Lien vers la grande image, vignette dans le même `<a>`.
  for (const link of links) {
    const href = $(link).attr("href")!.trim();
    if (!bigRe.test(href)) continue;
    const thumb = $(link)
      .children("img[src]")
      .toArray()
      .map((img) => $(img).attr("src")!.trim())
      .find((src) => thumbRe.test(src));
    if (!thumb) continue;
    pushImage(href, $(link).attr("title")!.trim(), thumb);
  }
  // Repli : liens sans vignette appariée (`_iN`, `_iNs`, `_iNb`).
  for (const link of links) {
    const href = $(link).attr("href")!.trim();
    if (!looseRe.test(href)) continue;
    pushImage(href, $(link).attr("title")!.trim(), null);
  }

  gallery.sort((a, b) => a.url.localeCompare(b.url));

  return {
    idm,
    title,
    albumUrl: deckcardmaniaAlbumUrl(idm),
    setHint,
    line,
    bandaiRange: extractBandaiRange($),
    releaseText: extractReleaseText($),
    rares: extractLabeledList($, /Cartes\s+Rares/i, listOpts),
    holos: extractLabeledList($, /Cartes\s+Holographiques/i, listOpts),
    checklist:
      line === "super-serie" ? extractDeckcardmaniaSuperSerieChecklist($) : [],
    packshotUrl,
    gallery,
  };
}

export function buildDeckcardmaniaLedger(
  albums: readonly DeckcardmaniaAlbum[],
  observed = new Date().toISOString().slice(0, 10),
): DeckcardmaniaLedger {
  const sorted = [...albums].sort((a, b) => a.idm - b.idm);
  return {
    source:
      "deckcardmania.com — Dragon Ball set fiches (idf=3, grandes séries / SP / promo / Super Séries)",
    observed,
    ingest: "set-fiches",
    crawl: true,
    note: "Fiches set (pas un dump face-par-face). Packshot files/3/{idm}b.jpg + galerie _iNb.jpg. Listes Cartes Rares / Holographiques (D-###) pour JCC FR. Super Séries : checklist DB### → membership print_sets ssN (reprints partN). Faces sample uniquement quand title/alt nomme clairement une carte (Carte SP01 / D-###). DBS CG / Zenzu = hors corpus.",
    hub: DECKCARDMANIA_HUB,
    listed: sorted.length,
    albums: sorted,
  };
}

export function dbsJccDeckcardmaniaLedgerPath(): string {
  return dbsJccSyncedSourcePath("deckcardmania.json");
}

export function writeDeckcardmaniaLedger(
  ledger: DeckcardmaniaLedger,
  outPath = dbsJccDeckcardmaniaLedgerPath(),
): string {
  writeJsonFile(outPath, ledger);
  return outPath;
}

export function readDeckcardmaniaLedger(
  ledgerPath = dbsJccDeckcardmaniaLedgerPath(),
): DeckcardmaniaLedger | null {
  if (!existsSync(ledgerPath)) return null;
  return readJsonFile<DeckcardmaniaLedger>(ledgerPath);
}

export async function fetchDeckcardmaniaAlbumHtml(
  idm: number,
): Promise<string> {
  const res = await httpGet<ArrayBuffer>(deckcardmaniaAlbumUrl(idm), {
    headers: {
      "User-Agent": SAFARI_USER_AGENT,
      Accept: "text/html,*/*",
    },
    timeout: 40_000,
    responseType: "arraybuffer",
    validateStatus: (status) => status === 200,
    noDedup: true,
  });
  return decodeDeckcardmaniaHtml(new Uint8Array(res.data as ArrayBuffer));
}

export async function fetchDeckcardmaniaAlbums(
  idms: readonly number[] = DECKCARDMANIA_ALBUM_IDS,
  opts: { delayMs?: number } = {},
): Promise<DeckcardmaniaAlbum[]> {
  const delayMs = opts.delayMs ?? 200;
  const albums: DeckcardmaniaAlbum[] = [];
  for (let i = 0; i < idms.length; i += 1) {
    const idm = idms[i]!;
    const html = await fetchDeckcardmaniaAlbumHtml(idm);
    albums.push(parseDeckcardmaniaAlbumHtml(html, idm));
    if (i < idms.length - 1 && delayMs > 0) {
      await sleep(delayMs);
    }
  }
  return albums;
}

/** Live harvest → rewrite curated ledger. */
export async function harvestDbsJccDeckcardmania(
  opts: { idms?: readonly number[]; delayMs?: number } = {},
): Promise<{
  albums: number;
  rares: number;
  holos: number;
  named: number;
  path: string;
}> {
  const albums = await fetchDeckcardmaniaAlbums(opts.idms, {
    delayMs: opts.delayMs,
  });
  const ledger = buildDeckcardmaniaLedger(albums);
  const out = writeDeckcardmaniaLedger(ledger);
  let rares = 0;
  let holos = 0;
  let named = 0;
  for (const album of albums) {
    rares += album.rares.length;
    holos += album.holos.length;
    named += album.gallery.filter((g) => g.kind === "named").length;
  }
  return { albums: albums.length, rares, holos, named, path: out };
}
