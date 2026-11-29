# lorcanatcg — action map

| Action              | Module                                                                                                  |
| ------------------- | ------------------------------------------------------------------------------------------------------- |
| Provider contract   | `index.ts`                                                                                              |
| Catalogue Extract   | `extract.ts` (orchestrator)                                                                             |
| Unity / foil dump   | `extract/{unityApk,unityNode,shaders,materials,textures,unityRevision}.ts`                              |
| Unity fixtures      | `unity/`                                                                                                |
| Scrape              | `scrape/{cards,officialSite,officialSiteApply,officialSiteSpoilers,officialCatalogFill,lorcastFill}.ts` |
| Sources             | `sources/{lorcards,setLogos,promoSeries}.ts`                                                            |
| Pipeline / web dump | `pipeline/{index,dumpWeb}.ts`                                                                           |
| Index store         | `indexStore.ts`                                                                                         |
| Curated             | `curated/` — **DATA**                                                                                   |

Registry id: `lorcanatcg` (unchanged). Soft-nest: `providers/lorcana/lorcanatcg/`.
