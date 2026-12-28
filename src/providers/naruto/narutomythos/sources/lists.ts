/**
 * Listes LorenZone de Mythos, refaites par la Sync : les deux checklists en
 * article (`lorenzone-ks1`, `lorenzone-ss2`) et les produits scellés suivis.
 */
import { load } from "cheerio";

import { sleep } from "@/lib/async";
import { httpGet } from "@/lib/http/httpClient";
import { SAFARI_USER_AGENT } from "@/lib/http/userAgents";
import { parseEuroPriceCents } from "@/lib/money/parsePrice";
import {
  defineSyncedLists,
  mergeListRows,
  syncedList,
} from "@/providers/shared/syncedLists";

import { NARUTO_MYTHOS_PACK_ID } from "../pack";
import type { MythosChecklist, MythosChecklistCard } from "../pipeline/ledgers";
import type { LorenzoneProductsLedger } from "../sealed";
import { LORENZONE_ORIGIN, LORENZONE_PRODUCTS } from "./lorenzoneProducts";

export const LORENZONE_KS1_FILE = "lorenzone-ks1-checklist.json";
export const LORENZONE_SS2_FILE = "lorenzone-ss2-checklist.json";
export const LORENZONE_PRODUCTS_FILE = "lorenzone-products.json";

const KS1_URL = `${LORENZONE_ORIGIN}/blogs/news/liste-complete-des-cartes-naruto-mythos-tcg-konoha-shido-chapitre-1`;
const SS2_URL = `${LORENZONE_ORIGIN}/blogs/news/liste-complete-visuels-cartes-naruto-mythos-shinobi-shiren`;
const PRODUCT_DELAY_MS = 500;

/** Titre de section de l'article Chapitre 1 → rareté. */
const KS1_SECTIONS: readonly [RegExp, string][] = [
  [/^Communes/, "C"],
  [/^Peu communes/, "UC"],
  [/^Rares/, "R"],
  [/^Rare Art/, "R-A"],
  [/^Mythos V/, "Mythos V"],
  [/^Secrètes/, "Secret"],
  [/^Secret Gold V/, "Secret Gold V"],
  [/^Mythos$/, "Mythos"],
  [/^Missions/, "Mission"],
  [/^Legendary/, "Legendary"],
];

const SS2_RARITY: Readonly<Record<string, string>> = {
  Commune: "Common",
  "Peu commune": "Uncommon",
  Rare: "Rare",
  Secrète: "Secret",
  Mission: "Mission",
  Légendaire: "Legendary",
};

const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();
const faceOf = (src: string | undefined): string | null =>
  src?.split("?")[0]?.trim() || null;

/** `107/130 A` → `0107` + `a` ; `M7` → `m7` ; `XXXX/1000` → `lg01`. */
function ks1Number(
  printed: string,
  rarity: string,
): { number: string; grouping: string | null } | null {
  if (/^XXXX\/1000$/.test(printed)) return { number: "lg01", grouping: null };
  if (/^M\d+$/.test(printed)) {
    return { number: printed.toLowerCase(), grouping: null };
  }
  const match = /^(\d+)\/130(?: ([A-Z]+))?$/.exec(printed);
  if (!match) return null;
  return {
    number: match[1]!.padStart(4, "0"),
    grouping:
      rarity === "Secret Gold V" ? "sg" : (match[2]?.toLowerCase() ?? null),
  };
}

export function parseLorenzoneKs1(html: string): MythosChecklistCard[] {
  const $ = load(html);
  const cards: MythosChecklistCard[] = [];
  let rarity: string | null = null;
  $("h2, h3, a.nm-card").each((_, node) => {
    const el = $(node);
    if (!el.is("a")) {
      const heading = oneLine(el.text());
      rarity = KS1_SECTIONS.find(([re]) => re.test(heading))?.[1] ?? null;
      return;
    }
    const match = /^(\S+(?: [A-Z]{1,2})?) - (.+)$/.exec(
      oneLine(el.attr("title") ?? ""),
    );
    // Une tuile « Coming Soon » n'a pas encore de nom : ce n'est pas un titre.
    if (!rarity || !match || /coming soon|bientôt disponible/i.test(match[2]!))
      return;
    const id = ks1Number(match[1]!, rarity);
    if (!id) return;
    cards.push({
      printed: `${match[1]!.replace(/^0+(?=\d)/, "").replace(/ [A-Z]+$/, "")}${id.grouping ? ` ${id.grouping.toUpperCase()}` : ""}`,
      ...id,
      name: match[2]!,
      rarity,
      faceUrl: faceOf(el.find("img").attr("src")),
    });
  });
  return cards;
}

export function parseLorenzoneSs2(html: string): MythosChecklistCard[] {
  const $ = load(html);
  const cards: MythosChecklistCard[] = [];
  $("a.lz-c").each((_, node) => {
    const el = $(node);
    const [printed = "", label = ""] = oneLine(el.find(".lz-n").text())
      .replace(/^N°/, "")
      .split(" · ");
    const parts = label.split(" + ");
    const rarity = parts.map((part) => SS2_RARITY[part]).find(Boolean);
    const match = /^(MSS)?(\d+)\/(\d+)$/.exec(printed);
    const name = oneLine(el.find(".lz-t").text());
    if (!match || !rarity || !name) return;
    const [, mission, digits, total] = match;
    // La boutique met les répliques entre guillemets ; le catalogue, non.
    const subtitle = oneLine(el.find(".lz-p").text()).replace(
      /^["“”«]\s*|\s*["“”»]$/g,
      "",
    );
    cards.push({
      printed,
      number: mission
        ? `mss${digits}`
        : total === "000"
          ? `lg${digits!.slice(-2)}`
          : digits!.padStart(4, "0"),
      grouping: parts.includes("Chibi")
        ? "chibi"
        : parts.includes("POP")
          ? "pop"
          : null,
      name: subtitle ? `${name} – ${subtitle.trim()}` : name,
      rarity,
      faceUrl: faceOf(el.find("img").attr("src")),
    });
  });
  return cards;
}

type ReadPage = (url: string) => Promise<string>;
type ReadProduct = (url: string) => Promise<unknown>;

const headers = { "User-Agent": SAFARI_USER_AGENT };
const readPage: ReadPage = async (url) =>
  (
    await httpGet<string>(url, {
      headers,
      responseType: "text",
      timeout: 60_000,
      validateStatus: (status) => status === 200,
    })
  ).data;
const readProduct: ReadProduct = async (url) =>
  (
    await httpGet<unknown>(url, {
      headers: { ...headers, Accept: "application/json" },
      timeout: 40_000,
      validateStatus: (status) => status === 200,
    })
  ).data;

const today = (): string => new Date().toISOString().slice(0, 10);

export async function refreshLorenzoneChecklist(
  previous: MythosChecklist | null,
  list: Pick<MythosChecklist, "source" | "url" | "set"> & {
    parse: (html: string) => MythosChecklistCard[];
  },
  read: ReadPage = readPage,
): Promise<MythosChecklist | null> {
  const { parse, ...base } = list;
  const cards = parse(await read(list.url));
  if (cards.length === 0) return null;
  return {
    ...previous,
    ...base,
    observed: today(),
    cards: mergeListRows(
      previous?.cards,
      cards,
      (card) => `${card.number}|${card.grouping ?? ""}`,
    ),
  };
}

type ShopifyProduct = {
  product?: {
    variants?: { price?: string }[];
    images?: { src?: string }[];
  };
};

/** Prix et packshot du jour de chaque produit suivi ; le reste est déclaré. */
export async function refreshLorenzoneProducts(
  previous: LorenzoneProductsLedger | null,
  read: ReadProduct = readProduct,
  delayMs = PRODUCT_DELAY_MS,
): Promise<LorenzoneProductsLedger | null> {
  const known = new Map(previous?.products.map((row) => [row.slug, row]));
  const products: LorenzoneProductsLedger["products"] = [];
  let failed = 0;
  for (const declared of LORENZONE_PRODUCTS) {
    const before = known.get(declared.slug);
    try {
      const { product } = (await read(
        `${declared.path}.json`,
      )) as ShopifyProduct;
      const imageUrl = product?.images?.[0]?.src;
      const price = parseEuroPriceCents(product?.variants?.[0]?.price);
      if (!imageUrl) throw new Error("fiche sans image");
      products.push({
        ...declared,
        imageUrl,
        priceCents: price ?? before?.priceCents,
      });
    } catch (err) {
      failed += 1;
      // La boutique ne répond plus : inutile d'insister sur chaque fiche.
      if (failed >= 3 && products.length === 0) throw err;
      if (before) products.push(before);
    }
    await sleep(delayMs);
  }
  if (products.length === 0) return null;
  return {
    ...previous,
    source: "LorenZone — produits scellés Naruto Mythos",
    url: LORENZONE_ORIGIN,
    observed: today(),
    products: mergeListRows(previous?.products, products, (row) => row.slug),
  };
}

const KS1 = {
  source: "LorenZone — liste complète Konoha Shidō Chapitre 1",
  url: KS1_URL,
  set: { code: "ks1", label: "Konoha Shidō — Chapitre 1", denominator: 130 },
  parse: parseLorenzoneKs1,
};
const SS2 = {
  source: "LorenZone — liste complète Shinobi Shiren (SAMPLE EN)",
  url: SS2_URL,
  set: { code: "ss2", label: "Shinobi Shiren — Chapitre 2", denominator: 140 },
  parse: parseLorenzoneSs2,
};

export const narutoMythosLists = defineSyncedLists(NARUTO_MYTHOS_PACK_ID, [
  syncedList<MythosChecklist>({
    file: LORENZONE_KS1_FILE,
    label: "LorenZone Konoha Shidō",
    url: KS1_URL,
    refresh: (previous) => refreshLorenzoneChecklist(previous, KS1),
  }),
  syncedList<MythosChecklist>({
    file: LORENZONE_SS2_FILE,
    label: "LorenZone Shinobi Shiren",
    url: SS2_URL,
    refresh: (previous) => refreshLorenzoneChecklist(previous, SS2),
  }),
]);

/** Lue par l'étape `products`. */
export const narutoMythosProductLists = defineSyncedLists(
  NARUTO_MYTHOS_PACK_ID,
  [
    syncedList<LorenzoneProductsLedger>({
      file: LORENZONE_PRODUCTS_FILE,
      label: "LorenZone produits Mythos",
      url: LORENZONE_ORIGIN,
      refresh: (previous) => refreshLorenzoneProducts(previous),
    }),
  ],
);
