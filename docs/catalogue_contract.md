# Contrat catalogue — une base, zéro désync

> Vivant. Companion : [provider_supply_modes.md](provider_supply_modes.md), [data-layout.md](data-layout.md), [card_pack_contract.md](archive/card_pack_contract.md).
> Audits : [catalogue_sources_underexploited.md](catalogue_sources_underexploited.md), [catalogue_printkey_lang_audit.md](archive/catalogue_printkey_lang_audit.md), [catalogue_non_tcg_provider_audit.md](archive/catalogue_non_tcg_provider_audit.md).

## Règle d’or

**Un seul corpus d’identité par pack** (sqlite), lu pour :

- admin Catalogue,
- checklists,
- ajout d’items / recherche print.

Valable pour **tous** les packs TCG (Pokémon, Lorcana, DBS, One Piece, Naruto, MTG, YGO…), pas seulement Pokémon / Lorcana.

Interdit : JSON admin d’un côté et sqlite checklist de l’autre ; `printKey` Live-stem d’un côté et `game:set-num` de l’autre pour la **même** tuile d’identité.

Les dumps Live / Unity restent des **sources d’assets** (foil, textures) — pas une deuxième vérité d’énumération.

## Cycle de vie

```
Sources (API, CDN, scrape, archive, curated)
  → fetch si hash distant ≠ ledger
  → staging/ (transit)
  → promote exhaustif → sqlite + data/<pack>/ (formats optimisés)
  → ledger { artefactId, contentHash, promotedAt }
  → purge octets staging
```

Sync suivant : même hash → **0 re-download** même si staging vide.

## Stockage

| Couche                                          | Rôle                                                                                           |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Sqlite SSOT                                     | `prints` / `print_titles` / assets / produits ; faits **langués + provenance**                 |
| `data/<pack>/cards/`…                           | Octets locaux (WebP…) quand conservation requise                                               |
| URL distante                                    | OK **seulement** si source **durableCdn** (trait host / provider)                              |
| Staging                                         | Jamais vérité ; consommé puis purgé                                                            |
| `cards-index.json`                              | **Plus écrit** — identité = sqlite ; Kayou sidecar (lenticular) → `pack_documents.cards-index` |
| `products-index.json`                           | **Plus écrit** par défaut — projection legacy optionnelle                                      |
| `locale-specific-faces.json`                    | Remplacé par table `locale_specific_faces` dans `catalog.sqlite`                               |
| `appearances.json` / `facts-ja.json` (Carddass) | Remplacés par `pack_documents`                                                                 |
| `tcgdex-set-logos.json` (Pokémon)               | Remplacé par `pack_documents.tcgdex-set-logos`                                                 |
| `set-logos.json` (Lorcana)                      | Remplacé par `pack_documents.lorcana-set-logos`                                                |

Projections **supprimées du disque** (2026-09-22+) : `products-index.json`, `locale-specific-faces.json`, Carddass `appearances` / `facts-ja`, DBS `facts.json`, **`cards-index.json`**.

### Staging — promote → ledger → purge

Ledger durable : `data/<pack>/logs/catalog-ingest-ledger.json` (jamais sous `staging/`).

| Pack                       | Artefact                                                                              | Hash                                                                                                                                                                                                        | Après promote                                                                                                                                                                                                                                                                                                                                          |
| -------------------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| MTG                        | `scryfall:all_cards`                                                                  | Scryfall `updated_at`                                                                                                                                                                                       | Purge bulk staging ; sync suivant = meta seule si frais                                                                                                                                                                                                                                                                                                |
| Pokémon Live               | `cdn-bundle-versions.json.gz` + `catalog-ingest-ledger.json` sous `logs/`             | Hash128 manifeste (cartes + shaders/attack) ; fingerprint manifests ; Malie revision fingerprint ; APK `versionCode` ; Coleka McDo `observed\|branch\|set\|lang\|count` ; TCG Cards `sha256(products.json)` | Après extract OK → promote assumed→verified → purge `cdn-bundles` / `cdn-manifests` / `malie-databases` / `.apk` / `apk-store-meta` staging / **`config-cache`** ; inventaire Malie + catalogue compact + **`logs/apk-store-meta.json`** durables ; Coleka McDo + **pkmcards-products** ; Simey → `foil/simey/` ; cold-start = Malie + CDN epoch probe |
| Lorcana                    | `catalog-ingest-ledger.json` + `logs/lorcards-products/` + `logs/apk-store-meta.json` | TCG Cards `sha256(products.json)` ; APK `versionCode` ; `lorcana:official-site`                                                                                                                             | Après Sync OK → purge `lorcards-products` staging / `.apk` / `unity-data` ; logos → `pack_documents.lorcana-set-logos` ; cold-start = store APK + API logos + scrape                                                                                                                                                                                   |
| DBS CG / FW                | ledger + `logs/dbscards-products/`                                                    | TCG Cards hash ; `dbs-cg:arena-clone` (git HEAD)                                                                                                                                                            | Purge `dbscards-products` + arena clone après promote ; digs `tts` / Chitoro inchangés                                                                                                                                                                                                                                                                 |
| One Piece                  | ledger + `logs/opecards-products/` + `logs/punk-records/`                             | TCG Cards hash ; `onepiece:punk-records`                                                                                                                                                                    | Purge `opecards-products` + `punk-records` staging après seed                                                                                                                                                                                                                                                                                          |
| MTG                        | ledger + `logs/mtgcards-products/`                                                    | `scryfall:all_cards` (`updated_at`) ; TCG Cards hash                                                                                                                                                        | Purge bulk Scryfall + `mtgcards-products` staging                                                                                                                                                                                                                                                                                                      |
| YGO                        | ledger + `logs/ygoprodeck/` + `logs/scanflip/`                                        | `yugioh:ygoprodeck-tcg` ; `yugioh:scanflip-fr` ; TCG Cards                                                                                                                                                  | Purge staging JSON après install faces                                                                                                                                                                                                                                                                                                                 |
| Naruto Kayou / DCD / Drive | ledger                                                                                | `kayou:*` ; `faces:*` ; `drive:naruto-ccg`                                                                                                                                                                  | Purge digs valorisés ; face-gap digs (Suruga, Mercari, …) inchangés                                                                                                                                                                                                                                                                                    |
| Carddass                   | `drive:naruto-ccg`                                                                    | `observed\|folderId` curated                                                                                                                                                                                | Purge `staging/naruto-ccg-drive` après install faces OK                                                                                                                                                                                                                                                                                                |

`--force` contourne le ledger. Digs face-gap / staging non mappé : **ne pas purger** tant que non valorisés.

## Identité et langue

- `printKey` = identité (voir audit printKey×langue).
- Titre, face, prix = faits `(lang, provenance[, source])`.
- Demande locale → préférer faits de cette langue ; borrow = provenance explicite.

### `printed`

Fait **langué / canal** sur le tirage (`PrintCandidate.printed`, tuile admin, colonne sqlite quand le pack l’a) :

| Valeur        | Sens                                                                    |
| ------------- | ----------------------------------------------------------------------- |
| omis / `true` | Carton collectible (checklist, shelf, search)                           |
| `false`       | Pas de papier dans ce canal (jamais édité, digital-only, série annulée) |

Surfaces :

- **Admin** : énumère **tout** (`listSetPrints({ includeUnprinted: true })`) + filtre UI Tout / Imprimées / Non imprimées.
- **Checklist / shelf / search** : défaut `includeUnprinted: false` → `printed !== false` seulement.

Même règle pour tous les TCG (Carddass non éditées, Pokémon Pocket `tcgp`, etc.). Interdit une deuxième liste magique hors ce booléen.

## Durabilité d’accès

À l’ingest d’URL : résoudre la source →

- **durableCdn** → pointer distant OK ;
- sinon → **conservation locale** obligatoire.

Module partagé : [`src/providers/shared/catalogDurableCdn.ts`](../src/providers/shared/catalogDurableCdn.ts).

## Staging

Pattern ledger : [`src/providers/shared/catalogIngestLedger.ts`](../src/providers/shared/catalogIngestLedger.ts) (généralise l’idée `bundleLedger` Pokémon).

Après promote réussi d’un artefact : enregistrer le hash puis **supprimer** le fichier staging correspondant.

## Exploitation

| Surface                     | Lecture                                                                                                                                       |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Admin browse                | Même énumération identité (`listSetPrints` / browse sqlite) avec `includeUnprinted: true`                                                     |
| Checklist / `listSetPrints` | Même sqlite, `includeUnprinted: false` (filtre `printed`)                                                                                     |
| Ajout / `searchPrints`      | Même sqlite, masque `printed: false`                                                                                                          |
| Scellés                     | Tables `products` / `product_contents` dans le **même** `catalog.sqlite` (jointures printKeys) ; `products-index.json` projection optionnelle |

Test de garde : [`catalogContract.test.ts`](../src/providers/shared/catalogContract.test.ts) — durableCdn, ledger purge, **checklist ⊆ admin**, **admin − checklist ⊆ printed:false**.

**Pokémon :** identité = `catalog.sqlite` (TCGdex) ; dump Live / foil = `live.sqlite` (frère, pas une deuxième identité).

## Cold-start (wipe `data/` + Sync)

Catalogue Sync reconstruit le corpus **sans** snapshot local, moyennant délai réseau :

- Scrapes / API / CDN / Malie / store APK / logos TCGdex → staging → promote → ledger → purge.
- Pokémon Live CDN : **Malie** (inventaire + `live.sqlite`) + **epoch probe** (buckets datés) — plus de dig `config-cache` ; meta store sous `logs/apk-store-meta.json`.
- Client du jeu (ADR-026) : avant toute Sync catalogue et toute Extract,
  l'étape commune `ensurePackClient` appelle `catalog.ensureClient` du pack —
  APK du store pour Lorcana / Pokémon Live (`apkStoreClient`), client
  GUS/Xsolla pour Fusion World. Téléchargement seulement si la version
  change ; les pipelines lisent le client posé, ils ne le téléchargent pas.
- Hors Sync : `uploads/`, le DAT No-Intro
  (`NOINTRO_DAT_PATH`), pipelines non-catalogue (icollect / LaunchBox…).

## Autonomie — critère de fin

Le catalogue n’est **pas** fini quand tous les packs sont branchés à la main.
Il l’est quand l’app, depuis les **sources vivantes déjà câblées**, détecte
et intègre (ou propose) le nouveau contenu **sans** edit core ni curated
par nouveauté.

```
Source vivante (API / cardlist / CDN / *cards.fr / punk-records / …)
  → Sync (auto si catalogLifecycle=living + stale)
  → delta vs sqlite SSOT
  → insert (source autoritaire) ou propose (source incertaine)
  → même base → search / checklist / admin
```

| Mode source           | Exemples                                                     | Comportement                                                 |
| --------------------- | ------------------------------------------------------------ | ------------------------------------------------------------ |
| **Autoritaire**       | TCGdex, Bandai cardlist, Scryfall, punk-records, LorcanaJSON | Sync **insert** dans la sqlite pack                          |
| **Éphémère / marché** | Coleka, Suruga, shops                                        | Faces/prix → ledger local ; identité seulement si corroborée |
| **Fermée**            | Carddass, 疾風伝, Leclerc ops passées (`finished`)           | Pas d’auto-sync ; densification manuelle / ledgers OK        |

**Wiring** (registry / hub / effects) = bootstrap d’un **nouveau jeu**.
**Croissance** (nouveaux sets / cartes / scellés / faces) = Sync seul — garde
`localTcgWiring.test.ts` + [tcg_new_pack.md](tcg_new_pack.md).

### Surface Sync TCG (tous les packs)

Un Sync **manuel** (admin Catalogue / extract) doit, dès qu’une source est
câblée, enrichir **la même** sqlite pack avec :

| Surface          | Exemples                                            |
| ---------------- | --------------------------------------------------- |
| Sets / chapitres | harvest → `listPrintSets` / `catalogueSetCodes`     |
| Cartes + noms    | seed / API / scrape → `prints` / `print_titles`     |
| Faces / dos      | CDN, cardlist, curated → `data/<pack>/cards/`       |
| Effets foil      | dump web / Unity / shaders → `foil/` + `effectPack` |
| Produits scellés | `*cards.fr`, TCG Cards, packshots → `products`      |
| Compositions     | `product_contents` / `products-contents.json`       |

Pas d’opt-out produits : admin Sync et lancement automatique font la même
surface. `--skip` ne sert qu’à la **reprise** (steps déjà terminés d’un job).

Inventaire des sources encore sous-exploitées :
[catalogue_sources_underexploited.md](catalogue_sources_underexploited.md).

- **Découverte barcode** (hors TCG) : confirm → promote **dans la même** base
  catalogue — backlog P3, pas un silo parallèle.

## Face choice

Priorités source (`faceChoice`) = **provider only**. Core reste agnostique pour les étagères classiques.

## Crosswalk de sets — sources de faces ↔ sets du pack

Décision : [ADR-027](ADR.md). Module partagé :
[`src/providers/shared/setCrosswalk/`](../src/providers/shared/setCrosswalk/).

Une source de faces / métadonnées ne se rattache plus au pack par alias écrit
à la main : à sa Sync, elle publie un **index** (sets + cartes : numéro
imprimé, titre, clé propre — fichier scan, slug — et lien profond), et
`learnSetCrosswalk` décide par **contenu attesté** (même numéro, même titre).
Résultat persisté : `data/<pack>/sources/<source>-set-crosswalk.<lang>.json`
(liens avec score, base `content` / `hint`, date, lien ; cartes avec leur clé
source ; confrontation aux alias curés sous `curated`).

| Règle                                                      | Pourquoi                                                       |
| ---------------------------------------------------------- | -------------------------------------------------------------- |
| Lien set ↔ set : ≥ 3 cartes et ≥ moitié du plus petit set  | une coïncidence de deux cartes ne fait pas un set              |
| Numéro comparé avec son préfixe (`H1` ≠ `1`)               | holos Aquapolis, promos `SM01`                                 |
| Titre égal ou prolongé par mots entiers                    | `Arcanin` / `Arcanin Niv. 53` ; jamais `Mew` / `Mewtwo`        |
| Dans un set prouvé : même numéro + même premier mot        | conventions (`Téracristal EX` / `-ex`, `Escouade` / `GX`)      |
| Carte ambiguë (deux sets, deux tuiles) → rien              | absence honnête > faux positif                                 |
| Alias curé / abréviation = indice, jamais preuve           | `sv` (pkmcards) couvre deux sets ; `basep`→`WBP` était faux    |
| Set source surtout fait d'autre chose (réimpressions) cède | « Pack Récompense » PokéCardex (747 cartes) ne prend pas `mee` |

Brancher une source : construire son index, appeler `learnSetCrosswalk`
(indices facultatifs), persister avec `writeSetCrosswalk`, puis lire la clé
source par carte (`crosswalkCardForPrint` / `crosswalkCardForSourceKey`). Le
core et `shared/` ne nomment aucune source.

### Pokémon (2026-11-28)

Branché sur PokéCardex (`scrape/pokecardex/seriesIndex.ts` : bloc SEO
rendu serveur de `/series` et `/series/<CODE>`, fichier scan = rang dans la
liste, relu au-delà de 30 jours) et pkmcards (`scrape/pkmcards/crosswalk.ts` :
groupes abréviation + série tirée du slug). Orchestration :
`scrape/setCrosswalks.ts`, appelé par la récolte des faces papier.

Mesure sur les données du 2026-11-28 (simulation, rien téléchargé) :

| Source     | Avant                | Après                                                                                                                                                                                     |
| ---------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PokéCardex | 1 833 cartes visées  | 2 372 ; 191 liens, 19 970 cartes attestées ; 470 cartes FR sans image gagnent une face, 0 perdue                                                                                          |
| pkmcards   | 8 950 tuiles placées | 16 089 ; 7 106 cartes FR sans image gagnent une face ; 2 perdues : `sm12/083` (faute « Slenénox » chez pkmcards) et `sm6/130` (l'ancien code y aurait posé Noadkoko d'Alola sur Dianthéa) |

Alias curés de `pokecardex-series.json` confrontés au contenu :

| Cas                                                              | Alias                                                                                                  | Suite                                                                                                            |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| Confirmés (redondants, gardés comme indices et repli cold start) | `col1`, `smp`, `pop1-4`, `pop7`, `pop9`, 21 kits `tk-*`, et `dpp` / `hgssp` / `np` (appris sans alias) | rien à écrire pour un nouveau set                                                                                |
| Contredit                                                        | `basep`→`WBP` : le contenu dit `PRWC` (25 cartes, score 0,96)                                          | le contenu l'emporte ; les faces `fr/basep/*/art.pokecardex.jpg` prises sur WBP sont re-téléchargées depuis PRWC |
| Non attestés (exceptions justifiées)                             | `pop5`, `pop6`, `pop8`                                                                                 | pas de titre FR au catalogue : rien à comparer, inertes pour l'étagère FR                                        |

Les fichiers scan changent aussi pour `col1` / `dp7` (cartes `SL*` / `SH*` :
`CL/96`, `SF/104` au lieu de `CL/SL1`) et pour `sm7.5`, `sm115`, `det1`
(dossiers canoniques `SM75`, `SM115`, `DPK` que PokéCardex référence
lui-même, au lieu de l'abréviation TCGdex).
