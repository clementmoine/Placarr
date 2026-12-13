/**
 * Noms des extensions MTG selon Scryfall, gardés dans `pack_documents` à la
 * Sync. Fullset.fr ne nomme qu'une partie des sets (libellés FR) : sans ce
 * relais, les autres s'affichaient en code brut (« 10E », « ARN »).
 */
import { createTtlCache } from "@/lib/cache";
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
  docCache.delete(opts?.dbPath ?? "");
  return { codes: Object.keys(doc.byCode).length };
}

const docCache = createTtlCache<ScryfallSetLabelsDoc | null>({
  ttlMs: 60_000,
  max: 8,
});

function readLabels(opts?: { dbPath?: string }): ScryfallSetLabelsDoc | null {
  const key = opts?.dbPath ?? "";
  const cached = docCache.get(key);
  if (cached !== undefined) return cached;
  const raw = readPackDocument<ScryfallSetLabelsDoc>(
    MTG_PACK_ID,
    SCRYFALL_SET_LABELS_DOC_KEY,
    opts,
  );
  const doc = raw?.version === 1 && raw.byCode ? raw : null;
  docCache.set(key, doc);
  return doc;
}

/** Nom Scryfall d'un code d'extension, ou `null`. */
export function scryfallSetLabel(
  setCode: string,
  opts?: { dbPath?: string },
): string | null {
  const code = setCode.trim().toLowerCase();
  if (!code) return null;
  return readLabels(opts)?.byCode[code]?.name ?? null;
}

/** Date de sortie Scryfall d'un code d'extension (`YYYY-MM-DD`), ou `null`. */
export function scryfallSetReleaseDate(
  setCode: string,
  opts?: { dbPath?: string },
): string | null {
  const code = setCode.trim().toLowerCase();
  if (!code) return null;
  return readLabels(opts)?.byCode[code]?.releasedAt ?? null;
}
