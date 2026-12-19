import { load } from "cheerio";
import { elementLines } from "@/providers/shared/jsonLdHtml";
import { narutoDiskCardId } from "../identity";
import { nikitaNrtVolumeSetCode } from "./nikitaNrt";

// ─── parseNikitaCardlist ──────────────────────────────────────────────────────────
/**
 * nikita.jp `/cardlist/nrt` — the JP game data behind the faces.
 *
 * We already pull `?mode=img` for `art.nikita`. The text view of the same site
 * carries what the catalogue has never held for JA: symbol, cost, the four
 * combat values, traits, battle attribute, target/effect text and the flavour
 * line. One `<tr>` per card, four shapes:
 *
 *   忍 / 騎士  symbol, cost, 戦闘力·支援力·負傷戦闘力·負傷支援力, 特徴, 戦闘属性
 *   術 / 作戦  symbol, cost, 【目標】, 【効果】
 *   依頼人     symbol (can be two: 水／土), cost, 特徴, 【効果】
 *
 * Nothing here mints a print: the ids are joined onto what the catalogue
 * already holds, exactly like the face pass.
 */
/**
 * The text view writes 忍/術/作/依 in kanji but the knight in Latin (`K-7`).
 * Same keys as the image view, so the same fold applies.
 */
const LATIN_PREFIX: Readonly<Record<string, string>> = {
  N: "忍",
  J: "術",
  S: "作",
  I: "依",
  K: "騎",
};
function foldPrintedRef(raw: string): string {
  const m = /^([NJSIK])-(\d+)$/i.exec(raw);
  if (!m) return raw;
  const kanji = LATIN_PREFIX[m[1]!.toUpperCase()];
  return kanji ? `${kanji}-${Number(m[2])}` : raw;
}

export const NIKITA_CARDLIST_PATH = "/cardlist/nrt";

export type NikitaCardFacts = {
  /** `nrt` (巻ノ) or `nrts` (疾風伝) — the letter keys mean different lines. */
  game: string | null;
  /** Site key from the image filename — `N-001`, `K-007`. */
  nikitaKey: string | null;
  /** Disk id (`ni0001`), null when the ref is not one we mint. */
  number: string | null;
  printedRef: string;
  name: string;
  cardType: string;
  setLabel: string | null;
  setCode: string | null;
  symbols: string[];
  cost: number | null;
  power: number | null;
  support: number | null;
  woundedPower: number | null;
  woundedSupport: number | null;
  traits: string[];
  battleAttribute: string | null;
  target: string | null;
  effect: string | null;
  quote: string | null;
};
/**
 * `nrt` is the 巻ノ game, `nrts` the 疾風伝 one. Both name their files N/J/S —
 * under `nrts` the same `N-037.jpg` is 忍伝-037, not 忍-37. The game segment is
 * captured so nothing can be joined on the letter alone.
 */
const IMG_RE = /\/img\/card\/(nrts?)\/([A-Z]+-\d+)(?:_\d+)?\.jpg/i;
const COST_RE = /コスト：(\d+)/;
const COMBAT_RE =
  /戦闘力：(\d+)\s*　?支援力：(\d+)\s*　?負傷戦闘力：(\d+)\s*　?負傷支援力：(\d+)/;
const QUOTE_RE = /^「([^」]*)」/;
/** Values after `label` on its line, split on `／` up to `stop`. */
function slashListOf(lines: string[], label: string, stop: string): string[] {
  const line = lines.find((l) => l.startsWith(label));
  if (!line) return [];
  const head = line.slice(label.length).split(stop)[0] ?? "";
  return head
    .split("／")
    .map((s) => s.trim())
    .filter(Boolean);
}
/**
 * Rules text: whatever sits between the stat block and the flavour line.
 * `【目標】` is kept apart from `【効果】` because the game separates them;
 * a ninja's `《title》` + effect has neither marker and lands in `effect`.
 */
function rulesOf(
  lines: string[],
  cardType: string,
): { target: string | null; effect: string | null } {
  // The type and the set share one line (`忍 巻ノ壱`) — it is not rules text.
  const skip = new RegExp(
    `^(シンボル：|戦闘力：|特徴：|巻ノ|プロモーション|※${cardType ? `|${cardType}(\\s|$)` : ""})`,
  );
  const body: string[] = [];
  let seenHead = false;
  for (const line of lines) {
    if (!seenHead) {
      if (/^[忍術作依騎]-\d/.test(line)) seenHead = true;
      continue;
    }
    if (skip.test(line)) continue;
    if (/^「.*」$/.test(line)) continue; // flavour
    body.push(line);
  }
  const target =
    body.find((l) => l.startsWith("【目標】"))?.slice("【目標】".length) ??
    null;
  const effectLines = body.filter((l) => !l.startsWith("【目標】"));
  const effect = effectLines.length
    ? effectLines
        .join(" ")
        .replace(/^【効果】/, "")
        .trim()
    : null;
  return { target: target?.trim() || null, effect: effect || null };
}

export function parseNikitaCardlist(html: string): NikitaCardFacts[] {
  const $ = load(html);
  const out: NikitaCardFacts[] = [];
  for (const element of $("tr").toArray()) {
    const row = $(element);
    const heading = row.find('span[style*="font-size:120%"]').first();
    const nameLink = heading.find('a[href^="?name="]').first();
    const printedRef = heading
      .contents()
      .first()
      .text()
      .replace(/[　\s]/g, "");
    const name = nameLink.text().trim();
    if (!nameLink.length || !printedRef || !name) continue;
    const lines = elementLines(row);
    const text = lines.join("\n");
    const linkText = (query: string): string | null =>
      row.find(`a[href^="?${query}="]`).first().text().trim() || null;
    const combat = COMBAT_RE.exec(text);
    const cost = COST_RE.exec(text);
    const setLabel = linkText("exp");
    const cardType = linkText("ctype") ?? "";
    const rules = rulesOf(lines, cardType);
    const folded = foldPrintedRef(printedRef);
    const img = row
      .find("img[src]")
      .toArray()
      .map((node) => IMG_RE.exec($(node).attr("src") ?? ""))
      .find(Boolean);
    const quote = row
      .find('[style*="font-style:italic"]')
      .toArray()
      .map((node) => QUOTE_RE.exec($(node).text().trim())?.[1])
      .find((value) => value !== undefined);
    out.push({
      game: img?.[1]?.toLowerCase() ?? null,
      nikitaKey: img?.[2]?.toUpperCase() ?? null,
      number: narutoDiskCardId(folded),
      printedRef: folded,
      name,
      cardType,
      setLabel,
      setCode: setLabel ? nikitaNrtVolumeSetCode(setLabel) : null,
      symbols: slashListOf(lines, "シンボル：", "コスト"),
      cost: cost ? Number(cost[1]) : null,
      power: combat ? Number(combat[1]) : null,
      support: combat ? Number(combat[2]) : null,
      woundedPower: combat ? Number(combat[3]) : null,
      woundedSupport: combat ? Number(combat[4]) : null,
      traits: slashListOf(lines, "特徴：", "戦闘属性"),
      battleAttribute: linkText("btype"),
      target: rules.target,
      effect: rules.effect,
      quote: quote?.trim() ?? null,
    });
  }
  return out;
}
