/**
 * Prix d'un objet tiré du relevé Coleka de son catalogue.
 *
 * Un module qui déclare `colekaPrices` (ADR-056) répond aussi aux prix de ses
 * tirages : l'objet reçoit la cote Coleka de sa carte, comme le navigateur du
 * catalogue l'affiche. La cote est une **estimation** (`condition:
 * "estimated"`) : mesurée le 20 décembre, elle s'écarte souvent de l'offre la
 * moins chère qu'elle cite et des autres estimations ; une source plus solide
 * l'emporte quand elle existe. Lien : la redirection Coleka vers l'annonce
 * relevée (seule adresse que le relevé atteste) ; sans lien, pas de prix.
 * Lecture disque seule, aucune requête.
 */
import { statSync } from "node:fs";

import { pricedOffers } from "@/core/catalog/priceOffers";
import type { PriceOfferInput } from "@/core/enrich/evidence";
import { createTtlCache } from "@/lib/cache";
import { printKeyFromPriceContext } from "@/providers/shared/createPrintKeyPriceModule";
import type {
  BarcodePriceRefreshContext,
  ProviderModule,
} from "@/types/providerModule";

import { COLEKA_ORIGIN } from "./deals";
import { readColekaPriceLedger, type ColekaPriceRow } from "./dealsHarvest";

export const COLEKA_ESTIMATE_PRICE_SOURCE = "Coleka";

/** Relevé indexé par printKey, relu quand le fichier change. */
const rowsByLedger = createTtlCache<{
  mtimeMs: number;
  fetchedAt: string | null;
  byPrintKey: Map<string, ColekaPriceRow>;
}>({ ttlMs: 60_000, max: 32 });

function ledgerRows(file: string) {
  let mtimeMs: number;
  try {
    mtimeMs = statSync(file).mtimeMs;
  } catch {
    return null;
  }
  const cached = rowsByLedger.get(file);
  if (cached && cached.mtimeMs === mtimeMs) return cached;
  const ledger = readColekaPriceLedger(file);
  if (!ledger) return null;
  const byPrintKey = new Map<string, ColekaPriceRow>();
  for (const row of ledger.cards) {
    const key = row.printKey?.trim();
    if (key && !byPrintKey.has(key)) byPrintKey.set(key, row);
  }
  const entry = { mtimeMs, fetchedAt: ledger.fetchedAt ?? null, byPrintKey };
  rowsByLedger.set(file, entry);
  return entry;
}

/** `2026-12-17 00:52:36` (heure du relevé Coleka) → Date, sinon `undefined`. */
function observedAtOf(value: string | null): Date | undefined {
  const text = value?.trim();
  if (!text) return undefined;
  const date = new Date(`${text.replace(" ", "T")}Z`);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/** Cote Coleka d'un tirage, lue dans le relevé déclaré par le module. */
export function colekaEstimatePriceOffers(
  ledgerPath: string,
  ctx: BarcodePriceRefreshContext,
): PriceOfferInput[] {
  if (ctx.shelfType !== "tcg") return [];
  const printKey = printKeyFromPriceContext(ctx);
  if (!printKey) return [];
  const ledger = ledgerRows(ledgerPath);
  const row = ledger?.byPrintKey.get(printKey);
  const link = row?.affiliatePath?.trim();
  if (!row || !link || !row.quotationCents) return [];
  const productName =
    ctx.primaryTitle?.trim() ||
    ctx.primaryName?.trim() ||
    row.title?.trim() ||
    "Cote Coleka";
  const observedAt = observedAtOf(row.observedAt);
  return pricedOffers(COLEKA_ESTIMATE_PRICE_SOURCE, [
    {
      condition: "estimated",
      priceCents: row.quotationCents,
      rawValue: {
        colekaId: row.colekaId,
        rubriqueId: row.rubriqueId,
        quotationCents: row.quotationCents,
        observedAt: row.observedAt,
        ledgerFetchedAt: ledger?.fetchedAt ?? null,
      },
      extra: {
        currency: "EUR",
        productName,
        sourceUrl: `${COLEKA_ORIGIN}${link.startsWith("/") ? "" : "/"}${link}`,
        metadataScoped: true,
        ...(observedAt ? { observedAt } : {}),
      },
    },
  ]);
}

/**
 * Module qui déclare des cotes Coleka → il répond aussi au prix de ses
 * tirages. Ses propres prix passent d'abord ; un module sans crochet de prix
 * n'en lit que le disque (relecture « preuves seules » permise).
 */
export function withDeclaredColekaPriceOffers(
  mdl: ProviderModule,
): ProviderModule {
  // Un module pris dans un cycle d'imports peut ne pas être défini encore.
  const declared = mdl?.colekaPrices;
  if (!declared) return mdl;
  const own = mdl.refreshBarcodePriceOffers;
  const capabilities = mdl.info.capabilities.includes("price")
    ? mdl.info.capabilities
    : [...mdl.info.capabilities, "price" as const];
  return {
    ...mdl,
    info: {
      ...mdl.info,
      capabilities,
      ...(own ? {} : { evidenceOnlyPriceRefresh: true }),
    },
    refreshBarcodePriceOffers: async (ctx) => {
      const mine = own ? await own(ctx) : [];
      return [
        ...mine,
        ...colekaEstimatePriceOffers(declared.ledgerPath(), ctx),
      ];
    },
  };
}
