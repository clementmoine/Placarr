# dbscg — action map

| Action                  | Module                                                       |
| ----------------------- | ------------------------------------------------------------ |
| Provider contract       | `index.ts`                                                   |
| Extract                 | `extract.ts`                                                 |
| Search                  | `search.ts`                                                  |
| Identity                | `identity.ts`                                                |
| Print facts             | `facts.ts`                                                   |
| Index store             | `indexStore.ts`                                              |
| Disk / faces            | `disk/`                                                      |
| Harvest / masters facts | `harvest/`                                                   |
| Install                 | `install/{arena,curated}.ts`                                 |
| Parse                   | `parse/cardlist.ts`                                          |
| Scrape                  | `scrape/`                                                    |
| Pipeline                | `pipeline/index.ts`                                          |
| Curated                 | `curated/` — **DATA**                                        |
| CCG Trader (sets)       | `sources/ccgtrader.ts` → `shared/ccgtrader` (`ingest: none`) |

Registry id: `dbscg` (unchanged). Soft-nest: `providers/dragonball/dbscg/`.
