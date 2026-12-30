import { load } from "cheerio";

import { decodeHtmlLine } from "@/lib/text/html";
/**
 * Fusion World card detail — everything the listing page does not say.
 *
 * The cardlist we already walk gives a number, a name and an image. The detail
 * page behind `detail.php?card_no=ST01-001` gives the rest, and the catalogue
 * holds none of it: **3 962 cartes FW, zéro rareté** aujourd'hui.
 *
 *   ST01-001 | L | Son Goten | LEADER | Red | Cost - | Power 15000 / 20000
 *            | Special Traits Saiyan/Earthling | Skills […]
 *
 * A leader card has two faces, so power and skills come in pairs — front then
 * back. They are kept as lists rather than flattened: a leader's back is a
 * different game state, not a duplicate.
 */
export type DbsFwCardDetail = {
  cardNumber: string;
  /** `L`, `C`, `UC`, `R`, `SR`… as printed on the page. */
  rarity: string | null;
  name: string | null;
  cardType: string | null;
  color: string | null;
  cost: string | null;
  specifiedCost: string | null;
  /** Front then back for a leader; one entry otherwise. */
  power: string[];
  comboPower: string | null;
  specialTraits: string[];
  skills: string[];
  /** Posé quand la fiche n'existe qu'en japonais : nom, traits et texte le sont. */
  lang?: "ja";
};

/** What the walk reads of a parsed node (text, element, root). */
type Node = { type: string; data?: string; name?: string; children?: Node[] };

/**
 * Entities decoded, one flat string per run of text: a `<br>` joins the text
 * around it with a space, any other tag ends the run. Scripts and styles out.
 */
function textNodes(html: string): string[] {
  const out: string[] = [];
  let run = "";
  const flush = () => {
    const line = decodeHtmlLine(run);
    if (line) out.push(line);
    run = "";
  };
  const walk = (node: Node) => {
    if (node.type === "text") {
      run += node.data ?? "";
      return;
    }
    if (node.type !== "tag" && node.type !== "root") {
      if (node.type === "script" || node.type === "style") flush();
      return;
    }
    if (node.type === "tag" && node.name === "br") {
      run += " ";
      return;
    }
    flush();
    for (const child of node.children ?? []) walk(child);
    flush();
  };
  walk(load(html).root()[0] as unknown as Node);
  flush();
  return out;
}

const LABELS = new Set([
  "Card type",
  "Color",
  "Cost",
  "Specified cost",
  "Power",
  "Combo power",
  "Special Traits",
  "Skills",
  "FRONT",
  "BACK",
  "Show the BACK",
  "Show the FRONT",
  // Everything past here is shop and Q&A, not the card.
  "Where to get it",
  "Products",
  "CARDS",
  "DETAILS",
  "Q&A",
]);

/**
 * `ST01-001`, `FB01-045_p1`, and the marker cards numbered plainly: `E-01`.
 * The node must be the number and nothing else — the page title starts with it.
 */
const CARD_NO_RE = /^[A-Z]{1,4}(?:\d{2})?-\d{2,3}[A-Za-z0-9_]*$/;

/** Les mêmes libellés sur la fiche japonaise. */
const JAPANESE_LABELS: Record<string, string> = {
  カードタイプ: "Card type",
  色: "Color",
  コスト: "Cost",
  指定コスト: "Specified cost",
  パワー: "Power",
  コンボパワー: "Combo power",
  特徴: "Special Traits",
  スキル: "Skills",
  BACKを表示する: "Show the BACK",
  FRONTを表示する: "Show the FRONT",
  入手情報: "Where to get it",
  収録商品: "Products",
  カードリスト: "CARDS",
};

/** Mots de règle, à ranger avec ceux des fiches anglaises. */
const JAPANESE_COLORS: Record<string, string> = {
  赤: "Red",
  青: "Blue",
  緑: "Green",
  黄: "Yellow",
  黒: "Black",
};

/** Values following a label, until the next label. */
function valuesAfter(nodes: readonly string[], label: string): string[] {
  const at = nodes.indexOf(label);
  if (at < 0) return [];
  const out: string[] = [];
  for (let i = at + 1; i < nodes.length; i += 1) {
    const node = nodes[i]!;
    if (LABELS.has(node)) break;
    out.push(node);
  }
  return out;
}

function first(values: readonly string[]): string | null {
  const value = values[0]?.trim();
  return value && value !== "-" ? value : null;
}

/**
 * Specified cost is one letter per energy (Bandai prints `Y Y` as two nodes,
 * or occasionally `YY` as one). Join letters; `-` / empty → null.
 */
export function joinSpecifiedCost(values: readonly string[]): string | null {
  const letters: string[] = [];
  for (const raw of values) {
    for (const token of raw.trim().split(/\s+/)) {
      if (!token || token === "-") continue;
      if (/^[A-Za-z]+$/.test(token)) {
        letters.push(...token.toUpperCase().split(""));
      }
    }
  }
  return letters.length > 0 ? letters.join("") : null;
}

export function parseDbsFwCardDetail(html: string): DbsFwCardDetail | null {
  const printed = textNodes(html);
  const japanese = printed.includes("カードタイプ");
  const nodes = japanese
    ? printed.map((node) => JAPANESE_LABELS[node] ?? node)
    : printed;
  // The <title> starts with the number too — anchor on the node that *is* it.
  const cardNumber = nodes.find((n) => CARD_NO_RE.test(n));
  if (!cardNumber) return null;

  const at = nodes.indexOf(cardNumber);
  // `ST01-001 | L | FRONT | Son Goten` — rarity sits right after the number.
  const rarityCandidate = nodes[at + 1];
  // Markers (`E-01`) print no rarity at all: the next node is already the name.
  const rarity =
    rarityCandidate && /^[A-Z]{1,3}$/.test(rarityCandidate)
      ? rarityCandidate
      : null;
  const name = nodes.slice(at + 1).find((n) => !LABELS.has(n) && n !== rarity);

  const traits = valuesAfter(nodes, "Special Traits");
  const color = first(valuesAfter(nodes, "Color"));
  return {
    cardNumber,
    rarity,
    name: name ?? null,
    cardType: first(valuesAfter(nodes, "Card type")),
    color:
      japanese && color
        ? color
            .split("/")
            .map((word) => JAPANESE_COLORS[word.trim()] ?? word)
            .join("/")
        : color,
    cost: first(valuesAfter(nodes, "Cost")),
    specifiedCost: joinSpecifiedCost(valuesAfter(nodes, "Specified cost")),
    power: valuesAfter(nodes, "Power").filter((v) => v !== "-"),
    comboPower: first(valuesAfter(nodes, "Combo power")),
    // The page repeats the trait line once per face — keep it once, and a
    // lone `-` means *no trait*, not a trait named `-` (les cartes marqueur).
    specialTraits: [...new Set(traits)].filter((v) => v !== "-"),
    skills: valuesAfter(nodes, "Skills"),
    ...(japanese ? { lang: "ja" as const } : {}),
  };
}

export function dbsFwCardDetailUrl(cardNumber: string, locale = "en"): string {
  return `https://www.dbs-cardgame.com/fw/${locale}/cardlist/detail.php?card_no=${encodeURIComponent(cardNumber)}`;
}
