/**
 * Redump (redump.org) : base des disques de jeux vérifiés.
 * - Export de tous les codes-barres (`/barcodes/`, zip) : `idDisque;code, code`.
 * - Fiche d'un disque (`/disc/<id>/`) : titre (`h1`), titre local (`h2`),
 *   système, région, langues, numéro de série, édition, code-barres.
 */
import { load, type CheerioAPI } from "cheerio";

import { elementLine, elementLines } from "@/providers/shared/jsonLdHtml";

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

type Node = ReturnType<CheerioAPI>;

function text(node: Node): string {
  return elementLine(node) ?? "";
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

/** Cellule d'une ligne « <th>Libellé</th><td>…</td> » du tableau de la fiche. */
function infoRow($: CheerioAPI, label: string): Node {
  return $("tr > th:first-child")
    .filter(
      (_, th) => $(th).text().trim().toLowerCase() === label.toLowerCase(),
    )
    .first()
    .next("td");
}

function imageTitles($: CheerioAPI, cell: Node): string[] {
  return cell
    .find("img[title]")
    .toArray()
    .map((img) => ($(img).attr("title") ?? "").trim());
}

export function parseRedumpDiscPage(
  html: string,
  discId: number,
): RedumpDisc | null {
  const $ = load(html);
  const heading = $("h1").first();
  const title = text(heading);
  if (!title) return null;
  const localTitle = text(heading.next("h2"));
  const serialText = text(infoRow($, "Serial"));
  // « <tr><th>Barcode</th></tr><tr><td>code, code<br />code</td></tr> »
  const barcodeCell = $("tr")
    .filter((_, row) => {
      const cells = $(row).children();
      return (
        cells.length === 1 &&
        cells.first().is("th") &&
        cells.first().text().trim().toLowerCase() === "barcode"
      );
    })
    .first()
    .next("tr")
    .children("td")
    .first();
  return {
    discId,
    url: `${REDUMP_BASE_URL}/disc/${discId}/`,
    title,
    localTitle: localTitle || undefined,
    system: text(infoRow($, "System")) || undefined,
    region: imageTitles($, infoRow($, "Region"))[0],
    languages: imageTitles($, infoRow($, "Languages")),
    serials: serialText
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean),
    edition: text(infoRow($, "Edition")) || undefined,
    // Un code par ligne (`<br>`), parfois plusieurs séparés par des virgules.
    barcodes: elementLines(barcodeCell)
      .flatMap((line) => line.split(","))
      .map((entry) => redumpBarcodeDigits(entry))
      .filter((code) => code.length >= 8),
  };
}
