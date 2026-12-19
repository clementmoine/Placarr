/**
 * Fiche album Paninimania (`?pag=cid508_alb&idm=…`) — lecture des blocs
 * factuels publics : finitions (« Images Brillantes *bri : 17, 30… »),
 * période d'opération, seuil d'achat, prix de l'album, taille de pochette.
 *
 * La page est servie en Windows-1252 : la décoder en UTF-8 abîme les accents
 * et le signe « € ». Un bloc absent rend `null` / `[]` (jamais de devinette).
 */
import { load } from "cheerio";

import { responseBodyText } from "@/lib/http/bodyText";
import { httpGet } from "@/lib/http/httpClient";

import { parseFrenchDayMonthRange } from "../frenchDateRange";
import { decodeHtmlEntities as decodeEntities } from "@/lib/text/html";

export type PaninimaniaFinish = {
  /** Libellé tel qu'imprimé (« Images Brillantes »). */
  label: string;
  /** Abréviation de la fiche (`bri`, `pail`, `arg`), `null` si absente. */
  code: string | null;
  /** Numéros listés, tels quels (`17`, `C1`, `A`…). */
  numbers: string[];
};

export type PaninimaniaAlbumFacts = {
  finishes: PaninimaniaFinish[];
  operation: { start: string; end: string } | null;
  thresholdEur: number | null;
  albumEur: number | null;
  packSize: number | null;
};

/** Texte brut de la page (balises retirées, espaces repliés). */
export function paninimaniaPageText(html: string): string {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
}

/** Blocs `<div class="g0"><b>Images …</b><em>*code</em><b> : </b>n, n…</div>`. */
export function parsePaninimaniaFinishes(html: string): PaninimaniaFinish[] {
  const $ = load(html);
  const out: PaninimaniaFinish[] = [];
  for (const block of $("div.g0").toArray()) {
    // Exactement : libellé en gras, code en italique (facultatif), « : » en
    // gras, puis la liste en texte — un bloc de menu ou de note n'y répond pas.
    const children = $(block).children().toArray();
    const tags = children.map((child) => child.tagName.toLowerCase());
    const shape = tags.join(",");
    if (shape !== "b,b" && shape !== "b,em,b") continue;
    const [labelNode, ...rest] = children;
    const colon = rest[rest.length - 1]!;
    if ($(colon).text().trim() !== ":") continue;
    const label = $(labelNode).text().replace(/\s+/g, " ").trim();
    if (!/^Images?\s/i.test(label)) continue;
    const code =
      tags[1] === "em"
        ? ($(rest[0])
            .text()
            .trim()
            .match(/^\*?([a-z]+)$/i)?.[1] ?? null)
        : null;
    if (tags[1] === "em" && !code) continue;
    const listed = $(block)
      .contents()
      .toArray()
      .filter((node) => node.type === "text")
      .map((node) => $(node).text())
      .join(" ");
    const numbers = listed
      .split(/[,;]/)
      .map((n) => n.trim())
      .filter((n) => /^[A-Z]{0,2}\d{0,3}$/i.test(n) && n.length > 0);
    if (!label || !numbers.length) continue;
    out.push({ label, code: code?.toLowerCase() ?? null, numbers });
  }
  return out;
}

function euros(raw: string | undefined): number | null {
  if (!raw) return null;
  const n = Number(raw.replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function parsePaninimaniaAlbumFacts(
  html: string,
): PaninimaniaAlbumFacts {
  const text = paninimaniaPageText(html);
  const opLine = text.match(/Op[ée]ration du ([^\n]+)/i)?.[1] ?? "";
  const pack = text.match(
    /(?:pochette|set) de (\d{1,2}) (?:images|stickers|cartes|autocollants)/i,
  );
  return {
    finishes: parsePaninimaniaFinishes(html),
    operation: opLine ? parseFrenchDayMonthRange(`du ${opLine}`) : null,
    thresholdEur: euros(text.match(/tranche de (\d+(?:,\d+)?)\s*€/i)?.[1]),
    albumEur: euros(text.match(/Album[^:\n]{0,60}:\s*(\d+,\d{2})\s*€/i)?.[1]),
    packSize: pack ? Number(pack[1]) : null,
  };
}

export async function fetchPaninimaniaAlbumHtml(
  url: string,
): Promise<string | null> {
  try {
    const res = await httpGet<ArrayBuffer>(url, {
      responseType: "arraybuffer",
      timeout: 30_000,
      validateStatus: (s) => s === 200,
    });
    // Windows-1252, comme le serveur l'annonce.
    const html = responseBodyText(res.data, "windows-1252");
    return html.length > 400 ? html : null;
  } catch {
    return null;
  }
}
