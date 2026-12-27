/**
 * Expansion id lookup by set code (cached per CardNexus game).
 *
 * Catalogue pages are offset-paginated (`pagination.hasMore`) — a single GET
 * only returns the first page (~50–100), which silently drops modern JA sets.
 */

import { cardnexusGet } from "./client";
import type { CardnexusGameId } from "./games";

export type CardnexusExpansion = {
  id: number;
  code: string;
  name: string;
  cardCount?: number;
  sealedProductCount?: number;
};

type ExpansionsPage = {
  data?: CardnexusExpansion[];
  pagination?: {
    offset?: number;
    limit?: number;
    total?: number;
    hasMore?: boolean;
  };
};

const cache = new Map<CardnexusGameId, Map<string, number>>();
/** Extensions que la source annonce sans aucun produit scellé. */
const withoutSealed = new Map<CardnexusGameId, Set<number>>();

const PAGE_LIMIT = 100;

function normCode(code: string): string {
  return code.trim().toLowerCase();
}

/** `me05` et `me05-pitch-black` désignent le set `me05`. */
export function isExpansionOfSet(code: string, setCode: string): boolean {
  const have = normCode(code);
  const want = normCode(setCode);
  return Boolean(want) && (have === want || have.startsWith(`${want}-`));
}

/**
 * Prefer exact code, else a unique `set-…` prefix
 * (pokemon `me05` → `me05-pitch-black`). Ambiguous prefixes → miss.
 */
export function matchExpansionId(
  expansions: ReadonlyMap<string, number>,
  setCode: string,
): number | null {
  const want = normCode(setCode);
  if (!want) return null;
  const exact = expansions.get(want);
  if (exact != null) return exact;
  const prefixed: number[] = [];
  for (const [code, id] of expansions) {
    if (isExpansionOfSet(code, want)) prefixed.push(id);
  }
  return prefixed.length === 1 ? prefixed[0]! : null;
}

/**
 * `null` quand une page n'a pas répondu. Rien n'est alors mis en cache : une
 * liste vide retenue rendrait la source muette jusqu'au redémarrage du worker.
 */
export async function fetchExpansionIndex(
  gameId: CardnexusGameId,
  opts?: { signal?: AbortSignal },
): Promise<Map<string, number> | null> {
  const hit = cache.get(gameId);
  if (hit) return hit;

  const map = new Map<string, number>();
  const empty = new Set<number>();
  let offset = 0;
  for (let page = 0; page < 50; page++) {
    const res = await cardnexusGet<ExpansionsPage>(
      `/games/${encodeURIComponent(gameId)}/expansions?limit=${PAGE_LIMIT}&offset=${offset}`,
      opts,
    );
    if (!res) return null;
    const rows = res.data ?? [];
    for (const exp of rows) {
      if (typeof exp?.id !== "number" || !exp.code) continue;
      map.set(normCode(exp.code), exp.id);
      if (exp.sealedProductCount === 0) empty.add(exp.id);
    }
    if (!rows.length || !res.pagination?.hasMore) break;
    offset += rows.length;
  }

  cache.set(gameId, map);
  withoutSealed.set(gameId, empty);
  return map;
}

/**
 * La source annonce zéro scellé pour ce set. Nombre absent, set inconnu ou
 * liste non lue : `false`, il faut demander.
 */
export async function announcesNoSealed(
  gameId: CardnexusGameId,
  opts?: { signal?: AbortSignal },
): Promise<(setCode: string) => boolean> {
  const index = await fetchExpansionIndex(gameId, opts);
  if (!index) return () => false;
  return (setCode) => {
    const id = matchExpansionId(index, setCode);
    return id != null && Boolean(withoutSealed.get(gameId)?.has(id));
  };
}

export async function loadExpansionIndex(
  gameId: CardnexusGameId,
  opts?: { signal?: AbortSignal },
): Promise<Map<string, number>> {
  return (await fetchExpansionIndex(gameId, opts)) ?? new Map();
}

/** Test seam. */
export function clearExpansionCache(): void {
  cache.clear();
  withoutSealed.clear();
}
