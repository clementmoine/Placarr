/**
 * Book/manga metadata search query construction from title + shelf.
 */
import {
  stripLegalMarkSymbols,
  createSearchQueryCollector,
} from "@/core/enrich/search/query";
import { shelfQualifiedTitle } from "@/core/enrich/titles/shelfQualifiedTitle";

/**
 * Ordered book/manga metadata search queries. Keeps the raw item title first,
 * then prepends the shelf label when it adds context (e.g. « Mangas » + « Naruto
 * n°01 ») without injecting fixed product-line keywords.
 */
export function buildBookMetadataSearchQueries(
  name: string,
  shelfName?: string | null,
): string[] {
  const trimmed = name.trim();
  if (!trimmed) return [];

  const { push, queries: ordered } = createSearchQueryCollector();

  push(stripLegalMarkSymbols(trimmed) || trimmed);

  const qualified = shelfQualifiedTitle(trimmed, shelfName);
  if (qualified) push(qualified);

  return ordered;
}
