/**
 * Codes-barres candidats d'un jeu d'après son titre, dans l'index iCollect
 * local (≈ 240 000 objets avec code-barres). Ce ne sont que des candidats :
 * les titres iCollect sont bruités et un même jeu a plusieurs codes selon
 * l'édition. Le core ne retient un code qu'après l'avoir confirmé par
 * l'identification (voir `core/collect/barcodeFill.ts`).
 */
import type { DatabaseSync } from "node:sqlite";

import {
  METADATA_TITLE_ALIGN_FLOOR,
  catalogLabelSimilarity,
} from "@/core/enrich/titleMatching";
import { franchiseSequelNumbersConflict } from "@/core/enrich/titles/franchiseSequel";
import { normalizeProductBarcode } from "@/core/identify/normalize";
import { detectVideoGamePlatformKey } from "@/core/identify/platforms/platforms";

export type ICollectBarcodeCandidate = {
  barcode: string;
  title: string;
  url: string;
  score: number;
};

const MAX_ROWS = 80;
const MAX_CANDIDATES = 4;

function tokens(title: string): string[] {
  return title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 4);
}

/** Numéros d'épisode demandés (1–99) : tous présents dans le titre candidat. */
function installmentsPresent(query: string, title: string): boolean {
  const numbers = (text: string) =>
    new Set(
      (text.match(/\b\d{1,2}\b/g) ?? []).filter((value) => Number(value) > 0),
    );
  const wanted = numbers(query);
  if (wanted.size === 0) return true;
  const got = numbers(title);
  return [...wanted].every((value) => got.has(value));
}

/** Plateforme nommée dans le titre ou le champ plateforme, si elle contredit. */
function platformContradicts(
  wanted: string | null,
  title: string,
  platform: string | null | undefined,
): boolean {
  if (!wanted) return false;
  const got =
    detectVideoGamePlatformKey(platform ?? "") ||
    detectVideoGamePlatformKey(title);
  return Boolean(got && got !== wanted);
}

export function searchICollectBarcodeCandidates(
  db: DatabaseSync,
  query: string,
  platform?: string | null,
): ICollectBarcodeCandidate[] {
  // Les deux mots les plus longs : assez sélectifs pour un LIKE rapide.
  const words = [...new Set(tokens(query))]
    .sort((a, b) => b.length - a.length)
    .slice(0, 2);
  if (words.length === 0) return [];
  const rows = db
    .prepare(
      `SELECT item_id, payload FROM item_metadata WHERE ${words
        .map(() => "lower(payload) LIKE ?")
        .join(" AND ")} LIMIT ${MAX_ROWS}`,
    )
    .all(...words.map((word) => `%${word}%`)) as Array<{
    item_id: string;
    payload: string;
  }>;

  const wanted = platform ? detectVideoGamePlatformKey(platform) : null;
  const byBarcode = new Map<string, ICollectBarcodeCandidate>();
  for (const row of rows) {
    let payload: {
      title?: unknown;
      barcode?: unknown;
      itemUrl?: unknown;
      platform?: unknown;
    };
    try {
      payload = JSON.parse(row.payload);
    } catch {
      continue;
    }
    const title = typeof payload.title === "string" ? payload.title : "";
    const barcode = normalizeProductBarcode(
      typeof payload.barcode === "string" ? payload.barcode : null,
    );
    if (!title || !barcode) continue;
    if (
      platformContradicts(
        wanted,
        title,
        typeof payload.platform === "string" ? payload.platform : null,
      )
    ) {
      continue;
    }
    if (franchiseSequelNumbersConflict([query], title)) continue;
    if (!installmentsPresent(query, title)) continue;
    const score = catalogLabelSimilarity(query, title);
    if (score < METADATA_TITLE_ALIGN_FLOOR) continue;
    const existing = byBarcode.get(barcode);
    if (existing && existing.score >= score) continue;
    byBarcode.set(barcode, {
      barcode,
      title,
      url:
        typeof payload.itemUrl === "string"
          ? payload.itemUrl
          : `https://www.icollecteverything.com/db/item/videogame/${row.item_id}/`,
      score,
    });
  }
  return [...byBarcode.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_CANDIDATES);
}
