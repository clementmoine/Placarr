/**
 * Lecture dbzcollection.fr pour les Lamincards (FR idc=94 / IT idc=74 /
 * ES idc=108).
 *
 * Page série / URLs / decode : `shared/dbzcollection/site`. Ici : grammaire
 * Regular/Silver/Gold et numéros `n° 1`, `S5`, `G7` (séries IT/ES).
 */
import {
  decodeDbzcEntities,
  parseDbzcSeriePage,
  type DbzcSitePack,
} from "@/providers/dragonball/shared/dbzcollection/site";

export {
  dbzcAbsoluteUrl,
  dbzcSerieUrl,
} from "@/providers/dragonball/shared/dbzcollection/site";

export type DbzcCard = {
  printed: string;
  number: string;
  grouping: string | null;
  rarityLabel: string | null;
  cardId: string;
  thumbPath: string;
  facePath: string;
  /** Nom du personnage tel que le site l'écrit dans la langue de la série. */
  name: string | null;
};

export type DbzcPack = DbzcSitePack;

export type DbzcListingParse = {
  cards: DbzcCard[];
  packs: DbzcPack[];
};

function rarityToGrouping(raw: string): {
  grouping: string | null;
  label: string | null;
} {
  const lower = raw.trim().toLowerCase();
  if (lower === "silver") return { grouping: "s", label: "Silver" };
  if (lower === "gold") return { grouping: "g", label: "Gold" };
  return { grouping: null, label: null };
}

/**
 * Page série → cartes triées par numéro, une par couple numéro + grouping
 * (la première du site l'emporte), et packagings.
 */
export function parseDbzcollectionListing(html: string): DbzcListingParse {
  const page = parseDbzcSeriePage(html);
  const cards: DbzcCard[] = [];
  const seenCards = new Set<string>();

  for (const tile of page.cards) {
    const fromPrinted = parseDbzcPrintedNumber(tile.printed);
    if (!fromPrinted.printed) continue;
    const fromRarity = rarityToGrouping(tile.rarity ?? "");
    const grouping = fromPrinted.grouping ?? fromRarity.grouping;
    const number = fromPrinted.printed.padStart(4, "0");
    const key = grouping ? `${number}:${grouping}` : number;
    if (seenCards.has(key)) continue;
    seenCards.add(key);
    cards.push({
      printed: fromPrinted.printed,
      number,
      grouping,
      rarityLabel: fromRarity.label,
      cardId: tile.cardId,
      thumbPath: tile.thumbPath,
      facePath: tile.facePath,
      name: tile.name,
    });
  }

  cards.sort((a, b) => {
    const byNum =
      Number.parseInt(a.printed, 10) - Number.parseInt(b.printed, 10);
    if (byNum !== 0) return byNum;
    return (a.grouping ?? "").localeCompare(b.grouping ?? "");
  });

  return { cards, packs: page.packs };
}

/**
 * Numéro imprimé : `n° 1`, `S5`, `G7`, `65`.
 */
export function parseDbzcPrintedNumber(raw: string): {
  printed: string | null;
  grouping: string | null;
} {
  const text = decodeDbzcEntities(raw)
    .replace(/\u00a0/g, " ")
    .trim();
  if (!text) return { printed: null, grouping: null };
  const prefixed = text.match(/^([SGs])\s*(\d+)$/i);
  if (prefixed) {
    const letter = prefixed[1]!.toUpperCase();
    const n = Number.parseInt(prefixed[2]!, 10);
    if (!Number.isFinite(n) || n < 1) return { printed: null, grouping: null };
    return {
      printed: String(n),
      grouping: letter === "S" ? "s" : letter === "G" ? "g" : null,
    };
  }
  const plain = text.match(/(?:n\s*[°º.]?\s*)?(\d+)\s*$/i);
  if (!plain) return { printed: null, grouping: null };
  const n = Number.parseInt(plain[1]!, 10);
  if (!Number.isFinite(n) || n < 1) return { printed: null, grouping: null };
  return { printed: String(n), grouping: null };
}

/**
 * Groupings DBC possibles pour une rareté dbzc (Argento Silver → metalsil).
 */
export function dbzcGroupingCandidates(
  grouping: string | null,
  rarityLabel: string | null,
): Array<string | null> {
  const lower = (rarityLabel ?? "").trim().toLowerCase();
  const g = grouping?.trim().toLowerCase() || null;
  if (g === "s" || lower === "silver") return ["s", "metalsil", "argento"];
  if (g === "g" || lower === "gold") return ["g", "oro", "or"];
  return [null];
}
