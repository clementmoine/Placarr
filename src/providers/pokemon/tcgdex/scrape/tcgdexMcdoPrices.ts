/**
 * Cardmarket EUR for McDo prints via TCGdex API → local evidence ledger.
 *
 * pkmcards.fr skips historic McDo; Coleka deals only cover recent years
 * without captcha. TCGdex already embeds Cardmarket on each card payload —
 * dump it once so Catalogue browse stays evidence-only (no live storm).
 */
import { packTcgdexMcdoPricesPath } from "@/lib/packPaths";
import {
  keepKnownColekaPrices,
  mergeColekaPriceRows,
  readColekaPriceLedger,
  writeColekaPriceLedger,
  type ColekaPriceLedger,
  type ColekaPriceRow,
} from "@/providers/shared/coleka/dealsHarvest";

import {
  fetchTcgdexCardByPrintKey,
  resolveTcgdexLanguage,
  printKeyFromTcgdexIds,
} from "../fetch";
import { discoveredPokemonSets } from "../discoveredSets";
import { loadPokecardexMcdoLedger } from "./pokecardex/fillMcdo";
import { POKEMONTCG_MCDO_STEMS } from "./faces";
import { loadPokemonCatalogueSets } from "./setCrosswalks";

export function tcgdexMcdoPriceLedgerPath(): string {
  return packTcgdexMcdoPricesPath();
}

type McdoSetTarget = {
  setId: string;
  cardCount: number;
  label: string;
};

/** Unique McDo set ids from PokéCardex ledger + pokemontcg.io stems. */
export function tcgdexMcdoPriceTargets(ledgerPath?: string): McdoSetTarget[] {
  const bySet = new Map<string, McdoSetTarget>();
  for (const campaign of loadPokecardexMcdoLedger(ledgerPath).campaigns) {
    const setId = campaign.setId.trim().toLowerCase();
    if (!setId) continue;
    const prev = bySet.get(setId);
    if (!prev || campaign.cardCount > prev.cardCount) {
      bySet.set(setId, {
        setId,
        cardCount: campaign.cardCount,
        label: campaign.label ?? setId,
      });
    }
  }
  for (const [setId, stem] of Object.entries(POKEMONTCG_MCDO_STEMS)) {
    const id = setId.trim().toLowerCase();
    if (!id || bySet.has(id)) continue;
    const count = id === "2021swsh" ? 25 : /swsh$/.test(id) ? 15 : 12;
    bySet.set(id, {
      setId: id,
      cardCount: count,
      label: `McDo ${id} (${stem})`,
    });
  }
  return [...bySet.values()].sort((a, b) => a.setId.localeCompare(b.setId));
}

/**
 * Langue où TCGdex tient la fiche d'un set : la langue demandée, sinon
 * l'anglais quand le set n'existe que là (McDo US 2018 / 2019, distincts des
 * séries françaises `2018sm-fr`).
 */
export function mcdoSetLanguage(
  setId: string,
  wanted: string,
  setIdsByLang: Readonly<Record<string, ReadonlySet<string>>>,
): string {
  const id = setId.toLowerCase();
  if (setIdsByLang[wanted]?.has(id)) return wanted;
  return setIdsByLang.en?.has(id) ? "en" : wanted;
}

function catalogueSetIds(lang: string): Set<string> {
  return new Set(loadPokemonCatalogueSets(lang).map((set) => set.setId));
}

function preferredCents(card: {
  cmPriceCents: number | null;
  cmFoilPriceCents: number | null;
}): number | null {
  const foil =
    typeof card.cmFoilPriceCents === "number" && card.cmFoilPriceCents > 0
      ? card.cmFoilPriceCents
      : null;
  const normal =
    typeof card.cmPriceCents === "number" && card.cmPriceCents > 0
      ? card.cmPriceCents
      : null;
  // McDo are holo-only — foil first, then normal.
  return foil ?? normal;
}

export async function harvestTcgdexMcdoPrices(
  opts: {
    signal?: AbortSignal;
    language?: string;
    ledgerPath?: string;
    outPath?: string;
  } = {},
): Promise<{ ledger: ColekaPriceLedger; outPath: string }> {
  const language = resolveTcgdexLanguage(opts.language?.trim() || "fr");
  // Un set que TCGdex ne publie pas encore n'y a pas de cote.
  const unpublished = new Set(
    discoveredPokemonSets()
      .filter((set) => !set.primaryId)
      .map((set) => set.setId.toLowerCase()),
  );
  const targets = tcgdexMcdoPriceTargets(opts.ledgerPath).filter(
    (target) => !unpublished.has(target.setId),
  );
  const setIdsByLang = {
    [language]: catalogueSetIds(language),
    en: catalogueSetIds("en"),
  };
  const rows: ColekaPriceRow[] = [];
  const rubriques: ColekaPriceLedger["rubriques"] = [];
  let offerCount = 0;

  for (const target of targets) {
    const setLanguage = resolveTcgdexLanguage(
      mcdoSetLanguage(target.setId, language, setIdsByLang),
    );
    let withQuotation = 0;
    let uniqueItems = 0;
    for (let n = 1; n <= target.cardCount; n++) {
      if (opts.signal?.aborted) break;
      const printKey = printKeyFromTcgdexIds(target.setId, String(n));
      if (!printKey) continue;
      uniqueItems += 1;
      offerCount += 1;
      const card = await fetchTcgdexCardByPrintKey(printKey, {
        language: setLanguage,
        signal: opts.signal,
      });
      const cents = card ? preferredCents(card) : null;
      if (cents != null) withQuotation += 1;
      rows.push({
        printKey,
        printed: `${String(n).padStart(3, "0")}/${String(target.cardCount).padStart(3, "0")}`,
        colekaId: card?.cardmarketProductId
          ? `cm:${card.cardmarketProductId}`
          : `tcgdex:${target.setId}-${n}`,
        rubriqueId: target.setId,
        refItem: `${n}/${target.cardCount}`,
        title: card?.name ?? null,
        quotationEuro: cents != null ? cents / 100 : null,
        quotationCents: cents,
        offerEuro: null,
        offerCents: null,
        shippingEuro: null,
        marketplace: "cardmarket",
        observedAt: new Date().toISOString(),
        affiliatePath: card?.cardmarketProductId
          ? `https://www.cardmarket.com/fr/Pokemon/Products?idProduct=${card.cardmarketProductId}`
          : null,
      });
    }
    rubriques.push({
      id: target.setId,
      label: target.label,
      offerCount: uniqueItems,
      uniqueItems,
      withQuotation,
      listedCount: target.cardCount,
    });
  }

  const cards = mergeColekaPriceRows(rows);
  const harvested: ColekaPriceLedger = {
    source: "api.tcgdex.net cardmarket (McDo)",
    sourceId: "tcgdex-cardmarket",
    packId: "pokemon",
    fetchedAt: new Date().toISOString(),
    rubriques,
    offerCount,
    uniqueItems: cards.length,
    withQuotation: cards.filter((c) => c.quotationCents != null).length,
    withPrintKey: cards.filter((c) => Boolean(c.printKey)).length,
    cards,
  };
  const outPath = opts.outPath ?? tcgdexMcdoPriceLedgerPath();
  // Une fiche qui ne répond pas, ou une récolte interrompue, n'efface pas la cote connue.
  const { ledger } = keepKnownColekaPrices(
    harvested,
    readColekaPriceLedger(outPath),
  );
  return { ledger, outPath: writeColekaPriceLedger(outPath, ledger) };
}
