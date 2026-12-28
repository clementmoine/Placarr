# Audit Pokémon de bout en bout (nuit du 2026-12-20 au 21)

Audit fait sans le propriétaire, **en lecture seule** : aucune Sync, aucun job,
aucune écriture en base ni dans `data/`, aucun code modifié. Le réseau n'a été
lu que par le client HTTP partagé (`httpGet`, persistance du disjoncteur
coupée) : TCGdex, pkmcards.fr, plus une recherche web pour le calendrier
officiel.

Modules lus : `src/providers/pokemon/` (`tcgdex`, `live` = `pokemontcglive`,
`pkmmarket`), leurs README, `src/core/catalog/registry.ts` (les trois modules y
sont enregistrés), `docs/tcg_support.md`, `docs/pokemon_live_rainier.md`, le
skill `add-tcg-line`, `docs/ADR.md` (ADR-056, ADR-057).

> **Pendant l'audit, une Sync `pokemontcglive` tournait.** Le job lancé par
> l'admin à 16:21 a été relâché à l'arrêt d'un worker puis repris
> (`BackgroundWorkJob` `status = running`, erreur « Released on worker
> shutdown — will retry »). `catalog.sqlite` a été réécrit à 22:22 et
> `live.sqlite` à 22:11. Les chiffres ci-dessous datent de 22:20 à 22:45 et
> peuvent bouger un peu quand ce job aura fini.

## 1. Ce qui est bien branché

| Sujet                     | Constat mesuré                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Registre                  | `tcgdexModule`, `pkmmarketModule` et `pokemontcgliveModule` sont enregistrés (`src/core/catalog/registry.ts:47-49`, `:195`, `:201`).                                                                                                                                                                                                                               |
| Sets papier EN / FR       | TCGdex annonce 221 sets EN et 203 FR. Le pack en a 217 EN et 198 FR. **Chaque set manquant est vide côté source** (`cards: []` malgré un `cardCount`), voir §2.1. Pour tous les sets présents, le nombre de cartes vaut le `cardCount.total` de TCGdex (214/217 EN, 191/198 FR à l'unité près ; le reste est en §2.2).                                             |
| Sorties récentes          | `me06` Règne Delta (6 nov. 2026, 141 cartes EN+FR), `me05.5` 30ᵉ Anniversaire et `me05.5c` Collection Classique, `me05` Nuit Noire, `m6` / `m6a` JA : tous présents et complets, faces comprises. Aucune extension papier n'est sortie depuis Règne Delta. La suivante est **Poings Fluides (ME07), le 6 février 2027** (accès TCG Live le 4 février).             |
| Index sqlite              | `data/pokemon/catalog.sqlite` : 332 sets distincts, 37 131 tirages (34 650 imprimés, 2 481 `printed = 0` pour Pocket et Jumbo), 59 630 titres (EN 23 920, FR 22 349, JA 13 361). Le dernier bilan TCGdex (`logs/tcgdex-prints-last-run.json`, 20/12 16:33) donne les mêmes chiffres : 539 couples set × langue, 59 629 titres.                                     |
| Faces                     | Tirages imprimés avec face dans leur langue : FR **20 134 / 20 233** (99 sans face), EN 20 763 / 21 439, JA 12 154 / 13 361. Aucune face d'une autre langue (règle du README). Les sets récents sont à 100 %, sauf `me05.5` (158/161) et `mep` EN (117/119).                                                                                                       |
| Catalogue TCG Live        | CDN Rainier `1.45.1`, dossier `10101_0000`. `live.sqlite` : 51 684 lignes (25 842 EN + 25 842 FR), 109 sets dont `me6`, `me5-5`, `me5-5c`. Le dernier passage a demandé 32 007 bundles, 32 007 réussis, 0 échec (`logs/last-run.json`).                                                                                                                            |
| Identification (printKey) | `GET /api/prints?type=tcg&printKey=pokemon:me06-001&language=fr` → Scarhino, Règne Delta, face Live et masque `ph`. `pokemon:2011bw-1` (McDo) → Vipélierre. `pokemon:m6-001` (JA) → ヘラクロス. Les ids TCGdex en majuscules sont ramenés en minuscules (`canonicalTcgdexSetId`), et `30th` / `30th-c` deviennent `me05.5` / `me05.5c`.                            |
| Recherche / check-list    | `q=Dracaufeu&catalogue=pokemontcglive` renvoie des tirages. `set=me06` renvoie la check-list du set dans l'ordre (001 Scarhino, 002 Arakdo…).                                                                                                                                                                                                                      |
| Tests                     | `pnpm vitest run src/providers/pokemon` : **77 fichiers, 456 tests verts**, 1 ignoré.                                                                                                                                                                                                                                                                              |
| Foils (branchement seul)  | Pack `src/effects/pokemon/` présent. `card_foil` compte 50 513 lignes, dont 33 942 avec masque. `liveFoilMasks.json` a 1 166 entrées. Pour `me6/fr/001`, `art.webp` et `mask-ph.webp` sont servis en 200 sous `/assets/pokemon/cards/fr/me6/001/`, et le candidat porte `finishShaders` et `finishSheets` (CSS Simey). Le rendu reste à juger par le propriétaire. |

## 2. Trous mesurés

### 2.1 Sets annoncés par TCGdex mais vides à la source (pas de correctif chez nous)

L'API annonce un compte mais `GET https://api.tcgdex.net/v2/<lang>/sets/<id>`
renvoie `cards: []`. Vérifié un par un :

- EN : `wp` (7), `sp` (10), `rc` (25), `jumbo` (160) ; FR : `wp`, `rc`, `jumbo`.
  `jumbo` est de toute façon exclu (série `misc`, `digitalOnly.ts`).
- FR Pocket : `B1a` Embrasement Écarlate (69) et `B2` Parade Onirique (155),
  série `tcgp`. Le pack les garderait avec `printed = 0`.
- **JA : 80 sets annoncés sur 204 sont vides**, par exemple `ADV2`–`ADV5`,
  `PCG10`, `L1a`–`L3`, toute l'ère BW et XY, `SM0`, `SM1+`, `S1H`–`S4a`,
  `S6a`, `S8a`, `S10b`, et les 15 `CS*` (tous nommés « トリプレットビート »
  avec 101 cartes, des doublons de TCGdex). Vérifié sur `ja/sets/BW1a`,
  `ja/sets/S4a`, `ja/sets/CS3b`, `ja/sets/ADV2`.

Ces trous viennent de la source. Il faudra une autre source JA pour BW, XY et
le début de l'ère SWSH : voir §3, point 8.

### 2.2 Sets incomplets à l'unité (TCGdex annonce plus que ce qu'il rend)

```sql
-- data/pokemon/catalog.sqlite
with t as (select p.set_id, pt.lang, count(*) n from prints p
           join print_titles pt using(print_key) group by 1,2)
select s.set_id, s.lang, t.n, s.total_count from sets s
left join t on t.set_id = s.set_id and t.lang = s.lang
where coalesce(t.n,0) <> s.total_count;
```

| Set                               | Langue | Présents / annoncés   |
| --------------------------------- | ------ | --------------------- |
| `wcs23` (Pikachu Yokohama)        | ja     | 1 / 30                |
| `basep` Wizards Black Star Promos | fr     | 26 / 53               |
| `np` Promo Nintendo               | fr     | 21 / 40               |
| `dpp` Promo DP                    | fr     | 42 / 56               |
| `mfb` My First Battle             | en     | 34 / 48               |
| `tk-sm-l`, `tk-sm-r`              | en, fr | 18–19 / 30            |
| `swshp`                           | fr     | 301 / 307             |
| `svp`                             | fr     | 220 / 225             |
| `web1`                            | ja     | 47 / 48               |
| `det1`                            | en     | 19 / 18 (une de plus) |

Ce sont surtout des promos dont TCGdex n'a pas toutes les fiches FR.

### 2.3 Prix : le relevé pkmcards.fr est figé depuis le 22 novembre (bug)

- `data/pokemon/pkmcards-fr.json` (la source de `pkmmarket`, seule source de
  prix de la check-list et du catalogue) date du **2026-11-22 08:12**. Il
  compte 17 266 cartes, dont 16 039 cotées.
- Il ne contient **aucune carte de Règne Delta** (0 slug `me06` / `dlr`).
  pkmcards.fr la publie pourtant : la première page de
  <https://www.pkmcards.fr/cards/liste-cartes-francaises> liste
  `https://www.pkmcards.fr/cards/dlr-fr-001-me06-mega-evolution-regne-delta-scarhino`.
  Toutes les cotes ont aussi un mois de retard.
- **Cause, dans le code** : `scrapePkmcardsCardIndex`
  (`src/providers/pokemon/tcgdex/scrape/faces.ts:872`) sort dès que le fichier
  existe et n'est pas vide (`if (!opts.force && existsSync(file))`, `:882`). Il
  ne regarde jamais `DBSCARDS_LIST_MAX_AGE_MS` (12 h), que
  `scrapeDbscardsIndex` sait pourtant appliquer
  (`src/providers/shared/tcgcards/scrapeList.ts:169-176`). La Sync appelle
  `fillPkmcardsFaces({ force: opts.force, … })`
  (`tcgdex/scrape/paperFacesHarvest.ts:244`) sans `refreshIndex`. Le relevé ne
  bouge donc que sur une Sync forcée.

### 2.4 Prix McDo : la cote Cardmarket via TCGdex est récoltée mais lue par personne

Depuis le retrait de la cote Coleka sur les objets (`4593a123`, 20/12), les
prix McDo du catalogue viennent seulement du relevé Coleka encore affiché par
le navigateur du catalogue (ADR-056) : `coleka-mcdo-prices.json`, **30 cartes
seulement** (rubriques 2023 `_r35163` et 2024 `_r42012`). pkmcards.fr n'a
aucune carte McDo (0 slug `mcdo` / `mcdonald` / `happy-meal`).

Une meilleure source publique est **déjà récoltée** :
`data/pokemon/tcgdex-mcdo-prices.json`, écrit à chaque Sync par
`harvestTcgdexMcdoPrices` (`tcgdex/scrape/tcgdexMcdoPrices.ts`, appelé depuis
`paperFacesHarvest.ts:186`). Il compte **258 cartes McDo, dont 234 avec une cote
Cardmarket EUR**. Chaque carte a un lien profond vers sa fiche, par exemple
`https://www.cardmarket.com/fr/Pokemon/Products?idProduct=281790` pour
`pokemon:2011bw-1`. TCGdex met ces chiffres à jour chaque jour
(`GET https://api.tcgdex.net/v2/fr/cards/2024sv-1` → `pricing.cardmarket.updated
= 2026-12-20T10:14`, `avg 2.07 €`, `idProduct 802823`).

| Campagne                       | Cartes  | Cote Cardmarket via TCGdex     |
| ------------------------------ | ------- | ------------------------------ |
| 2011bw à 2017sm (7 × 12)       | 84      | 84                             |
| `2018sm` / `2019sm` (EN)       | 12 + 12 | **0** (TCGdex n'a pas de cote) |
| `2018sm-fr` / `2019sm-fr`      | 40 + 40 | 80                             |
| `2021swsh`                     | 25      | 25                             |
| `2022swsh`, `2023sv`, `2024sv` | 15 × 3  | 45                             |

Mais **aucun module ne lit ce fichier** : `packTcgdexMcdoPricesPath` et
`tcgdexMcdoPriceLedgerPath` ne servent qu'à l'écrire. Le catalogue ne lit que
les registres déclarés en `colekaPrices` (`shared/coleka/priceIndex.ts:18-23`),
et `tcgdexModule` n'y déclare que Coleka (`tcgdex/index.ts:726`).

Recommandation, **à documenter et non à brancher cette nuit** : faire de ce
registre la source de prix McDo du catalogue. Il porte déjà source, date et
lien profond, donc la provenance est respectée. Il faut l'ajouter par le
contrat déclaratif, sans branche `providerId === …`, par exemple avec un champ
générique de registre de prix et non un nom « coleka ». Côté objets possédés,
`tcgdex.refreshBarcodePriceOffers` interroge déjà Cardmarket via TCGdex au
printKey, donc un McDo possédé reçoit sa cote. La base ne compte aujourd'hui
**aucun objet Pokémon** (`select count(*) from "Item" where "printKey" like
'pokemon:%'` → 0), donc ce chemin n'a jamais tourné sur une vraie donnée.

Pour les cartes encore sans cote (`2018sm`, `2019sm`), TCGdex a déjà le
`idProduct` Cardmarket quand il existe. Il n'y a pas d'autre source publique
gratuite sans compte. Mieux vaut un `null` honnête.

### 2.5 Scellés

- `catalog.sqlite` compte **420 produits, tous FR**, venant de
  pkmcards.fr (`logs/pkmcards-products/products.json`, capturé le 20/12
  16:26) : 193 boosters, 63 coffrets collection, 59 mini-tins, 58 ETB, 20
  displays, 20 tripacks, 7 spéciaux. Ils couvrent 56 codes de set. 414
  produits ont un contenu (6 210 lignes, toutes rattachées à un printKey),
  6 n'en ont pas (3 ETB, 1 booster, 1 coffret, 1 tin).
- **Aucun scellé pour Nuit Noire (`me05`), 30ᵉ Anniversaire (`me05.5`) ni Règne
  Delta (`me06`).** Le trou est chez pkmcards.fr :
  <https://www.pkmcards.fr/products/boosters> ne liste à ce jour ni
  `nuit-noire`, ni `regne-delta`, ni `me05` / `me06`. Le dernier set couvert est
  `chaos-ascendant` (ME04).
- **`product_barcodes` est vide** (0 ligne) : aucun scellé Pokémon ne se
  reconnaît au scan EAN.
- Aucun scellé EN ni JA.

### 2.6 Variantes (reverse, holo, 1ʳᵉ édition, tampons)

- `catalog.sqlite` n'a pas de colonne finition. Les finitions viennent du
  catalogue Live (`live_cards.variant` : `std`, `ph` = reverse, `alt`, `sph`,
  `mph`…). Seuls **15 423 tirages imprimés sur 34 650 (44,5 %)** sont dans un
  set que Live connaît (`logs/tcgdex-live-set-map.json`).
- Pour les 55 % restants (WotC, ex, DP, HGSS, promos, McDo, tout le JA), le
  candidat n'a **aucune finition** : `pokemon:base1-4` (Dracaufeu, Set de base),
  `pokemon:2024sv-1` et `pokemon:m6-001` renvoient `finishes: []`. Or TCGdex
  publie bien les variantes (`variants.normal / holo / reverse / firstEdition /
wPromo`, lues par `finishesFromVariants`, `tcgdex/fetch.ts:237`). Un reverse
  ou une 1ʳᵉ édition d'avant 2011 ne peut donc pas être choisi dans la
  check-list.
- Les tampons (avant-première, Staff, Pokémon League, logos d'enseigne) ne
  sont modélisés nulle part. TCGdex n'en publie pas non plus.
- `logs/tcgdex-live-set-map.json` date du **2026-11-22** : 106 sets Live, alors
  que `live.sqlite` en a 109. `me5-5`, `me5-5c` et `me6` manquent sans doute de
  ce relevé, même si la jointure marche à l'exécution (`me06-001` → bundle
  `me6_fr_001`).

### 2.7 Sync admin et relevé des sources (ADR-057)

`data/pokemon/logs/last-run.json` (20/12, 16:26) :

| Source                 | Requêtes | OK    | Échecs | Statut                     |
| ---------------------- | -------- | ----- | ------ | -------------------------- |
| `api.tcgdex.net`       | 2 874    | 2 874 | 0      | ok                         |
| `api2.ccgtrader.co.uk` | 2        | 2     | 0      | ok                         |
| `assets.tcgdex.net`    | 1 044    | 44    | 1 000  | **partiel** (HTTP 404)     |
| `fullset.fr`           | 1        | 1     | 0      | ok                         |
| `www.coleka.com`       | 2        | 2     | 0      | ok (relevé McDo 2023-2024) |

- Le 404 sur `assets.tcgdex.net` est attendu en partie (faces que TCGdex n'a
  pas). Mais 1 000 échecs tout ronds font penser à un plafond de tâches ou de
  journal. À vérifier dans le journal de l'étape `paper-faces`.
- `extract.cardBundlesProcessed = 0` et `malieBootstrap.fetched = 0` (496
  bases ignorées) : aucun bundle Live nouveau à ce passage. C'est normal,
  Règne Delta était déjà extrait.
- Historique `BackgroundWorkJob` : les Sync `tcgdex` finissent en 12 min à
  1 h 30. Les Sync `pokemontcglive` ont pris 6 h (15/12) et presque 2 jours
  (17/12 07:37 → 19/12 03:31), avec deux reprises après arrêt du worker.
- `fullsetTitles` : 165 titres fullset.fr non rattachés sur 321
  (`tcgdex-prints-last-run.json`).

### 2.8 Docs en retard sur le code

`docs/tcg_support.md`, section « Pokémon — pack `pokemon` (TCG Live) » :

- cite `src/effects/pokemon/cards.json` (généré). Le fichier est
  `data/pokemon/cards.json` (31 993 entrées).
- cite `data/pokemon/live-cards.sqlite`. Le fichier est `data/pokemon/live.sqlite`.
- cite le dos `/foil/pokemon/card_back.webp`. `data/pokemon/foil/card_back.webp`
  n'existe pas, le dos est `data/pokemon/cards/back.webp`.
- dit « série digitale Pocket (`tcgp`) exclue ». Depuis, Pocket est gardé en
  sqlite avec `printed = 0` (`digitalOnly.ts`).

### 2.9 Hors papier, pour information

JCC Pokémon Pocket a sorti « Fusion Double » (29/10/2026) puis « Légende des
Océans d'Argent » (16/12/2026). TCGdex s'arrête à `B2a`. C'est sans effet sur
l'étagère (`printed = 0`).

## 3. Correctifs, du plus petit au plus gros

1. **Relevé pkmcards.fr figé** (§2.3) : dans `scrapePkmcardsCardIndex`, ne plus
   sortir sur la simple présence du fichier. Laisser `scrapeDbscardsIndex`
   appliquer son `maxAgeMs`, une seule règle de fraîcheur. Test d'abord : un
   fichier vieux de plus de 12 h doit déclencher un nouveau crawl. Gain
   attendu : Règne Delta coté, cotes à jour.
2. **Docs `tcg_support.md`** (§2.8) : corriger les quatre chemins et la phrase
   sur Pocket.
3. **Prix McDo** (§2.4) : lire `tcgdex-mcdo-prices.json` dans le catalogue par
   un champ déclaratif de registre de prix, le même mécanisme que
   `colekaPrices` mais sans le nommer Coleka. 234 cartes de 30 à 234 cotées.
   Petite ADR ou ajout à ADR-056.
4. ~~**`assets.tcgdex.net` à 1 000 échecs ronds**~~ (§2.7) — réglé le
   21 décembre : pas de plafond. La Sync suivante (20 décembre, 23 h 08) en
   compte 2 718, toutes en 404, et `limitlesstcg…digitaloceanspaces.com`
   10 328 « bloquées » en 403. Ce sont des sondes d'adresses candidates pour
   des faces que ces sites n'ont pas (les faces présentes ne sont pas
   redemandées) ; le CDN Limitless répond `403 AccessDenied` pour une clé
   absente. Ces téléchargements se déclarent désormais sondes : addendum à
   l'ADR-057. Elles sont aussi retenues 30 jours
   (`data/<pack>/logs/probe-absences.json`) : la Sync ne les redemande plus
   à chaque passage. À voir à la prochaine Sync Pokémon.
5. **Relevé `tcgdex-live-set-map.json`** du 22/11 (§2.6) : vérifier qu'une
   Sync le réécrit. Sinon, brancher son écriture sur l'étape d'index Live.
6. **Variantes hors Live** (§2.6) : quand aucun bundle Live n'est joint,
   exposer `finishes` depuis `variants` TCGdex (holo, reverse,
   1ʳᵉ édition). La lecture existe déjà (`finishesFromVariants`). Il reste à la
   stocker à la moisson, avec une colonne ou une table de finitions dans
   `catalog.sqlite`, puis à la passer au candidat. Ça touche environ 19 000
   tirages imprimés.
7. **Scellés** (§2.5) : EAN des scellés (`product_barcodes` vide). Il faut une
   source publique avec code-barres pour remplir la table : à chercher avec
   le skill `source-research`. Surveiller pkmcards.fr pour Nuit Noire,
   30ᵉ Anniversaire et Règne Delta.
8. **JA BW / XY / début SWSH** (§2.1) : 80 sets vides chez TCGdex. Il faut une
   autre source JA (les fillers Limitless JA, Dittobase JA et Trainers JA
   existent déjà pour les faces) : à évaluer avec `source-research`.
9. **Promos FR incomplètes** (§2.2) : `basep`, `np`, `dpp`, `swshp`, `svp`,
   kits SM. Croiser avec PokéCardex, déjà branché pour les faces (`PRDP`,
   `PRHS`, `PRNI`).

## 4. Non vérifié

- Le rendu des foils, qui attend le jugement du propriétaire.
- Un parcours d'objet possédé de bout en bout (scan, enrichissement, prix,
  check-list cochée) : la base n'a aucun objet Pokémon.
- L'existence d'une campagne McDo France 2025 : TCGdex s'arrête à
  `2024sv`, PokéCardex non relu cette nuit.

## Suite donnée (nuit du 20 au 21 décembre)

- **Liste pkmcards.fr figée** : corrigé (`2095074f`). `scrapePkmcardsCardIndex`
  laisse `scrapeDbscardsIndex` juger de la fraîcheur (12 h) ; la prochaine
  Sync relira la liste et les cotes. Non vérifié sur une Sync réelle.
- **Cote McDo TCGdex** : lue par le catalogue depuis le 21 décembre
  (`catalogPriceLedgers`, addendum à l'ADR-056). Vu dans l'API du
  catalogue : campagne `2011bw` cotée (Vipélierre 1,13 €).

## Reprise du 28 décembre

Points de la liste du §3 relus contre le code et les données du jour.

- **1 à 4** : faits. pkmcards.fr relu le 28/12 (Règne Delta coté), cote McDo
  lue par le catalogue, docs corrigées, sondes 404 déclarées comme telles.
- **5, `tcgdex-live-set-map.json`** : sans objet. Seul l'outil de
  développement `live/extract/audit_tcgdex_map.ts` l'écrit ; rien dans le
  produit ne le lit.
- **6, variantes hors Live** : fait par `595a9772`. `base1-4` rend `holo`,
  `ex1-1` et `dp1-1` rendent `holo` et `reverse`.
- **9, promos FR « incomplètes »** : rien à ajouter. Les cartes qui manquent à
  `basep` (27), `np` (19), `dpp` (14), `swshp` (6) et `svp` (6) ont une fiche
  EN et aucune fiche FR chez TCGdex, qui recopie le compte anglais. PokéCardex
  les liste sous `/FR/`, mais ce dossier sert la carte anglaise quand la
  française n'existe pas (README Pokémon) : ce n'est pas une preuve.
- **McDonald's 2026** (`m26`, 15 cartes) : entré seul depuis (ADR-059).

### Scellés vidés le 28 décembre à 05 h 20

Une coupure de pkmcards.fr a été prise pour une lecture complète :
420 produits listés, **1 seule fiche gardée**, donc 419 scellés sans nom, prix
ni contenu dans `catalog.sqlite`. `876f3400` (09 h 00) garde les fiches connues
pendant une panne, mais la liste déjà vidée restait notée fraîche.

Correctif : `tcgCardsProductsSkipCrawl` ne passe plus son tour quand une fiche
annoncée n'est ni gardée ni retirée par le site (404, noté `goneFiches`). Cela
vaut pour toute la famille TCG Cards. Lorcana, Magic, One Piece et Yu-Gi-Oh!
n'ont aucune fiche manquante.

### Sources trouvées pour les points 7 et 8 (rien n'est branché)

- **Sets japonais vides chez TCGdex** : toujours 80, dont 15 doublons `CS*` ;
  restent 65 vrais sets. [Limitless](https://limitlesstcg.com/cards/jp) les
  publie avec numéro et nom japonais, secrètes comprises. Mesuré :
  [BW1w](https://limitlesstcg.com/cards/jp/BW1w) 54 cartes (TCGdex en annonce
  53), [BW9](https://limitlesstcg.com/cards/jp/BW9) 76 (76),
  [XY2](https://limitlesstcg.com/cards/jp/XY2) 87 (80),
  [CP6](https://limitlesstcg.com/cards/jp/CP6) 103 (87),
  [S1H](https://limitlesstcg.com/cards/jp/S1H) 68 (60),
  [S4a](https://limitlesstcg.com/cards/jp/S4a) 326 (190). Codes différents :
  `BW1w` / `BW1b` contre `BW1b` / `BW1a`, `XY1x` / `XY1y` contre `XY1a` /
  `XY1b`. Limitless commence à BW : `ADV2` à `ADV5`, `PCG10` et l'ère `L`
  demandent une autre source (la recherche officielle pokemon-card.com
  connaît l'ère `L`).
- **Codes-barres des scellés** : pkmcards.fr n'en donne pas. Des boutiques les
  publient, par exemple le display Nuit Noire, `0196214142909`, dans l'adresse
  de [sa fiche Investcollect](https://investcollect.com/pokemon/39076--17-07-2026-display-pokemon-nuit-noire-me05-scelle-francais-0196214142909.html).
  À confirmer sur une seconde boutique avant de s'en servir.
