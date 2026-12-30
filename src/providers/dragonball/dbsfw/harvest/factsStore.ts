/**
 * Lecture des faits Fusion World récoltés sur les fiches détaillées.
 *
 * `data/dragonball/fw/facts.json` porte ce que la liste de cartes ne dit pas :
 * rareté, type, couleur, coût, puissance, traits et le texte de la carte —
 * **1 919 fiches** relevées le 2026-08-19 sur les 1 927 numéros distincts du
 * pack. Une carte jamais sortie hors du Japon (`E-91`, `FP-084`…) répond 200
 * avec un gabarit vide sur le site anglais : sa fiche est lue sur le site
 * japonais et porte `lang: "ja"`.
 *
 * Module séparé du récolteur exprès : celui-ci tire le client HTTP, alors que
 * lire le fichier n'a besoin que de `fs`.
 */
import { createFactsStore } from "@/providers/shared/cardCatalogue/factsStore";

import type { DbsFwCardDetail } from "../parse/cardDetail";

const store = createFactsStore<DbsFwCardDetail>({
  packSegments: ["dragonball", "fw"],
  /*
    `FB01-045_p1` est une autre illustration de `FB01-045` : même fiche, même
    texte, donc le suffixe tombe.
  */
  keyFor: (setCode, number) =>
    `${setCode}-${number}`.replace(/[-_]p\d+$/i, "").toUpperCase(),
});

export const resetDbsFwFactsCache = store.resetCache;
export const dbsFwFactsFor = store.factsFor;
