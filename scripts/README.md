# scripts/

Outils de développement. La seule surface produit reste l'admin web et le
worker (voir CLAUDE.md) : rien ici n'est nécessaire au fonctionnement de
l'app, sauf le worker et ses aides. Lancer un script TypeScript avec
`pnpm exec tsx scripts/<nom>.ts`. Ces scripts gardent `process.env` et
`console`, contrairement à `src/`.

Classement établi le 9 décembre 2026 (lot G de
`docs/backlog/2026-12-09-audit-global-fiabilite-maintenabilite.md`), revu le
19 décembre : les outils déjà couverts par une Sync, un Extract ou l'admin
sont supprimés (identification, faces papier Pokémon, index Naruto, kit foil
Fusion World, scellés, signature APK, cartes sans image, faces
naruto-card.jp), l'index IDF des titres devient un job lancé depuis
l'admin (onglet Rafraîchir), et les contrôles des surfaces FR Naruto
Carddass passent dans le journal de la Sync (étape `index`) ; la Sync Fusion World
rejoue d'elle-même une étape du kit foil dont les fichiers ont disparu, et
les offres Coleka sont récoltées par la Sync de chaque pack qui les déclare
(ADR-056) ; l'audit des sources sur des objets réels est un job lancé
depuis l'admin (onglet Providers).

## Lancés par `package.json`

| Script                                              | Commande                                               |
| --------------------------------------------------- | ------------------------------------------------------ |
| `backgroundWorker.ts`                               | `pnpm worker`, `pnpm worker:catalog`                   |
| `superviseDevWorker.ts` (+ `…Logic`, `workerDrain`) | `pnpm worker:dev`, `pnpm dev`                          |
| `with-dev-node.sh`                                  | `pnpm dev` (Node 26 épinglé)                           |
| `copy-ort-wasm.mjs`                                 | `pnpm models:ort` (avant `dev`, `build`)               |
| `record-all-barcode-fixtures.ts`                    | `pnpm test:record:all`                                 |
| `providerMappingAudit.ts`                           | `pnpm providers:audit:mapping`                         |
| `auditImageRoles.ts`                                | `pnpm images:audit`                                    |
| `db/backup.ts`, `db/restore.ts`, `dev-testdb.sh`    | `pnpm db:backup`, `pnpm db:restore`, `pnpm dev:testdb` |

## Outils de poste de dev (à la demande, hors prod)

| Script                                | Rôle                                                                                                 |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `measureFoilAccent.ts` (+ `…Page.ts`) | Règle les ajouts CSS Pokémon sur le shader du client (`CHROME_PATH`)                                 |
| `pullApkFromDevice.ts`                | Récupère les APK installés sur un Android branché (`ADB_PATH`)                                       |
| `narutocardjpBrowserFetch.py`         | Préchargement navigateur de naruto-card.jp (les Extract installent)                                  |
| `facebookNarutoGroupDig.mjs`          | Fouille du groupe Facebook « Naruto Collection France »                                              |
| `harvest-coleka-quotations.ts`        | Cotes premium Coleka de Naruto Carddass (`COLEKA_COOKIE`, POST `action=update` : hors Sync, ADR-056) |
| `render-naruto-fr-finishes-wip.ts`    | Régénère `fr-finishes-wip.md`                                                                        |
| `extractDonCardlist.py`               | Extrait la liste des cartes DON!! (One Piece)                                                        |
| `surveyObjectPresentation.ts`         | Relevé du moteur de présentation (ADR-048), lecture seule                                            |

## Modèles 3D

| Script                           | Rôle                                                                  |
| -------------------------------- | --------------------------------------------------------------------- |
| `build-psvita-cartridge.mjs`     | Assemble le GLB de la cartouche PS Vita                               |
| `build-neogeo-cartridge.mjs`     | Assemble le GLB de la cartouche Neo Geo AES (STL vérifié par SHA-256) |
| `export-cartouche-cartridges.gd` | Export Godot des modèles de cartouche                                 |
| `export-cartouche-consoles.gd`   | Export Godot des modèles de consoles                                  |
| `pack-console-models.mjs`        | Un GLB par console (textures intégrées)                               |
| `render-console-thumbnails.gd`   | Rend les miniatures PNG des consoles                                  |
| `console-thumbnails-webp.mjs`    | Miniatures PNG → WebP détourés                                        |

## Migrations et rattrapages ponctuels

Aucun. Un script écrit pour un passage unique est supprimé une fois passé
(git garde l'historique) : les 13 qui restaient l'ont été le 13 décembre 2026. Un outil qui reste utile s'intègre dans l'app (admin + worker), pas en
ligne de commande : il n'y a pas d'outil en ligne de commande en prod.
