# Audit Lorcana de bout en bout — 2026-12-21 (nuit du 20 au 21)

Audit en lecture seule : aucune Sync ni aucun job lancé, rien d'écrit en base,
dans `data/` ni dans le code. Mesures faites le 2026-12-20 vers 22 h 40 sur :

- `data/lorcana/catalog.sqlite`, ouvert en lecture seule (`file:…?mode=ro`) ;
- `data/lorcana/logs/` : `last-run.json`, `foil-extract.log`, ledgers ;
- Postgres (`docker compose exec -T db psql -U placarr -d placarr`, `SELECT`
  seulement) ;
- serveur de dev local (`GET /api/prints`, `GET /assets/lorcana/…`) ;
- sources publiques en ligne, lues dans le navigateur : LorcanaJSON, API
  Lorcast, API catalogue officielle Ravensburger, sitemap disneylorcana.com.

`pnpm vitest run src/providers/lorcana src/effects/lorcana` : **44 fichiers,
542 tests, tous verts**.

## En bref

La ligne est branchée de bout en bout : registre, Sync, index sqlite,
recherche (nom, `36/P2`, `12/204`), lookup par `printKey`, check-list par set
et par série promo, faces servies, foil, prix. Les cartes possédées sont
cotées à **99,5 %** (939 sur 944). Ce qui manque :

1. **Environ 25 promos imprimées absentes du catalogue.** L'API officielle les
   publie (CC2 en entier, C2 11–14 et 19–20, DIS 5 et 9–13, P4 1, Coconut
   25–30), mais le contrat interdit à cette source de créer un tirage.
2. **Les faces sont rangées en double**, avec 3,6 Go en trop. La Sync écrit
   `cards/{set}/{lang}/…`, hors contrat. L'URL servie lit d'abord l'autre copie
   (`cards/{lang}/{set}/…`), figée depuis octobre et qui masque les
   corrections.
3. **Clé `lorcana:p2-36` périmée dans `curated/`.** La carte existe maintenant
   sous la clé `lorcana:1-36-p2`. L'attestation Glitter est ignorée, et les
   5 puzzles pointent vers un tirage qui n'existe pas.
4. **Les 124 scellés CardNexus portent des données fausses.** Tous sont
   étiquetés `de` alors que leurs noms sont en anglais. Leurs prix sont
   aberrants (booster TFC à 100 €, deck à 1 000 €). Leurs liens de provenance
   renvoient 404, et c'est aussi le cas des 1 781 cotes de cartes CardNexus.
5. **Le site officiel n'a rien rendu à la dernière Sync** (0 page, 0 SKU).
   Corrigé dans le code le 19 décembre (`5e080f826`), après la Sync du 17. Le
   correctif n'est pas encore passé en Sync. 16 SKU de
   `curated/products-contents.json` attendent cette source.

---

## 1. Câblage (ce qui est bien branché)

| Élément                      | État                                                                                                                                                                                                                        | Preuve                                                                          |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Registre                     | 5 modules : `lorcanatcg` (propriétaire du catalogue), `lorcanajson` (enrichissement), `lorcast`, `lorcanagg`, `lormarket` (prix)                                                                                            | `src/core/catalog/registry.ts:40-46`, `:172-199`                                |
| Sync                         | `catalog.refresh` → `runLorcanaFoilExtract` (étapes `web → cards → products → mobile → index → documents`) + faces / scellés CardNexus                                                                                      | `lorcanatcg/pipeline/index.ts`, `lorcanatcg/extract.ts:27-35`                   |
| Index                        | `catalog.sqlite` régénéré le 2026-12-17T07:51Z, `schema_version 2`, langues `fr`,`en`                                                                                                                                       | table `meta`                                                                    |
| Recherche                    | `q=Elsa` (FR) → `lorcana:1-40` ; `q=36/P2` → `lorcana:1-36-p2` ; `q=12/204` → `lorcana:1-12`                                                                                                                                | `GET /api/prints?q=…&type=tcg`                                                  |
| Lookup `printKey`            | `lorcana:1-36-p2` et `lorcana:coconut-3` résolus ; `lorcana:p2-36` → `null` (honnête)                                                                                                                                       | `GET /api/prints?printKey=…&type=tcg`                                           |
| Check-list                   | set 14 FR : 242 entrées ; set 1 : 216 ; série `p2` : 39 ; `coconut` : 24 ; `q3` : 37 (promos repliées en séries, cf. `tcg_support.md` § 6 bis)                                                                              | `GET /api/prints?set=…&catalogue=lorcanatcg&type=tcg&language=fr` paginé par 48 |
| Faces                        | 200 sur `/assets/lorcana/cards/en/1/36-p2/art.jpg`, `/fr/14/1/art.jpg`, `/en/coconut/3/art.lorcast.avif`                                                                                                                    | `curl` local                                                                    |
| Index visuel                 | 7 155 faces hachées, 7 155 vecteurs d'embedding                                                                                                                                                                             | `foil-extract.log` (Sync du 17)                                                 |
| Foil                         | pack d'effets `lorcana` enregistré (`registerEffectPack`, `src/effects/lorcana/index.ts:52`, import dans `src/effects/index.ts:1`) ; disque : 62 shaders, 55 textures Unity, 23 textures web, `manifest.json`, `scene.json` | `data/lorcana/foil/`                                                            |
| Dos de carte                 | `data/lorcana/cards/back.webp`                                                                                                                                                                                              | disque                                                                          |
| Client Unity                 | APKPure `versionCode 14571530`, à jour au 2026-12-17 ; étape `mobile` sautée car artefacts frais                                                                                                                            | `logs/apk-store-meta.json`                                                      |
| Fraîcheur amont LorcanaJSON  | local = amont : `formatVersion 2.4.1`, `generatedOn 2026-11-08T19:41:39` (EN)                                                                                                                                               | https://lorcanajson.org/files/current/en/metadata.json                          |
| Relevé des sources (ADR-057) | code livré (`a0bb712af`, `lib/http/syncReport.ts`), **pas encore exercé** : `last-run.json` du 17 n'a pas de champ `sources`                                                                                                | `data/lorcana/logs/last-run.json`                                               |

## 2. Sets

**Amont :**

- LorcanaJSON déclare 19 sets : 1–16, Q1–Q3. Les sets 15 _Into the Inkdark_
  (FR _Entrez en Encresombre_) et 16 _Cosmic Quest_ (_Aventure Cosmique_)
  n'ont encore aucune carte.
- L'API Lorcast (https://api.lorcast.com/v0/sets) s'arrête au set 14 _Hyperia
  City_, sorti le 2026-10-16.
- L'API officielle (https://api.lorcana.ravensburger.com/v3/catalog/fr) a
  18 `card_sets` : `gateway1`, `set1`–`set14`, `quest1`–`quest3`.
- Le site officiel date le set 15 : avant-première le 5 février 2027, sortie
  le 12 février 2027 (https://disneylorcana.com/en/product/into-the-inkdark/).
  Il a déjà une fiche `cosmic-quest`.

**Catalogue :** 21 `set_code` et 3 589 tirages. Ce sont les sets 1–14 et
Q1–Q3, plus les remplissages Lorcast `P2` (5), `C2` (4), `P4` (2) et
`Coconut` (24). Les autres promos sont rangées sous l'extension réimprimée
avec un `promo_grouping` : C1 9, C2 10 (LorcanaJSON), CC1 6, D23 16, DIS 7,
P1 39, P2 34, P3 59, P4 8, PD1 19, RPH 7.

**Verdict :** aucun set sorti ne manque. Le set 15 n'est pas encore paru. Il
arrivera seul par LorcanaJSON et l'API officielle, mais il apporte une
nouvelle rareté, _Illustrious_, et des _Collector Boosters_ (voir § 8).

## 3. Cartes, variantes, langues

| Mesure                                     | Valeur                                                                                                                       | Requête                                                |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Tirages                                    | 3 589                                                                                                                        | `select count(*) from prints`                          |
| Titres EN / FR                             | 3 589 / 3 462                                                                                                                | `select lang,count(*) from print_titles group by lang` |
| Tirages sans titre FR                      | 127                                                                                                                          | idem, `not in (… lang='fr')`                           |
| Faces référencées EN / FR                  | 3 589 / 3 462 (100 %)                                                                                                        | `print_assets`                                         |
| Masques foil EN / FR                       | 3 433 / 3 351                                                                                                                | `print_assets.foil_mask`                               |
| Masques vernis EN / FR                     | 355 / 353                                                                                                                    | `print_assets.varnish_mask`                            |
| Tirages sans `foil_types`                  | 35 (= les remplissages Lorcast)                                                                                              | `foil_types_json is null`                              |
| Variantes de lettre (`24a`/`24b`, `a`…`e`) | 7                                                                                                                            | `prints.variant`                                       |
| Raretés FR                                 | Commune 1012, Inhabituelle 756, Rare 677, Très Rare 258, Légendaire 174, Enchantée 240, Épique 108, Iconique 12, Spécial 225 | `print_titles`                                         |

Les 127 tirages sans titre FR ne sont **pas un trou** : l'API officielle FR
en publie 114 avec l'identifiant `… EN …` (promos D23, C1, C2, CC… imprimées
en anglais seulement). S'y ajoutent les 13 remplissages Lorcast hors Coconut,
qui sont en anglais.

**LorcanaJSON → catalogue :** 3 556 cartes EN, dont 2 ne sont pas dans le
catalogue (diff sur `id` contre `prints.provider_id`) :

- `id 1433` _Moana – Adventurer of Land and Sea_ `26/P2 • EN • 7` est perdue.
  Elle a la même clé `lorcana:7-26-p2` que `id 1663` (_Vaiana_, impression
  européenne), et une seule des deux survit. La face servie
  `cards/en/7/26-p2/` diffère d'ailleurs de celle de la Sync (§ 4).
- `id 3551` _Vine Tendril_ (Q3) n'a pas de numéro : c'est un jeton, écarté à
  juste titre (`lorcanajson/fetch.ts:263`).

**Allemand et italien :** LorcanaJSON publie DE et IT, mais l'index ne garde
que `fr`,`en` (`meta.languages`). `listPrintLanguages` ne propose donc pas DE
ni IT. Il reste 1 063 faces DE/IT orphelines sous `cards/de`, `cards/it`.

### Promos imprimées que l'API officielle publie et que le catalogue n'a pas

Comparaison des `card_identifier` de
https://api.lorcana.ravensburger.com/v3/catalog/fr (3 580 cartes + 30
`coconut_cards`) avec `prints.promo_grouping` / `number` :

| Série                              | Officiel                       | Catalogue               | Manquent                               |
| ---------------------------------- | ------------------------------ | ----------------------- | -------------------------------------- |
| C2                                 | 1–20                           | 1–10, 15–18             | **11, 12, 13, 14, 19, 20**             |
| CC2                                | 1–6                            | —                       | **1–6** (série entière)                |
| DIS                                | 1–13                           | 1–4, 6–8                | **5, 9, 10, 11, 12, 13**               |
| P4                                 | 1, 9–16                        | 7–16 (7, 8 par Lorcast) | **1**                                  |
| Coconut                            | 30 (`coconut-cards/001`…`030`) | 1–24 (Lorcast)          | **6** (probablement 25–30, à apparier) |
| C1, CC1, D23, P1, P2, P3, PD1, RPH | —                              | complets                | 0                                      |

Soit **environ 25 tirages imprimés invisibles** dans l'appli. La cause est
voulue : `officialCatalogFill.ts` ne pose une face que si le tirage existe
déjà par LorcanaJSON ou Lorcast (« pas d'invention de printKey », en-tête du
fichier). Le journal le confirme : « official: fr: 3580 cartes lues, 0 titres
manquants ». Or l'API officielle est l'éditeur lui-même, et son
`card_identifier` est une attestation, pas une supposition. Changer cette
règle est une décision du propriétaire (§ 9, P3).

## 4. Faces sur disque : deux arbres, dont un hors contrat

Le contrat est `cards/{lang}/{set}/{card}/` (`docs/data-layout.md:85`).

- **La Sync écrit à l'envers**, en `cards/{set}/{lang}/{card}` :
  `lorcanatcg/scrape/cards.ts:224`, `:268`, `:299` (`path.join(cardsDir,
disk.set, disk.lang, disk.card)`).
- **Les URL servies sont lang-first** (`assetsCardUrl`,
  `src/lib/packAssetUrls.ts:93`). La route
  `src/app/assets/[[...path]]/route.ts:39-62` essaie d'abord le chemin tel
  quel, puis l'inverse.

Mesuré sur `data/lorcana/cards` :

| Arbre                      | Fichiers | Taille                                                |
| -------------------------- | -------- | ----------------------------------------------------- |
| set-first (écrit par Sync) | 21 786   | ~3,5 Go                                               |
| lang-first (fr+en+de+it)   | 23 397   | 1,8 + 1,8 Go + 76 Mo + 103 Mo                         |
| présents dans les deux     | 21 786   | les 21 786 set-first sont doublés                     |
| tailles différentes        | 4        | `en/7/26-p2/{art,mask,thumb}.jpg`, `fr/1/67/mask.jpg` |

Conséquences :

- La copie lang-first est servie en premier. Ses fichiers sont plus anciens :
  aucun n'a été modifié depuis novembre (`find -newermt 2026-11-01`).
- Une face corrigée par la Sync reste donc masquée par l'ancienne copie. C'est
  déjà le cas des 4 fichiers ci-dessus.
- Les tirages nouveaux, présents seulement en set-first, passent par le repli
  de la route.
- Environ 3,5 Go de doublons sur un dossier synchronisé par Synology Drive.

## 5. Scellés

| Mesure                            | Valeur                                                                                                               |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Produits                          | 277 (lorcards.fr 146 : 138 `fr` + 8 `en` ; CardNexus 124 `de` ; site officiel 7 sans langue)                         |
| Par type                          | booster 82, deck 49, display 43, blister 30, trove 26, collector_box 20, coffret 14, quest 6, puzzle 5, prerelease 2 |
| Avec image / avec prix            | 270 / 269                                                                                                            |
| `contentsKnown = 1`               | 59 / 277                                                                                                             |
| Lignes `product_contents`         | 1 846 sur 125 produits, 1 805 liées à un tirage, 0 orpheline                                                         |
| Codes-barres (`product_barcodes`) | **0** : un scellé ne s'identifie pas au scan                                                                         |
| `curated/products-contents.json`  | 85 SKU : 69 présents, **16 absents** du catalogue                                                                    |

Les 16 SKU curés absents attendent la moisson du site officiel :
`wilds-unknown-collector_box-{en,de,it}`, `2-player-starter-set-collector_box{,-en,-de}`,
`great-hunny-rescue-quest-{en,de}`, `attack-of-the-vine-quest{,-en,-de}`,
`palace-heist-quest-{en,de}`, `reign-of-jafar-quest{,-en,-de}`.

**Le site officiel n'a rien rendu.** `logs/official-site-pages.json` du 17
donne `pages: []` et `menu: []`, et le journal affiche « official — fr-FR — 0
pages produit » pour les 4 langues. Le site est passé sous WordPress. Le
correctif `5e080f826` (19 décembre) suit le nouveau site, mais aucune Sync ne
l'a encore exercé. Vérifié ce soir : https://disneylorcana.com/en/sitemap-1.xml
répond 200 et liste 28 fiches `/en/product/…`, dont `into-the-inkdark/` et
`cosmic-quest/`.

**Les 124 SKU CardNexus** (Sync du 17 : « cardnexus-sealed lorcana: +124 SKU ») :

- **Langue fausse.** Les 124 portent `lang = de`, alors que les noms sont en
  anglais (_The First Chapter - Booster Pack_). La cause est
  `product.languages[0]` (`commerce/cardnexus/fillPackSealed.ts:95`) : la
  première langue d'une liste n'est pas la langue du produit.
- **Prix aberrants.** `price_cents` vaut 100 000 pour 6 SKU (sleeved booster,
  3 starter decks TFC, …) et 10 000 pour 5 SKU (_The First Chapter - Booster
  Pack_ à 100 €). En face, lorcards vend un booster Premier Chapitre 4 € et
  un display 126 €. Le prix vient du plus bas annonceur CardNexus
  (`centsFromSealedPrices`, `commerce/cardnexus/prices.ts:92`), sans garde
  contre une annonce isolée.
- **Liens de provenance cassés.** https://cardnexus.com/product/151910 rend
  404 (redirigé vers `/fr/product/151910`). C'est aussi le cas du lien d'une
  cote de carte, https://cardnexus.com/product/11456 : les 1 781 offres
  CardNexus des cartes Lorcana ont la même forme de lien, et ce module est
  partagé avec les autres jeux.
- **Type faux.** _The First Chapter - Booster Box Case_ est classé `booster`.
- **Doublons.** Les mêmes produits existent chez lorcards et chez CardNexus
  sans être rapprochés. Set 1 : 14 SKU lorcards et 9 CardNexus. Set 14 : 3 et 8.

Autres incohérences du catalogue scellé :

- `set_code` mélange deux vocabulaires : `ROTF`, `ITI`… chez lorcards, `2`,
  `3`… chez CardNexus, et `Q1` côtoie `q1`. `catalogueSetId` reste aligné,
  mais 27 produits n'ont aucun `set_code`.
- 7 SKU du site officiel n'ont pas de langue alors que leur clé porte
  `-en`/`-de`/`-it`. _Coffret Cadeau – Balthazar Picsou_ apparaît 5 fois.

## 6. Sync admin

- **Étapes déclarées** (`lorcanatcg/extract.ts:27`) : `web`, `cards`,
  `products`, `official`, `mobile`, `index`, `documents`. Par défaut, toutes
  sauf `official`, qui est relancé par `products` et par le pipeline.
- **Dernier bilan** (`logs/last-run.json`, fini le 2026-12-17T07:51:42Z) :
  3 589 cartes, 277 produits, 21 sets. Jobs : 3 `catalogProviderSync` finis,
  le dernier le 17 à 07:51 ; 1 500 `metadataRefresh` ; 1 450 `priceRefresh`,
  le dernier le 19 à 09:46.
- **Sources en échec** (journal ; pas encore de champ `sources`, ADR-057) :
  - site officiel : 0 page dans les 4 langues (§ 5) ;
  - documents : **23 échecs sur 85**. Tous disent `localPath missing:
staging/…` : 21 PDF `cdn.ravensburger.com/lorcana/…`, 2 PDF
    `files.disneylorcana.com/FormatCoconut_*`. Ce n'est pas une erreur réseau.
    Le relevé ADR-057 ne la verra donc que si `documents` appelle
    `reportSyncGap` ;
  - `product visual index — 0 faces` : aucun scellé n'est identifiable par
    la caméra ;
  - CardNexus faces : « 0 cibles » (rien à combler, normal).
- **Travail en double.** `pipeline/index.ts:36-58` lance `runLorcanaFoilExtract`,
  dont l'étape `products` refait déjà lorcards et le site officiel. Il relance
  ensuite `scrapeLorcanaCards({})`, `scrapeLorcardsProducts({})` et
  `runOfficialSiteProductsStep`. Le journal le montre : « Jobs 21601 … » et
  « official site — 0 pages » apparaissent deux fois par Sync (dernière Sync :
  lignes 677 / 734 puis 898 / 920 de `foil-extract.log`).
- `catalog.sqlite.tmp-3791-1795707141772` (36 Ko, du 26 novembre) traîne
  sous `data/lorcana/`, reste d'une écriture interrompue. `prints.sqlite` est
  vide (0 octet, 6 novembre).

## 7. Prix

**Cartes possédées** (944 items `printKey like 'lorcana:%'`, 942 FR, 2 EN) :
**939 cotées (99,5 %)**, toutes avec au moins une cote en EUR.

| Source        | Devise | Offres | Items | Dernière observation |
| ------------- | ------ | ------ | ----- | -------------------- |
| cardnexus     | EUR    | 1 781  | 925   | 2026-12-19           |
| Lorcana.gg    | EUR    | 1 742  | 905   | 2026-12-17           |
| Lorcast       | USD    | 1 586  | 828   | 2026-12-17           |
| lorcards      | EUR    | 754    | 754   | 2026-12-17           |
| PriceCharting | EUR    | 210    | 210   | 2026-12-17           |
| Play-In       | EUR    | 17     | 10    | 2026-12-17           |

Toutes les offres ont un `sourceUrl` en lien profond. Exceptions : les liens
CardNexus, en 404 (§ 5), et Lorcana.gg, qui pointe vers Cardmarket (lien
profond valable).

**Les 5 cartes sans cote :**

- `lorcana:14-14-pd1` et `lorcana:12-15-pd1` : lorcards les liste sans prix.
  Le vide est honnête.
- `lorcana:1-81`, `lorcana:2-68`, `lorcana:1-27` : lorcards les cote 0,02 €
  (`lorcards-fr.json`), mais aucune offre n'est enregistrée. C'est
  probablement un plancher de prix, à vérifier.

**Catalogue entier :**

- Le dump lorcards compte 3 410 tuiles, dont 3 397 cotées.
- Lorcast cote le remplissage : 2 cotes USD seulement dans
  `lorcast-fill-prices.json` (p2-15, p2-17).

**Scellés :** le prix vient du catalogue seul : prix boutique lorcards (EUR,
retail) ou plus bas annonceur CardNexus (aberrant, § 5). Aucune
`PriceOffer` ne porte sur un scellé, car aucun scellé Lorcana n'est possédé.

## 8. Clé `p2-36` périmée et préparatifs du set 15

- **`36/P2` est passé chez LorcanaJSON** sous la clé `lorcana:1-36-p2`
  (Glitter, `provider_id 3595`). `curated/` dit encore `lorcana:p2-36` :
  - `curated/attestedFinishes.json:8`. Le journal en atteste : « attesté:
    lorcana:p2-36 … absent du catalogue — attestation ignorée ». Le masque
    est quand même installé dans `cards/p2/{fr,en}/36/mask.attested.webp`, un
    dossier qu'aucun tirage ne lit ;
  - `curated/products-contents.json` : les 5 puzzles
    (`puzzle-1000-pieces-*`) ont `guaranteedPrintKeys: ["lorcana:p2-36"]`,
    recopié tel quel dans `entry_json.guaranteedPrints`.
  - `docs/tcg_support.md` § 6 bis affirme encore que LorcanaJSON ignore
    `36/P2` : ce n'est plus vrai.
- **Set 15** (février 2027) : rareté _Illustrious_ et _Collector Boosters_.
  Ni `lorcanajson/curated/booster-composition.json` (raretés : jusqu'à Epic
  et Iconic) ni `officialCatalogFill.ts:57-58` (table des raretés) ne la
  connaissent. Aucune occurrence d'« Illustrious » dans le code Lorcana.

## 9. Correctifs proposés (petits d'abord)

**P1 et P8 livrés le 2026-12-29** : attestation et masque Figma retirés ; Moana garde sa carte sous
`lorcana:7-26moana-p2`, Vaiana reste `lorcana:7-26-p2`.

| #   | Taille | Correctif                                                                                                                                                                                                                                                                                                                         | Fichiers                                                                        |
| --- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| P1  | XS     | Remplacer `lorcana:p2-36` par `lorcana:1-36-p2` dans `attestedFinishes.json` et dans les 5 puzzles de `products-contents.json` (ou retirer l'attestation si le masque LorcanaJSON suffit). Mettre à jour `tcg_support.md` § 6 bis.                                                                                                | `lorcanatcg/curated/*.json`, `docs/tcg_support.md`                              |
| P2  | XS     | Lancer une Sync Lorcana (action du propriétaire) pour exercer `5e080f826` (site WordPress) et ADR-057 (`sources`). Vérifier que les 16 SKU curés apparaissent.                                                                                                                                                                    | admin                                                                           |
| P3  | S      | CardNexus scellés : pas de langue tirée de `languages[0]` (`null` si la liste en a plusieurs) ; type `case` pour _Booster Box Case_ ; écarter un prix plus bas annonceur sans quantité ni deuxième source, ou le marquer « indicatif ».                                                                                           | `commerce/cardnexus/fillPackSealed.ts`, `prices.ts`                             |
| P4  | S      | CardNexus : trouver la forme de lien produit ouvrable (`productSourceUrl` rend 404) ; concerne tous les jeux.                                                                                                                                                                                                                     | `commerce/cardnexus/prices.ts:99`                                               |
| P5  | S      | Supprimer le double passage `cards` / `products` / `official` du pipeline (soit `runLorcanaFoilExtract` seul, soit le pipeline sans ces étapes). Ça divise par deux le temps et les GET d'une Sync.                                                                                                                               | `lorcanatcg/pipeline/index.ts`                                                  |
| P6  | S      | `documents` : déclarer les 23 `localPath missing` par `reportSyncGap`, pour que l'admin les montre (ADR-057 § 3). Sinon, aller les chercher (PDF publics du CDN Ravensburger).                                                                                                                                                    | `lorcanatcg/extract.ts:89`, `shared/documents/harvestPackDocuments.ts`          |
| P7  | M      | **Layout des faces** : faire écrire `scrape/cards.ts` en `cards/{lang}/{set}/{card}`, puis purger l'arbre set-first. Il faut d'abord rapatrier les 4 fichiers plus récents, puis une Sync `--offline` qui reconstruit. Ne rien supprimer sans `pnpm db:backup` et l'accord du propriétaire.                                       | `lorcanatcg/scrape/cards.ts:224,268,299` (+ `cleanupLegacyPrintRootAssets`)     |
| P8  | M      | Collision `lorcana:7-26-p2` : Moana (`id 1433`, US) et Vaiana (`id 1663`, EU) sont deux impressions distinctes sous la même clé. Les distinguer par une lettre de variante attestée, ou garder le titre régional comme alias plutôt que perdre une ligne.                                                                         | `lorcanajson/fetch.ts`, test de collision                                       |
| P9  | M      | Set 15 : ajouter _Illustrious_ / _Illustre_ à `booster-composition.json` et à la table des raretés, et prévoir le type _Collector Booster_ (fiche officielle comme preuve). À faire quand le set paraît dans LorcanaJSON, sans inventer de taux.                                                                                  | `lorcanajson/curated/booster-composition.json`, `scrape/officialCatalogFill.ts` |
| P10 | M      | **Promos officielles manquantes (~25)** : laisser l'API officielle **créer** un tirage quand son `card_identifier` est sans ambiguïté et absent de LorcanaJSON et de Lorcast. C'est la même logique de remplissage seul que `lorcastFill.ts`. Change le contrat de `officialCatalogFill.ts` : ADR à prendre avec le propriétaire. | `scrape/officialCatalogFill.ts`, `docs/ADR.md`                                  |
| P11 | M      | Scellés : normaliser `set_code` (un seul vocabulaire, casse) ; rapprocher les doublons lorcards / CardNexus / site officiel (même produit, sources multiples) ; donner une langue aux 7 SKU officiels.                                                                                                                            | `shared/sealedProducts/*`, `lorcanatcg/sources/lorcards.ts`                     |
| P12 | L      | Codes-barres des scellés (0 aujourd'hui) : chercher des GTIN attestés (fiches revendeurs, emballages) pour identifier un scellé au scan.                                                                                                                                                                                          | `source-research` puis `curated/`                                               |
| P13 | L      | DE / IT : indexer les dumps LorcanaJSON `de` et `it`, qui sont publiés. Les 1 063 faces orphelines deviennent alors utiles. Utile surtout si des exemplaires DE/IT entrent en collection.                                                                                                                                         | `lorcanatcg/scrape/cards.ts` (`SCRAPE_LANGUAGES`)                               |

À noter aussi, sans urgence :

- les 3 cartes à 0,02 € sans offre (§ 7) ;
- les résidus `catalog.sqlite.tmp-*` et `prints.sqlite` (0 octet) ;
- `Q3` : jeton _Vine Tendril_ (_Liane_) sans numéro, laissé hors catalogue.

## Suite donnée (nuit du 20 au 21 décembre)

- **Puzzles** : les 5 `puzzle-1000-pieces-*` de `curated/products-contents.json`
  garantissent maintenant `lorcana:1-36-p2` (tirage vérifié dans
  `catalog.sqlite` : Glitter, `provider_id 3595`).
- **Attestation `lorcana:p2-36` laissée telle quelle, décision au
  propriétaire** : LorcanaJSON déclare elle-même Glitter pour `1-36-p2`,
  la finition observée sur l'exemplaire. L'attestation n'a donc plus d'objet,
  mais ses tests (`attestedFinishes.test.ts`, `lorcanajson/index.test.ts`)
  s'appuient sur cette entrée de fill Lorcast : la retirer ou la renommer
  change le mécanisme, pas seulement une clé.
- **CardNexus** (`c4ec5c28`) : liens produit sous
  `/fr/explore/<jeu>/<extension>/<card|sealed>/<slug>-<id>` (le site redirige
  vers l'adresse canonique ; vérifié dans un navigateur sur une carte et un
  scellé), langue d'un scellé seulement si une seule est déclarée. Les liens
  déjà enregistrés changent à la prochaine Sync. **Reste à trancher** : les
  prix du plus bas annonceur sans garde (booster à 100 €, deck à 1 000 €) —
  écarter ou marquer « indicatif ».

## Suite donnée le 28 décembre

Préparé en patch, pas encore passé en Sync.

- **Faces (P7)** : `scrape/cards.ts` écrit `cards/{lang}/{set}/{card}`. Les 21 786
  anciens fichiers `cards/{set}/{lang}/…` (3,7 Go) restent en place : les effacer
  attend l'accord du propriétaire.
- **`26/P2` (P8)** : le fichier `en/7/26-p2/art.jpg` est l'image _Moana_, sous le titre
  _Vaiana_. Une seule fiche donne désormais titre et image, l'autre nom reste
  cherchable. Le fichier déjà présent n'est pas retéléchargé : il se corrige avec le
  rangement des doublons, dont la copie récente est la bonne.
- **Double passage de la Sync (P5)** : retiré.
- **Scellés (P3)** : « Booster Box Case » est un carton. Un Extract seul effaçait
  les scellés CardNexus jusqu'à la Sync suivante (0 au catalogue après celui du 27, 126
  au relevé) : il les repose.
- **Masque `1/fr/67`** : refait le 27 à 21 h 43, identique dans les deux arbres.
- **Promos (P10)** : 19 promos numérotées et 6 Coconut, et non « environ 25 » promos.
  Voir ADR-064, proposé.
- **Ouvert** : prix CardNexus du plus bas annonceur ; attestation `p2-36` ; 5 SKU curés
  absents du catalogue (`wilds-unknown-collector_box-de`,
  `great-hunny-rescue-quest-{en,de}`, `attack-of-the-vine-quest{,-de}`) ; P9, P11, P12, P13.
