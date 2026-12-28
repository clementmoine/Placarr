/**
 * Listes de Naruto Card Game refaites par la Sync : le coffret premium du
 * Bandai Card Games Fest et le prix des produits scellés suivis.
 */
import { load } from "cheerio";

import { httpGet } from "@/lib/http/httpClient";
import { SAFARI_USER_AGENT } from "@/lib/http/userAgents";
import { parseEuroPriceCents } from "@/lib/money/parsePrice";
import { metaContent } from "@/providers/shared/jsonLdHtml";
import {
  defineSyncedLists,
  mergeListRows,
  syncedList,
} from "@/providers/shared/syncedLists";

import { NARUTO_CARDGAME_PACK_ID } from "../pack";
import {
  NARUTO_CARDGAME_SEALED_FILE,
  narutoCardgameSealedSeedProducts,
  type NarutoCardgameSealedLedger,
} from "../sealed";
import {
  BANDAI_FEST_FILE,
  BANDAI_FEST_URL,
  type FestCard,
  type FestLedger,
} from "./bandaiFestPremium";

type ReadPage = (url: string) => Promise<string>;

const readPage: ReadPage = async (url) =>
  (
    await httpGet<string>(url, {
      headers: { "User-Agent": SAFARI_USER_AGENT },
      responseType: "text",
      timeout: 40_000,
      validateStatus: (status) => status === 200,
    })
  ).data;

const today = (): string => new Date().toISOString().slice(0, 10);

/** Rang de l'image → numéro imprimé, quand la carte ne suit pas la série C. */
const PRINTED_NUMBERS: Readonly<Record<string, string>> = { "06": "s001" };

/** Les faces et le visuel de la boîte ; la page n'écrit pas le nom des cartes. */
export function parseBandaiFest(html: string): {
  cards: FestCard[];
  packshotUrl: string | null;
} {
  const $ = load(html);
  const cards: FestCard[] = [];
  let packshotUrl: string | null = null;
  $("img[src]").each((_, node) => {
    const url = new URL($(node).attr("src")!, BANDAI_FEST_URL).href;
    const digits = /naruto_card_CC_JP_(\d+)\./i.exec(url)?.[1];
    if (digits) {
      const number = PRINTED_NUMBERS[digits] ?? `c${digits.padStart(3, "0")}`;
      cards.push({
        number,
        grouping: "premiumvol00",
        nameJa: `${number.startsWith("s") ? "S" : "チャクラカード C"}-${number.slice(1)}`,
        faceUrl: url,
      });
    } else if (/^NARUTO CARD GAME .*vol\.00/.test($(node).attr("alt") ?? "")) {
      packshotUrl ??= url;
    }
  });
  return { cards, packshotUrl };
}

export async function refreshBandaiFest(
  previous: FestLedger | null,
  read: ReadPage = readPage,
): Promise<FestLedger | null> {
  const page = parseBandaiFest(await read(BANDAI_FEST_URL));
  if (page.cards.length === 0) return null;
  // Le nom lu sur la carte vaut mieux que le libellé tiré du numéro.
  const names = new Map(previous?.cards.map((c) => [c.number, c.nameJa]));
  return {
    ...previous,
    sourceId: "bandai-fest",
    url: BANDAI_FEST_URL,
    observed: today(),
    setCode: "premium00",
    packshotUrl: page.packshotUrl ?? previous?.packshotUrl,
    cards: mergeListRows(
      previous?.cards,
      page.cards.map((card) => ({
        ...card,
        nameJa: names.get(card.number) ?? card.nameJa,
      })),
      (card) => card.number,
    ),
  };
}

type ShopifyVariants = {
  product?: { variants?: { id?: number; price?: string }[] };
};

/** Prix du jour : variante Shopify nommée par l'adresse, sinon balise de prix. */
async function readPriceCents(
  path: string,
  read: ReadPage,
): Promise<number | undefined> {
  const url = new URL(path);
  const variant = url.searchParams.get("variant");
  if (variant) {
    const page = JSON.parse(
      await read(`${url.origin}${url.pathname}.json`),
    ) as ShopifyVariants;
    return parseEuroPriceCents(
      page.product?.variants?.find((row) => String(row.id) === variant)?.price,
    );
  }
  const html = await read(path);
  return metaContent(html, "product:price:currency") === "EUR"
    ? parseEuroPriceCents(metaContent(html, "product:price:amount"))
    : undefined;
}

export async function refreshCardgameSealed(
  previous: NarutoCardgameSealedLedger | null,
  read: ReadPage = readPage,
): Promise<NarutoCardgameSealedLedger | null> {
  const known = new Map(previous?.products.map((row) => [row.slug, row]));
  const products = [];
  let prices = 0;
  for (const sku of narutoCardgameSealedSeedProducts()) {
    let priceCents: number | undefined;
    if (sku.path && sku.path !== BANDAI_FEST_URL) {
      priceCents = await readPriceCents(sku.path, read).catch(() => undefined);
    }
    if (priceCents != null) prices += 1;
    products.push({
      ...sku,
      priceCents:
        priceCents ?? known.get(sku.slug)?.priceCents ?? sku.priceCents ?? null,
    });
  }
  if (prices === 0) return null;
  return {
    ...previous,
    sourceId: "pixelheart+bandai-fest+deckdynastie",
    lang: "fr",
    setCode: "launch",
    observed: today(),
    products: mergeListRows(previous?.products, products, (row) => row.slug),
  };
}

/** Lue par l'étape `fest`. */
export const narutoCardgameFestLists = defineSyncedLists(
  NARUTO_CARDGAME_PACK_ID,
  [
    syncedList<FestLedger>({
      file: BANDAI_FEST_FILE,
      label: "Bandai Card Games Fest",
      url: BANDAI_FEST_URL,
      refresh: (previous) => refreshBandaiFest(previous),
    }),
  ],
);

/** Lue par l'étape `products`. */
export const narutoCardgameProductLists = defineSyncedLists(
  NARUTO_CARDGAME_PACK_ID,
  [
    syncedList<NarutoCardgameSealedLedger>({
      file: NARUTO_CARDGAME_SEALED_FILE,
      label: "Prix des scellés Naruto Card Game",
      url: "https://www.pixelheart.eu/",
      refresh: (previous) => refreshCardgameSealed(previous),
    }),
  ],
);
