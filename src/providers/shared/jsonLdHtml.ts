import {
  cleanHtmlParagraphs as cleanText,
  cleanHtmlLine as cleanHtmlText,
} from "@/lib/text/html";
import { decode as decodeHTMLEntities } from "html-entities";
import { CHROME_USER_AGENT } from "@/lib/http/userAgents";

/** Shared HTML / JSON-LD helpers for retailer scrapers (Decitre-class). */

export const BROWSER_HTML_HEADERS = {
  "User-Agent": CHROME_USER_AGENT,
  Accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
  "Accept-Language": "fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7",
} as const;

export type JsonLdSchema = Record<string, unknown>;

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

export function parseJsonLdBlocks(html: string): JsonLdSchema[] {
  const blocks: JsonLdSchema[] = [];
  for (const match of html.matchAll(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    try {
      const parsed = JSON.parse(decodeHTMLEntities(match[1].trim()));
      if (Array.isArray(parsed)) blocks.push(...parsed);
      else if (parsed && typeof parsed === "object") {
        // `@graph` : plusieurs entités dans un seul bloc (WordPress, Yoast…).
        if (Array.isArray(parsed["@graph"])) blocks.push(...parsed["@graph"]);
        else blocks.push(parsed);
      }
    } catch {
      // Ignore malformed schema snippets.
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
  html: string,
  types: readonly string[] = ["book", "product"],
): JsonLdSchema | undefined {
  const wanted = types.map((type) => type.toLowerCase());
  return parseJsonLdBlocks(html).find((schema) =>
    schemaTypes(schema?.["@type"]).some((type) =>
      wanted.includes(type.toLowerCase()),
    ),
  );
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Valeur d'un attribut dans une balise (guillemets doubles, simples ou nus). */
export function htmlAttribute(tag: string, name: string): string | undefined {
  const match = tag.match(
    new RegExp(
      `\\b${escapeRegExp(name)}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,
      "i",
    ),
  );
  return match?.[1] ?? match?.[2] ?? match?.[3];
}

/**
 * Contenu d'une balise `<meta>` repérée par `property`, `name` ou `itemprop`
 * (insensible à la casse), entités décodées, espaces regroupés. Lit les
 * attributs un par un : une apostrophe dans le contenu (« l'appel ») ne
 * coupe pas la valeur.
 */
export function metaContent(html: string, key: string): string | undefined {
  const wanted = key.toLowerCase();
  for (const tag of html.matchAll(/<meta\b[^>]*>/gi)) {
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

export function schemaNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const text = cleanText(String(value || ""));
  if (!text) return undefined;
  const parsed = Number(text.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : undefined;
}
