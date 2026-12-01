/**
 * Redump (redump.org) : base des disques de jeux vérifiés.
 * - Export de tous les codes-barres (`/barcodes/`, zip) : `idDisque;code, code`.
 * - Fiche d'un disque (`/disc/<id>/`) : titre (`h1`), titre local (`h2`),
 *   système, région, langues, numéro de série, édition, code-barres.
 */
import { decode as decodeHtmlEntities } from "html-entities";

export const REDUMP_BASE_URL = "http://redump.org";

export type RedumpBarcodeRow = { discId: number; barcodes: string[] };

export type RedumpDisc = {
  discId: number;
  url: string;
  title: string;
  /** Titre de la sortie locale (« Coupe du Monde FIFA 2002 »). */
  localTitle?: string;
  system?: string;
  region?: string;
  languages: string[];
  serials: string[];
  edition?: string;
  barcodes: string[];
};

function text(html: string | undefined): string {
  return decodeHtmlEntities((html ?? "").replace(/<[^>]*>/g, " "))
    .replace(/ /g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Chiffres seuls (les codes sont imprimés avec des espaces). */
export function redumpBarcodeDigits(raw: string): string {
  return raw.replace(/[^\d]/g, "");
}

export function parseRedumpBarcodeExport(content: string): RedumpBarcodeRow[] {
  const rows: RedumpBarcodeRow[] = [];
  for (const line of content.split(/\r?\n/)) {
    const separator = line.indexOf(";");
    if (separator <= 0) continue;
    const discId = Number(line.slice(0, separator));
    if (!Number.isInteger(discId) || discId <= 0) continue;
    const barcodes = line
      .slice(separator + 1)
      .split(",")
      .map(redumpBarcodeDigits)
      .filter((code) => code.length >= 8);
    if (barcodes.length > 0) rows.push({ discId, barcodes });
  }
  return rows;
}

function infoRow(html: string, label: string): string | undefined {
  const match = html.match(
    new RegExp(`<tr><th>${label}</th><td>([\\s\\S]*?)</td></tr>`, "i"),
  );
  return match?.[1];
}

function imageTitles(html: string | undefined): string[] {
  return [...(html ?? "").matchAll(/<img[^>]*\btitle="([^"]+)"/gi)].map(
    (match) => decodeHtmlEntities(match[1]).trim(),
  );
}

export function parseRedumpDiscPage(
  html: string,
  discId: number,
): RedumpDisc | null {
  const title = text(html.match(/<h1>([\s\S]*?)<\/h1>/i)?.[1]);
  if (!title) return null;
  const localTitle = text(html.match(/<\/h1>\s*<h2>([\s\S]*?)<\/h2>/i)?.[1]);
  const serialText = text(infoRow(html, "Serial"));
  const barcodeBlock = html.match(
    /<tr><th>Barcode<\/th><\/tr><tr><td>([\s\S]*?)<\/td><\/tr>/i,
  )?.[1];
  return {
    discId,
    url: `${REDUMP_BASE_URL}/disc/${discId}/`,
    title,
    localTitle: localTitle || undefined,
    system: text(infoRow(html, "System")) || undefined,
    region: imageTitles(infoRow(html, "Region"))[0],
    languages: imageTitles(infoRow(html, "Languages")),
    serials: serialText
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean),
    edition: text(infoRow(html, "Edition")) || undefined,
    barcodes: (barcodeBlock ?? "")
      .split(/<br\s*\/?>|,/i)
      .map((entry) => redumpBarcodeDigits(text(entry)))
      .filter((code) => code.length >= 8),
  };
}
