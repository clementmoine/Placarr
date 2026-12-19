/**
 * tcg-db.nikita.jp — client générique des cardlists `/cardlist/{game}/`.
 *
 * Le site héberge les listes JA de plusieurs jeux Bandai (`blc` Bleach SCB,
 * `dbc` Dragon Ball Card Game, `nrt`/`nrts` Naruto…) avec le **même** HTML :
 * une ligne `<tr>` par carte, ref imprimée + titre en tête, liens `?exp=` /
 * `?ctype=`, face sur `/img/card/{game}/{ref}.jpg`.
 *
 * Ce module parse cette structure une fois pour toutes ; l'identité (comment
 * la ref imprimée devient un printKey) reste chez chaque provider.
 */
import { load } from "cheerio";

import { httpGet } from "@/lib/http/httpClient";
import { SAFARI_USER_AGENT } from "@/lib/http/userAgents";

export const NIKITA_TCG_DB_ORIGIN = "https://tcg-db.nikita.jp";

export function nikitaCardlistPath(game: string): string {
  return `/cardlist/${game}/`;
}

export function nikitaFaceUrl(game: string, printedRef: string): string {
  return `${NIKITA_TCG_DB_ORIGIN}/img/card/${game}/${printedRef}.jpg`;
}

/** Pack sleeve shared by JA (and EN reprints of the same line). */
export function nikitaCardBackUrl(game: string): string {
  return `${NIKITA_TCG_DB_ORIGIN}/img/card/${game}/back.jpg`;
}

/** Une ligne brute de la cardlist — ref imprimée telle que le site l'écrit. */
export type NikitaCardlistRow = {
  /** Ref imprimée en majuscules (`S-001`, `D-5`, `PZ-12`…). */
  printedRef: string;
  /** Titre JA affiché. */
  nameJa: string;
  faceUrl: string;
  setLabel: string | null;
  cardTypeLabel: string | null;
};

const KEY = "[A-Z]+-?\\d+";
const REF_RE = new RegExp(`^(${KEY})$`, "i");

/**
 * Parse les lignes d'une cardlist nikita. Dédoublonne par ref imprimée ;
 * ne rend que ce que la page affiche — jamais de titre inventé.
 *
 * Une ligne `<tr>` : la face (`<img src='/img/card/{game}/{ref}.jpg'>`), puis
 * le titre en gras (`<span style='…font-size:120%;'>REF　<a href='?name=…'>`),
 * l'extension (`?exp=`) et le type (`?ctype=`).
 *
 * Certaines faces n'existent que sous un suffixe de reprint (`B-014_2.jpg`) :
 * on conserve le stem fichier réel pour `faceUrl`, tout en identifiant la
 * carte par la ref sans suffixe.
 */
export function parseNikitaCardlistRows(
  html: string,
  game: string,
): NikitaCardlistRow[] {
  const imgRe = new RegExp(`/img/card/${game}/(${KEY})(_\\d+)?\\.jpg$`, "i");
  const $ = load(html);
  const out: NikitaCardlistRow[] = [];
  const seen = new Set<string>();
  for (const element of $("tr").toArray()) {
    const row = $(element);
    const img = row
      .find("img[src]")
      .toArray()
      .map((node) => imgRe.exec($(node).attr("src") ?? ""))
      .find(Boolean);
    const heading = row.find('span[style*="font-size:120%"]').first();
    const headRef = heading
      .contents()
      .first()
      .text()
      .replace(/[\s\u3000]+/g, "")
      .match(REF_RE)?.[1];
    const name = heading.find('a[href^="?name="]').first().text().trim();
    const key = (img?.[1] ?? headRef ?? "").toUpperCase();
    if (!key || !name || !headRef) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    const faceStem = img ? `${img[1]!.toUpperCase()}${img[2] ?? ""}` : key;
    out.push({
      printedRef: key,
      nameJa: name,
      faceUrl: nikitaFaceUrl(game, faceStem),
      setLabel: row.find('a[href^="?exp="]').first().text().trim() || null,
      cardTypeLabel:
        row.find('a[href^="?ctype="]').first().text().trim() || null,
    });
  }
  return out;
}

/** GET de la cardlist avec les en-têtes attendus par le site. */
export async function fetchNikitaCardlistHtml(game: string): Promise<string> {
  const url = `${NIKITA_TCG_DB_ORIGIN}${nikitaCardlistPath(game)}`;
  const res = await httpGet<string>(url, {
    headers: {
      "User-Agent": SAFARI_USER_AGENT,
      Accept: "text/html,*/*;q=0.8",
      "Accept-Language": "ja,en;q=0.8",
      Referer: `${NIKITA_TCG_DB_ORIGIN}/explist/${game}/`,
    },
    responseType: "text",
    timeout: 60_000,
    validateStatus: (status) => status === 200,
  });
  return typeof res.data === "string" ? res.data : String(res.data ?? "");
}
