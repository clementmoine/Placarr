import { load, type CheerioAPI } from "cheerio";

import {
  cleanHtmlParagraphs as cleanText,
  cleanHtmlLine as cleanHtmlText,
  decodeHtmlEntities,
} from "@/lib/text/html";

/** Shared HTML / JSON-LD helpers for retailer scrapers (Decitre-class). */

export type JsonLdSchema = Record<string, unknown>;

function isJsonLdSchema(value: unknown): value is JsonLdSchema {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function parseJsonLdScript(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    // Some sources escape the entire payload. Decode only after raw JSON fails,
    // so encoded quotes inside valid JSON strings cannot break their syntax.
    const decoded = decodeHtmlEntities(raw);
    if (decoded === raw) return null;
    try {
      return JSON.parse(decoded);
    } catch {
      return null;
    }
  }
}

export function absoluteUrlFromBase(
  baseUrl: string,
  pathOrUrl?: string | null,
): string | undefined {
  if (!pathOrUrl) return undefined;
  try {
    return new URL(pathOrUrl, baseUrl).toString();
  } catch {
    return undefined;
  }
}

export function parseJsonLdBlocks(html: string | CheerioAPI): JsonLdSchema[] {
  const $ = typeof html === "string" ? load(html) : html;
  const blocks: JsonLdSchema[] = [];
  for (const element of $("script[type]")) {
    const script = $(element);
    if (script.attr("type")?.trim().toLowerCase() !== "application/ld+json") {
      continue;
    }
    const value = parseJsonLdScript(script.text().trim());
    if (Array.isArray(value)) {
      blocks.push(...value.filter(isJsonLdSchema));
    } else if (isJsonLdSchema(value)) {
      // `@graph` : plusieurs entités dans un seul bloc (WordPress, Yoast…).
      const graph = value["@graph"];
      if (Array.isArray(graph)) blocks.push(...graph.filter(isJsonLdSchema));
      else blocks.push(value);
    }
  }
  return blocks;
}

export function schemaTypes(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  return value ? [String(value)] : [];
}

export function firstSchemaStringValue(value: unknown): string | undefined {
  if (typeof value === "string") return cleanHtmlText(value);
  if (Array.isArray(value)) {
    for (const item of value) {
      const parsed = firstSchemaStringValue(item);
      if (parsed) return parsed;
    }
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return (
      firstSchemaStringValue(record.name) ||
      firstSchemaStringValue(record.title) ||
      firstSchemaStringValue(record.value) ||
      firstSchemaStringValue(record.text) ||
      firstSchemaStringValue(record["@value"])
    );
  }
  return undefined;
}

/** Noms distincts d'une valeur schema.org (auteur, éditeur… simple ou liste). */
export function schemaNames(value: unknown): string[] {
  const raw = Array.isArray(value) ? value : value ? [value] : [];
  return Array.from(
    new Set(
      raw
        .map(firstSchemaStringValue)
        .filter((name): name is string => Boolean(name)),
    ),
  );
}

/** Premier bloc JSON-LD dont le `@type` est l'un de ceux demandés. */
export function schemaOfType(
  html: string | CheerioAPI,
  types: readonly string[] = ["book", "product"],
): JsonLdSchema | undefined {
  const wanted = types.map((type) => type.toLowerCase());
  return parseJsonLdBlocks(html).find((schema) =>
    schemaTypes(schema?.["@type"]).some((type) =>
      wanted.includes(
        type.toLowerCase().replace(/^https?:\/\/schema\.org\/?/, ""),
      ),
    ),
  );
}

/** Valeur d'un attribut dans une balise (guillemets doubles, simples ou nus). */
export function htmlAttribute(tag: string, name: string): string | undefined {
  const wanted = name.toLowerCase();
  const attributes = tag.replace(/^\s*<[\w:-]+/, "");
  for (const match of attributes.matchAll(
    /(?:^|\s)([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g,
  )) {
    if (match[1].toLowerCase() === wanted) {
      return match[2] ?? match[3] ?? match[4];
    }
  }
  return undefined;
}

/**
 * Contenu d'une balise `<meta>` repérée par `property`, `name` ou `itemprop`
 * (insensible à la casse), entités décodées, espaces regroupés. Lit les
 * attributs un par un : une apostrophe dans le contenu (« l'appel ») ne
 * coupe pas la valeur.
 */
export function metaContent(html: string, key: string): string | undefined {
  const wanted = key.toLowerCase();
  for (const tag of html.matchAll(/<meta\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi)) {
    const keys = ["property", "name", "itemprop"].map((attr) =>
      htmlAttribute(tag[0], attr)?.toLowerCase(),
    );
    if (!keys.includes(wanted)) continue;
    const content = cleanHtmlText(htmlAttribute(tag[0], "content"));
    if (content) return content;
  }
  return undefined;
}

export { cleanHtmlText };

/**
 * Texte d'un élément Cheerio sur une ligne, nettoyé comme {@link cleanHtmlText} :
 * une balise compte pour une espace (`<b>A</b><i>B</i>` → « A B »), alors que
 * `.text()` colle les mots. Élément absent ou vide → `undefined`.
 */
export function elementLine(node: {
  html(): string | null;
}): string | undefined {
  return cleanHtmlText(node.html());
}

/**
 * Texte d'un élément Cheerio ligne par ligne : `<br>` et la fin d'un bloc
 * (`p`, `div`, `li`, `tr`, titres) coupent la ligne, le reste des balises est
 * retiré, les entités décodées et les lignes vides écartées. Pour une cellule
 * qui liste plusieurs valeurs (« Rouge<br/>Bleu »).
 */
export function elementLines(node: { html(): string | null }): string[] {
  const broken = (node.html() ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|li|tr|h[1-6])>/gi, "\n");
  return decodeHtmlEntities(broken.replace(/<[^>]+>/g, ""))
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

export function schemaNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const text = cleanText(String(value || ""));
  if (!text) return undefined;
  const parsed = Number(text.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : undefined;
}
