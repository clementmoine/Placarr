/** Carte TCG Live (`sm5_en_080`) → tirage du catalogue qui la porte. */
import "@/effects/pokemon/liveCardsIndex";
import "@/effects/pokemon/cardFoilIndex";
import { resolveLiveBundleForPrintKey } from "@/effects/pokemon/resolveEffect";

const LANGS = ["en", "fr"] as const;
/** La même carte dans toutes les langues : `sm5_en_080` → `sm5_080`. */
const card = (bundle: string) => bundle.replace(/_[a-z]+_(?=[^_]+$)/, "_");

export function listLiveBundles(
  prints: readonly {
    printKey: string;
    names: Partial<Record<string, string>>;
  }[],
  bundles: ReadonlySet<string>,
): Map<string, string> {
  const wanted = Map.groupBy(bundles, card);
  const found = new Map<string, string>();
  for (const { printKey, names } of prints) {
    const lang = LANGS.find((candidate) => names[candidate]);
    if (!lang) continue;
    // Sans titre : une carte trouvée par son nom seul n'est pas ce tirage.
    const bundle = resolveLiveBundleForPrintKey(printKey, lang);
    for (const same of (bundle && wanted.get(card(bundle))) || []) {
      if (!found.has(same)) found.set(same, printKey);
    }
  }
  return found;
}
