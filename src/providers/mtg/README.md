# mtg — action map

| Action             | Module                                                               |
| ------------------ | -------------------------------------------------------------------- |
| Provider contract  | `index.ts`                                                           |
| Pack / printKey    | `pack.ts`, `printKey.ts`                                             |
| Extract            | `extract.ts`                                                         |
| Harvest (Scryfall) | `harvest/{seedFromScryfall,scryfallBulk,fillScryfallFaces}.ts`       |
| CDN art ledger     | `artUrls.ts` + `curated/art-urls.json`                               |
| Densify Sync       | `scryfall-faces` → `art.scryfall.*` (shop faces: `--mtgcards-faces`) |
| Catalogue browse   | `catalogueBrowse.ts` (local face ‖ Scryfall CDN soft-fill)           |
| Finishes           | `finishes.ts`                                                        |
| Foil masks         | `underprint/` (étape `foil-masks`)                                   |
| Curated            | `curated/` — **DATA**                                                |
| CCG Trader (sets)  | `sources/ccgtrader.ts` → `shared/ccgtrader` (`ingest: none`)         |

Registry id unchanged.

## Masques de foil

`underprint/` lit les masques officiels de Magic Online (clair = brillant) :
`mtgoClient.ts` (version en cours), `cardData.ts` (numéro Magic Online →
illustration), `frameCatalogue.ts` (`frame.db`), `maskPlan.ts` (quels calques,
ou un refus), `composeMask.ts`, `syncUnderprints.ts` (étape `foil-masks`),
`maskLedger.ts` (lu par `finishes.ts`). Preuves, comptes et familles laissées
de côté : [`docs/backlog/2026-12-27-masques-magic.md`](../../../docs/backlog/2026-12-27-masques-magic.md).

## Liens entre cartes

`cardRelations.ts` relie les tirages par `oracle_id`. Trois relevés, écrits par
la Sync dans `data/mtg/sources/` :

- `scryfall-relations.json` (`harvest/relationsSource.ts`) : pris au passage dans
  le fichier `all_cards` déjà lu ;
- `scryfall-characters.json` (`harvest/artCharacters.ts`) : personnages vus sur
  les illustrations, d'après les tags de la communauté ;
- `mtgjson-decks.json` (`harvest/mtgjsonDecks.ts`) : decks officiels imprimés, un
  fichier par deck, lu une seule fois. La première Sync en lit environ 1 070
  (un quart d'heure).

Contrat : [`docs/card_relations.md`](../../../docs/card_relations.md).
