/**
 * Les feuilles de Simey, servies telles quelles et isolées.
 *
 * Ses styles vivent de la cascade : variables posées sur la carte, règles de
 * base, pseudo-éléments, sélecteurs par rareté. Les recopier en styles à plat en
 * perdait une partie à chaque fois. Ici le navigateur fait la cascade ; on ne
 * change que ce qui ne peut pas l'être :
 *
 * - chaque règle est rangée sous une classe (`scope`), pour ne rien toucher
 *   d'autre dans la page ;
 * - ses images deviennent les nôtres, copiées par la même étape du Sync ;
 * - ce qui place la carte à l'écran (échelle, rotation, dos, ombre) est laissé :
 *   c'est l'app qui tient la carte. Restent les couches brillantes et les
 *   variables ;
 * - ses fenêtres d'illustration, des coordonnées fixes, deviennent le masque de
 *   la carte : elles ne valent ni pour une énergie, ni pour chaque époque.
 */

import { load } from "cheerio";

/** Une couche brillante : `.card__shine`, `.card__glare2:after`… */
const LAYER = /^\.card__(?:shine|glare\d*|glitter)(?:::?(?:before|after))?$/;
/** La carte elle-même, et rien dedans : `.card.fire`, `.card[data-rarity="…"]`. */
const CARD = /^(?::root$|\.card(?![\w-]))/;

/** Découpe à une fenêtre fixe : `clip-path: var(--clip-stage)`. */
const WINDOW = /^clip-path:\s*var\(--[\w-]*clip[\w-]*\)$/;

/**
 * Le halo n'a pas de masque chez lui : il prend celui de la carte, ou son
 * contraire quand la brillance entoure l'illustration (`--window: exclude`).
 */
const GLARE_WINDOW = [
  "mask-image: linear-gradient(#fff 0 0), var(--mask)",
  "mask-size: 100% 100%",
  "mask-composite: var(--window, intersect)",
];
/**
 * Un motif posé à la place du masque (Poké Ball) : son dessin est dans l'alpha,
 * et c'est la couche qui le porte qui garde le masque de la carte.
 */
const PATTERN_WINDOW = ["mask-mode: alpha"];
const NO_MASK = /^mask:\s*none$/;
const CARD_MASK = "mask: var(--card-mask) center / 100% 100%";

function withCardWindow(selector: string, declarations: string[]) {
  const own = declarations.some((line) => line.startsWith("--mask:"));
  // Une brillance sans motif porte déjà le masque de la carte.
  const window = /\.card__glare/.test(selector)
    ? GLARE_WINDOW
    : own
      ? PATTERN_WINDOW
      : [];
  return declarations.flatMap((line) => {
    if (WINDOW.test(line)) return window;
    return NO_MASK.test(line) && selector.endsWith(".card__shine")
      ? [CARD_MASK]
      : [line];
  });
}

type Rule = { selectors: string[]; declarations: string[] };
type Block = { condition: string | null; rules: Rule[] };

/** Découpe sur `separator`, hors parenthèses, crochets et guillemets. */
function splitTopLevel(text: string, separator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote = "";
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (quote) {
      if (char === quote) quote = "";
    } else if (char === '"' || char === "'") quote = char;
    else if (char === "(" || char === "[") depth++;
    else if (char === ")" || char === "]") depth--;
    else if (char === separator && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts.map((part) => part.trim()).filter(Boolean);
}

/** Fin du bloc ouvert en `open`, accolades appariées. */
function closingBrace(css: string, open: number): number {
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}" && --depth === 0) return i;
  }
  return css.length;
}

function parse(css: string, condition: string | null = null): Block[] {
  const blocks: Block[] = [{ condition, rules: [] }];
  let at = 0;
  while (at < css.length) {
    const open = css.indexOf("{", at);
    if (open < 0) break;
    const close = closingBrace(css, open);
    const head = css.slice(at, open).trim();
    const body = css.slice(open + 1, close);
    at = close + 1;
    if (head.startsWith("@media")) {
      blocks.push(...parse(body, head), { condition, rules: [] });
    } else if (!head.startsWith("@")) {
      blocks.at(-1)!.rules.push({
        selectors: splitTopLevel(head, ","),
        declarations: splitTopLevel(body, ";"),
      });
    }
  }
  return blocks;
}

/** Les couches et les variables d'une règle, rangées sous `scope`. */
function scopeRule({ selectors, declarations }: Rule, scope: string): Rule[] {
  const tidy = selectors.map((selector) => selector.replace(/\s+/g, " "));
  const layers = tidy.filter((selector) => LAYER.test(lastCompound(selector)));
  const card = tidy.filter(
    (selector) => CARD.test(selector) && lastCompound(selector) === selector,
  );
  const variables = declarations.filter((line) => line.startsWith("--"));
  const prefix = (selector: string) => {
    if (selector === ":root") return `.${scope}`;
    return selector.startsWith(".card__")
      ? `.${scope} ${selector}`
      : `.${scope}${selector}`;
  };
  return [
    ...(declarations.some((line) => WINDOW.test(line) || NO_MASK.test(line))
      ? layers.map((selector) => ({
          selectors: [prefix(selector)],
          declarations: withCardWindow(selector, declarations),
        }))
      : [{ selectors: layers.map(prefix), declarations }]),
    { selectors: card.map(prefix), declarations: variables },
  ].filter((rule) => rule.selectors.length && rule.declarations.length);
}

function lastCompound(selector: string): string {
  return splitTopLevel(selector, " ").at(-1) ?? "";
}

/**
 * Les raretés qu'une feuille sait dessiner : celles dont une règle peint la
 * brillance. Une simple découpe du halo ne suffit pas.
 */
export function sheetRarities(css: string): string[] {
  return [
    ...new Set(
      [
        ...css.matchAll(
          /\[data-rarity[$]?="([^"]+)"\][^\s,{]* \.card__(?:shine|glitter)\b/g,
        ),
      ].map((match) => match[1]!),
    ),
  ].sort();
}

/** Les feuilles d'une page, dans l'ordre où elle les charge. */
export function pageStylesheets(html: string): string[] {
  const $ = load(html);
  return $("link[href]")
    .toArray()
    .map((link) => $(link).attr("href")?.trim() ?? "")
    .filter((href) => /\.css$/.test(href) && !/^https?:/.test(href))
    .map((href) => href.replace(/^\//, ""));
}

/**
 * Les couches de la carte, dans l'ordre où son composant les empile.
 *
 * Lu dans le source du composant (`Card.svelte`), pas dans une page : la
 * syntaxe Svelte (`{#if}`, `class:x={…}`) n'est pas du HTML, un parseur HTML
 * la lirait de travers. La forme cherchée est celle que le composant écrit.
 */
export function cardLayers(component: string): string[] {
  return [
    ...component.matchAll(/<div class="(card__(?:shine|glare\d*|glitter))">/g),
  ].map((match) => match[1]!);
}

export type ScopedSheet = {
  css: string;
  rarities: string[];
  /** Comment la feuille lit ses masques. */
  maskMode: "alpha" | "luminance";
  /** Images citées que `assetUrl` ne connaît pas. */
  missing: string[];
};

/**
 * Assemble les feuilles d'un arbre sous `scope`. `assetUrl` rend l'adresse
 * locale d'une image, par son nom sans extension.
 */
export function scopeCardSheets(
  sheets: readonly string[],
  scope: string,
  assetUrl: (stem: string) => string | null,
): ScopedSheet {
  const missing = new Set<string>();
  const source = sheets.join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
  const local = (text: string) =>
    text.replace(/url\(\s*["']?([^"')]+)["']?\s*\)/g, (_all, url: string) => {
      const stem = url
        .split("/")
        .at(-1)!
        .replace(/\.\w+$/, "");
      const found = assetUrl(stem);
      if (!found) missing.add(url);
      return found ? `url("${found}")` : "none";
    });
  const css = parse(source)
    .map(({ condition, rules }) => {
      const text = rules
        .flatMap((rule) => scopeRule(rule, scope))
        .map(
          ({ selectors, declarations }) =>
            `${selectors.join(",\n")} {\n  ${declarations.map(local).join(";\n  ")};\n}`,
        )
        .join("\n");
      return condition && text ? `${condition} {\n${text}\n}` : text;
    })
    .filter(Boolean)
    .join("\n");
  return {
    css: `${css}\n`,
    rarities: sheetRarities(css),
    maskMode: /[^-]mask-mode:\s*luminance/.test(css) ? "luminance" : "alpha",
    missing: [...missing].sort(),
  };
}
