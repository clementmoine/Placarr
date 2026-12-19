# dbsjcc — action map

| Action            | Module                                                                           |
| ----------------- | -------------------------------------------------------------------------------- |
| Provider contract | `index.ts`                                                                       |
| Pack / printKey   | `pack.ts`, `printKey.ts`                                                         |
| Extract           | `extract.ts`                                                                     |
| Harvest           | `harvest/{carddassFr,nikitaDbc,nikitaBack,chitoroshop,hatatoy,deckcardmania}.ts` |
| Install           | `install/{carddassFr,nikitaJa,chitoroshopJa,hatatoyJa,deckcardmania}.ts`         |
| Parse             | `parse/{dbzcollection,nikitaDbc}.ts`                                             |
| Scrape / fold     | `scrape/dbzcollection.ts`                                                        |
| Curated           | `curated/` — **DATA**                                                            |

Registry id: `dbsjcc` (unchanged).

## dbzcollection.fr

Depuis décembre 2026, une page série par set : `/catalogue/serie.php?id=<ids>`
(lecteur commun `../shared/dbzcollection/site.ts`). Les stats TCG et le
pouvoir caché n'y sont plus : ils viennent des fiches AJAX 2v2 archivées
(`harvest/dbzcollectionArchive.ts`, jamais réécrites). Les groupings Super
sans archive sont épinglés dans `curated/sources/dbzcollection-groupings.json`.
Détail et avant/après : audit du 9 décembre, lot D, point 6.
