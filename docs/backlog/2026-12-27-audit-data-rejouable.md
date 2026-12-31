# Audit : `data/` serait-il refait par la Sync ? (27 décembre 2026)

Question : si `data/` disparaît (hors `data/uploads/`), la Sync lancée depuis
l'admin refait-elle tout ? **Non**, à la date de l'audit. Les tableaux ci-dessous
décrivent cet état. Ce qui a été codé ensuite est dans « Suite du travail ».

## Résultat

38 dossiers regardés (20 jeux de cartes, 18 autres), `data/uploads/` exclu.

| État                                         | Dossiers | Lesquels                                                                                                                                                                                     |
| -------------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Refait, tant que les sources répondent       | 18       | Lorcana, Magic, Fusion World, Masters, Heroes ; `albedo`, `gametdb`, `http`, `icollect`, `iidb`, `indexes`, `launchbox`, `models`, `nointro`, `redump`, `shelf-art`, `wikidata`, `wikimedia` |
| Refait en partie                             | 7        | Pokémon, Yu-Gi-Oh!, One Piece, Leclerc, Naruto Carddass, Shippuden, Data Carddass                                                                                                            |
| **Sync en échec, ou catalogue presque vide** | **8**    | Ninja Ranks, Ultra Challenge, Kayou, Naruto Card Game, Mythos, Dragon Ball JCC, Lamincards, Bleach                                                                                           |
| Jamais refait, mais inutile au produit       | 5        | `diagnostics`, `logs`, `micromania`, `mobygames`, `movies`                                                                                                                                   |

La cause principale tient en environ 70 petits fichiers, moins de 3 Mo : des
**listes d'adresses et de cartes** dans `data/<pack>/sources/` qu'aucune étape
n'écrit. Le commit `ab86fb92` (28 octobre) les a sorties de git. Presque toutes
y sont encore, à l'octet près : `git show ab86fb92^:<chemin>`.

Le même accident a déjà eu lieu le 21 novembre sur Naruto Carddass. La
réparation (copie dans `curated/sources/` et repli de lecture) n'a été faite
que pour **Carddass et Shippuden** ; la garde
`src/providers/naruto/syncedLedgersVersioned.test.ts` ne couvre que ces deux-là.

## Méthode et limites

- Code lu depuis le bouton Sync jusqu'à l'écriture. L'admin ne transmet que
  `--only`, `--skip`, `--langs`, `--limit` et `--refresh-manifests`
  (`src/providers/shared/cardCatalogue/pipeline.ts:147`) : **une étape cachée
  derrière un autre drapeau n'est jamais lancée par l'admin.**
- Essai réel : le code versionné copié dans un dossier temporaire, **sans
  `data/`**, réseau coupé. Les échecs marqués « essayé » viennent de là.
- Listes comparées octet par octet à l'historique git. Faces comptées par
  source, dates et tailles prises sur échantillon.
- **Non vérifié** : aucune source n'a été interrogée. « Refait » veut dire
  « une étape atteignable l'écrit », pas « le site répond encore ».
- Cas étudié : `data/` perdu en entier. Si seul `cards/` est perdu et que
  `logs/` reste, certaines étapes se croient à jour et ne retéléchargent pas
  (exemple : le Drive Carddass).

## Tableau par pack

Les index (`catalog.sqlite`, `relations.sqlite`, `card-*-index.*`,
`product-*-index.*`), les dos, `full_foil_mask.webp` et `logs/last-run.json`
sont refaits partout où la Sync aboutit.

| Pack (`data/…`)          | Étape de Sync                                                     | Verdict          | Ce qui manque                                                                                                            |
| ------------------------ | ----------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `lorcana`                | `lorcanatcg/extract.ts` (web, cards, products, mobile, documents) | Refait           | Rien. Les APK de `staging/apks` viennent du job client                                                                   |
| `mtg`                    | `mtg/extract.ts` (Scryfall, Magic Online)                         | Refait           | `staging/arena` (essai de session). 15 faces mtgcards.fr : seulement avec `only=faces`                                   |
| `dragonball/fw`          | `dbsfw/extract.ts` (scrape, dbscards, faces, details, foil)       | Refait           | Rien                                                                                                                     |
| `dragonball/cg`          | `dbscg/extract.ts` (scrape, dbscards, arena, faces)               | Refait           | Le clone GitHub des faces anglaises a réussi puis échoué dans la nuit du 27 décembre : à surveiller                      |
| `dragonball/heroes`      | `dbh/extract.ts`                                                  | Refait           | `carddass-official-products.json`, lu par un test seulement                                                              |
| `pokemon`                | `live/pipeline/index.ts` puis `paperFacesHarvest.ts`              | **En partie**    | Toutes les sources de faces après TCGdex (voir n° 1)                                                                     |
| `yugioh`                 | `yugioh/extract.ts`                                               | En partie        | 4 007 faces ygocards.fr derrière `--ygocards-faces` ; `staging/app-*`                                                    |
| `onepiece`               | `onepiece/extract.ts`                                             | En partie        | Cartes DON!! ; `staging/app-teaching-*`                                                                                  |
| `leclerc`                | `ledgerSync.ts`                                                   | En partie        | 11 listes de produits scellés et `coleka-leclerc-faces.json` ; repli simplifié prévu (`leclerc/sealed.ts`), pas de panne |
| `naruto/carddass`        | `narutocarddass/extract.ts`                                       | En partie        | Langue fixée à `fr` (`extract.ts:158`) ; visuels de produits derrière `--product-packshots`                              |
| `naruto/shippuden`       | `narutoshippuden/extract.ts`                                      | En partie        | `suruga-ya-shippuden-listings.tsv` (adresses Suruga-ya)                                                                  |
| `naruto/data-carddass`   | `narutodatacarddass/extract.ts`                                   | En partie        | 14 listes ; une liste absente est lue comme vide (`sources/faces.ts:66`), donc **perte sans message**                    |
| `naruto/ninja-ranks`     | `narutoranks/extract.ts`                                          | **Échec**        | Essayé : arrêt sur `inkworks-checklist.json`                                                                             |
| `naruto/ultra-challenge` | `narutoultra/extract.ts`                                          | **Échec**        | Essayé : arrêt sur `laststicker-checklist.json`                                                                          |
| `naruto/kayou`           | `narutokayou/extract.ts`                                          | **Échec**        | Lecture de `narutocards-kayou-checklist.json` essayée : erreur (`pipeline/ledgers.ts:34`)                                |
| `naruto/cardgame`        | `narutocardgame/extract.ts`                                       | **Échec**        | Essayé : arrêt sur `bandai-fest-premium-vol00.json`                                                                      |
| `naruto/mythos`          | `narutomythos/extract.ts`                                         | **Presque vide** | Essayé : 3 tirages posés, les listes Lorenzone et officielle étant absentes                                              |
| `dragonball/jcc`         | `dbsjcc/extract.ts`                                               | **Échec**        | Essayé : le module ne se charge pas sans `press-packshots.json`                                                          |
| `dragonball/lamincards`  | `dbslamincards/extract.ts`                                        | **Échec**        | Essayé : arrêt sur `dragonball-center.json`                                                                              |
| `bleach/scb`             | `bleachscb/extract.ts`                                            | **Échec**        | Essayé : le module ne se charge pas sans `press-packshots.json`                                                          |

| Autres dossiers                                                                  | Qui les écrit                                       | Verdict                            |
| -------------------------------------------------------------------------------- | --------------------------------------------------- | ---------------------------------- |
| `nointro`, `redump`, `icollect`, `launchbox`, `gametdb`, `iidb`                  | Sync du provider (dont `redump/barcodes.zip`)       | Refait                             |
| `albedo`, `wikidata`, `wikimedia`, `shelf-art`                                   | `shared/shelfArtCatalogue.ts`, `shelfArtFiles.ts`   | Refait                             |
| `indexes`, `http`, `models`                                                      | Worker ; état réseau ; téléchargé au premier besoin | Refait                             |
| `logs/foil-audit-2026-08` (693 fichiers, 97 Mo)                                  | Session d'août                                      | Jamais, inutile (voir « À trier ») |
| `micromania` (1 page), `mobygames/staging` (4 pages), `movies/staging` (8 pages) | Sessions de recherche                               | Jamais, inutile                    |
| `diagnostics/scan-crashes.jsonl`                                                 | L'app, à chaque plantage de scan                    | Jamais, journal                    |

## Ce qui serait perdu, du plus grave au moins grave

### 1. Pokémon : environ 35 600 faces, à cause de 5 fichiers de moins de 10 Ko

`paperFacesHarvest.ts:139` lit `mcdn-gallery.json` juste après TCGdex. Fichier
absent ⇒ erreur ⇒ **tout le reste est sauté**, avec un simple avertissement et
une Sync « réussie ». Essayé.

Faces concernées : pkmcards 16 640, CardNexus 8 835, PokéCardex 4 373,
Limitless 2 628, Dittobase 1 013, pokemontcg.io 871, site japonais 698, et
environ 590 autres.

| Fichier (`data/pokemon/sources/`) | Taille | Copie                                        |
| --------------------------------- | ------ | -------------------------------------------- |
| `mcdn-gallery.json`               | 0,8 Ko | git, identique                               |
| `pokemoncom-mcdo.json`            | 1,1 Ko | git, identique                               |
| `pokecardex-mcdo.json`            | 5,2 Ko | **git plus ancien : garder celle du disque** |
| `coleka-mcdo-fr.json`             | 1,2 Ko | git, identique                               |
| `coleka-mcdo-en.json`             | 0,6 Ko | git, identique                               |

### 2. Huit catalogues en échec ou presque vides

Comment les refaire : voir le classement plus bas.

| Pack            | Fichiers dans `cards/` | Listes sans étape                                                                                                                                                                                         |
| --------------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kayou           | 6 574                  | `narutocards-kayou-checklist.json` (587 Ko)                                                                                                                                                               |
| Dragon Ball JCC | 4 799                  | `press-packshots`, `carddass-fr-packshots`, `manga-sanctuary-packshots`, `dbzcollection`, `dbzcollection-super` ; plus `carddass-fr-dbz-names` et `dbzcollection-names`, écrites seulement avec `--names` |
| Mythos          | 2 410                  | `lorenzone-ks1-checklist`, `lorenzone-ss2-checklist`, `lorenzone-products`, `narutotcgmythos-checklist` (510 Ko en tout)                                                                                  |
| Lamincards      | 1 899                  | `dbzcollection`, `dragonball-center`                                                                                                                                                                      |
| Ninja Ranks     | 582                    | Les 15 fichiers de `sources/` (`animecollection` est réécrit, mais lu avant ; sa copie du disque est plus récente que git)                                                                                |
| Card Game       | 428                    | `bandai-welcome-gallery`, `bandai-fest-premium-vol00`, `naruto-cardgame-sealed`                                                                                                                           |
| Bleach          | 283                    | `press-packshots`                                                                                                                                                                                         |
| Ultra Challenge | 186                    | `laststicker-checklist`, `animecollection`, `coleka-ultra-faces`, `coleka-album`                                                                                                                          |

Sauf mention, la copie dans git est identique au disque.

### 3. Data Carddass et Shippuden : pertes sans message

- **Data Carddass** : 14 listes sans étape atteignable (eBay 193 Ko,
  Chitoroshop, Mercari, Fril, TV Tokyo, Hatatoy, Rakuten et 7 relevés
  Suruga-ya). Elles portent les adresses de l'essentiel des 1 484 faces
  Suruga-ya, eBay, Chitoroshop, TV Tokyo, Mercari et Fril. `chitoroshop.json`
  diffère de git : garder celle du disque. Pour `nao-yoshi-seesaa.json`, c'est
  l'inverse : 194 octets sur le disque (site en erreur 403), la version de git
  est plus riche.
- **Shippuden** : `suruga-ya-shippuden-listings.tsv` (23 Ko, identique dans
  git) porte des adresses des 263 faces Suruga-ya.
- **Fragile même avec les listes** : ces images viennent d'annonces de vente.
  Une annonce retirée emporte son image ; la dernière Sync a déjà reçu 27
  erreurs 404 sur 27 du CDN Suruga-ya.

### 4. Naruto Carddass : étapes que l'admin ne lance jamais

Les listes sont protégées. Restent sans étape atteignable :

- 533 faces japonaises de naruto-card.jp et 54 de carddas.jp (branche `ja` de
  `runScrape`) ;
- 72 faces italiennes, Coleka et CardGameClub (branche `s6it`) ;
- environ 70 visuels de produits (Bandai officiel, carddas.jp, TV Tokyo,
  Comicplanet, Suruga-ya) : `harvestNarutoProductPackshots`
  (`narutocarddass/harvest.ts:740`) n'est appelé qu'en ligne de commande ;
- 11 faces `tcgrepublic`, dont les adresses sont versionnées mais qu'aucun
  code ne télécharge.

La Sync **automatique** tourne hors ligne : seule une Sync lancée à la main
retéléchargerait les autres faces.

### 5. One Piece : 786 faces de cartes DON!!

`staging/don-cardlist-extract/` (49 Mo, 6 novembre) sort de
`scripts/extractDonCardlist.py`, jamais lancé par la Sync. Sans lui, l'étape
affiche « skip » et les cartes DON!! disparaissent du catalogue. Source
publique : <https://www.onepiece-cardgame.com/pdf/don-cardlist.pdf>.
Destination : une étape de Sync.

### 6. Yu-Gi-Oh! : 4 007 faces françaises ygocards.fr

`--ygocards-faces` (`yugioh/extract.ts:124`) n'est jamais envoyé. Perte limitée
aux cartes sans face YGOPRODeck ni ScanFlip. Le dernier passage a aussi reçu
18 erreurs 404 sur 19 de ce site.

### 7. Dossiers d'applications ouverts le 27 décembre (environ 8,6 Go)

Aucune étape de Sync et **aucune utilisation par le produit**.

| Dossier                                           | Taille | Peut-on le refaire ?                                                                                                                             |
| ------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `yugioh/staging/app-masterduel`                   | 793 Mo | Oui avec les 7 adresses CDN recopiées dans [la note Yu-Gi-Oh!](2026-12-27-app-yugioh.md). Signalement confirmé : ni étape, ni fichier `curated/` |
| `yugioh/staging/app-neuron`                       | 903 Mo | Oui, paquet public. Verdict de la note : rien à reprendre dans le paquet                                                                         |
| `mtg/staging/arena`                               | 1,3 Go | Oui, adresses publiques dans [la note Magic](2026-12-27-app-magic-arena.md)                                                                      |
| `naruto/kayou/staging/app-*`                      | 3,7 Go | Oui, paquets publics, voir [la note Kayou et Bandai](2026-12-27-app-kayou-bandai.md)                                                             |
| `onepiece/staging/app-teaching-*`                 | 1,3 Go | Idem                                                                                                                                             |
| `dragonball/cg/staging/app-*`, `controle-leaders` | 600 Mo | Idem                                                                                                                                             |

Ce qui compte, ce sont les notes. **Elles ne sont pas encore dans git** : tant
qu'elles ne sont pas commitées, les 7 adresses Master Duel n'existent qu'ici.

## Comment la Sync peut refaire les listes

Décision du propriétaire (27 décembre) : **pas de copie en bloc dans
`curated/`**. La Sync doit refaire les listes elle-même.

70 listes classées. « Essayé » : refaite hors du dépôt depuis la source, puis
comparée au disque. « À essayer » : une source ou une étape existe, mais aucune
page n'a été relue.

| Classe                                       | Listes |
| -------------------------------------------- | -----: |
| A. La source se relit, essayé                |     19 |
| A. La source se relit, à essayer             |     14 |
| B. Une autre source ou étape la remplace     |     13 |
| C. Inutile ou en double : arrêter de la lire |     12 |
| D. Faite à la main                           |     12 |

| Pack            | Total | A essayé | A à essayer |   B |   C |   D |
| --------------- | ----: | -------: | ----------: | --: | --: | --: |
| Pokémon         |     5 |        2 |           1 |   0 |   1 |   1 |
| Kayou           |     1 |        1 |           0 |   0 |   0 |   0 |
| Mythos          |     4 |        2 |           1 |   1 |   0 |   0 |
| Card Game       |     3 |        1 |           1 |   0 |   0 |   1 |
| Ninja Ranks     |    15 |        5 |           3 |   1 |   3 |   3 |
| Ultra Challenge |     4 |        1 |           2 |   0 |   0 |   1 |
| JCC             |     7 |        4 |           2 |   0 |   0 |   1 |
| Lamincards      |     2 |        2 |           0 |   0 |   0 |   0 |
| Bleach          |     1 |        0 |           0 |   0 |   0 |   1 |
| Data Carddass   |    15 |        1 |           2 |   0 |   8 |   4 |
| Shippuden       |     1 |        0 |           1 |   0 |   0 |   0 |
| Leclerc         |    12 |        0 |           1 |  11 |   0 |   0 |

Pour A et B, le code déclare seulement l'adresse de la page, comme
`src/providers/leclerc/ledgerSources.ts` le fait déjà.

### A, essayé

| Liste                           | Source relue                   | Disque | Identiques | Perdues | Gagnées | Écarts et limites                                                                                    |
| ------------------------------- | ------------------------------ | -----: | ---------: | ------: | ------: | ---------------------------------------------------------------------------------------------------- |
| `narutocards-kayou-checklist`   | 39 pages de narutocards.ca     |  2 284 |      2 284 |       0 |     284 | 3 séries de plus sur l'accueil du site, non lues                                                     |
| `lorenzone-ks1-checklist`       | lorenzone.fr                   |    198 |        192 |       6 |       0 | Les 6 sont des lignes « Coming Soon » que le code écarte déjà                                        |
| `lorenzone-ss2-checklist`       | lorenzone.fr                   |    164 |        164 |       0 |       0 | Ponctuation de 38 noms ; raretés écrites en français, certaines composées (« Rare + Chibi »)         |
| `inkworks-checklist`            | Wayback                        |    100 |        100 |       0 |       0 | Aucun                                                                                                |
| `inkworks-products`             | Wayback                        |     12 |         10 |       2 |       0 | Images seulement ; les 2 absentes ne sont pas utilisées                                              |
| `supplemental-promos-checklist` | nslists.com                    |      2 |          0 |       0 |       0 | Les 2 cartes y sont, sous un autre libellé (« SDCC EXCLUSIVE » devient « Naruto »)                   |
| `blogger-pack-rip`              | page du blog                   |      3 |          3 |       0 |       0 | Images seulement                                                                                     |
| `animecollection` (Ninja Ranks) | animecollection.fr             |    102 |        102 |       0 |       2 | Les 2 de plus sont des visuels de produits (boîte, album) ; image du dos non comparée                |
| `animecollection` (Ultra)       | animecollection.fr             |    100 |        100 |       0 |       3 | La checklist et 2 visuels de produits (sachet, album)                                                |
| `dbzcollection` (JCC)           | dbzcollection.fr               |     12 |         12 |       0 |       0 | Séries et totaux ; dates de sortie pas toutes retrouvées                                             |
| `dbzcollection-super`           | dbzcollection.fr               |      6 |          5 |       0 |       1 | Super Série 4 : 128 cartes sur le site, 102 dans la liste                                            |
| `dbzcollection-names`           | dbzcollection.fr               |    134 |        134 |       0 |       0 | Série 1 seulement, sur 1 397 noms ; une étape existe (`--names`)                                     |
| `manga-sanctuary-packshots`     | article 3101                   |      3 |          3 |       0 |       0 | Images seulement                                                                                     |
| `dbzcollection` (Lamincards)    | dbzcollection.fr               |      2 |          1 |       0 |       0 | France seulement : 212 cartes sur le site, 200 dans la liste ; 6 séries IT et ES non relues          |
| `dragonball-center`             | dragonball.center              |      8 |          8 |       0 |       0 | Collections ; sous-rubriques non relues                                                              |
| `bandai-fest-premium-vol00`     | bandaicardgames-fest.com       |      6 |          6 |       0 |       0 | Images, prix et visuel du produit ; les 6 noms japonais ne sont pas en texte sur la page : à garder  |
| `tvtokyo`                       | 4 pages de tv-tokyo.co.jp      |    100 |        100 |       0 |      51 | 26 cartes sans technique : « - » sur le site                                                         |
| `pokecardex-mcdo`               | index des séries de PokéCardex |     11 |         11 |       0 |       5 | Codes de série ; nombre de cartes vérifié sur 2. De plus : 2018, 2019, 2021 et 2022 États-Unis, 2026 |
| `pokemoncom-mcdo`               | article pokemon.com            |     15 |         15 |       0 |       0 | Campagne 2023 ; celle de 2025 non relue                                                              |

### A, à essayer (14)

- Pokémon `coleka-mcdo-fr` ; Ninja Ranks `coleka-ninja-ranks` ; Ultra
  `coleka-ultra-faces` et `coleka-album` ; Leclerc `coleka-leclerc-faces` :
  adresses de rubriques Coleka, le lecteur existe. `coleka-ninja-ranks`
  contient aussi 7 photos refusées à l'œil et 1 adresse de dos.
- Ninja Ranks `arcadegamecards` (lecteur existant), `ebay-ninja-ranks` (une
  seule annonce utilisée).
- Mythos `lorenzone-products` : 11 des 15 fiches sont liées depuis les pages
  relues.
- Card Game `naruto-cardgame-sealed` : 3 boutiques, non relues.
- JCC `carddass-fr-dbz-names` (étape `--names`) et `carddass-fr-packshots`
  (index Wayback du dossier).
- Data Carddass `chitoroshop` (étape `--crawl-chito`).
- Data Carddass et Shippuden : les deux listes Suruga-ya (étape
  `--crawl-suruga`). Une lecture simple du site répond 403. Les relevés déjà
  versionnés n'en couvrent que 197 sur 1 094, et 105 sur 263. En cas d'échec, la liste réduite pèse 41 Ko.

**Une relecture ne doit jamais effacer une ligne.** Preuve :
`chitoroshop.json` avait 168 lignes dans git, il en a 119 ; 49 cartes sont
sorties avec les annonces vendues.

### B (13)

- **Leclerc, 11 listes de produits** : l'étape `ledgers` écrit déjà celle de
  `sw17`. Il reste à déclarer les 11 autres opérations. Fiches Paninimania et
  Bibelotmania non relues.
- **Ninja Ranks `panini-eu-products`** : fiche Paninimania, non relue.
- **Mythos `narutotcgmythos-checklist`** : l'API officielle répond maintenant 401. La liste de narutomythos.com, déjà synchronisée, retrouve 584 cartes sur
  636 par numéro et rareté. Manquent 30 missions (numérotées autrement, sans doute récupérables), 8 `SV`,
  6 peu communes, 5 promos `M` et 3 légendaires. Elle ne distingue pas les deux éditions du premier chapitre.
  La galerie publique du site passe par un relais prévu pour protéger l'API :
  **non appelé**, choix du propriétaire.

### C (12) : ne plus les lire

- Pokémon `coleka-mcdo-en` : aucune rubrique active.
- Ninja Ranks `inkworks`, `leboncoin-checklist`, `paninionline-official` :
  aucun lecteur.
- Data Carddass : `hatatoy`, `rakuten-surugaya-narultimate`,
  `suruga-cat-501080113-live`, `suruga-scan-discovered-batch1`,
  `suruga-scan-g8903745-g8904010`, `suruga-scan-g900`,
  `suruga-ya-data-carddass.json` : aucun lecteur. `suruga-scan-gl411` : ses 125
  cartes sont toutes dans la liste Suruga-ya.

### D (12) : à soumettre au propriétaire

| Liste                                 | Pourquoi elle ne se relit pas                                              | Minimum à garder                            |
| ------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------- |
| Pokémon `mcdn-gallery`                | Le code `30TH` du set `me5-5` n'a été trouvé sur aucune page lue           | 1 ligne ; nombre de cartes via TCGdex       |
| Card Game `bandai-welcome-gallery`    | 12 images sur la page, sans aucun nom                                      | 12 noms et étiquettes                       |
| Ninja Ranks `european-ns-checklist`   | Noms venus de laststicker, qui refuse                                      | 6 noms                                      |
| Ninja Ranks `french-titles`           | Noms lus à l'œil sur la photo de la carte 72                               | 72 noms, 0,9 Ko                             |
| Ninja Ranks `language-specific-cards` | Textes lus à l'œil sur les scans                                           | 9 titres                                    |
| Ultra `laststicker-checklist`         | laststicker refuse ; animecollection.fr n'affiche pas les noms sur sa page | 25 noms : un personnage toutes les 4 cartes |
| JCC `press-packshots`                 | Images choisies une à une sur 12 sites                                     | 37 adresses, 5 Ko                           |
| Bleach `press-packshots`              | Idem, 6 sites                                                              | 9 adresses, 1,3 Ko                          |
| Data Carddass `ebay`                  | Annonces collées à la main ; 124 cartes n'ont aucune autre face            | 268 numéros et identifiants, 8 Ko           |
| Data Carddass `mercari`               | Idem ; 21 cartes sans autre face                                           | 22 numéros et adresses                      |
| Data Carddass `fril`                  | Idem ; les 2 cartes ont une autre face                                     | 2 lignes, ou rien                           |
| Data Carddass `nao-yoshi-seesaa`      | Site en 403 ; copie Wayback non cherchée ; liste du disque vide            | À mesurer : 165 Ko dans git                 |

Pour Ultra et `european-ns-checklist`, Coleka pourrait donner les noms : à
essayer avant de trancher. Hors nao-yoshi, le tout tient en une vingtaine de Ko.

## Suite du travail

**État au 28 décembre, 9 h : posé dans `src/`.** Suite complète : 12 413 tests
passés, 2 échecs.

- `untrackedSourceGuard` : des fichiers Yu-Gi-Oh! pas encore dans git ; réglé par
  leur commit.
- `nextImageRemoteHosts` : cinq fiches Atari gardent des liens directs vers
  atariage.com. Le worker quittait sans attendre la copie locale des images ;
  c'est corrigé, et `enrichmentRevisionSweep` refait ces fiches de lui-même.

Une moisson dbzcollection incomplète ne retire plus de tirage du JCC et n'est plus
notée comme finie. Les étapes des packs touchés restent à voir dans une vraie Sync.

### Ce que fait le code

- Une liste absente est refaite par la Sync en ligne. Une relecture ajoute ou
  met à jour, elle n'efface jamais une ligne. Une source en panne garde la
  dernière liste, n'arrête qu'elle-même et paraît dans le relevé de Sync.
- Ce qui n'est que réglage (adresses de rubriques, opérations Leclerc) est
  déclaré dans le code.
- Les relevés longs (Suruga-ya, Carddass japonais et italien) partent de la Sync
  en ligne, une fois par mois au plus.
- Deux gardes : toute liste lue a une étape qui l'écrit ; chaque `extract.ts` se
  charge sans `data/`. Sur l'ancien code, la seconde refuse Bleach et JCC.

### Contrôles

| Pack                    | Relecture comparée au disque                                                                              |
| ----------------------- | --------------------------------------------------------------------------------------------------------- |
| Pokémon                 | McDonald's : 22 campagnes PokéCardex sur 22, pokemon.com 2 sur 2, Coleka 2 sur 2                          |
| Kayou                   | 2 284 cartes sur 2 284, et 212 de plus                                                                    |
| Ninja Ranks             | 100 sur 100                                                                                               |
| Ultra                   | 100 sur 100                                                                                               |
| Mythos                  | Lorenzone : 198 sur 198 et 164 sur 164                                                                    |
| Card Game               | 6 cartes sur 6, produits identiques                                                                       |
| JCC, Lamincards, Bleach | Réglages déclarés identiques aux anciens fichiers                                                         |
| Data Carddass           | TV Tokyo 100 sur 100 ; nao-yoshi 339 cartes venues de 2 articles sur 5                                    |
| Leclerc                 | Les 11 opérations déclarées redonnent les listes actuelles ; pages Paninimania et Bibelotmania non relues |

### Mythos : ce que le repli ne couvre pas

Si la liste officielle disparaît, narutomythos.com redonne 401 clés exactes sur 636. Le chiffre de 584 comptait numéro et rareté sans distinguer les éditions.

- **ks1**, 185 sur 186 : manque `0133-l`.
- **ks1promo**, 12 sur 21 : `0104-vv2w`, `0105-vw`, `0107-vw`, `0107-vv2sc`,
  `0108-vv2sc`, `0108-vv2`, `0109-vw`, `0128-vv2`, `0133-vv2`.
- **ss2**, 200 sur 242 : `0005-vv2rc`, les 31 holos `h` de 0079 à 0084 et de 0086
  à 0110, `0114-vrc`, `0121-spv2`, `0121-vv2re`, `0123-vrc`, `0126-vv2re`,
  `0126-vv2rc`, `0127-vv2rc`, `0137-vv2rc`, `0147-vv2w`, `0148-vv2w`.
- **ks1e2**, 4 sur 187 : le site ne distingue pas la deuxième édition du premier
  chapitre.

### Classe D après les vérifications

Deux listes en sortent : Bleach `press-packshots` (seul un test la lisait) et,
en partie, `nao-yoshi-seesaa` (2 articles sur 5 dans les archives ; les 3 autres
répondent 403 et n'ont pas de copie lisible).

Il en reste dix, absentes du projet actuel : `mcdn-gallery`,
`bandai-welcome-gallery`, `european-ns-checklist`, `french-titles`,
`language-specific-cards`, `laststicker-checklist`, JCC `press-packshots`,
Data Carddass `ebay`, `mercari` et `fril`. Leur absence appauvrit le catalogue
sans arrêter la Sync.

**Vérifié le 28 décembre** : les dix sont dans l'historique git, à l'octet près,
sous `git show ab86fb92^:src/providers/<provider>/curated/sources/<liste>.json`.
Elles ne peuvent donc pas être perdues ; seule la Sync ne sait pas les remettre.
Le même endroit garde les cinq articles nao-yoshi, dont les trois que le site
refuse : 541 lignes, 520 avec le contenu du code-barres, 32 Ko.

Coleka (noms Ultra et NS1 à NS6) : page refusée sans navigateur, et Internet
Archive était hors ligne le 27 décembre. **Non tranché**, à réessayer.

### Reste à faire

1. Lancer une Sync des packs touchés pour voir les étapes tourner en vrai.
2. **DON!!** : rien à télécharger de plus, la Sync lit le PDF japonais posé par
   l'étape des documents (`documents/ja/checklist/don-cardlist.pdf`). Essai sur
   ce fichier, sortie hors du projet : 262 cartes sur 262, mêmes légendes, codes
   produit, positions, tailles et tirages. Les 786 faces posées (262 en trois
   langues) montrent les mêmes images. Seul écart : les couleurs d'imprimerie
   (CMJN) sont converties un peu autrement ; les faces déjà posées restent. Une
   édition qui changerait l'ordre des cartes connues est refusée.
3. ygocards.fr : étape activée par la session Yu-Gi-Oh! ; les images absentes (404) sont
   retenues 30 jours. Vérifié sur la Sync du 27 décembre : 38 absences
   retenues, 0 échec.
4. Images uniques d'annonces (eBay, Mercari, Suruga-ya, Fril), qui peuvent
   disparaître des sites : voir
   [l'archivage Wayback](2026-12-30-archivage-wayback.md).
5. **Scellés Lorcana du site officiel** : pendant l'étape `products`, 105 lignes
   sortent de l'index puis y sont remises par la même étape. Une coupure à ce
   moment les laisserait absentes jusqu'à la Sync suivante. Les scellés CardNexus
   n'ont plus ce défaut (`6df9488b`).

### Listes faites à la main : versionnées le 30 décembre

Accord du propriétaire. Neuf listes et les trois articles nao-yoshi refusés par le
site sont dans `curated/sources/` de leur provider, environ 135 Ko, et le code les
lit là. Mêmes données que `data/`, comparées ligne à ligne. `fril` n'est pas gardé :
ses deux cartes ont une autre image.

La liste eBay est plus longue que prévu : 268 images, plus 98 annonces dont la photo
a été refusée mais qui sont seules à nommer leur carte.

Les anciennes copies restent dans `data/<pack>/sources/` ; plus rien ne les lit,
sauf `nao-yoshi-seesaa`, que la Sync complète.

**Contrôle en vraie Sync.** JCC Dragon Ball : fait le 30 décembre, 56 images de produits
posées, aucun échec, comme avant.

- [x] Pokémon, Ninja Ranks et Ultra Challenge : Sync passées le 30 décembre après la pose, mêmes comptes
      qu'avant (Ranks 108 tirages et 81 titres localisés, Ultra 100 tirages).
- [x] Naruto Card Game et Data Carddass : contrôlés le 30 décembre à 14 h. Card Game inchangé (241 tirages).
      Data Carddass relit les articles nao-yoshi : 880 références au lieu de 339, 215 noms au lieu
      de 0, 751 raretés au lieu de 311 ; ses 268 images eBay sont de nouveau suivies, contre une.
- [x] JCC Dragon Ball, boutique Hatatoy : 20 images en 404. La boutique n'a pas de photo pour ces
      produits et le code inventait une adresse. Corrigé le 30 décembre : seul leur titre japonais est
      gardé. Les 37 autres cartes sans image ont un numéro porté par plusieurs tirages.
- [x] Hatatoy et Chitoroshop : 85 images déjà sur le disque étaient retéléchargées à chaque Sync.
      Corrigé le 31 décembre. La recherche par numéro ne voyait pas les cartes à lettre (`d0012a`) :
      la boutique créait un doublon (`d0012`), effacé par la Sync suivante, puis recréé. Au passage,
      le doublon écrasait le titre français de la vraie carte. Rejoué deux fois sur une copie :
      61 doublons en moins (2 721 cartes), 26 titres français rendus, 21 faux titres français
      retirés, plus rien à retélécharger. 12 cartes japonaises perdent un « Holo » deviné : la
      source le donne pour une Super Série, sans dire lequel des dessins du numéro.
- [x] JCC Dragon Ball : la Sync du 30 décembre au soir a échoué parce que `tcg-db.nikita.jp` ne
      répondait pas. Depuis le 31 décembre, une boutique ou une liste secondaire en panne est
      signalée et la Sync continue avec son dernier relevé.
- [ ] JCC Dragon Ball : relancer la Sync depuis l'admin pour réparer le vrai catalogue, puis
      contrôler 2 721 cartes environ et aucun titre français en japonais.

### Contrôles du 30 décembre

- **Masters** : 371 produits, dont les 50 de CardNexus, alors que la Sync du
  30 décembre s'est arrêtée en route (2 h 44). Liens refaits le 28 décembre.
- **Lorcana** : 375 produits, les 126 de CardNexus présents (deux sont fondus avec
  la ligne d'une autre source).
- **Yu-Gi-Oh!, Magic, One Piece** : Sync terminées dans la nuit.
- **Fiches Atari** : la garde des hôtes d'images (`nextImageRemoteHosts`) passe.
- **Pas fini à midi** : la Sync Masters et les suivantes, reprises depuis par le worker.
