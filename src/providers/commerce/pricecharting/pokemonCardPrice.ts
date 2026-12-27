/**
 * PriceCharting TCG — printKey → Ungraded (used_price) EUR offer.
 *
 * Match is search + collector number + title/set alignment. No set-code→slug
 * dictionary: ambiguous hits stay empty rather than guessing.
 *
 * Allowlist starts with Pokémon + Lorcana (same `#N` / `/game/{game}-…` shape).
 * Other PC TCG catalogues stay out until title/# formats are verified.
 */
import { pricedOffers } from "@/core/catalog/priceOffers";
import { parsePrintKey } from "@/core/identify/printKey";
import { lookupPrintCandidate } from "@/core/identify/printSearch";
import type { PriceOfferInput } from "@/core/enrich/evidence";
import { franchiseSequelNumbersConflict } from "@/core/enrich/titleMatching";
import type {
  BarcodePriceRefreshContext,
  StoredPriceOffer,
} from "@/types/providerModule";
import { providerProductUrlsForKey } from "@/core/commerce/pricing/priceTypes";
import { printKeyFromPriceContext } from "@/providers/shared/createPrintKeyPriceModule";
import type { PriceChartingSearchRow } from "./durableEvidence";
import {
  fetchPricesFromPriceChartingGameUrl,
  priceChartingCatalogAlignsWithTitles,
  priceChartingGameUrl,
  priceChartingTitleScore,
  resolvePriceChartingGamePath,
  searchPriceChartingRows,
} from "./fetch";
import { escapeRegExp } from "@/lib/text/regex";

const PRICE_SOURCE = "PriceCharting";

/** PriceCharting n'écrit les noms de cartes qu'en anglais. */
const SOURCE_LANGUAGE = "en";

/** printGame → tokens observed in PC `/game/` paths, platform, and titles. */
const PC_TCG_PATH_TOKENS: Readonly<Record<string, RegExp>> = {
  pokemon: /pokemon|pokémon/i,
  lorcana: /lorcana/i,
};

/*
  Card lines whose PriceCharting *fiche* (image, link) may describe a print.
  Wider than the priced lines: Naruto fiches are the English Bandai CCG — the
  same card and number, but an English edition, so its price is not quoted
  for a French copy. Path tokens name PriceCharting's own set slugs
  (`naruto-bandai-the-path-to-hokage`), never its figures (`funko-pop-…`).
*/
const PC_CARD_FICHE_PATH_TOKENS: Readonly<Record<string, RegExp>> = {
  ...PC_TCG_PATH_TOKENS,
  naruto: /\/game\/(?:pal-)?naruto-bandai-/i,
};

/** Cartes à collectionner Topps : classées `pokemon-2003-topps-…`, hors du jeu. */
const PC_NON_GAME_LINE = /\btopps\b/i;

export function priceChartingCardFicheGames(): readonly string[] {
  return Object.keys(PC_CARD_FICHE_PATH_TOKENS);
}

/** Printed number of a print, digits only (`n0406` → `406`, `ni0003` → `3`). */
export function printedCardNumber(number: string): string {
  return normalizePokemonCollectorNumber(number.replace(/^[a-z]+/i, ""));
}

/**
 * A PriceCharting fiche describes this print only when it sits under the
 * card line's path, carries the print's own number (slug tail or `#N`), and
 * names the same card. A name alone matches five « Naruto Uzumaki »; a number
 * alone matches another line's card #8.
 */
export function priceChartingCardFicheMatchesPrint(input: {
  url: string | null | undefined;
  title: string | null | undefined;
  printKey: string | null | undefined;
  acceptanceTitles: readonly string[];
}): boolean {
  const identity = parsePrintKey(input.printKey);
  const url = input.url?.trim();
  const title = input.title?.trim();
  if (!identity || !url || !title) return false;
  const path = PC_CARD_FICHE_PATH_TOKENS[identity.game];
  if (!path || !path.test(url) || PC_NON_GAME_LINE.test(url)) return false;
  const number = printedCardNumber(identity.number);
  if (
    !number ||
    !priceChartingRowHasCollectorNumber({ gamePath: url, title }, number)
  ) {
    return false;
  }
  return priceChartingCatalogAlignsWithTitles(
    cardNameFromPriceChartingTitle(title),
    input.acceptanceTitles,
  );
}

/** Titre du catalogue dans la langue de la source, `null` s'il manque. */
async function attestedCardTitle(
  printKey: string,
  signal?: AbortSignal,
): Promise<string | null> {
  const print = await lookupPrintCandidate(printKey, "tcg", {
    language: SOURCE_LANGUAGE,
    signal,
  });
  return print?.language?.toLowerCase() === SOURCE_LANGUAGE
    ? print.title.trim() || null
    : null;
}

/**
 * Titres sur lesquels juger une page : celui du catalogue dans la langue de la
 * source, sinon ceux du contexte. Un titre traduit ressemble parfois plus à une
 * autre carte (« Lionceau protecteur » → « Pride Protector »).
 */
export async function priceChartingCardTitles(
  printKey: string | null | undefined,
  contextTitles: readonly string[],
  signal?: AbortSignal,
): Promise<string[]> {
  const title = printKey ? await attestedCardTitle(printKey, signal) : null;
  return title ? [title] : [...contextTitles];
}

/** La page nomme cette carte et porte son numéro. */
function pageIsCard(
  page: { url: string; productName: string },
  collectorNumber: string,
  titles: readonly string[],
): boolean {
  return (
    priceChartingRowHasCollectorNumber(
      { gamePath: page.url, title: page.productName },
      collectorNumber,
    ) &&
    priceChartingCatalogAlignsWithTitles(
      cardNameFromPriceChartingTitle(page.productName) || page.productName,
      titles,
      { allowFranchiseStem: true },
    )
  );
}

/**
 * Offre gardée dont la page est celle d'une autre carte. Sans nom de page ou
 * sans titre attesté dans la langue de la source, rien ne le prouve.
 */
export async function priceChartingOfferIsAnotherPrint(
  offer: StoredPriceOffer,
  { printKey }: { printKey: string },
): Promise<boolean> {
  const identity = parsePrintKey(printKey);
  const url = offer.sourceUrl?.trim();
  const productName = offer.productName?.trim();
  if (!identity || !(identity.game in PC_TCG_PATH_TOKENS)) return false;
  if (!url?.includes("/game/") || !productName) return false;
  const title = await attestedCardTitle(printKey);
  return Boolean(
    title && !pageIsCard({ url, productName }, identity.number, [title]),
  );
}

export function normalizePokemonCollectorNumber(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return "";
  const stripped = trimmed.replace(/^0+(?=\d)/, "");
  return stripped || "0";
}

/** Card-facing name from a PC title ("Charizard #4 Pokemon Base Set"). */
export function cardNameFromPriceChartingTitle(title: string): string {
  return title
    .replace(/\s*\[[^\]]*\]\s*/g, " ")
    .replace(/\s*#\s*[0-9a-z].*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function priceChartingRowLooksPrintGame(
  row: { gamePath: string; platform: string; title: string },
  printGame: string,
): boolean {
  const re = PC_TCG_PATH_TOKENS[printGame];
  if (!re) return false;
  const text = `${row.gamePath} ${row.platform} ${row.title}`;
  return re.test(text) && !PC_NON_GAME_LINE.test(text);
}

export function priceChartingUrlLooksPrintGame(
  url: string,
  printGame: string,
): boolean {
  const re = PC_TCG_PATH_TOKENS[printGame];
  return Boolean(re && re.test(url) && !PC_NON_GAME_LINE.test(url));
}

/** @deprecated Prefer {@link priceChartingRowLooksPrintGame} with `"pokemon"`. */
export function priceChartingRowLooksPokemon(row: {
  gamePath: string;
  platform: string;
  title: string;
}): boolean {
  return priceChartingRowLooksPrintGame(row, "pokemon");
}

export function priceChartingRowHasCollectorNumber(
  row: { gamePath: string; title: string },
  collectorNumber: string,
): boolean {
  const want = normalizePokemonCollectorNumber(collectorNumber);
  if (!want) return false;

  const title = row.title.toLowerCase();
  const titleHit = new RegExp(
    `(?:^|[^0-9a-z])#\\s*0*${escapeRegExp(want)}(?![0-9a-z])`,
    "i",
  ).test(title);
  if (titleHit) return true;

  const path = row.gamePath.toLowerCase().split(/[?#]/)[0] ?? "";
  const slugTail = path.match(/\/([^/]+)\/?$/)?.[1] ?? "";
  return new RegExp(`(?:^|-)0*${escapeRegExp(want)}$`, "i").test(slugTail);
}

function titleHasBracketVariant(title: string): boolean {
  return /\[[^\]]+\]/.test(title);
}

/**
 * Pick a unique TCG card search row for a printKey identity.
 * Returns null when zero or several rows still look plausible.
 */
export function pickPriceChartingPokemonCardRow(
  rows: readonly PriceChartingSearchRow[],
  input: {
    collectorNumber: string;
    acceptanceTitles: readonly string[];
    shelfName?: string | null;
    printGame?: string;
  },
): PriceChartingSearchRow | null {
  const printGame = input.printGame ?? "pokemon";
  const acceptance = input.acceptanceTitles
    .map((title) => title.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  if (acceptance.length === 0) return null;

  let candidates = rows.filter(
    (row) =>
      priceChartingRowLooksPrintGame(row, printGame) &&
      priceChartingRowHasCollectorNumber(row, input.collectorNumber),
  );
  if (candidates.length === 0) return null;

  candidates = candidates.filter((row) => {
    const cardName = cardNameFromPriceChartingTitle(row.title);
    if (!cardName) return false;
    return priceChartingCatalogAlignsWithTitles(cardName, acceptance, {
      allowFranchiseStem: true,
    });
  });
  if (candidates.length === 0) return null;

  const shelf = input.shelfName?.replace(/\s+/g, " ").trim() || "";
  if (shelf) {
    candidates = candidates.filter(
      (row) =>
        !franchiseSequelNumbersConflict([shelf], row.platform) &&
        !franchiseSequelNumbersConflict([shelf], row.title),
    );
    const scored = candidates.map((row) => ({
      row,
      score: Math.max(
        priceChartingTitleScore(shelf, row.platform),
        priceChartingTitleScore(shelf, row.title),
      ),
    }));
    if (scored.length === 0) return null;
    const best = scored.reduce((left, right) =>
      right.score > left.score ? right : left,
    ).score;
    if (best >= 0.55) {
      candidates = scored
        .filter((entry) => entry.score >= best - 0.02 && entry.score >= 0.55)
        .map((entry) => entry.row);
    }
  }

  if (candidates.length > 1) {
    const plain = candidates.filter(
      (row) => !titleHasBracketVariant(row.title),
    );
    if (plain.length === 1) return plain[0];
    if (plain.length > 1) candidates = plain;
  }

  if (candidates.length !== 1) return null;
  return candidates[0] ?? null;
}

export function pokemonCardSearchQueries(input: {
  primaryName: string;
  collectorNumber: string;
  fallbackNames?: readonly string[];
}): string[] {
  const number = normalizePokemonCollectorNumber(input.collectorNumber);
  const names = [input.primaryName, ...(input.fallbackNames ?? [])]
    .map((name) => name.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const seen = new Set<string>();
  const queries: string[] = [];
  for (const name of names) {
    for (const q of [`${name} ${number}`, `${name} #${number}`]) {
      const key = q.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      queries.push(q);
    }
  }
  return queries;
}

function pokemonUngradedOffers(prices: {
  priceUsed?: number;
  sourceUrl?: string;
  productName?: string;
}): PriceOfferInput[] {
  if (prices.priceUsed == null) return [];
  return pricedOffers(PRICE_SOURCE, [
    {
      condition: "used",
      priceCents: prices.priceUsed,
      rawValue: prices,
      extra: {
        currency: "EUR",
        metadataScoped: true,
        ...(prices.sourceUrl ? { sourceUrl: prices.sourceUrl } : {}),
        ...(prices.productName ? { productName: prices.productName } : {}),
      },
    },
  ]);
}

function acceptanceTitlesFromCtx(ctx: BarcodePriceRefreshContext): string[] {
  return Array.from(
    new Set(
      [
        ctx.primaryName,
        ctx.primaryTitle,
        ...ctx.fallbackNames,
        ...ctx.titles,
        ...ctx.acceptanceTitles,
      ]
        .map((title) => title?.replace(/\s+/g, " ").trim())
        .filter((title): title is string => Boolean(title)),
    ),
  );
}

async function offersFromTcgGameUrl(
  url: string,
  printGame: string,
  collectorNumber: string,
  acceptanceTitles: readonly string[],
  options?: { evidenceOnly?: boolean },
): Promise<PriceOfferInput[]> {
  if (
    !url.includes("/game/") ||
    !priceChartingUrlLooksPrintGame(url, printGame)
  ) {
    return [];
  }
  const fromUrl = await fetchPricesFromPriceChartingGameUrl(url, {
    ...(options?.evidenceOnly ? { evidenceOnly: true } : {}),
  });
  if (!fromUrl?.priceUsed) return [];
  const productName = fromUrl.productName?.trim() || "";
  // Page sans nom : il reste son numéro, lu dans l'adresse.
  const matches = productName
    ? pageIsCard({ url, productName }, collectorNumber, acceptanceTitles)
    : priceChartingRowHasCollectorNumber(
        { gamePath: url, title: "" },
        collectorNumber,
      );
  if (!matches) return [];
  return pokemonUngradedOffers(fromUrl);
}

/**
 * Refresh PriceCharting reference price for an allowlisted TCG `printKey`.
 * Unsupported print games return [].
 */
export async function refreshPriceChartingPokemonOffers(
  ctx: BarcodePriceRefreshContext,
): Promise<PriceOfferInput[]> {
  if (ctx.shelfType !== "tcg") return [];
  const printKey = printKeyFromPriceContext(ctx);
  if (!printKey) return [];
  const identity = parsePrintKey(printKey);
  if (!identity || !(identity.game in PC_TCG_PATH_TOKENS)) return [];
  const printGame = identity.game;

  const acceptanceTitles = await priceChartingCardTitles(
    printKey,
    acceptanceTitlesFromCtx(ctx),
    ctx.signal,
  );
  if (acceptanceTitles.length === 0) return [];

  const storedUrls = providerProductUrlsForKey(
    "pricecharting",
    ctx.providerProductUrls,
  ).filter(
    (url) =>
      url.includes("/game/") &&
      !url.includes("search-products") &&
      priceChartingUrlLooksPrintGame(url, printGame),
  );
  for (const url of storedUrls) {
    const offers = await offersFromTcgGameUrl(
      url,
      printGame,
      identity.number,
      acceptanceTitles,
      { evidenceOnly: ctx.evidenceOnly },
    );
    if (offers.length > 0) return offers;
  }

  if (ctx.evidenceOnly) return [];

  const queries = pokemonCardSearchQueries({
    primaryName: acceptanceTitles[0]!,
    collectorNumber: identity.number,
    // Titre attesté dans la langue de la source : seul, il suffit.
    fallbackNames: acceptanceTitles.length > 1 ? ctx.fallbackNames : [],
  });

  for (const query of queries) {
    const rows = await searchPriceChartingRows(query);
    const picked = pickPriceChartingPokemonCardRow(rows, {
      collectorNumber: identity.number,
      acceptanceTitles,
      shelfName: ctx.shelfName,
      printGame,
    });
    if (!picked) continue;

    const resolvedPath = await resolvePriceChartingGamePath(picked.gamePath);
    const gameUrl = priceChartingGameUrl(resolvedPath);
    if (
      !gameUrl.includes("/game/") ||
      !priceChartingUrlLooksPrintGame(gameUrl, printGame)
    ) {
      continue;
    }

    const offers = await offersFromTcgGameUrl(
      gameUrl,
      printGame,
      identity.number,
      acceptanceTitles,
    );
    if (offers.length > 0) return offers;
  }

  return [];
}
