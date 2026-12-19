/**
 * Disney Leclerc 2025 — faces eBay (complément Coleka).
 *
 * Mapping : MSKU `menuItemMap` (« NNN | Nom ») → variationId.
 * Image : Browse `getItem` `v1|{legacyItemId}|{variationId}` (TOS-compliant).
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

import sharp from "sharp";

import { packCardDir, packStagingDir } from "@/lib/packPaths";
import { textMatchKey } from "@/lib/text/fold";
import { downloadCardFaceBytes } from "@/providers/shared/cardCatalogue/faceInstall";
import type { LocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";
import {
  ebayBrowseItemId,
  fetchEbayBrowseItem,
} from "@/providers/commerce/ebay/browseItem";
import { bestEbayCoverUrl } from "@/providers/commerce/ebay/ebayConfig";

import { leclercSourcePath } from "./curatedPaths";
import { leclercOpForSetCode } from "./pack";
import {
  foldLeclercFixeezKey,
  resolveLeclercFixeezNumber,
} from "./parseColekaLeclerc";
import { leclercPrintKey } from "./printKey";
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";
import { sleep } from "@/lib/async";

export const EBAY_LECLERC_DISNEY25_SOURCE_ID = "ebay";
export const EBAY_LECLERC_DISNEY25_LANG = "fr";

/**
 * Studio eBay 1600×1600 : marges grises latérales ~égales.
 * Crop fixe cartes (pas Fixeez) — L/R 255, H/B 0.
 */
export const EBAY_DISNEY25_CARD_CROP = {
  left: 255,
  right: 255,
  top: 0,
  bottom: 0,
} as const;

const STAGING_FOLDER = "ebay-faces";

/** Cartes 001–108 (pas `fNN` Fixeez). */
export function isEbayDisney25CardNumber(number: string): boolean {
  return /^\d{3}$/.test(number.trim());
}

/**
 * Crop fixe du fond studio gris (gauche/droite). No-op si l'image est trop
 * étroite pour retirer les deux bandes.
 *
 * Re-encode JPEG minimal : q100 + 4:4:4 (pas mozjpeg) pour ne pas décaler
 * la colorimétrie comme un q92/4:2:0.
 */
export async function cropEbayDisney25CardSides(
  buffer: Buffer,
  crop: {
    left: number;
    right: number;
    top: number;
    bottom: number;
  } = EBAY_DISNEY25_CARD_CROP,
): Promise<Buffer> {
  const meta = await sharp(buffer).rotate().metadata();
  const width = meta.width ?? 0;
  const height = meta.height ?? 0;
  if (!width || !height) return buffer;
  const left = Math.max(0, crop.left);
  const right = Math.max(0, crop.right);
  const top = Math.max(0, crop.top);
  const bottom = Math.max(0, crop.bottom);
  const outW = width - left - right;
  const outH = height - top - bottom;
  if (outW < 32 || outH < 32) return buffer;
  return sharp(buffer)
    .rotate()
    .extract({ left, top, width: outW, height: outH })
    .jpeg({
      quality: 100,
      chromaSubsampling: "4:4:4",
      mozjpeg: false,
      optimizeCoding: false,
    })
    .toBuffer();
}

export type EbayDisney25Variation = {
  number: string;
  name: string;
  variationId: string;
  imageUrl?: string;
};

/** Série d'un numéro catalogue : `f` pour `f01`, vide pour l'album `001`. */
function numberSeries(number: string): string {
  return /^[a-z]*/i.exec(number)?.[0]?.toLowerCase() ?? "";
}

/** Un nom contient l'autre, mot pour mot (« Fixeez — Mickey » / « Mickey »). */
function namesMatch(a: string, b: string): boolean {
  const left = textMatchKey(a).split(" ").filter(Boolean);
  const right = new Set(textMatchKey(b).split(" ").filter(Boolean));
  if (!left.length || !right.size) return false;
  const [short, long] =
    left.length <= right.size ? [left, right] : [[...right], new Set(left)];
  return short.every((token) => long.has(token));
}

/**
 * Numéro catalogue de chaque variation eBay. Le vendeur numérote ses
 * variations dans son propre ordre ; le nom qu'il leur donne est, lui, ce que
 * montre la photo. Quand ce nom ne correspond pas à la carte du même numéro
 * mais à une seule autre carte de la même série, c'est elle. Sans nom, ou
 * sans aucune carte de ce nom, le numéro du vendeur reste. Deux variations
 * qui visent la même carte ne sont posées ni l'une ni l'autre.
 */
export function ebayVariationCardNumbers(
  variations: readonly EbayDisney25Variation[],
  rows: readonly { number: string; fullName: string | null }[],
): Map<string, string> {
  const byNumber = new Map(rows.map((row) => [row.number, row]));
  const resolved = new Map<string, string>();
  for (const variation of variations) {
    const name = variation.name?.trim();
    const own = byNumber.get(variation.number);
    if (!name || (own?.fullName && namesMatch(name, own.fullName))) {
      resolved.set(variation.number, variation.number);
      continue;
    }
    const series = numberSeries(variation.number);
    const named = rows.filter(
      (row) =>
        numberSeries(row.number) === series &&
        row.fullName &&
        namesMatch(name, row.fullName),
    );
    resolved.set(
      variation.number,
      named.length === 1 ? named[0]!.number : variation.number,
    );
  }
  const counts = new Map<string, number>();
  for (const card of resolved.values()) {
    counts.set(card, (counts.get(card) ?? 0) + 1);
  }
  for (const [variation, card] of resolved) {
    if ((counts.get(card) ?? 0) > 1) resolved.delete(variation);
  }
  return resolved;
}

export type EbayDisney25FacesLedger = {
  source: string;
  sourceId: string;
  lang: string;
  setCode: string;
  legacyItemId: string;
  marketplaceId: string;
  listingUrl: string;
  note?: string;
  variations: EbayDisney25Variation[];
};

/** « 001 | Lilo | 1 », « 104 | Riley », or Disney26 « 001. Woody ». */
export function parseEbayDisney25VariationLabel(
  raw: string,
): { number: string; name: string } | null {
  const text = raw
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\s*\(en rupture de stock\)\s*$/i, "");
  const pipe = text.match(/^(\d{3})\s*\|\s*(.+?)(?:\s*\|\s*\d+)?$/);
  const dotted = text.match(/^(\d{1,3})\s*[.]\s*(.+)$/);
  const m = pipe ?? dotted;
  if (!m) return null;
  const number = m[1]!.padStart(3, "0");
  const name = m[2]!.trim();
  if (!name) return null;
  const n = Number(number);
  if (!Number.isFinite(n) || n < 1 || n > 200) return null;
  return { number, name };
}

/**
 * Fixeez MSKU labels are bare names (« Main de Mickey », « Stitch (ananas) »).
 * Resolve via checklist fold lookup → `fNN`.
 */
export function parseEbayDisney25FixeezLabel(
  raw: string,
  fixeezLookup: ReadonlyMap<string, string>,
): { number: string; name: string } | null {
  const text = raw.replace(/\s+/g, " ").trim();
  if (!text || /^sélectionner$/i.test(text)) return null;
  const cleaned = text.replace(/\s*\(en rupture de stock\)\s*$/i, "").trim();
  const card = parseEbayDisney25VariationLabel(cleaned);
  if (card) return card;
  const number = resolveLeclercFixeezNumber(
    cleaned.startsWith("Fixeez") ? cleaned : `Fixeez ${cleaned}`,
    "",
    "",
    fixeezLookup,
  );
  if (!number) {
    // direct fold of bare name (eBay omits « Fixeez » prefix)
    const key = foldLeclercFixeezKey(cleaned);
    const hit = key ? fixeezLookup.get(key) : null;
    if (!hit) return null;
    return { number: hit, name: cleaned };
  }
  return { number, name: cleaned };
}

/**
 * Build variation rows from eBay page `menuItemMap` values
 * (`valueName` / `displayName` + `matchingVariationIds`).
 */
export function ebayDisney25VariationsFromMenuItemMap(
  menuItemMap: Record<
    string,
    {
      valueName?: string;
      displayName?: string;
      matchingVariationIds?: number[] | string[];
    }
  >,
  opts: { fixeezLookup?: ReadonlyMap<string, string> } = {},
): EbayDisney25Variation[] {
  const byNumber = new Map<string, EbayDisney25Variation>();
  for (const row of Object.values(menuItemMap)) {
    const label = String(row.displayName || row.valueName || "").trim();
    const parsed = opts.fixeezLookup
      ? parseEbayDisney25FixeezLabel(label, opts.fixeezLookup)
      : parseEbayDisney25VariationLabel(label);
    const vids = row.matchingVariationIds ?? [];
    const variationId = vids[0] != null ? String(vids[0]) : "";
    if (!parsed || !variationId) continue;
    if (!byNumber.has(parsed.number)) {
      byNumber.set(parsed.number, {
        number: parsed.number,
        name: parsed.name,
        variationId,
      });
    }
  }
  return [...byNumber.values()].sort((a, b) =>
    a.number.localeCompare(b.number),
  );
}

export function ebayDisney25FacesLedgerPath(): string {
  return leclercSourcePath("ebay-disney25-faces.json");
}

/** Fixeez-only MSKU (`236423984089`) — separate from the 108 cards listing. */
export function ebayDisney25FixeezFacesLedgerPath(): string {
  return leclercSourcePath("ebay-disney25-fixeez-faces.json");
}

export function readEbayDisney25FacesLedger(): EbayDisney25FacesLedger {
  return readJsonFile<EbayDisney25FacesLedger>(ebayDisney25FacesLedgerPath());
}

export function readEbayDisney25FixeezFacesLedger(): EbayDisney25FacesLedger | null {
  const p = ebayDisney25FixeezFacesLedgerPath();
  if (!existsSync(p)) return null;
  return readJsonFile<EbayDisney25FacesLedger>(p);
}

/** Cards + Fixeez ledgers (when present). */
export function readEbayDisney25AllLedgers(): EbayDisney25FacesLedger[] {
  const out: EbayDisney25FacesLedger[] = [readEbayDisney25FacesLedger()];
  const fixeez = readEbayDisney25FixeezFacesLedger();
  if (fixeez?.variations?.length) out.push(fixeez);
  return out;
}

export function writeEbayDisney25FacesLedger(
  ledger: EbayDisney25FacesLedger,
): void {
  writeJsonFile(ebayDisney25FacesLedgerPath(), ledger);
}

export function writeEbayDisney25FixeezFacesLedger(
  ledger: EbayDisney25FacesLedger,
): void {
  writeJsonFile(ebayDisney25FixeezFacesLedgerPath(), ledger);
}

export function ebayDisney25FacesStagingDir(packId: string): string {
  return path.join(packStagingDir(packId), STAGING_FOLDER);
}

export function ebayFaceStagingFile(number: string, imageUrl: string): string {
  const ext = path.extname(new URL(imageUrl).pathname).toLowerCase() || ".jpg";
  return `${number}${ext}`;
}

async function downloadImage(url: string): Promise<Buffer | null> {
  return downloadCardFaceBytes(url, {
    referer: "https://www.ebay.fr/",
    minBytes: 2_000,
    timeoutMs: 40_000,
  });
}

/**
 * Récolte d'un ledger eBay : image de chaque variation (relue par l'API
 * Browse si absente ou forcée), posée en staging. Rend les compteurs et les
 * lignes à réécrire (URL d'image retenue).
 */
export async function harvestEbayLedgerFaces(
  ledger: EbayDisney25FacesLedger,
  opts: { staging: string; force?: boolean },
): Promise<{
  ok: number;
  skip: number;
  fail: number;
  variations: EbayDisney25Variation[];
}> {
  let ok = 0;
  let skip = 0;
  let fail = 0;
  const variations: EbayDisney25Variation[] = [];

  for (const row of ledger.variations) {
    let imageUrl = row.imageUrl?.trim() || "";
    if (!imageUrl || opts.force) {
      const itemId = ebayBrowseItemId(ledger.legacyItemId, row.variationId);
      const item = await fetchEbayBrowseItem(itemId, {
        marketplaceId: ledger.marketplaceId,
      });
      imageUrl = bestEbayCoverUrl(item?.imageUrls?.[0]) || imageUrl || "";
      await sleep(120);
    }
    if (!imageUrl) {
      fail += 1;
      variations.push(row);
      continue;
    }
    const dest = path.join(
      opts.staging,
      ebayFaceStagingFile(row.number, imageUrl),
    );
    if (!opts.force && existsSync(dest)) {
      skip += 1;
      variations.push({ ...row, imageUrl });
      continue;
    }
    const buf = await downloadImage(imageUrl);
    if (!buf) {
      fail += 1;
      variations.push({ ...row, imageUrl });
      continue;
    }
    writeFileSync(dest, buf);
    ok += 1;
    variations.push({ ...row, imageUrl });
  }

  return { ok, skip, fail, variations };
}

/**
 * Pose la face staging d'une variation dans le dossier de sa carte
 * (`art.<source>.<ext>`) : carte recadrée (fond studio), Fixeez copié tel
 * quel. `null` quand l'image, la clé ou le fichier de staging manque.
 */
export async function installEbayCardFace(input: {
  staging: string;
  packId: string;
  set: string;
  lang: string;
  sourceId: string;
  row: EbayDisney25Variation;
  card: string;
  crop?: Parameters<typeof cropEbayDisney25CardSides>[1];
}): Promise<{ printKey: string; art: string; destDir: string } | null> {
  const imageUrl = input.row.imageUrl?.trim();
  if (!imageUrl) return null;
  const src = path.join(
    input.staging,
    ebayFaceStagingFile(input.row.number, imageUrl),
  );
  const printKey = leclercPrintKey(input.set, input.card);
  if (!printKey || !existsSync(src)) return null;
  const ext = path.extname(src).toLowerCase() || ".jpg";
  const art = `art.${input.sourceId}${ext}`;
  const destDir = packCardDir(input.packId, {
    set: input.set,
    lang: input.lang,
    card: input.card,
  });
  mkdirSync(destDir, { recursive: true });
  const dest = path.join(destDir, art);
  if (isEbayDisney25CardNumber(input.card)) {
    const cropped = await cropEbayDisney25CardSides(
      readFileSync(src),
      input.crop,
    );
    writeFileSync(dest, cropped);
  } else {
    copyFileSync(src, dest);
  }
  return { printKey, art, destDir };
}

export type EbayDisney25Harvest = {
  cards: number;
  ok: number;
  skip: number;
  fail: number;
};

/**
 * Resolve Browse image URLs for each variation, download into staging,
 * refresh ledger `imageUrl` fields. Runs every Disney25 eBay ledger
 * (108 cartes + Fixeez).
 */
export async function harvestEbayDisney25Faces(
  opts: { force?: boolean; stagingDir?: string; packId?: string } = {},
): Promise<EbayDisney25Harvest | null> {
  const op = leclercOpForSetCode("disney25");
  if (!op) return null;
  const packId = opts.packId ?? op.packId;
  const staging = opts.stagingDir ?? ebayDisney25FacesStagingDir(packId);
  mkdirSync(staging, { recursive: true });

  const ledgers = readEbayDisney25AllLedgers();
  let cards = 0;
  let ok = 0;
  let skip = 0;
  let fail = 0;

  for (const ledger of ledgers) {
    if (!ledger.variations.length) continue;
    cards += ledger.variations.length;
    const run = await harvestEbayLedgerFaces(ledger, {
      staging,
      force: opts.force,
    });
    ok += run.ok;
    skip += run.skip;
    fail += run.fail;

    if (ledger.variations.every((row) => row.number.startsWith("f"))) {
      writeEbayDisney25FixeezFacesLedger({
        ...ledger,
        variations: run.variations,
      });
    } else {
      writeEbayDisney25FacesLedger({ ...ledger, variations: run.variations });
    }
  }

  return { cards, ok, skip, fail };
}

export type EbayDisney25Install = {
  faces: number;
  missing: string[];
};

/**
 * Pose les faces staging → `art.ebay.jpg`.
 * Cartes : crop fixe L/R 255 (fond studio). Fixeez : copie telle quelle.
 */
export async function installEbayDisney25Faces(
  index: LocalPrintsIndex,
  opts: { stagingDir?: string; packId?: string } = {},
): Promise<EbayDisney25Install> {
  const op = leclercOpForSetCode("disney25");
  if (!op) return { faces: 0, missing: [] };
  const packId = opts.packId ?? op.packId;
  const staging = opts.stagingDir ?? ebayDisney25FacesStagingDir(packId);

  const missing: string[] = [];
  const assets: {
    printKey: string;
    lang: string;
    art: string;
    sourceUrl: string;
  }[] = [];

  for (const ledger of readEbayDisney25AllLedgers()) {
    const lang = ledger.lang || EBAY_LECLERC_DISNEY25_LANG;
    const sourceId = ledger.sourceId || EBAY_LECLERC_DISNEY25_SOURCE_ID;
    const cardNumbers = ebayVariationCardNumbers(
      ledger.variations,
      index.listRowsForLanguage(lang),
    );
    for (const row of ledger.variations) {
      // Le fichier de staging garde le numéro du vendeur ; la carte suit le nom.
      const card = cardNumbers.get(row.number);
      if (!card) {
        missing.push(row.number);
        continue;
      }
      const face = await installEbayCardFace({
        staging,
        packId,
        set: "disney25",
        lang,
        sourceId,
        row,
        card,
      });
      if (!face) {
        missing.push(row.number);
        continue;
      }
      const { printKey, art } = face;
      assets.push({
        printKey,
        lang,
        art,
        sourceUrl: `${ledger.listingUrl}?var=${row.variationId}`,
      });
    }
  }

  if (assets.length) index.writeAssets(assets);
  return { faces: assets.length, missing };
}
