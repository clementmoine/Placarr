# yugioh — action map

| Action                      | Module                                                                                                                                                                         |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Provider contract           | `index.ts`                                                                                                                                                                     |
| Pack / printKey             | `pack.ts`, `printKey.ts`                                                                                                                                                       |
| Extract                     | `extract.ts`                                                                                                                                                                   |
| Install (Scanflip)          | `install/scanflip.ts`                                                                                                                                                          |
| Install (Repaire du Dragon) | `install/repaireDuDragon.ts` : 146 scans français convenus, en dernier                                                                                                         |
| YGOPRODeck                  | `ygoprodeck.ts`                                                                                                                                                                |
| Séries manquantes           | `install/missingSets.ts` — TCGplayer + Fullset.fr (ADR-059)                                                                                                                    |
| Foil                        | `foil/` — zones par rareté, cadres mesurés, masques de Sync                                                                                                                    |
| Master Duel                 | `sources/masterduel.ts` — illustrations débordantes ; liens relevés dans `curated/sources/masterduel-cdn.json`                                                                 |
| Master Duel (APK)           | `foil/masterDuelKit.ts` — finitions Shine et Royal de la galerie ; `foil/overframes.ts` relie les illustrations aux tirages                                                    |
| Master Duel (dessins)       | `sources/masterDuelIllustrations.ts` — dessin seul de chaque carte, un fichier partagé `foil/textures/illust/<id>.webp` + index de provenance ; rôle illustration, jamais face |
| Konami (pages produit)      | `sources/konamiArt.ts` — illustrations sans cadre ; `install/konamiIllustrations.ts` les pose chez les tirages au même dessin                                                  |
| Curated                     | `curated/` — **DATA**                                                                                                                                                          |
| CCG Trader (sets)           | `sources/ccgtrader.ts` → `shared/ccgtrader` (`ingest: none`)                                                                                                                   |

Registry id unchanged.

## Liens entre cartes

`cardRelations.ts` relie les tirages par passcode : code imprimé lu chez
YGOPRODeck, puis chez Yugipedia (toutes les langues), puis nom exact (« déduit »).

YGOPRODeck ignore des tirages entiers (Magies et Pièges de DUAD, Jetons,
Compétences françaises). Une fois le catalogue installé, la Sync demande donc à
Yugipedia chaque code imprimé que rien n'atteste : le wiki redirige `DUAD-FR056`
vers la page de sa carte, qui donne aussi attribut, type, niveau et duelliste.
Les cartes conseils (`DR1`, `DP03`…) n'y ont pas de page et restent sans carte.

- `ygoprodeck.ts` garde aussi attribut, type, niveau, sorte et archétype.
- `sources/yugipedia.ts` relève séries, cartes citées, Matériels et decks vendus
  dans `data/yugioh/sources/yugipedia.json`. Règles du site (`Yugipedia:API`) :
  une requête par seconde, pages groupées, 30 jours de cache.
- Les decks de tournoi de YGOPRODeck ne sont pas branchés : ce point d'accès
  n'est pas dans le guide de l'API, aucune condition n'est publiée.

Contrat : [`docs/card_relations.md`](../../../docs/card_relations.md).
