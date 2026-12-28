/**
 * Lecture du PDF officiel `don-cardlist.pdf` (Bandai JP) : une ligne par face,
 * dans l'ordre du document, avec la légende imprimée dessous.
 *
 * L'identité d'une DON!! est son rang dans ce PDF. Une nouvelle édition n'est
 * donc acceptée que si elle garde les cartes connues à leur rang.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

import sharp from "sharp";
import { extractImages, getDocumentProxy } from "unpdf";

import { readPackDocumentsIndex } from "@/lib/admin/packDocuments";
import { writeFileAtomic } from "@/lib/fs/writeFileAtomic";
import { writeJsonFile } from "@/lib/fs/jsonFile";
import { packDocumentsDir } from "@/lib/packPaths";

import {
  DON_CARDLIST_URL,
  loadDonCardlistLedger,
  onepieceDonExtractDir,
  type DonCardlistEntry,
  type DonCardlistLedger,
} from "./donCardlist";
import { ONEPIECE_PACK_ID, onepieceCuratedDir } from "./pack";

/**
 * Table Adobe des caractères japonais (BSD, `curated/pdf-cmaps/LICENSE`) : le
 * PDF n'embarque pas la sienne, ses légendes seraient illisibles sans elle.
 */
const CMAPS_DIR = path.join(onepieceCuratedDir(), "pdf-cmaps") + path.sep;
const PAGE_TITLE = /^ドン!!カードリスト$/;
const PRODUCT_CODE = /【([^】]+)】/;

const sha256 = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex");

/** Boîte en points, origine en haut à gauche. */
export type PdfBox = { x0: number; y0: number; x1: number; y1: number };
export type PdfLine = PdfBox & { text: string };
export type DonPdfFace = PdfBox & {
  width: number;
  height: number;
  rgba: Uint8Array;
};
export type DonPdfPage = {
  width: number;
  height: number;
  images: DonPdfFace[];
  lines: PdfLine[];
};

const overlapX = (a: PdfBox, b: PdfBox): number =>
  Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
const centerX = (box: PdfBox): number => (box.x0 + box.x1) / 2;

/** Une face : portrait au format carte, ni pictogramme ni visuel pleine page. */
export function isDonFace(
  image: DonPdfFace,
  page: { width: number; height: number },
): boolean {
  const ratio = image.width / image.height;
  const splash =
    image.x1 - image.x0 > page.width * 0.85 &&
    image.y1 - image.y0 > page.height * 0.55;
  return (
    !splash &&
    image.width >= 300 &&
    image.height >= 400 &&
    ratio > 0.55 &&
    ratio < 0.85
  );
}

/** Légende d'une face : une ou deux lignes empilées sous elle, même colonne. */
export function donCaption(
  face: PdfBox,
  lines: readonly PdfLine[],
): string | null {
  const below = lines
    .filter((line) => line.y0 >= face.y1 - 5 && line.y0 <= face.y1 + 60)
    .map((line) => ({
      line,
      overlap: overlapX(face, line),
      offset: Math.abs(centerX(face) - centerX(line)),
    }))
    .filter(
      ({ overlap, offset }) =>
        overlap >= 8 || offset <= (face.x1 - face.x0) * 0.55,
    )
    .map((row) => ({
      ...row,
      score:
        Math.max(0, row.line.y0 - face.y1) +
        row.offset * 0.02 -
        Math.max(row.overlap, 0) * 0.02,
    }))
    .sort((a, b) => a.score - b.score);
  const first = below[0]?.line;
  if (!first) return null;
  const stacked: PdfLine[] = [];
  for (const { line } of below) {
    const sameColumn =
      overlapX(first, line) >= 5 ||
      Math.abs(centerX(line) - centerX(first)) <= 45;
    if (!sameColumn || Math.abs(line.y0 - first.y0) > 28) continue;
    if (!stacked.some((known) => known.text === line.text)) stacked.push(line);
  }
  return stacked
    .sort((a, b) => a.y0 - b.y0)
    .map((line) => line.text)
    .join(" ");
}

type TextRun = PdfLine & { size: number; baseline: number };

/** Fragments posés sur la même ligne de base et voisins : une seule ligne. */
function joinRuns(runs: readonly TextRun[]): PdfLine[] {
  const lines: TextRun[] = [];
  const ordered = [...runs].sort(
    (a, b) => a.baseline - b.baseline || a.x0 - b.x0,
  );
  for (const run of ordered) {
    const line = lines.find(
      (known) =>
        Math.abs(known.baseline - run.baseline) < 1.5 &&
        run.x0 - known.x1 < run.size &&
        known.x0 - run.x1 < run.size,
    );
    if (!line) {
      lines.push({ ...run });
      continue;
    }
    line.text = run.x0 < line.x0 ? run.text + line.text : line.text + run.text;
    line.x0 = Math.min(line.x0, run.x0);
    line.x1 = Math.max(line.x1, run.x1);
    line.y0 = Math.min(line.y0, run.y0);
    line.y1 = Math.max(line.y1, run.y1);
  }
  return lines.map(({ text, x0, y0, x1, y1 }) => ({
    text: text.trim(),
    x0,
    y0,
    x1,
    y1,
  }));
}

export async function readDonPdfPages(pdf: Uint8Array): Promise<DonPdfPage[]> {
  // pdf.js détache le tampon reçu : chaque lecture part du même document.
  const document = await getDocumentProxy(new Uint8Array(pdf), {
    isOffscreenCanvasSupported: false,
    isImageDecoderSupported: false,
    cMapUrl: CMAPS_DIR,
    cMapPacked: true,
  });
  const pages: DonPdfPage[] = [];
  for (let number = 1; number <= document.numPages; number += 1) {
    const page = await document.getPage(number);
    const { width, height } = page.getViewport({ scale: 1 });
    const { items } = await page.getTextContent();
    const runs = items.flatMap((item): TextRun[] => {
      if (!("str" in item) || !item.str.trim()) return [];
      const [, , , size, x, y] = item.transform as number[];
      const baseline = height - y!;
      return [
        {
          text: item.str,
          size: Math.abs(size!),
          baseline,
          x0: x!,
          x1: x! + item.width,
          y0: baseline - Math.abs(size!) * 0.88,
          y1: baseline + Math.abs(size!) * 0.12,
        },
      ];
    });
    const images = await extractImages(document, number);
    pages.push({
      width,
      height,
      lines: joinRuns(runs).filter((line) => !PAGE_TITLE.test(line.text)),
      images: images.map((image) => ({
        rgba: new Uint8Array(image.data),
        width: image.width,
        height: image.height,
        x0: image.bounds.x,
        x1: image.bounds.x + image.bounds.width,
        y0: height - image.bounds.y - image.bounds.height,
        y1: height - image.bounds.y,
      })),
    });
    page.cleanup();
  }
  return pages;
}

export type DonFaceRow = DonCardlistEntry & { rgba: Uint8Array };

/** Faces numérotées de gauche à droite puis de haut en bas, sans répétition. */
export function donFacesInOrder(pages: readonly DonPdfPage[]): DonFaceRow[] {
  const seen = new Set<string>();
  const rows: DonFaceRow[] = [];
  pages.forEach((page, pageIndex) => {
    page.images
      .filter((image) => isDonFace(image, page))
      .sort(
        (a, b) =>
          Math.round(a.y0 / 12) - Math.round(b.y0 / 12) ||
          Math.round(a.x0 / 12) - Math.round(b.x0 / 12),
      )
      .forEach((image, slotIndex) => {
        const hash = sha256(image.rgba);
        if (seen.has(hash)) return;
        seen.add(hash);
        const labelJa = donCaption(image, page.lines);
        const donIndex = rows.length + 1;
        rows.push({
          donIndex,
          page: pageIndex + 1,
          slot: slotIndex + 1,
          labelJa,
          productCode: labelJa?.match(PRODUCT_CODE)?.[1] ?? null,
          file: `cards/${String(donIndex).padStart(3, "0")}.png`,
          sha256: hash,
          width: image.width,
          height: image.height,
          rgba: image.rgba,
        });
      });
  });
  return rows;
}

const sameText = (text: string | null | undefined): string =>
  (text ?? "").normalize("NFKC").replace(/\s+/g, "");

/** Refuse une lecture qui déplacerait ou perdrait une carte déjà connue. */
export function assertDonOrderKept(
  known: readonly DonCardlistEntry[],
  fresh: readonly DonCardlistEntry[],
): void {
  if (!fresh.length) throw new Error("aucune face lue dans le PDF des DON!!");
  const byIndex = new Map(fresh.map((row) => [row.donIndex, row]));
  const moved = known.filter((row) => {
    const next = byIndex.get(row.donIndex);
    return !next || sameText(next.labelJa) !== sameText(row.labelJa);
  });
  if (moved.length) {
    throw new Error(
      `le PDF des DON!! ne garde pas l'ordre connu (${moved.length} carte(s), dès DON-${String(moved[0]!.donIndex).padStart(3, "0")}) : liste précédente conservée`,
    );
  }
}

export async function installDonPdf(
  pdf: Uint8Array,
  opts: { extractDir?: string } = {},
): Promise<number> {
  const extractDir = opts.extractDir ?? onepieceDonExtractDir();
  const rows = donFacesInOrder(await readDonPdfPages(pdf));
  assertDonOrderKept(loadDonCardlistLedger(extractDir)?.cards ?? [], rows);
  mkdirSync(path.join(extractDir, "cards"), { recursive: true });
  const cards: DonCardlistEntry[] = [];
  for (const { rgba, ...entry } of rows) {
    const { width, height } = entry;
    const png = await sharp(rgba, {
      raw: { width: width!, height: height!, channels: 4 },
    })
      .removeAlpha()
      .png()
      .toBuffer();
    writeFileAtomic(path.join(extractDir, entry.file!), png);
    cards.push(entry);
  }
  const ledger: DonCardlistLedger = {
    sourceUrl: DON_CARDLIST_URL,
    pdfSha256: sha256(pdf),
    uniqueCards: cards.length,
    cards,
  };
  writeJsonFile(path.join(extractDir, "ledger.json"), ledger);
  return cards.length;
}

/** PDF posé par l'étape des documents (`data/onepiece/documents/`). */
export function donCardlistDocument(): string | null {
  const document = readPackDocumentsIndex(ONEPIECE_PACK_ID).documents.find(
    (row) => row.sourceUrl === DON_CARDLIST_URL && row.relativePath,
  );
  if (!document?.relativePath) return null;
  const file = path.join(
    packDocumentsDir(ONEPIECE_PACK_ID),
    document.relativePath,
  );
  return existsSync(file) ? file : null;
}

/**
 * Relit le PDF de l'étape des documents si la liste ou une de ses faces manque,
 * ou si le fichier a changé. Renvoie le nombre de faces lues, `null` si à jour.
 */
export async function refreshDonCardlist(
  opts: { extractDir?: string; pdfFile?: string | null; force?: boolean } = {},
): Promise<number | null> {
  const extractDir = opts.extractDir ?? onepieceDonExtractDir();
  const pdfFile =
    opts.pdfFile === undefined ? donCardlistDocument() : opts.pdfFile;
  const known = loadDonCardlistLedger(extractDir);
  if (!pdfFile) {
    if (known?.cards.length) return null;
    throw new Error("PDF des DON!! absent : l'étape des documents le pose");
  }
  const pdf = readFileSync(pdfFile);
  const complete = known?.cards.every(
    (card) => card.file && existsSync(path.join(extractDir, card.file)),
  );
  if (!opts.force && complete && known?.pdfSha256 === sha256(pdf)) return null;
  return installDonPdf(pdf, { extractDir });
}
