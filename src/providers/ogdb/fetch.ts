/**
 * OGDB par code-barres : recherche, puis fiche de la version dont le champ
 * « Barcode » porte bien ce code (confirmation obligatoire : un résultat de
 * recherche seul n'est pas une preuve). Donne le code produit imprimé
 * (`NTR-AMCP-EUR`), pont vers les catalogues indexés par code.
 */
import { httpGet } from "@/lib/http/httpClient";
import { cleanCode } from "@/core/identify/query";
import { detectVideoGamePlatformKey } from "@/core/identify/platforms/platforms";
import { withMetadataPlatformKeys } from "@/core/enrich/media/platformKeyStamp";
import { PRODUCT_CODE_EXTERNAL_ID } from "@/providers/shared/productCode";
import type { MetadataFact, MetadataResult } from "@/types/metadataProvider";
import type { BarcodeMetadataHit } from "@/core/identify/lookup/payload";

import {
  OGDB_BASE_URL,
  parseOgdbGamePage,
  parseOgdbSearchResults,
  type OgdbRelease,
} from "./parse";
import { createLog } from "@/lib/log";

const oGDBLog = createLog("OGDB");

const CACHE_MS = 24 * 60 * 60 * 1000;
const MAX_PAGES = 3;

/** Langues du texte en jeu : libellés allemands de la source. */
const LANGUAGE_NAMES: Record<string, string> = {
  deutsch: "German",
  englisch: "English",
  französisch: "French",
  italienisch: "Italian",
  spanisch: "Spanish",
  niederländisch: "Dutch",
  portugiesisch: "Portuguese",
  schwedisch: "Swedish",
  dänisch: "Danish",
  norwegisch: "Norwegian",
  finnisch: "Finnish",
  polnisch: "Polish",
  russisch: "Russian",
  japanisch: "Japanese",
};

/**
 * Pays de version de la source. Un pays reste un pays (`de`, `at`…) : seule
 * une version « Europa » vaut pour toute l'Europe.
 */
const REGION_CODES: Array<[RegExp, string]> = [
  [/^frankreich/i, "fr"],
  [/^(vereinigtes königreich|großbritannien|england)/i, "uk"],
  [/^europa/i, "eu"],
  [/^deutschland/i, "de"],
  [/^österreich/i, "at"],
  [/^schweiz/i, "ch"],
  [/^spanien/i, "es"],
  [/^italien/i, "it"],
  [/^(niederlande|benelux)/i, "nl"],
  [/^australien/i, "au"],
  [/^(usa|nordamerika|kanada)/i, "us"],
  [/^japan/i, "jp"],
];

export function ogdbRegionCode(region?: string | null): string | undefined {
  const value = region?.trim();
  if (!value) return undefined;
  return REGION_CODES.find(([pattern]) => pattern.test(value))?.[1];
}

/** OGDB range un UPC tel qu'imprimé (12 chiffres) : `0045496462321` → `045496462321`. */
export function ogdbBarcodeQuery(barcode: string): string | null {
  const digits = cleanCode(barcode);
  if (!digits || digits.length < 8) return null;
  return digits.length === 13 && digits.startsWith("0")
    ? digits.slice(1)
    : digits;
}

function sameBarcode(a: string, b: string): boolean {
  return a.replace(/^0+/, "") === b.replace(/^0+/, "");
}

async function getHtml(url: string): Promise<string | null> {
  try {
    const response = await httpGet<string>(url, {
      responseType: "text",
      timeout: 15_000,
      hostProfile: "scrape",
      cacheTtlMs: CACHE_MS,
    });
    return typeof response.data === "string" ? response.data : null;
  } catch (error) {
    oGDBLog.warn(`${url} injoignable`, error);
    return null;
  }
}

/** Version OGDB dont la fiche confirme ce code-barres, ou rien. */
export async function fetchOgdbReleaseByBarcode(
  barcode: string,
): Promise<OgdbRelease | null> {
  const query = ogdbBarcodeQuery(barcode);
  if (!query) return null;
  const searchHtml = await getHtml(
    `${OGDB_BASE_URL}/index.php?section=simplesearchresults&searchstring=${query}&how=AND`,
  );
  if (!searchHtml) return null;
  // Les rééditions partagent souvent le code : l'originale d'abord.
  const hits = parseOgdbSearchResults(searchHtml).sort(
    (a, b) =>
      Number(/re-release/i.test(a.label)) - Number(/re-release/i.test(b.label)),
  );
  for (const hit of hits.slice(0, MAX_PAGES)) {
    const html = await getHtml(hit.url);
    if (!html) continue;
    const release = parseOgdbGamePage(html, hit.gameId);
    if (release?.barcodes.some((code) => sameBarcode(code, query))) {
      return release;
    }
  }
  return null;
}

function languageNames(release: OgdbRelease): string[] {
  return release.textLanguages.map(
    (entry) => LANGUAGE_NAMES[entry.toLowerCase()] ?? entry,
  );
}

export function mapOgdbReleaseToMetadata(release: OgdbRelease): MetadataResult {
  const facts: MetadataFact[] = [];
  const fact = (
    kind: string,
    label: string,
    value: string | undefined,
    confidence: number,
    priority: number,
  ) => {
    if (!value) return;
    facts.push({
      kind,
      label,
      value,
      url: release.url,
      source: "ogdb",
      confidence,
      priority,
    });
  };
  fact("identifier", "Numéro de série", release.serials.join(", "), 0.85, 50);
  fact("languages", "Langues", languageNames(release).join(", "), 0.72, 42);
  fact("developer", "Développeur", release.developers.join(", "), 0.6, 44);
  if (release.pegi)
    fact("age-rating", "PEGI", release.pegi.replace(/\+$/, ""), 0.62, 48);

  const region = ogdbRegionCode(release.region);
  return withMetadataPlatformKeys({
    title: release.title,
    platformKey: detectVideoGamePlatformKey(release.system ?? "") || undefined,
    barcode: release.barcodes[0] ?? null,
    releaseDate: release.releaseDate,
    publishers: release.publisher ? [{ name: release.publisher }] : undefined,
    regionalTitles: region ? [{ region, text: release.title }] : undefined,
    facts,
    externalIds: {
      ogdb: release.gameId,
      ...(release.productCode
        ? { [PRODUCT_CODE_EXTERNAL_ID]: release.productCode }
        : {}),
    },
  });
}

export async function fetchOgdbMetadataByBarcode(
  barcode: string,
): Promise<MetadataResult | null> {
  const release = await fetchOgdbReleaseByBarcode(barcode);
  return release ? mapOgdbReleaseToMetadata(release) : null;
}

/** Slot d'identification par code-barres. */
export async function fetchOgdbBarcodeHit(
  barcode: string,
): Promise<BarcodeMetadataHit | null> {
  const release = await fetchOgdbReleaseByBarcode(barcode);
  if (!release) return null;
  const region = ogdbRegionCode(release.region);
  return {
    title: release.title,
    platformKey: detectVideoGamePlatformKey(release.system ?? "") || null,
    regionalTitles: region ? [{ region, text: release.title }] : undefined,
    productUrl: release.url,
  };
}
