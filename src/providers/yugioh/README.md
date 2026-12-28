# yugioh — action map

| Action             | Module                                                                                                                      |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| Provider contract  | `index.ts`                                                                                                                  |
| Pack / printKey    | `pack.ts`, `printKey.ts`                                                                                                    |
| Extract            | `extract.ts`                                                                                                                |
| Install (Scanflip) | `install/scanflip.ts`                                                                                                       |
| YGOPRODeck         | `ygoprodeck.ts`                                                                                                             |
| Séries manquantes  | `install/missingSets.ts` — TCGplayer + Fullset.fr (ADR-059)                                                                 |
| Foil               | `foil/` — zones par rareté, cadres mesurés, masques de Sync                                                                 |
| Master Duel        | `sources/masterduel.ts` — illustrations débordantes ; liens relevés dans `curated/sources/masterduel-cdn.json`              |
| Master Duel (APK)  | `foil/masterDuelKit.ts` — finitions Shine et Royal de la galerie ; `foil/overframes.ts` relie les illustrations aux tirages |
| Curated            | `curated/` — **DATA**                                                                                                       |
| CCG Trader (sets)  | `sources/ccgtrader.ts` → `shared/ccgtrader` (`ingest: none`)                                                                |

Registry id unchanged.

## Liens entre cartes

`cardRelations.ts` relie les tirages par passcode : code imprimé lu chez
YGOPRODeck, puis chez Yugipedia (toutes les langues), puis nom exact (« déduit »).

- `ygoprodeck.ts` garde aussi attribut, type, niveau, sorte et archétype.
- `sources/yugipedia.ts` relève séries, cartes citées, Matériels et decks vendus
  dans `data/yugioh/sources/yugipedia.json`. Règles du site (`Yugipedia:API`) :
  une requête par seconde, pages groupées, 30 jours de cache.
- Les decks de tournoi de YGOPRODeck ne sont pas branchés : ce point d'accès
  n'est pas dans le guide de l'API, aucune condition n'est publiée.

Contrat : [`docs/card_relations.md`](../../../docs/card_relations.md).
