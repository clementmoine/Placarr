/**
 * Un prix ne passe pas d'une langue à l'autre quand le même numéro y désigne
 * une autre carte (`CataloguePackInfo.ownNumberingLocales`, ADR-062). Une source
 * dit les langues qu'elle cote (`ProviderInfo.pricedPrintLanguages`).
 */
import { parsePrintKey } from "@/core/identify/printKey";
import type { ProviderModule } from "@/types/providerModule";

import { PROVIDER_MODULES } from "./registry";

/**
 * Langue de l'exemplaire si elle a sa propre numérotation dans ce jeu, sinon
 * `null` : ses prix sont alors ceux de toutes les autres langues.
 */
export function copyLanguageGroup(
  printKey: string | null | undefined,
  language: string | null | undefined,
): string | null {
  const lang = language?.trim().toLowerCase();
  const game = lang && parsePrintKey(printKey)?.game;
  if (!game) return null;
  const own = PROVIDER_MODULES.some(
    (module) =>
      module.printGames?.includes(game) &&
      module.catalog?.hubPacks?.some((pack) =>
        pack.ownNumberingLocales?.includes(lang),
      ),
  );
  return own ? lang : null;
}

/** Cette source peut-elle donner le prix de cet exemplaire ? */
export function quotesPrintLanguage(
  module: Pick<ProviderModule, "info">,
  printKey: string | null | undefined,
  language: string | null | undefined,
): boolean {
  const priced = module.info.pricedPrintLanguages;
  if (priced) return priced.includes(language?.trim().toLowerCase() ?? "");
  return copyLanguageGroup(printKey, language) === null;
}
