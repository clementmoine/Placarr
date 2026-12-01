/**
 * OGDB (Online Games-Datenbank, ogdb.eu) — pages HTML publiques.
 * Recherche simple : liens `section=game&gameid=N` libellés
 * « Titre [Système/Région] (Année) ». Fiche d'une version : tableau de paires
 * libellé / valeur (Système, Région, Erschienen, Entwickler, Publisher,
 * Textsprache im Spiel, Hersteller-/ISBN-Code, Barcode, PEGI, USK…).
 */
import { decode as decodeHtmlEntities } from "html-entities";

import { productCodeFromSerial } from "@/providers/shared/productCode";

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

function text(html: string | undefined): string {
  return decodeHtmlEntities(
    (html ?? "").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, " "),
  )
    .replace(/ /g, " ")
    .replace(/[ \t]+/g, " ")
    .trim();
}

export function parseOgdbSearchResults(html: string): OgdbSearchHit[] {
  const hits: OgdbSearchHit[] = [];
  const seen = new Set<string>();
  for (const match of html.matchAll(
    /<a\s+href="([^"]*section=game&(?:amp;)?gameid=(\d+))"[^>]*>([\s\S]*?)<\/a>/gi,
  )) {
    const gameId = match[2];
    if (seen.has(gameId)) continue;
    seen.add(gameId);
    hits.push({
      gameId,
      label: text(match[3]),
      url: `${OGDB_BASE_URL}/index.php?section=game&gameid=${gameId}`,
    });
  }
  return hits;
}

/** Valeurs des lignes « libellé : valeur » de la fiche. */
function fieldMap(html: string): Map<string, string> {
  const fields = new Map<string, string>();
  for (const match of html.matchAll(
    /<td class="tboldc"[^>]*>([\s\S]*?)<\/td>\s*<td class="tnorm[g]?"[^>]*>([\s\S]*?)<\/td>/gi,
  )) {
    const label = text(match[1]).replace(/:\s*$/, "").trim().toLowerCase();
    if (!label || fields.has(label)) continue;
    fields.set(label, match[2]);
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
  const full = value.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  if (full) {
    return `${full[3]}-${full[2].padStart(2, "0")}-${full[1].padStart(2, "0")}`;
  }
  return value.match(/\b(19|20)\d{2}\b/)?.[0];
}

/** « Titre [Système/Région] (Année) » de la balise `<title>`. */
function parseTitleTag(html: string): {
  title?: string;
  system?: string;
  region?: string;
} {
  const raw = text(html.match(/<title>([\s\S]*?)<\/title>/i)?.[1]);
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
  const head = parseTitleTag(html);
  if (!head.title) return null;
  const fields = fieldMap(html);
  const value = (label: string) => {
    const raw = fields.get(label);
    return raw == null ? "" : text(raw);
  };

  const serials = splitList(value("hersteller-/isbn-code"));
  const productCode =
    serials.map(productCodeFromSerial).find((code) => code != null) ??
    undefined;
  const barcodes = value("barcode")
    .split(/[^\d]+/)
    .filter((code) => code.length >= 8);
  const developers = splitList(value("entwickler")).map((entry) =>
    entry.replace(/\s*\[[^\]]*\]\s*$/, "").trim(),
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
