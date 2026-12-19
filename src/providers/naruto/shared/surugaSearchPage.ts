/**
 * Lecteur partagé des pages Suruga-ya (recherche, rachat, fiche produit),
 * commun aux packs Naruto Carddass, 疾風伝 et Data Carddass. Chaque pack
 * garde sa lecture du numéro imprimé dans le titre.
 */
import { load } from "cheerio";

import { decodeHtmlEntities } from "@/lib/text/html";

export type SurugaItem = { id: string; title: string };

const DETAIL_ID = /\/product\/detail\/([A-Za-z0-9]+)/;

/**
 * Titre d'une fiche produit. Une page rendue par le solveur garde « <中古> »
 * en clair dans le <title> : seule une lecture HTML le lit en entier.
 */
export function surugaPageTitle(html: string): string | null {
  return load(html)("title").first().text().trim() || null;
}

/** Tuiles de recherche : `h3.product-name` dans le lien de sa fiche. */
export function surugaProductTiles(html: string): SurugaItem[] {
  const $ = load(html);
  const out: SurugaItem[] = [];
  $("h3.product-name").each((_, h3) => {
    const href = $(h3).closest("a[href]").attr("href") ?? "";
    const id = DETAIL_ID.exec(href)?.[1];
    const title = $(h3).text().trim();
    if (id && title) out.push({ id, title });
  });
  return out;
}

/** Lignes de rachat (`/kaitori/search_buy`) : `shinaban` et titre. */
export function surugaKaitoriRows(html: string): SurugaItem[] {
  const $ = load(html);
  const out: SurugaItem[] = [];
  $("tr").each((_, tr) => {
    const id = $(tr).find('input[name="shinaban"]').first().attr("value");
    const title = $(tr).find("h3.product-name").first().text().trim();
    if (id && title) out.push({ id: id.trim(), title });
  });
  return out;
}

/**
 * Entrées `items.push({ item_id, item_name })` du script d'analytique (texte
 * JavaScript, pas du HTML : lu par expression régulière).
 */
const SCRIPT_ITEM =
  /item_id:\s*(?:common\.htmlDecode\(\s*)?['"]([A-Za-z0-9]+)['"]\s*\)?\s*,\s*item_name:\s*(?:common\.htmlDecode\(\s*)?['"]([^'"]+)['"]/gi;

export function surugaScriptItems(html: string): SurugaItem[] {
  return [...html.matchAll(SCRIPT_ITEM)].map((m) => ({
    id: m[1]!,
    title: decodeHtmlEntities(m[2]!),
  }));
}

/** Anciennes tuiles (≈2019) : JSON dans `data-info`. */
export function surugaDataInfoItems(html: string): SurugaItem[] {
  const $ = load(html);
  const out: SurugaItem[] = [];
  $("[data-info]").each((_, el) => {
    try {
      const payload = JSON.parse($(el).attr("data-info") ?? "") as {
        id?: string;
        name?: string;
      };
      if (payload.id && payload.name) {
        out.push({ id: payload.id, title: payload.name });
      }
    } catch {
      /* pas du JSON */
    }
  });
  return out;
}

/**
 * Montant en yens d'un texte Suruga ; le prix taxe comprise prime
 * (`40円(税込44円)` → 44).
 */
export function surugaYenAmount(raw: string): number | null {
  const text = decodeHtmlEntities(raw).replace(/\s+/g, " ");
  const taxIn = /税込\s*([0-9,]+)\s*円/.exec(text);
  const amount = taxIn ?? /([0-9,]+)\s*円/.exec(text);
  if (!amount) return null;
  const n = Number(amount[1]!.replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Prix d'occasion (中古) d'une fiche produit — vente, pas rachat. */
export function surugaUsedPriceYen(html: string): number | null {
  const $ = load(html);
  const usedLabel = $("[data-label]")
    .filter((_, el) => ($(el).attr("data-label") ?? "").includes("中古"))
    .first();
  const used = usedLabel.find(".price-buy").first().text();
  if (used) {
    const yen = surugaYenAmount(used);
    if (yen != null) return yen;
  }
  // Mise en page sans libellé : « 中古 … 円 » dans le texte brut.
  const loose = /中古[\s\S]{0,200}?([0-9,]+)\s*円(?:\s*\(?\s*税込)?/i.exec(
    html,
  );
  if (loose) {
    const yen = surugaYenAmount(loose[0]);
    if (yen != null) return yen;
  }
  const buy = $(".price-buy").first().text() || $("span.price").first().text();
  return buy ? surugaYenAmount(buy) : null;
}
