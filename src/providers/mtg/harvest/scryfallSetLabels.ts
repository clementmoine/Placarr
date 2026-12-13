/**
 * Noms des extensions MTG selon Scryfall, gardés dans `pack_documents` à la
 * Sync. Fullset.fr ne nomme qu'une partie des sets (libellés FR) : sans ce
 * relais, les autres s'affichaient en code brut (« 10E », « ARN »).
 */
import {
  readPackDocument,
  writePackDocument,
} from "@/providers/shared/sealedProducts/productsSqlite";

import { MTG_PACK_ID } from "../pack";

export const SCRYFALL_SET_LABELS_DOC_KEY = "scryfall-set-labels";

export type ScryfallSetRow = {
  code?: string;
  name?: string;
  released_at?: string;
  digital?: boolean;
  set_type?: string;
  scryfall_uri?: string;
};

type ScryfallSetLabel = {
  name: string;
  releasedAt: string | null;
  sourceUrl: string | null;
};

export type ScryfallSetLabelsDoc = {
  version: 1;
  observed: string;
  source: string;
  /** Code en minuscules → nom et date de sortie. */
  byCode: Record<string, ScryfallSetLabel>;
};

const SCRYFALL_SETS_URL = "https://api.scryfall.com/sets";

export function scryfallSetLabelsFromRows(
  rows: readonly ScryfallSetRow[],
  observed: string,
): ScryfallSetLabelsDoc {
  const byCode: Record<string, ScryfallSetLabel> = {};
  for (const row of rows) {
    const code = row.code?.trim().toLowerCase();
    const name = row.name?.trim();
    if (!code || !name) continue;
    byCode[code] = {
      name,
      releasedAt: row.released_at?.trim() || null,
      sourceUrl: row.scryfall_uri?.trim() || null,
    };
  }
  return { version: 1, observed, source: SCRYFALL_SETS_URL, byCode };
}

export function installScryfallSetLabels(
  doc: ScryfallSetLabelsDoc,
  opts?: { dbPath?: string },
): { codes: number } {
  writePackDocument(MTG_PACK_ID, SCRYFALL_SET_LABELS_DOC_KEY, doc, opts);
  return { codes: Object.keys(doc.byCode).length };
}

/** Nom Scryfall d'un code d'extension, ou `null`. */
export function scryfallSetLabel(
  setCode: string,
  opts?: { dbPath?: string },
): string | null {
  const code = setCode.trim().toLowerCase();
  if (!code) return null;
  const doc = readPackDocument<ScryfallSetLabelsDoc>(
    MTG_PACK_ID,
    SCRYFALL_SET_LABELS_DOC_KEY,
    opts,
  );
  if (!doc || doc.version !== 1) return null;
  return doc.byCode?.[code]?.name ?? null;
}
