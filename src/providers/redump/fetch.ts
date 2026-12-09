/**
 * Redump par code-barres : index local → disque(s) → fiche du disque, qui doit
 * porter le même code (confirmation). Titre, titre local, système, région,
 * langues, numéro de série (→ externalIds.productCode).
 */
import { httpGet } from "@/lib/http/httpClient";
import { detectVideoGamePlatformKey } from "@/core/identify/platforms/platforms";
import { withMetadataPlatformKeys } from "@/core/enrich/media/platformKeyStamp";
import { resolveLocaleRegion } from "@/core/locale/preference";
import {
  PRODUCT_CODE_EXTERNAL_ID,
  productCodeFromSerial,
} from "@/providers/shared/productCode";
import type { MetadataFact, MetadataResult } from "@/types/metadataProvider";
import type { BarcodeMetadataHit } from "@/core/identify/lookup/payload";

import {
  ensureRedumpBarcodeIndex,
  lookupRedumpDiscIds,
  redumpBarcodeKey,
} from "./barcodeIndex";
import { REDUMP_BASE_URL, parseRedumpDiscPage, type RedumpDisc } from "./parse";
import { createLog } from "@/lib/log";

const redumpLog = createLog("Redump");

const PAGE_CACHE_MS = 7 * 24 * 60 * 60 * 1000;

async function fetchDisc(discId: number): Promise<RedumpDisc | null> {
  try {
    const response = await httpGet<string>(
      `${REDUMP_BASE_URL}/disc/${discId}/`,
      {
        responseType: "text",
        timeout: 20_000,
        hostProfile: "scrape",
        cacheTtlMs: PAGE_CACHE_MS,
      },
    );
    return typeof response.data === "string"
      ? parseRedumpDiscPage(response.data, discId)
      : null;
  } catch (error) {
    redumpLog.warn(`Fiche ${discId} injoignable`, error);
    return null;
  }
}

/** Disque Redump dont la fiche confirme ce code-barres, ou rien. */
export async function fetchRedumpDiscByBarcode(
  barcode: string,
): Promise<RedumpDisc | null> {
  const db = await ensureRedumpBarcodeIndex();
  if (!db) return null;
  const key = redumpBarcodeKey(barcode);
  for (const discId of lookupRedumpDiscIds(db, barcode)) {
    const disc = await fetchDisc(discId);
    if (disc?.barcodes.some((code) => redumpBarcodeKey(code) === key)) {
      return disc;
    }
  }
  return null;
}

/**
 * Région de la sortie : un pays reste un pays (« Germany » → `germany`) ;
 * seules les régions d'affichage connues sont traduites (« Europe » → `eu`).
 */
function regionCode(disc: RedumpDisc): string | undefined {
  const raw = disc.region?.trim();
  if (!raw) return undefined;
  const display = resolveLocaleRegion(raw);
  return display && display !== "eu"
    ? display
    : /^europe$/i.test(raw)
      ? "eu"
      : raw.toLowerCase();
}

export function mapRedumpDiscToMetadata(disc: RedumpDisc): MetadataResult {
  const region = regionCode(disc);
  const productCode = disc.serials
    .map(productCodeFromSerial)
    .find((code) => code != null);
  const facts: MetadataFact[] = [];
  const fact = (
    kind: string,
    label: string,
    value: string | undefined,
    priority: number,
  ) => {
    if (!value) return;
    facts.push({
      kind,
      label,
      value,
      url: disc.url,
      source: "redump",
      confidence: 0.8,
      priority,
    });
  };
  fact("identifier", "Numéro de série", disc.serials.join(", "), 50);
  fact("languages", "Langues", disc.languages.join(", "), 42);
  if (disc.edition && !/^original$/i.test(disc.edition)) {
    fact("edition", "Édition", disc.edition, 38);
  }
  return withMetadataPlatformKeys({
    title: disc.title,
    platformKey: detectVideoGamePlatformKey(disc.system ?? "") || undefined,
    barcode: disc.barcodes[0] ?? null,
    regionalTitles:
      disc.localTitle && disc.localTitle !== disc.title
        ? [{ region, text: disc.localTitle }]
        : undefined,
    facts,
    externalIds: {
      redump: String(disc.discId),
      ...(productCode ? { [PRODUCT_CODE_EXTERNAL_ID]: productCode } : {}),
    },
  });
}

export async function fetchRedumpMetadataByBarcode(
  barcode: string,
): Promise<MetadataResult | null> {
  const disc = await fetchRedumpDiscByBarcode(barcode);
  return disc ? mapRedumpDiscToMetadata(disc) : null;
}

export async function fetchRedumpBarcodeHit(
  barcode: string,
): Promise<BarcodeMetadataHit | null> {
  const disc = await fetchRedumpDiscByBarcode(barcode);
  if (!disc) return null;
  const region = regionCode(disc);
  return {
    // Le titre de la sortie locale est celui imprimé sur la boîte scannée.
    title: disc.localTitle ?? disc.title,
    aliases: disc.localTitle ? [disc.title] : undefined,
    platformKey: detectVideoGamePlatformKey(disc.system ?? "") || null,
    regionalTitles: disc.localTitle
      ? [{ region, text: disc.localTitle }]
      : undefined,
    productUrl: disc.url,
  };
}
