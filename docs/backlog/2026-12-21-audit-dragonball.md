# Audit Dragon Ball — branchement de bout en bout (nuit du 20 au 21 décembre 2026)

Audit en lecture seule, sans le propriétaire. Rien n'a été lancé (ni Sync, ni
job), rien n'a été écrit en base, dans `data/` ni dans le code. Réseau : lectures
GET (et le POST de recherche de la cardlist Masters, celui qu'utilise déjà le
scraper) depuis le navigateur intégré, sans contourner de vérification
anti-robots. Relevé le 2026-12-20 entre 22 h et 23 h.

Lignes couvertes : Masters (`dbscg` → `data/dragonball/cg/`), Fusion World
(`dbsfw` → `fw/`), Heroes (`dbh` → `heroes/`), JCC / Carddass (`dbsjcc` →
`jcc/`), Lamincards (`dbslamincards` → `lamincards/`), prix (`dbsmarket`).

## État au 28 décembre 2026

**Réglé depuis** (Syncs du 25 au 27 décembre) : FB12, FS13 et FS14 ont leurs
cartes JA (162, 37, 36) ; les bilans portent le champ `sources` ; README à jour.

**Heroes, code écrit, Sync à lancer** : le relevé lit les deux listes officielles
par leur menu (40 séries DBH + 53 Super DBH), promos comprises. Cause de chaque
trou :

- séries Super DBH et promos `133902-133904` : le relevé suivait des liens, pas
  le menu, et une seule des deux listes ;
- `source_url` vide : l'installeur citait l'URL de l'image, refusée par
  `sanitizePublicCitationUrl` ; c'est maintenant la page de la série, sous
  `cardlist/index.php?…` (sans `index.php`, elle est refusée aussi) ;
- GM8 absente du relevé du 17 décembre : une série sans réponse perdait ses
  cartes ; elle garde désormais celles du relevé précédent.

Les rééditions (`UGM10-SEC LC`, `UM10-012 DA`…) sont des cartes à part
(`dbh:ugm10-seclc`), comme l'étaient déjà les `…-SEC2 CP`. Les faces Super DBH
font aussi 172×251 : pas de meilleure image sur ce site.

**Reste ouvert** :

- prix : dbscards.fr, relu du 26 au 28 décembre, ne donne toujours aucun prix pour FB11,
  FB12, FS13, FS14 ni BT32 ; Heroes n'a aucune source de prix ;
- scellés : aucun produit FB12, FS13, FS14, BT32, EX25 ; 217 Masters et 83
  Fusion World sans contenu ;
- `static.dbscards.fr` et `vitorjcorreia.github.io` muets à la Sync Masters du
  25 décembre (6 088 et 1 045 réponses 404) ;
- ligne Super Divers et ADR-049 : à décider par le propriétaire.

## En bref (relevé du 20 décembre)

| Ligne        | Sets pack / upstream             | Cartes pack                | Langues (titres)         | Scellés (avec contenu) | Prix cartes                          | Dernière Sync    |
| ------------ | -------------------------------- | -------------------------- | ------------------------ | ---------------------- | ------------------------------------ | ---------------- |
| Masters      | 91 EN + 77 FR / 91 EN + 77 FR ✅ | 8 691                      | EN 8 675, FR 7 434       | 371 (154)              | dbscards ~70 %, BT32 0               | 17/12 10:01 auto |
| Fusion World | 34 / 34 EN (30 JP) ✅            | 4 654                      | EN 4 636, JA 3 167       | 163 (80)               | dbscards 77 % base, 4 sets 0         | 17/12 08:08      |
| Heroes       | 46 / 40 DBH + **53 SDBH** ❌     | 2 567 (DBH 2010-2016 seul) | JA 2 567                 | 65 (0)                 | aucune source                        | 17/12 08:30      |
| JCC          | 19 (non remesuré en amont)       | 2 782                      | FR 2 382, JA 661, EN 269 | 39 (0)                 | Coleka (étape Sync)                  | 17/12 14:44 auto |
| Lamincards   | 8 (non remesuré en amont)        | 1 139                      | IT 585, FR 392, ES 162   | 7 (0)                  | Coleka (`coleka-prices.json`, 23/09) | 17/12 08:15      |

Requêtes : `sqlite3 -readonly data/dragonball/<pack>/catalog.sqlite "select …
from prints / print_titles / products / product_contents"` ; bilans
`data/dragonball/<pack>/logs/last-run.json` ; jobs
`select payload->>'providerId', status, count(*) from "BackgroundWorkJob" where
kind='catalogProviderSync' …` (tous `completed`, dernier le 17/12 ; deux
`cancelled` « Released on worker shutdown » sur `dbscg`, repris depuis).

## Ce qui est bien branché

- **Registre et hub** : les cinq packs sortent de `GET /api/catalogue/packs`
  (serveur local, 20/12) avec franchise `dragonball`, famille Bandai / Edibas,
  ordre 1000 → 1400. `dbsmarket` est déclaré prix seul.
- **Masters complet au niveau série et carte** : la cardlist officielle EN
  ([us-en/cardlist](https://www.dbs-cardgame.com/us-en/cardlist/)) liste 91
  séries, `scrape-summary.json` en relève 91 EN + 77 FR. Contrôle carte : UB05
  (`category_exp=428032`) = 184 faces, pack `bt32` = 184 ; Premium Anniversary
  Box 2025 (`428425`) = 40, pack `ex25` = 40 ; promos (`428901`) = 1 102 faces,
  pack `p` = 1 105 (8 jetons dbscards fusionnés à part dans `tk`).
- **Fusion World complet en EN** : 34 séries sur
  [fw/en/cardlist](https://www.dbs-cardgame.com/fw/en/cardlist/) (FB01-FB12,
  SB01-02, ST01, FS01-FS14, promos, 4 Release Event Packs), 34 sets au pack.
  FB12 (sorti le 18/12) : 162 entrées sur la page, 162 au pack. À venir, non
  encore listés (normal) : ST02 (15/01/2027), FB13 et FS15 (12/03/2027) —
  [fw/en/products](https://www.dbs-cardgame.com/fw/en/products/).
- **Heroes DBH d'origine quasi complet** : les 36 vagues H1-8, GM1-10, JM1-8,
  GDM1-10 et la catégorie « プロモーションカードGM以前 » (124 cartes) sont au
  pack, au compte près (ex. `category=133001` : 58 / `h1` : 58 ; GM8 `133108` :
  68 / `hg8` : 68).
- **Identification** : `pnpm vitest run src/providers/dragonball` → 84 fichiers,
  476 tests verts, 1 ignoré. `parseDbhPrinted` accepte déjà `MM6-001`,
  `UGM10-SEC`, `BM…`, `UM…`, `SH…` : la printKey est prête pour la SDBH.
- **ADR-057** est en code (`lib/http/syncReport.ts`, commit `a0bb712af`).

## Trous mesurés

### Heroes (`dbh`)

1. **Aucune carte Super DBH.** La « ligne de 46 cartes » est en fait 46
   **sets** (`last-run.json` : `"cards":2567,"sets":46`). Le pack ne lit que
   la cardlist DBH d'origine
   ([dbh/cardlist](https://www.carddass.com/dbh/cardlist/), scraper
   `dbh/scrape/cardlist.ts`, sélecteurs `div.card` / `dummys/`). La SDBH vit
   sur une autre page au gabarit différent :
   [dbh/sdbh_mm/cardlist](https://www.carddass.com/dbh/sdbh_mm/cardlist/?search=true&category=418140)
   (`li.cardCol .cardNumber`, sans pagination). Relevé : **53 catégories, 5 863 cartes** (5 881 numéros affichés : 18 cartes duo en portent deux) — SH1-8 (418001-418008), UM1-12 (4181xx), BM1-12,
   UGM1-10, MM1-6 et cinq catégories de promos (313 + 459 + 400 + 349 + 135
   entrées). Les entrées comptent des rééditions (`HGD10-SEC2 LC`,
   `BM8-054 P`…) : le nombre de printKeys distinctes sera un peu plus bas.
2. **819 promos DBH d'origine manquantes** : catégories `133902` (GM, 198),
   `133903` (JM, 231), `133904` (GDM, 390) absentes de
   `sources/carddass-dbh.json` (elles portent `GPB-`, `JPB-`, `GDPB-`, `HUM2-5`…).
   GDM10 `133310` montre 74 entrées dont 6 rééditions `…-SEC2 CP`, ramenées
   par le relevé sur leur set d'origine.
3. **Scellés sans cartes** : les 65 produits sont tous SDBH (Extra Booster
   Pack 1-4, Big Bang Booster, Ultimate Booster…) alors que le pack n'a que
   des cartes DBH ; `product_contents` = 0 ligne. Aucun prix produit.
4. **Faces basse définition** : vignettes `dummys/` 172×251
   (`heroes/cards/ja/pj/07/art.jpg`), dos `back.webp` provisoire
   (`curated/BACK.md`).
5. **Provenance** : les 2 567 `prints.source_url` sont vides (règle « lien
   profond »).
6. **Docs en retard** : `src/providers/dragonball/README.md` dit encore
   `dbh` = `living` alors que `dbh/index.ts:57` déclare `finished`. L'alias
   hub `sdbh` envoie vers un pack sans carte SDBH.
7. **Pas de source de prix** pour Heroes.

### Fusion World (`dbsfw`)

1. **JA en retard sur trois séries** : FB12, FS13, FS14 n'ont ni titre ni face
   JA (`select set_code, count(*) from prints … not exists … lang='ja'` →
   `fb12|162`, `fs13|37`, `fs14|36` ; `fw/cards/ja/fb12` absent) alors que
   la cardlist JP les liste (`584012`, `584113`, `584114`). Les autres séries
   ont aussi un tiers d'impressions sans JA ; ce sont surtout des parallèles
   propres à l'EN (à confirmer avant d'en faire un trou).
2. **Scellés récents manquants** : aucun produit FB12, FS13, FS14, ni le
   « 2nd ANNIVERSARY SET » (18/09/2026). 57 des 126 boosters / decks n'ont pas
   de contenu ; 59 produits n'ont pas de `set_code`.
3. **Prix** : dumps `fw/dbscards-{en,ja}.json` du 17/12 ; 1 736 impressions
   de base sur 2 262 cotées (77 %), parallèles non cotées ; **FB11, FB12,
   FS13, FS14 : 0 ligne** dans le dump ; 85 lignes sans `ref`.

### Masters (`dbscg`)

1. **Prix** : `cg/dbscards-{fr,en}.json` (17/12) → 6 100 impressions cotées
   sur 8 691 (~70 %) ; **BT32 (UB05) : aucune ligne** dans les dumps.
2. **Scellés** : 371 produits, 217 sans contenu ; aucun produit BT32 ni EX25
   (`select set_code,kind,count(*) from products where set_code like 'bt3%'
or set_code like 'ex2%'`).
3. FR : 1 241 impressions sans titre FR, attendu (séries EN / Asie seules, 77
   séries FR contre 91 EN).

### JCC (`dbsjcc`) et Lamincards

- JCC : 39 produits, 0 contenu ; 1 920 impressions sur 2 782 sans
  `source_url`.
- Lamincards : 7 produits, 0 contenu ; prix Coleka du 23/09.
- Upstream (dbzcollection.fr) non remesuré cette nuit.

### Sync admin (toutes lignes)

- Les cinq `last-run.json` datent du 17/12, avant l'ADR-057 (20/12) : **aucun
  champ `sources`**, donc aucune source en échec relevée. La prochaine Sync de
  chaque pack le remplira ; d'ici là on ne sait pas quelles sources ont été
  muettes.
- Aucun `ItemCatalogLink` ni `PriceOffer` Dragon Ball en base : rien de
  collectionné pour l'instant ; les prix `dbsmarket` sont lus dans les dumps
  locaux au rafraîchissement (`evidenceOnlyPriceRefresh`).

## Dragon Ball Super Divers : une ligne ?

Oui, elle le mériterait. La suite de la SDBH a démarré le 7 novembre 2024 et
continue : site officiel [dbsdv.com/cardlist](https://www.dbsdv.com/cardlist/)
(`?series=598013`), **13 vagues** (598001-598013, codes `SDV13-001`…), une
catégorie promos (598901), des produits retail cartes (First Pack, deux
Entry Deck Sets, Advance Packs 1, 2, « Battle of Saiyan », « 40th
Anniversary », Ultimate Diver BOX) et un test de terrain (598000). Même
éditeur, même modèle (cardlist JA paginée par série, jeu d'arcade + packs
retail) : une ligne `createLocalTcgLine` sur le modèle de `dbh`, avec ses
propres préfixes `SDV`. Non créée (hors périmètre de l'audit). Sources
secondaires vues : [price-base.com (DBSDV)](https://price-base.com/useful/battle-of-saiyan-hit),
[dragon-ball-official.com](https://en.dragon-ball-official.com/news/01_4099.html).

## Ce qu'il faudrait pour compléter `dbh`

1. Un second relevé dans `dbh/scrape/` pour la page `sdbh_mm/cardlist` :
   lister les `option` `418…` du `select` (53 séries), lire `li.cardCol`
   (`.cardNumber`, `.cardName p`, `.rareCol dd`, image), puis l'écrire dans
   un ledger à part (ex. `sources/carddass-sdbh.json`) installé par
   `install/fromLedgers.ts`. Clés : `parseDbhPrinted` couvre déjà les
   préfixes ; à vérifier sur les suffixes à espace (`UM10-012 DA`,
   `HGD10-SEC2 LC`, `BM8-054 P`), qui sont des rééditions ou variantes à
   rattacher, pas des cartes nouvelles.
2. Ajouter au relevé DBH les catégories promos `133902`, `133903`, `133904`
   (819 cartes), même gabarit `div.card` que l'existant.
3. Une fois les cartes SDBH là, relancer l'ingestion des scellés : les 65
   produits pourront recevoir leurs contenus (`curated/products-contents.json`).
4. Faces : chercher une image plus grande que `dummys/` côté SDBH (le gabarit
   `sdbh_mm` sert ses propres images), sinon garder les vignettes.
5. Renseigner `source_url` (URL de catégorie) à l'installation.
6. Prix : aucune source branchée ; à étudier ensuite (skill `source-research`).

Volume estimé : ~5 900 entrées SDBH + 819 promos DBH, soit environ 3 à 4 fois
le pack actuel.

## Correctifs, du plus petit au plus gros

1. **README** `src/providers/dragonball/README.md` : `dbh` → `finished`, et
   préciser « DBH 2010-2016 seulement ; SDBH à venir ».
2. **Relancer une Sync de chaque pack Dragon Ball** (admin) pour obtenir le
   champ `sources` de l'ADR-057 et savoir si une source est muette.
3. **Fusion World JA** : vérifier pourquoi FB12 / FS13 / FS14 ne sont pas
   relus en JP (la catégorie existe : `584012`, `584113`, `584114`) ; une
   Sync suffit peut-être (FB12 sorti le 18/12, la dernière Sync date du 17).
4. **Prix dbscards** : re-télécharger les dumps (BT32, FB11, FB12, FS13, FS14
   absents) ; vérifier si dbscards.fr les liste déjà.
5. **Scellés récents** : FB12, FS13, FS14, 2nd Anniversary Set (FW) ; BT32,
   EX25 (Masters).
6. **Promos DBH** `133902-133904` dans le relevé Heroes (819 cartes).
7. **`source_url`** des impressions Heroes (2 567) et JCC (1 920).
8. **Contenus des scellés** : 217 Masters, 57 FW, 65 Heroes, 39 JCC,
   7 Lamincards sans contenu.
9. **SDBH** dans `dbh` (section précédente).
10. **Nouvelle ligne Super Divers** (`add-tcg-line`), après la SDBH.
11. ADR-049 (packs historiques) toujours « Proposé » : à trancher par le
    propriétaire avant tout gros chantier sur `dbscg` / `dbsfw`.
