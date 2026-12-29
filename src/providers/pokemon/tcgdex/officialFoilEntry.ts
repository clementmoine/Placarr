/**
 * Le client de l'éditeur connaît-il cette carte ? Son masque, ou son absence de
 * masque, fait alors foi : la Sync n'y pose rien de calculé.
 */
import "@/effects/pokemon/cardFoilIndex";
import {
  paperCard,
  resolveLiveBundleForPrintKey,
} from "@/effects/pokemon/resolveEffect";

export function hasOfficialFoilEntry(printKey: string, lang: string): boolean {
  const bundle = resolveLiveBundleForPrintKey(printKey, lang);
  return bundle !== null && paperCard(bundle) !== null;
}
