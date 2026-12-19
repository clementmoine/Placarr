/**
 * Moisson « Autres infos » dbzcollection → canal de distribution par carte
 * (Booster / Deck …). Sert à reconstruire les listes starters.
 */
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";

import { loadDbzcListingHtml } from "@/providers/dragonball/shared/dbzcollection/site";

import { dbsJccSyncedSourcePath } from "../pack";
import {
  dbzcSerieUrl,
  parseDbzcollectionListing,
} from "../parse/dbzcollection";
import {
  dbsJccDbzcollectionContentsStagingDir,
  dbzcDetailForTile,
} from "./dbzcollectionArchive";
import { dbsjccPrintKey, parseDbsjccNumber } from "../printKey";
import { readDbzcollectionLedger } from "../scrape/dbzcollection";
import { foldMarks } from "@/lib/text/fold";
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

const DELAY_MS = 140;

export type DbzcContentCard = {
  cardId: string;
  setCode: string;
  printed: string | null;
  number: string | null;
  printKey: string | null;
  name: string | null;
  rarity: string | null;
  otherInfo: string | null;
  /** Canal normalisé (`booster`, `deck:super-saiyans`, `deck:shared`, …). */
  channel: string;
};

export type DbzcContentsLedger = {
  source: string;
  observed: string;
  note: string;
  cards: DbzcContentCard[];
  /** otherInfo brut → count */
  otherInfoCounts: Record<string, number>;
  /** channel → count */
  channelCounts: Record<string, number>;
};

export function dbsJccDbzcollectionContentsPath(): string {
  return dbsJccSyncedSourcePath("dbzcollection-contents.json");
}

/**
 * Normalise le champ « Autres infos » en canal.
 *
 * Les libellés dbzc sont bruyants (`Deck saiyan` / `Deck saiyans` /
 * `Deck super saiyan`). On regroupe ; `Deck` seul = partagé aux deux starters
 * du set.
 */
export function normalizeDbzcDistributionChannel(
  otherInfo: string | null | undefined,
  setCode: string,
): string {
  const raw = (otherInfo ?? "").trim();
  if (!raw) return "unknown";
  let t = foldMarks(raw.toLowerCase()).replace(/\s+/g, " ").trim();

  // Typos fréquents dans les fiches dbzc
  t = t
    .replace(/\bresistence\b/g, "resistance")
    .replace(/\berpeuve\b/g, "epreuve")
    .replace(/\bruabn\b/g, "ruban")
    .replace(/\boruge\b/g, "rouge")
    .replace(/\bdecl\b/g, "deck")
    .replace(/\beveil\b/g, "eveil");

  if (/\bbooster\b/.test(t)) return "booster";
  if (t.includes("white") || t.includes("vending") || t.includes("filing")) {
    return "other";
  }
  // Marqueurs rareté / dragon balls — pas un canal produit
  if (/\bdragon\s*ball\b/.test(t) && !/\bdeck\b|\bstarter\b/.test(t)) {
    return "other";
  }

  if (!/\bdeck\b/.test(t) && !/\bstarter\b/.test(t)) return "unknown";

  // Partagé aux deux decks du set (« Deck », « Deck X et Y »)
  if (
    t === "deck" ||
    t === "starter" ||
    /\bet\b/.test(t) ||
    t.includes("deux decks") ||
    t.includes("2 decks")
  ) {
    return `deck:shared:${setCode}`;
  }

  // Thèmes connus
  if (t.includes("ennem")) return `deck:ennemis:${setCode}`;
  if (t.includes("ruban") && t.includes("rouge")) {
    return `deck:ruban-rouge:${setCode}`;
  }
  if (
    t.includes("super saiyan") ||
    t.includes("saiyans") ||
    /\bsaiyan\b/.test(t)
  ) {
    return `deck:super-saiyans:${setCode}`;
  }
  if (t.includes("eveil") && t.includes("gohan")) {
    return `deck:eveil-de-gohan:${setCode}`;
  }
  if (t.includes("retour") && t.includes("goku")) {
    return `deck:retour-de-goku:${setCode}`;
  }
  if (t.includes("championnat")) {
    return `deck:championnat-du-monde:${setCode}`;
  }
  if (t.includes("vaincre") || t.includes("menace")) {
    return `deck:vaincre-la-menace:${setCode}`;
  }
  if (t.includes("force") && t.includes("mal")) {
    return `deck:forces-du-mal:${setCode}`;
  }
  if (t.includes("planete")) return `deck:planete:${setCode}`;
  if (t.includes("resistance")) return `deck:resistance:${setCode}`;
  if (t.includes("fusion")) return `deck:fusion:${setCode}`;
  if (t.includes("origine")) return `deck:origine:${setCode}`;
  if (t.includes("epreuve")) return `deck:nouvelle-epreuve:${setCode}`;
  if (t.includes("heros")) return `deck:heros:${setCode}`;
  if (t.includes("guerrier") || t.includes("legend")) {
    return `deck:guerriers-legendaires:${setCode}`;
  }

  const rest = t.replace(/^(deck|starter)\s*/, "").trim();
  const slug =
    rest
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || "unknown";
  return `deck:${slug}:${setCode}`;
}

export function readDbzcollectionContentsLedger(
  file = dbsJccDbzcollectionContentsPath(),
): DbzcContentsLedger | null {
  if (!existsSync(file)) return null;
  try {
    return readJsonFile<DbzcContentsLedger>(file);
  } catch {
    return null;
  }
}

/**
 * Lignes du ledger après une moisson : un set relu remplace ses anciennes
 * lignes, un set non relu (filtre, page en échec) garde les siennes.
 */
export function mergeDbzcContentCards(
  previous: readonly DbzcContentCard[],
  fresh: readonly DbzcContentCard[],
): {
  cards: DbzcContentCard[];
  otherInfoCounts: Record<string, number>;
  channelCounts: Record<string, number>;
} {
  const reread = new Set(fresh.map((c) => c.setCode));
  const cards = [...previous.filter((c) => !reread.has(c.setCode)), ...fresh];
  const otherInfoCounts: Record<string, number> = {};
  const channelCounts: Record<string, number> = {};
  for (const card of cards) {
    const key = card.otherInfo ?? "(empty)";
    otherInfoCounts[key] = (otherInfoCounts[key] ?? 0) + 1;
    channelCounts[card.channel] = (channelCounts[card.channel] ?? 0) + 1;
  }
  return { cards, otherInfoCounts, channelCounts };
}

export async function harvestDbzcollectionContents(
  opts: { force?: boolean; argv?: readonly string[]; setCodes?: string[] } = {},
): Promise<{ path: string; cards: number }> {
  const ledger = readDbzcollectionLedger();
  const want = new Set(
    (opts.setCodes?.length
      ? opts.setCodes
      : (opts.argv ?? [])
          .filter((a) => a.startsWith("part") || a === "promo" || a === "sp")
          .map((a) => a.toLowerCase())
    ).map((s) => s.toLowerCase()),
  );
  const sets = ledger.sets.filter((s) => {
    if (!want.size) return true;
    return want.has(s.setCode.toLowerCase());
  });

  const staging = dbsJccDbzcollectionContentsStagingDir();
  mkdirSync(staging, { recursive: true });

  const fresh: DbzcContentCard[] = [];

  for (const set of sets) {
    const setCode = set.setCode.toLowerCase();
    // `<set>.listing.html` = capture du site 2v2 : gardée telle quelle.
    const html = await loadDbzcListingHtml({
      listingUrl: dbzcSerieUrl(set.ids),
      dest: path.join(staging, `${setCode}.serie.html`),
      force: opts.force,
      delayMs: DELAY_MS,
    });
    if (!html) continue;

    const parsed = parseDbzcollectionListing(html);
    rawLog.info(`── contents ${setCode} — ${parsed.cards.length} carte(s)`);

    for (const tile of parsed.cards) {
      // Page série + fiche 2v2 archivée ; l'archive n'est pas réécrite.
      const detail = dbzcDetailForTile(setCode, tile, { archiveRoot: staging });

      const printed = detail.printed ?? tile.printed ?? null;
      const number = printed ? parseDbsjccNumber(printed) : null;
      const printKey = number != null ? dbsjccPrintKey(setCode, number) : null;
      const otherInfo = detail.otherInfo?.trim() || null;
      const channel = normalizeDbzcDistributionChannel(otherInfo, setCode);

      fresh.push({
        cardId: tile.cardId,
        setCode,
        printed,
        number,
        printKey,
        name: detail.name,
        rarity: detail.rarity,
        otherInfo,
        channel,
      });
    }
  }

  const dest = dbsJccDbzcollectionContentsPath();
  const merged = mergeDbzcContentCards(
    readDbzcollectionContentsLedger(dest)?.cards ?? [],
    fresh,
  );
  const out: DbzcContentsLedger = {
    source: "dbzcollection.fr — Autres infos (canal Booster / Deck)",
    observed: new Date().toISOString().slice(0, 10),
    note: "Canal par carte. Deck partagé = otherInfo « Deck » / « Deck X et Y ». Les listes starters = exclusives du thème + shared du set.",
    ...merged,
  };
  writeJsonFile(dest, out);
  return { path: dest, cards: merged.cards.length };
}
