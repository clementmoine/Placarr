/**
 * Merge Suruga category HTML (Cloudflare-paste / Wayback) into the DCD TSV.
 *
 * Le relevé de la Sync (`harvestSurugaDcd`) et un HTML collé passent par ici ;
 * les faces viennent ensuite du CDN (`installSurugaFaces`).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { narutoDataCarddassSyncedSourcePath } from "../pack";
import {
  formatSurugaDataCarddassListingsTsv,
  mergeSurugaDataCarddassListings,
  parseSurugaDataCarddassCategoryHtml,
  parseSurugaDataCarddassKaitoriHtml,
  parseSurugaDataCarddassListingsTsv,
} from "../parse/catalogues";

const LISTINGS_TSV = narutoDataCarddassSyncedSourcePath(
  "suruga-ya-data-carddass-listings.tsv",
);
export function mergeSurugaHtmlIntoListingsTsv(
  html: string,
  tsvPath = LISTINGS_TSV,
): { before: number; after: number; added: number; path: string } {
  const fromHtml = mergeSurugaDataCarddassListings(
    parseSurugaDataCarddassCategoryHtml(html),
    parseSurugaDataCarddassKaitoriHtml(html),
  );
  const existing = existsSync(tsvPath)
    ? parseSurugaDataCarddassListingsTsv(readFileSync(tsvPath, "utf8"))
    : [];
  const before = existing.length;
  const merged = mergeSurugaDataCarddassListings(existing, fromHtml);
  mkdirSync(path.dirname(tsvPath), { recursive: true });
  writeFileSync(tsvPath, formatSurugaDataCarddassListingsTsv(merged), "utf8");
  return {
    before,
    after: merged.length,
    added: merged.length - before,
    path: tsvPath,
  };
}

/** Read a pasted HTML file and merge into the curated TSV. */
export function mergeSurugaHtmlFileIntoListingsTsv(
  htmlPath: string,
  tsvPath = LISTINGS_TSV,
): { before: number; after: number; added: number; path: string } {
  return mergeSurugaHtmlIntoListingsTsv(
    readFileSync(htmlPath, "utf8"),
    tsvPath,
  );
}
