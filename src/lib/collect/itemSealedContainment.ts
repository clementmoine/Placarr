/**
 * « Inclus dans » pour un tirage d’étagère : résout le set, charge les
 * produits scellés des packs de l’étagère, renvoie les sources triées.
 */
import { parsePrintKey } from "@/core/identify/printKey";
import {
  sealedContainmentForPrint,
  type SealedContainmentSource,
} from "@/core/collect/sealedContainment";
import {
  gamesInShelf,
  providersForShelf,
  resolveChecklistCatalogueIds,
  sealedProductModulesForShelf,
} from "@/lib/collect/shelfChecklist";
import { loadContainmentProducts } from "@/lib/collect/sealedProductsLoad";
import type { ProviderModule } from "@/types/providerModule";
import type { MediaType } from "@/types/providerRegistry";

async function resolvePrintSetId(input: {
  modules: readonly ProviderModule[];
  printKey: string;
  language?: string | null;
}): Promise<string | null> {
  const language = input.language?.trim().toLowerCase() || null;
  for (const pack of input.modules) {
    if (!pack.lookupPrint) continue;
    try {
      const hit = await pack.lookupPrint({
        printKey: input.printKey,
        language,
      });
      const code = hit?.setCode?.trim();
      if (code) return code;
    } catch {
      /* pack muet */
    }
  }
  const parsed = parsePrintKey(input.printKey);
  return parsed?.set?.trim() || null;
}

export async function sealedContainmentForShelfPrint(input: {
  shelfType: MediaType;
  shelfName?: string | null;
  printKey: string;
  language?: string | null;
}): Promise<SealedContainmentSource[]> {
  const printKey = input.printKey.trim();
  if (!printKey) return [];

  const owned = new Set([printKey.toLowerCase()]);
  const games = gamesInShelf(owned);
  const gameScoped = providersForShelf({ type: input.shelfType, games });
  const catalogueIds = await resolveChecklistCatalogueIds({
    modules: gameScoped,
    shelfName: input.shelfName,
    owned,
    language: input.language,
  });
  const modules = providersForShelf({
    type: input.shelfType,
    games,
    catalogueIds,
  });

  const sealedModules = sealedProductModulesForShelf({
    type: input.shelfType,
    games,
    catalogueIds,
  });

  const products = sealedModules.flatMap((pack) =>
    loadContainmentProducts(pack.catalog?.dataPack),
  );

  const setId = await resolvePrintSetId({
    modules,
    printKey,
    language: input.language,
  });

  return sealedContainmentForPrint({
    printKey,
    setId,
    products,
    preferredLanguage: input.language,
  });
}
