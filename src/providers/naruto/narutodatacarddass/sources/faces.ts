/**
 * Data Carddass face ledgers — thin JSON wrappers + host helpers.
 * Listings noted by hand (eBay, Mercari) are in `curated/sources/`; crawl
 * ledgers live under `data/naruto/data-carddass/sources/`.
 */

import { existsSync } from "node:fs";
import path from "node:path";

import {
  narutoDataCarddassCuratedDir,
  narutoDataCarddassSourcePath,
} from "../pack";
import { readJsonFile } from "@/lib/fs/jsonFile";

/*
 * Lignes telles qu'écrites par les étapes Sync de chaque hôte, ou relevées à
 * la main pour eBay et Mercari : `printedRef` = numéro imprimé relevé sur l'annonce,
 * `printed` = numéro lu sur la page officielle / boutique.
 */
type FaceRowBase = {
  ingest?: boolean;
  title?: string;
  note?: string;
  diskId?: string;
};

type FrilFaceRow = FaceRowBase & {
  printedRef: string;
  listingUrl: string;
  imageUrl: string;
  curated: string;
};

export type TvTokyoFaceRow = FaceRowBase & {
  printed: string;
  name: string;
  page: string;
  url: string;
  skill?: string | null;
};

/** Annonce relevée ; sans `imageId`, elle n'atteste que le numéro et le nom. */
type EbayListingRow = {
  printedRef: string;
  title: string;
  listing: string;
  imageId?: string;
};

type EbayFaceRow = EbayListingRow & { imageId: string; url: string };

type MercariFaceRow = FaceRowBase & {
  printedRef: string;
  listingUrl: string;
  url?: string;
  curated?: string;
};

type ChitoroshopFaceRow = FaceRowBase & {
  printed: string;
  url: string;
  handle?: string;
  productUrl?: string;
};

type FacesLedger<Row> = { faces: Row[] };

function loadSyncedFacesLedger<Row>(fileName: string): FacesLedger<Row> {
  const p = narutoDataCarddassSourcePath(fileName);
  if (!existsSync(p)) return { faces: [] };
  return readJsonFile<FacesLedger<Row>>(p);
}

/** Listes versionnées : relevés à la main qu'aucune étape ne refait. */
export function dataCarddassCuratedSourcePath(fileName: string): string {
  return path.join(narutoDataCarddassCuratedDir(), "sources", fileName);
}

function loadCuratedFaces<Row>(fileName: string): Row[] {
  return readJsonFile<FacesLedger<Row>>(dataCarddassCuratedSourcePath(fileName))
    .faces;
}

// ─── Chitoroshop (synced) ──────────────────────────────────────────────────

export type DataCarddassChitoroshopFace = ChitoroshopFaceRow;

export function dataCarddassChitoroshopIngestFaces(): DataCarddassChitoroshopFace[] {
  return loadSyncedFacesLedger<ChitoroshopFaceRow>(
    "chitoroshop.json",
  ).faces.filter((row) => row.ingest !== false);
}

// ─── Fril / ラクマ ──────────────────────────────────────────────────────────

export type DataCarddassFrilFace = FrilFaceRow;

export function dataCarddassFrilIngestFaces(): DataCarddassFrilFace[] {
  return loadSyncedFacesLedger<FrilFaceRow>("fril.json").faces.filter(
    (row) => row.ingest !== false,
  );
}

// ─── TV Tokyo ──────────────────────────────────────────────────────────────

export type DataCarddassTvTokyoFace = TvTokyoFaceRow;

export function dataCarddassTvTokyoIngestFaces(): DataCarddassTvTokyoFace[] {
  return loadSyncedFacesLedger<TvTokyoFaceRow>("tvtokyo.json").faces.filter(
    (row) => row.ingest !== false,
  );
}

// ─── eBay ──────────────────────────────────────────────────────────────────

export type DataCarddassEbayFace = EbayFaceRow;

export function dataCarddassEbayListingImageFull(url: string): string {
  return url.replace(/\/s-l\d+\.(webp|jpe?g)$/i, "/s-l1600.$1");
}

/** Toutes les annonces, y compris celles dont la photo a été refusée. */
export function dataCarddassEbayListings(): EbayListingRow[] {
  return loadCuratedFaces<EbayListingRow>("ebay.json");
}

export function dataCarddassEbayIngestFaces(): DataCarddassEbayFace[] {
  return dataCarddassEbayListings().flatMap((row) =>
    row.imageId
      ? {
          ...row,
          imageId: row.imageId,
          url: `https://i.ebayimg.com/images/g/${row.imageId}/s-l1600.webp`,
        }
      : [],
  );
}

// ─── Mercari ───────────────────────────────────────────────────────────────

export type DataCarddassMercariFace = MercariFaceRow;

export function dataCarddassMercariIngestFaces(): DataCarddassMercariFace[] {
  return loadCuratedFaces<MercariFaceRow>("mercari.json").filter((row) => {
    if (!row.ingest) return false;
    const hasCurated = "curated" in row && typeof row.curated === "string";
    const hasUrl = typeof row.url === "string" && row.url.length > 0;
    return hasCurated || hasUrl;
  });
}
