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

Écrits pour un passage unique. À supprimer une fois confirmé qu'ils ont tourné
sur la base et sur `data/` (git garde l'historique) ; ne pas les relancer sans
relire leur en-tête et prendre une sauvegarde (`pnpm db:backup`).

| Script                                        | Rôle                                                    |
| --------------------------------------------- | ------------------------------------------------------- |
| `backfill-blank-variant-plain.ts`             | Objets sans `variant` → finition plain (`DRY_RUN=1`)    |
| `backfillItemLanguage.ts`                     | Langue de chaque exemplaire, puis nouveau slug          |
| `backfillItemSetCodeExpand.ts`                | Pose `Item.setCode`, duplique les cartes inter-sets     |
| `backfillOnepieceEb05Faces.ts`                | Faces Bandai EB-05 manquantes                           |
| `seedOnepieceDonAndEb05.ts`                   | Graines DON!! + faces EB-05                             |
| `migrate-carddass-synced-sources.mjs`         | Sources Carddass vers `data/naruto/carddass/sources`    |
| `rewrite-carddass-synced-imports.mjs`         | Réécrit les imports des sources Carddass synchronisées  |
| `migrateCardsLangFirst.ts`                    | Bascule `cards/{set}/{lang}/{card}`                     |
| `migrateCatalogueSqlite.ts`                   | JSON restés à la racine des packs → `catalog.sqlite`    |
| `migrateNarutoCatalogPrintKeysSetScoped.ts`   | printKeys Naruto du catalogue, forme par set            |
| `migrateNarutoItemPrintKeysSetScoped.ts`      | printKeys Naruto des objets, forme par set              |
| `remintNarutoTitlesFromPreSetScopedBackup.ts` | Titres repris de la sauvegarde d'avant la forme par set |
| `reencode-mythos-faces.ts`                    | Faces Mythos encore en PNG/JPEG → WebP                  |
