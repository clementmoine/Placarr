/**
 * OGDB (Online Games-Datenbank, ogdb.eu) — pages HTML publiques.
 * Recherche simple : liens `section=game&gameid=N` libellés
 * « Titre [Système/Région] (Année) ». Fiche d'une version : tableau de paires
 * libellé / valeur (Système, Région, Erschienen, Entwickler, Publisher,
 * Textsprache im Spiel, Hersteller-/ISBN-Code, Barcode, PEGI, USK…).
 */
import { load, type CheerioAPI } from "cheerio";

import { elementLine } from "@/providers/shared/jsonLdHtml";

import { productCodeFromSerial } from "@/providers/shared/productCode";
import { parseNumericDate } from "@/lib/text/dates";

export const OGDB_BASE_URL = "https://ogdb.eu";

export type OgdbSearchHit = {
  gameId: string;
  label: string;
  url: string;
};

export type OgdbRelease = {
  gameId: string;
  url: string;
  title: string;
  system?: string;
  /** Pays de la version (`Deutschland/Österreich/Schweiz`, `Frankreich`…). */
  region?: string;
  releaseDate?: string;
  developers: string[];
  publisher?: string;
  /** Langues du texte en jeu (libellés allemands de la source). */
  textLanguages: string[];
  /** Numéros de série imprimés (`NTR-AMCP-EUR (Modul)`). */
  serials: string[];
  productCode?: string;
  barcodes: string[];
  pegi?: string;
  usk?: string;
};

type Cell = ReturnType<CheerioAPI>;

/** Lignes d'une cellule : chaque `<br>` sépare une entrée (développeurs…). */
function cellLines(cell: Cell): string[] {
  const copy = cell.clone();
  copy.find("br").replaceWith("\n");
  return copy
    .text()
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

export function parseOgdbSearchResults(html: string): OgdbSearchHit[] {
  const $ = load(html);
  const hits: OgdbSearchHit[] = [];
  const seen = new Set<string>();
  for (const node of $('a[href*="gameid="]').toArray()) {
    const link = $(node);
    const params = new URL(link.attr("href") ?? "", OGDB_BASE_URL).searchParams;
    const gameId = params.get("gameid") ?? "";
    if (params.get("section") !== "game" || !/^\d+$/.test(gameId)) continue;
    if (seen.has(gameId)) continue;
    seen.add(gameId);
    hits.push({
      gameId,
      label: elementLine(link) ?? "",
      url: `${OGDB_BASE_URL}/index.php?section=game&gameid=${gameId}`,
    });
  }
  return hits;
}

/** Cellules des lignes « libellé : valeur » de la fiche. */
function fieldMap($: CheerioAPI): Map<string, Cell> {
  const fields = new Map<string, Cell>();
  for (const node of $("td.tboldc").toArray()) {
    const labelCell = $(node);
    const valueCell = labelCell.next("td.tnorm, td.tnormg");
    if (!valueCell.length) continue;
    const label = (elementLine(labelCell) ?? "")
      .replace(/:\s*$/, "")
      .trim()
      .toLowerCase();
    if (!label || fields.has(label)) continue;
    fields.set(label, valueCell);
  }
  return fields;
}

function splitList(value: string): string[] {
  return value
    .split(/[,\n]/)
    .map((entry) => entry.replace(/^\*\s*/, "").trim())
    .filter(Boolean);
}

function germanDate(value: string): string | undefined {
  const full = parseNumericDate(value);
  if (full) return full;
  return value.match(/\b(19|20)\d{2}\b/)?.[0];
}

/** « Titre [Système/Région] (Année) » de la balise `<title>`. */
function parseTitleTag($: CheerioAPI): {
  title?: string;
  system?: string;
  region?: string;
} {
  const raw = elementLine($("title").first()) ?? "";
  const match = raw
    .replace(/^OGDB\s*-\s*/i, "")
    .match(/^(.*?)\s*\[([^/\]]+)\/?([^\]]*)\]/);
  if (!match) return { title: raw.replace(/^OGDB\s*-\s*/i, "") || undefined };
  return {
    title: match[1].trim() || undefined,
    system: match[2].trim() || undefined,
    region: match[3].trim() || undefined,
  };
}

export function parseOgdbGamePage(
  html: string,
  gameId: string,
): OgdbRelease | null {
  const $ = load(html);
  const head = parseTitleTag($);
  if (!head.title) return null;
  const fields = fieldMap($);
  const value = (label: string) => {
    const cell = fields.get(label);
    return cell ? cellLines(cell).join("\n") : "";
  };

  const serials = splitList(value("hersteller-/isbn-code"));
  const productCode =
    serials.map(productCodeFromSerial).find((code) => code != null) ??
    undefined;
  const barcodes = value("barcode")
    .split(/[^\d]+/)
    .filter((code) => code.length >= 8);
  // Une entrée par ligne : « Nintendo Co., Ltd. » et le rôle
  // « [Musik, Sound] » gardent leurs virgules.
  const developers = value("entwickler")
    .split("\n")
    .map((entry) =>
      entry
        .replace(/^\*\s*/, "")
        .replace(/\s*\[[^\]]*\]\s*$/, "")
        .trim(),
    );

  return {
    gameId,
    url: `${OGDB_BASE_URL}/index.php?section=game&gameid=${gameId}`,
    title: head.title,
    system: value("system") || head.system,
    region: value("region") || head.region,
    releaseDate: germanDate(value("erschienen")),
    developers: developers.filter(Boolean),
    publisher: value("publisher") || undefined,
    textLanguages: splitList(value("textsprache im spiel")).filter(
      (entry) => !/^keine$/i.test(entry),
    ),
    serials,
    productCode,
    barcodes,
    pegi: value("pegi") || undefined,
    usk: value("usk") || undefined,
  };
}
