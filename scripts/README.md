# scripts/

Outils de développement. La seule surface produit reste l'admin web et le
worker (voir CLAUDE.md) : rien ici n'est nécessaire au fonctionnement de
l'app, sauf le worker et ses aides. Lancer un script TypeScript avec
`pnpm exec tsx scripts/<nom>.ts`. Ces scripts gardent `process.env` et
`console`, contrairement à `src/`.

Classement établi le 9 décembre 2026 (lot G de
`docs/backlog/2026-12-09-audit-global-fiabilite-maintenabilite.md`).

## Lancés par `package.json`

| Script                                              | Commande                                 |
| --------------------------------------------------- | ---------------------------------------- |
| `backgroundWorker.ts`                               | `pnpm worker`, `pnpm worker:catalog`     |
| `superviseDevWorker.ts` (+ `…Logic`, `workerDrain`) | `pnpm worker:dev`, `pnpm dev`            |
| `with-dev-node.sh`                                  | `pnpm dev` (Node 26 épinglé)             |
| `copy-ort-wasm.mjs`                                 | `pnpm models:ort` (avant `dev`, `build`) |
| `record-all-barcode-fixtures.ts`                    | `pnpm test:record:all`                   |
| `providerMappingAudit.ts`                           | `pnpm providers:audit:mapping`           |

## Outils récurrents (à la demande)

| Script                                                        | Rôle                                                                  |
| ------------------------------------------------------------- | --------------------------------------------------------------------- |
| `providerItemAudit.ts`                                        | Audit des sources sur des objets réels de la collection               |
| `auditCatalogueMissingArt.ts`                                 | Cartes du catalogue sans face locale (admin « sans image »)           |
| `measureFoilAccent.ts` (+ `…Page.ts`)                         | Règle les ajouts CSS Pokémon sur le shader du client (`CHROME_PATH`)  |
| `auditFusionWorldFoilDump.ts`                                 | Plaques foil Fusion World présentes sur disque                        |
| `auditNarutoCatalogueSurfaces.ts`                             | Promos et libellés erronés du catalogue Naruto Carddass               |
| `auditNarutoFrPhantoms.ts`                                    | Numéros FR Carddass vus seulement sur le site, jamais imprimés        |
| `buildTitleIdfIndex.ts`                                       | Reconstruit l'index IDF des titres                                    |
| `runIdentifyRebuild.ts`                                       | Reconstruit les index d'identification visuelle d'un pack             |
| `runPokemonPaperFaces.ts`                                     | Densifie les faces papier Pokémon                                     |
| `rebuildNarutoIndex.ts`                                       | Reconstruit `data/naruto/carddass/catalog.sqlite` depuis le disque    |
| `refreshSealedPackCompositions.ts`                            | Réinstalle les compositions de boosters scellés                       |
| `refreshSealedPrices.ts`                                      | Remplit `priceCents` sur les index scellés                            |
| `extractFusionWorld{Faces,FoilTextures,Masks,Shaders}.ts`     | Extraits Fusion World depuis le staging CDN                           |
| `pullApkFromDevice.ts`                                        | Récupère les APK installés sur un Android branché (`ADB_PATH`)        |
| `verifyApkSignature.ts`                                       | Vérifie la signature des APK sur disque                               |
| `installNarutocardjpFaces.ts`                                 | Installe les faces naruto-card.jp après `narutocardjpBrowserFetch.py` |
| `narutocardjpBrowserFetch.py`                                 | Préchargement navigateur de naruto-card.jp                            |
| `facebookNarutoGroupDig.mjs`                                  | Fouille du groupe Facebook « Naruto Collection France »               |
| `harvest-coleka-quotations.ts`, `harvest-coleka-tcg-deals.ts` | Cotes Coleka (`COLEKA_COOKIE`)                                        |
| `render-naruto-fr-finishes-wip.ts`                            | Régénère `fr-finishes-wip.md`                                         |
| `extractDonCardlist.py`                                       | Extrait la liste des cartes DON!! (One Piece)                         |
| `deleteChecklistMissing.ts`                                   | Supprime les objets d'une check-list « non possédés » (destructif)    |

## Modèles 3D

| Script                           | Rôle                                    |
| -------------------------------- | --------------------------------------- |
| `build-psvita-cartridge.mjs`     | Assemble le GLB de la cartouche PS Vita |
| `export-cartouche-cartridges.gd` | Export Godot des modèles de cartouche   |

## Migrations et rattrapages ponctuels

Aucun. Un script écrit pour un passage unique est supprimé une fois passé
(git garde l'historique) : les 13 qui restaient l'ont été le 13 décembre 2026. Un outil qui reste utile s'intègre dans l'app (admin + worker), pas en
ligne de commande : il n'y a pas d'outil en ligne de commande en prod.
