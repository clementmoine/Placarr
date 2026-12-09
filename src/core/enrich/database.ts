import { decodeHtmlEntities } from "@/lib/text/html";

import { cleanSearchQuery } from "@/core/enrich/search/query";
import { getMetadataProviderAdapter } from "@/core/catalog/bootstrap";
import {
  getProviderModule,
  nameDatabaseProviderForType,
} from "@/core/catalog/catalog";
import { createLog } from "@/lib/log";

const confrontWithDatabaseLog = createLog("ConfrontWithDatabase");
const getDatabaseSuggestionsLog = createLog("getDatabaseSuggestions");

export async function confrontWithDatabase(
  name: string,
  type?: string | null,
): Promise<string | null> {
  if (!name || !type) return null;
  const cleanedName = cleanSearchQuery(name);
  if (!cleanedName) return null;

  const provider = nameDatabaseProviderForType(type);
  if (!provider) return null;

  try {
    const adapter = getMetadataProviderAdapter(provider.id);
    const result = await adapter?.resolve({ name: cleanedName });
    return result?.title ?? null;
  } catch (error) {
    confrontWithDatabaseLog.warn(`Error for "${name}" (${type}):`, error);
    return null;
  }
}

export async function getDatabaseSuggestions(
  name: string,
  type?: string | null,
  platform?: string | null,
): Promise<string[]> {
  if (!name || !type) return [];
  const cleanedName = cleanSearchQuery(name);
  if (!cleanedName) return [];

  const provider = nameDatabaseProviderForType(type);
  if (!provider) return [];

  const providerModule = getProviderModule(provider.id);
  if (!providerModule?.suggestDatabaseTitles) return [];

  try {
    const list = await providerModule.suggestDatabaseTitles({
      name,
      cleanedName,
      platform,
    });
    return list.map((item) => decodeHtmlEntities(item));
  } catch (error) {
    getDatabaseSuggestionsLog.warn(`Error for "${name}" (${type}):`, error);
  }
  return [];
}
