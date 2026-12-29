# Naruto Carddass / CACG Bandai — recherche sources

> Statut : **provider `narutocarddass` livré** (recherche ouverte le 2026-08-12 ; le
> pack est depuis en place — `data/naruto/` : carddass, shippuden, ninja-ranks,
> ultra-challenge). Besoin utilisateur : **Naruto Carddass Bandai** / **Naruto
> Cartes à jouer
> et à collectionner** (ère ~2002–2008 FR / JP Carddass ; pas le TCG Bandai 2027).
>
> Contrat produit (idem One Piece / Pokémon sans Live) :
>
> - **Catalogue** (éditions, printKey, images, finitions) = obligatoire.
> - **Rendu foil** = seulement s’il existe des **masks / plaques** réelles.
> - Sans mask : tag foil / holo sur l’exemplaire OK, **face plate**.

## 0. Ne pas confondre — plusieurs produits « Naruto cartes »

| Produit                                                  | Éditeur                        | Période                           | Notes                                                                                                  |
| -------------------------------------------------------- | ------------------------------ | --------------------------------- | ------------------------------------------------------------------------------------------------------ |
| **Carddass NARUTOカードゲーム** (JP)                     | Bandai Carddass                | **2002-12 → ~2006**               | Volumes « 巻ノ壱… » ; types 忍 / 術 / 作戦 (+ clients) ; distributeurs Carddass100 + boosters EX       |
| **Naruto Cartes à jouer et à collectionner — Séries FR** | Bandai (FR)                    | **2002 → 2008**                   | Coleka : **~741** cartes sous « Naruto Carddass - Séries Françaises »                                  |
| **Naruto Collectible Card Game** (EN / US)               | Bandai America                 | **2006-04 → 2013-05**             | ~28 sets (_Path to Hokage_ → _Ultimate Ninja Storm 3_) ; même famille de jeu que les early FR « CACG » |
| **Data Carddass ナルティメットカードバトル**             | Bandai arcade                  | ~2005+                            | Cartes à code barre arcade (`DN-…`) — **autre ligne**                                                  |
| **Naruto Mythos TCG**                                    | CICABOOM                       | 2025–                             | Jeu distinct                                                                                           |
| **Naruto Card Game** (nouveau)                           | Bandai Card Games + Asmodee EU | Annonce 2026, **sortie été 2027** | Ligne catalogue `naruto/cardgame` (display FR précommande) — **pas** cette collection Carddass legacy  |
| **Kayou / Dual Story / etc.**                            | Divers CN / modern             | 2020s                             | Hors Bandai Carddass legacy                                                                            |

Le besoin Placarr ici = **legacy Bandai jouable / Carddass** (surtout **FR + JP**, éventuellement EN CCG). Traiter Mythos / Kayou / 2027 comme d’autres `game` ids plus tard.

## 1. FR — ce que le collectionneur appelle « Carddass / CACG »

Édition européenne Bandai (« Naruto Cartes à jouer » au dos ; exemplaires **Made in Belgium** attestés, copyright Kishimoto / Bandai, ex. 2007).

### Numérotation FR (vérifiée Manga-News + phys.)

| Préfixe | Type FR   | Exemple                            |
| ------- | --------- | ---------------------------------- |
| **NI-** | Ninja     | NI-203 Itachi Uchiwa               |
| **TE-** | Technique | TE-171 Les mille oiseaux           |
| **TA-** | Tactique  | **TA-190 La fête** (Holo, Série 4) |
| **CL-** | Client    | CL-18 Koji                         |

Ce n’est **pas** le schéma EN (`N-` / `J-` / `M-`) ni JP (忍 / 術 / 作戦). **Ne pas mapper FR↔EN sur le numéro seul.**

### Séries (Coleka + Manga-News decks)

Sous Coleka, branche **[Naruto Carddass - Séries Françaises](https://www.coleka.com/fr/cartes-de-collection/cartes-anime-manga/naruto-cartes-a-jouer-et-a-collectionner/naruto-carddass-series-francaises_r41705)** (~741 cartes) :

| Série | Titre FR           | Année (Coleka) | Ordre de grandeur |
| ----- | ------------------ | -------------- | ----------------- |
| 01    | Le Pays du Vent    | 2002           | ~184              |
| 02    | Détruire Konoha    | 2003–2006      | ~156              |
| 03    | Puissances Cachées | 2006           | ~128              |
| 04    | L’Esprit du Sable  | 2007           | ~126              |
| 05    | Un Nouveau Départ  | 2008           | ~147              |

**[Manga-News — TCG Naruto](https://www.manga-news.com/index.php/collection/TCG-Naruto)** : checklists par deck (Série 1…5 + « Nouvelle Série ») avec **NI/TE/TA/CL**, noms FR, rareté Commune/Holo — ancre checklist très forte (ex. [Deck Série 4](https://www.manga-news.com/index.php/goodie/Naruto-Deck-Serie-4) liste `TA-190 La fête / Holo`).

Gammes produit FR (starters / boosters 2006–07) aussi listées sur [SciFi-Universe — Naruto JCC](https://www.scifi-universe.com/jeux/10095/naruto-jcc/gamme).

Coleka liste aussi, **à part**, les séries **EN CCG** (Série 06…28, etc.) sous le fourre-tout « Naruto Cartes à Jouer et à Collectionner ». **Ne pas merger** sans mapping explicite.

#### Lecture des listes Coleka par la Sync (2026-11-23)

- **Gabarit k5** (depuis 2026-11) : 60 tuiles par page, base = 1re page,
  `?p=1` = 2e. La Sync lit « Page 1 sur N » sur la 1re page et ne demande que
  ces N pages (`colekaListingPageCount`) ; la référence peut porter l'année
  (`Ref. NI-01 · 2002`, retirée au parsing).
- **Mur `/verify`** (Turnstile Coleka) : toute page non mise en cache par le
  CDN y renvoie. Les requêtes passent par le fallback Byparr partagé ; dans
  les essais notés ici, seule `?p=1` passait souvent. Une page encore murée
  garde sa copie en staging et la lecture reste **partielle** :
  `cards.json` ne rétrécit jamais. Le challenge n'exclut pas le provider ;
  les pages bloquées sont à rechecker après cooldown.
- **Rafraîchir une liste murée** : la Sync utilise d'abord le fallback Byparr
  partagé. Si la page reste bloquée, ouvrir la rubrique dans un navigateur où
  la vérification est passée et enregistrer les pages (tuiles k5) sous
  `data/naruto/carddass/staging/<coleka-…>/…listing-<i>.html` (i = 0 pour la
  base). La Sync suivante les relit (cache < 24 h ou mur → copie gardée) ;
  une page inaccessible est à rechecker, pas une raison de sauter le provider.
  Capture du 2026-11-23 : S1–S5 FR, S24 (121 tuiles), S28 (120), Rampage
  Tornado (33).

### 1bis. Ce qu’on avait zappé — hors checklist « Série 1–5 booster »

#### Promos FR (tournois Bandai)

Même **numéro** `NI/TE/TA` que la carte retail, mais **variante promo** :

- En bas de carte : **1 / 2 / 3 shuriken** à la place de la référence imprimée standard.
- Plus de shuriken = plus rare (récompenses tournoi / Japan Expo / ranking, tirages parfois minuscules).
- Premières vagues = surtout **rééditions** de cartes existantes (pas forcément art/effet exclusifs) — communauté 2007 : [narutocarddassfrance — promos](https://narutocarddassfrance.1fr1.net/t544-les-cartes-promotionnelles).
- Exemples cités : TE-01 Kunai / Shuriken, NI-34 Konoha-Maru, NI-24 Zabuza, NI-63 Iruka, NI-65 Moegi, NI-92 Shino, NI-95 Neji, NI-101 Jiraya, TA-63 Réunion des 9 aspirants, TA-74 Monnaie d’échange, TE-34 Grande Cataracte, Gaara, etc. — **liste non exhaustive**.
- Annonce officielle d’époque : pages **carddass.fr** (tournois) — à récupérer via Wayback.

**Modèle Placarr** : pas un second `printKey` magique — plutôt **même print** + axe exemplaire / variante `promo` + `shurikenCount` (1|2|3), comme finish foil. Checklist complète des promos = chantier (forum + photos + archives).

#### Finitions retail (pas des « autres cartes », mais d’autres tirages)

- **Commune vs Holo** sur le même `NI/TE/TA` (Manga-News le tague carte par carte).
- Holos de starters / boosters ≠ promos shuriken.

#### Vague **Nouvelle Série** (2012)

- Retour FR après pause ; **~118 cartes** ; compatible anciens decks.
- Liée à _Naruto Shippuden: Ultimate Ninja Storm Generations_ — **Card Edition** EU (starter + booster + codes in-game).
- Manga-News : [Deck Nouvelle Serie](https://www.manga-news.com/index.php/goodie/Naruto-Deck-Nouvelle-Serie) (sortie ~mars 2012).
- **Hors** Coleka « Carddass Séries Françaises » 01–05 si on s’arrête à 2008 — **à inclure** si le scope = tout le JCC Bandai FR jouable.

#### Produits / trous de numérotation

- Starters thématiques (Maître Hokage, Pays du Vent, Détruire Konoha, Sceller le Maléfice, …) — [SciFi-Universe gamme](https://www.scifi-universe.com/jeux/10095/naruto-jcc/gamme).
- Decks Manga-News listent aussi des **réimpressions** d’anciens numéros dans un deck plus tardif (ex. Série 5 reprend NI-029, NI-191…).
- Trous dans les plages (ex. NI-313 isolé en Série 5) — checklist deck ≠ set booster complet.
- Forum évoque une éventuelle **Série 6** FR jamais claire — à vérifier (probablement non sortie / rumeurs Shippuden).

#### Autres lignes à **ne pas** fusionner dans le même catalogue

| Ligne                                                                                         | Pourquoi hors printKey CACG FR |
| --------------------------------------------------------------------------------------------- | ------------------------------ |
| EN Tournament Packs 1–4, tins (_Ultimate Battle_, _Fierce Ambitions_, …), promos **`PR-xxx`** | Autre locale / autre préfixe   |
| JP promos **`PR`**, Jump / 非売品, magazine                                                   | Autre locale                   |
| **Data Carddass** (`DN-…`)                                                                    | Arcade                         |
| **Miracle Battle Carddass** Naruto                                                            | Autre jeu Carddass             |
| Panini / Ultra (Vintage Naruto « French »)                                                    | Pas Bandai NI/TE/TA            |
| Kayou, Mythos, TCG Bandai 2027                                                                | Autres jeux                    |

## 2. JP — Carddass NARUTOカードゲーム

- Lancement **décembre 2002** (巻ノ壱 : starters + Carddass100 + boosters).
- Extensions « 巻ノ… » jusqu’au moins **巻ノ十六 / 十七** (~2006) ; listes produit hobbyistes + archives [carddass.com/naruto](https://web.archive.org/web/20160304124212/http:/www.carddass.com/naruto/product/).
- Types : 忍 / 術 / 作戦 (+ 依頼人 sur certaines bases).
- Croisements tardifs avec **Data Carddass** (promos `DN` dans boosters) — à **exclure** du printKey Carddass CG sauf intention explicite « Data Carddass ».

## 3. EN — Naruto CCG (Bandai USA)

- Sortie **avril 2006** (_The Path to Hokage_), arrêt **mai 2013** (set 28 _Ultimate Ninja Storm 3_).
- Foils physiques : foil aléatoire + lettering foil sur rares ; Super Rares — **finition exemplaire**, pas de pipeline digital.
- **Hors main sets** : Tournament Packs 1–4 ; tins (_Ultimate Battle_, _Fierce Ambitions_, _Untouchables_, _Rebirth_…) ; promos préfixe **`PR-xxx`** (souvent sans dots de rareté).
- Exclusives tin/US **`N-US097` / `J-US001` / `M-US093`** : autre carte que `N-097`. Disque `nus0097`, printKey `naruto:nus-0097`, affichage `N-US097` — jamais `n0097-us`.
- Archives cardlists : [bandaicg.com (Wayback)](https://web.archive.org/web/20081110102739/http:/www.bandaicg.com/naruto/cardlists_s1.html), spoilers Pojo, CCG Trader / Vintage Naruto.
- **TCDB** (août 2026) : checklists community + scans 250×350, **pas** ingéré sous `cards/`.
  - S1 [_Path to Hokage_](https://www.tcdb.com/ViewSet.cfm/sid/116757/2006-Naruto-Series-1:-The-Path-to-Hokage) (127, préfixe `PTH`) ; S2 [_Coils of the Snake_](https://www.tcdb.com/ViewSet.cfm/sid/117553/2006-Naruto-Series-2:-Coils-of-the-Snake) (131, `COS`, y compris clients `COSC`) ; S3 [_Curse of the Sand_](https://www.tcdb.com/ViewSet.cfm/sid/117701/2006-Naruto-Series-3:-Curse-of-the-Sand) (148, `CUS`).
  - Préfixes TCDB **inventés** : `PTHJ-001` = Bandai `J-001` → disque `j001`. Jamais `pthj001`.
  - [« 2006 Naruto Promos »](https://www.tcdb.com/ViewSet.cfm/sid/118974/2006-Naruto-Promos) (194 cartes, ~11 % d’images) = tiroir COS/CUS/DL/BOD — **pas** `PR-xxx`. Même règle que Coleka `_r4102`.
  - L’index [Gaming N / Years](https://www.tcdb.com/ViewAll.cfm/sp/Gaming?Let=N&MODE=Years) liste S1–S12 + S14–S18 comme **marques séparées** ; **pas** S13 ni S19–S28 (Storm 3 absent). Sid `256824` « 2002 Path to Hokage » = listing mal daté, à ne pas fusionner avec `116757`.
  - Collision set : CCG EN S1 ≠ Carddass FR S1. `narutoSetLabel("s1")` = starters FR. Faces TCDB → `staging/tcdb-en/` si dump, **pas** `cards/s1/en/`. Mapping : `parseTcdbNaruto.ts` + `curated/sources/tcdb-en-ccg.json`.

## 4. Catalogue & APIs

### FR (priorité Placarr)

| Source                                                                                                                                                                        | Rôle                                      | Notes                                          |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | ---------------------------------------------- |
| **[Manga-News TCG Naruto](https://www.manga-news.com/index.php/collection/TCG-Naruto)**                                                                                       | Checklist FR NI/TE/TA/CL + rareté         | ★★★★★ — decks Série 1–5 ; peu d’images carte   |
| **[Coleka Carddass FR](https://www.coleka.com/fr/cartes-de-collection/cartes-anime-manga/naruto-cartes-a-jouer-et-a-collectionner/naruto-carddass-series-francaises_r41705)** | Fiches + visuels FR                       | ★★★★★ — ~741 ; captcha / anti-bot              |
| **Wayback `carddass.fr/naruto`**                                                                                                                                              | **Site officiel FR Bandai** + JPEG cartes | ★★★★★ — voir **§4bis** (mine d’or dump local)  |
| **Wayback `bandaicg.com/naruto`**                                                                                                                                             | Site officiel **EN** CCG + cardlists      | ★★★★★ EN — §4bis                               |
| **[AnimeCollection](https://www.animecollection.fr/)**                                                                                                                        | Visuels potentiels                        | Mentionné par Vintage Naruto — **à sonder**    |
| **[SciFi-Universe Naruto JCC](https://www.scifi-universe.com/jeux/10095/naruto-jcc/gamme)**                                                                                   | Gamme produits FR 2006–07                 | Starters / boosters / prix                     |
| **[Naruto CCG France](https://narutocarddassfrance.1fr1.net/)** (forum)                                                                                                       | Promos shuriken, tournois, decklists      | Mort / figé ~2009–10 — or précieux pour promos |
| eBay / Leboncoin                                                                                                                                                              | Photos validation                         | Secondaire                                     |

### EN CCG (si on étend)

| Source                                                                                                                                                         | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **[CCG Trader](https://www.ccgtrader.net/games/naruto-ccg/)**                                                                                                  | Base EN principale (community)                                                                                                                                                                                                                                                                                                                                                                                                                        |
| **[Vintage Naruto](https://vintagenaruto.com/browse)**                                                                                                         | Faces EN CCG 750×1050 via `api.ccgtrader.co.uk/_/assets/{id}` (s1–s28 + TP/tins/promos). **19/12/2026 : hôte mort (404)** ; les faces vivent sous `api2.ccgtrader.co.uk/assets/{uuid}`, retrouvées par `items/card?filter[old_id][_eq]=NNNNNN` (le `ccg-NNNNNN` de Vintage) → `default_variant_id.image_file` (4 417 / 4 417). Skip _Shinobi's Dream_. **French** = Panini / Ultra, **pas** Bandai `NI/TE/TA/CL`. Ledger : `vintage-naruto-ccg.json`. |
| **[narutocards.ca](https://www.narutocards.ca/)**                                                                                                              | Catalog + tracker Bandai CCG **et Kayou** (~6764) — cross-check EN, pas FR Bandai                                                                                                                                                                                                                                                                                                                                                                     |
| **[narutocardgame.gg](https://narutocardgame.gg/)**                                                                                                            | Hub **TCG 2027** + « retro vault » EN CCG / Mythos / Kayou — **pas** FR `NI/TE/TA`                                                                                                                                                                                                                                                                                                                                                                    |
| **[naruto.lineage2universe.com](https://naruto.lineage2universe.com/)**                                                                                        | Recherche **vivante** s1–s28 + tins + TP + « set 29 » custom. Pas un miroir CDN Bandai. Ledger : `curated/sources/lineage2universe.json`. Boutique custom : [Payhip Band of the Hawk](https://payhip.com/BandoftheHawkCardShop) (`band-of-the-hawk.json`) — TIFF/PNG à imprimer, **pas** les faces EN Bandai.                                                                                                                                         |
| **[TCDB](https://www.tcdb.com/)**                                                                                                                              | Checklists EN CCG + scans community (250×350). Préfixes inventés (`PTHJ-001` → `j001`). S1–S3 2006 cartographiés ; set « Promos » = grab-bag. **Pas** sous `cards/` (collision s1 FR). Mapping : `parseTcdbNaruto.ts` + `curated/sources/tcdb-en-ccg.json`.                                                                                                                                                                                           |
| **[r/Narutoccg](https://www.reddit.com/r/Narutoccg/)**                                                                                                         | Variantes / spreadsheets (ex. inventory CCGTrader). Ne pas crawler. Thread [effect vs cost](https://www.reddit.com/r/Narutoccg/comments/1vjw5hb/question_about_rules_effect_vs_cost/) = règles CCG (`N-1080`), pas un dump. Ledger : `reddit-narutocarddass.json`.                                                                                                                                                                                    |
| **[Goat Cards](https://goatcardsshop.crystalcommerce.com/catalog/naruto_ccg_singles/3837)**                                                                    | Shop CrystalCommerce. Ombrelle **3837** = s1–s28 + TP/promos/tins (Storm 3 = **3920**). Faces shop **350×490** → `cards/{family}/{n0001}/en/` (s1–s27 ; s28 = stop2shop). EXIF 751×1051 non servi ; **pas de dos**. Packshots **uniquement** les trous Coleka (`display-s16`, `s19`, `s21`–`s23`, `s27`). Ne pas inventer `display-s1`…`s6` ni classer Japanese 4/6 en EN. Ledger : `curated/sources/goat-en-ccg.json`.                               |
| **[Primal Marketplace](https://marketplace.primaltcg.com/browse/naruto-ccg)**                                                                                  | Shop **Primal TCG** + catalogue Bandai USA (33 sets / 4420). JPEGs CCG Trader 2019 re-uploadés, **350×490**. Codes TCDB (`PTHN-001` → `n001`, jamais `pthn001`). « Promotional Cards » 194 = grab-bag. `/guest/sets` sans `game=` mélange Primal. 0 listing Naruto au paste. **Pas** ingéré. Ledger : `primal-tcg-marketplace.json`.                                                                                                                  |
| **[Collectors Comet](https://collectorscomet.com/Naruto%20CCG)**                                                                                               | Marketplace multi-jeux. Catalogue Bandai USA 33 éditions ; PNG **750×1050** (même pixels que Vintage). Codes imprimés `N-001` → disk `n0001`, pas PTHN. Promos 142 = grab-bag. Icône Promos = packshot s1. 47 listings au paste. **Pas** ingéré, ne pas crawler. Ledger : `collectors-comet.json`.                                                                                                                                                    |
| **[Card Collector app](https://medium.com/@claudio_69833/the-naruto-ccg-app-release-bd7e9a09ccd9)**                                                            | Companion 2019 (Claudio Atilano / Primal). Decks 50 = CCG Bandai USA. Android `com.narutoapp` disparu du Play Store ; APKPure 1.2.5.1 dit sets **1–29** (skip set 29). iOS encore listé (`id1460633152`). **Pas** d’APK, **pas** ingéré. Ledger : `naruto-ccg-app.json`.                                                                                                                                                                              |
| **[Drive Fansets](https://drive.google.com/drive/folders/1tq0OWmtvZ4Slh8ZlDBEx51uLZUcqnh-T)**                                                                  | 8 dossiers **Fan Made** : Shinobi’s Dreams (s29 Mardo), s30 Henrich, TP5 fan, Silent Humming, tokens… **Archivés** via hub Card Database → `staging/…/hub/`. **Pas** promus dans `cards/` sans attestation. Ledger : `naruto-ccg-fansets-drive.json`.                                                                                                                                                                                                 |
| **[Drive Naruto CCG](https://drive.google.com/drive/folders/1PbZ0xYY94xeBNvrUb-Bbr35ZSAzEeBI7)**                                                               | Hub complet → **staging** (Enhanced, Fansets, decks, rules, Gimp). **Enhanced** seul → `art.drive.webp`. CLI : `Catalogue Sync -- --only scrape --locale drive` ; `--staging-only` archive sans toucher `cards/`. Ledger : `naruto-ccg-drive.json`.                                                                                                                                                                                                   |
| **[Blog cartas HD](https://web.archive.org/web/20231223150358/https://aventurasaventurescas7.blogspot.com/2021/08/cartas-de-naruto-em-hd-para-imprimir.html)** | Miroir PT des **TG Cards puja39** (fan). 16 exemples on-page ; Drive zip **404**. **Pas** Bandai. Ledger : `aventurasaventurescas7.json`.                                                                                                                                                                                                                                                                                                             |
| **[Naruto Montréal](https://narutomontreal.wordpress.com/)**                                                                                                   | 4 quiz 2013. Quiz 1 hotlinkait `bandai.com/naruto/images/cards_s28/` (live 404, CDX 0). Commentaire 8 juin 2013 : Bandai s’arrête au set 28. Ledger : `curated/sources/naruto-montreal.json`.                                                                                                                                                                                                                                                         |
| **[Naruto Card Game Brasil](https://narutocardgamebrasil.blogspot.com/)**                                                                                      | Blog 2013. [Rogue list](https://narutocardgamebrasil.blogspot.com/p/rogue-card-list.html) = ban Unlimited Bandai (04/01/2013), **pas** un dump de faces. Comble s13 _Fateful Reunion_, s19–s21, TP3 ; codes imprimés `N-US` / `J-US` / `C-035`. Post Storm 3 = YouTube `DCpEW7hH5qA` + photo PR-032 Shonen Jump 2008 (pas s28) ; sidebar PR-060 = mission Clash PSN. Ledger : `curated/sources/en-ccg-series.json`.                                   |
| **[Narutopedia CCG](https://naruto.fandom.com/wiki/Naruto_Collectible_Card_Game)**                                                                             | Overview Bandai USA 2006–2013 (10 gains, deck 50). Liste de sets : **saute Sage's Legacy (s24)** et décale s25–s28 ; « Faithful » / « Broken Promise ». Lien `carddas.com` = Carddass JP, pas le CCG. Ledger : `fandom-en-ccg.json`. **Pas** ingéré.                                                                                                                                                                                                  |
| **[Naruto CCG wiki](https://narutocarddass.fandom.com/wiki/Naruto_CCG_wiki)**                                                                                  | Wiki fan quasi vide (~39 pages). Sets OK (s24 présente) mais _Battle of Destiny_ en double. Codes `PTHN-001` = même piège que TCDB (`N-001` → `n001`, jamais `pthn001`). **Pas** un dump.                                                                                                                                                                                                                                                             |
| **[TradeCardsOnline game 48](http://www.tradecardsonline.com/im/selectCard/game_id/48)**                                                                       | DB + play communautaire. **Fermé le 1er juillet 2019**. `game_id` 48 = Naruto (decks 50 cartes = CCG Bandai USA, pas Carddass). `/goal/DC` = dream cards fan. Wayback CDX 2007→ ; HTML pas relu cette session (503). Ledger : `tradecardsonline.json`. **Pas** ingéré.                                                                                                                                                                                |

### JP

| Source                                                                                                                 | Notes                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **[tcg-db.nikita.jp nrt](https://tcg-db.nikita.jp/explist/nrt/)**                                                      | DB communautaire **JP Carddass** (~428 scans / incomplet vs 998 titres officiels). Vue images : [`?mode=img`](https://tcg-db.nikita.jp/cardlist/nrt/?mode=img). Keys N/J/S/I = 忍/術/作/依 → `ni/te/ta/cl`, **pas** EN `n/j`. Faces → `cards/{family}/{ni0001}/ja/`.                                                                                                                         |
| **[Suruga-ya.jp 巻ノ](https://www.suruga-ya.jp/search?category=5&search_word=NARUTO-ナルト-%20カードゲーム%20巻ノ)**   | Occasions **Carddass tabletop** (忍/術/作/依). CDN `cdn.suruga-ya.jp/database/pics/game/{id}.jpg` **351×512**, sans Cloudflare. ~457 singles → `art.suruga.jpg` **même si** nikita (ou un autre dump) est déjà là. **Pas** Data Carddass DN/NM (`suruga-ya-data-carddass.json`). Ex. [依-12 GL636976](https://www.suruga-ya.jp/product/detail/GL636976). Ledger : `suruga-ya-carddass.json`. |
| **[narutozabuza PR忍-1-R](http://narutozabuza.centerblog.net/14-cartes-naruto)**                                       | Un JPEG 400×400 de **PR忍-1-R** (≠ PR忍-1, ≠ NI-001). Ingest `cards/ninja/prni0001-R/ja/`. Ne pas crawler le blog.                                                                                                                                                                                                                                                                           |
| **[Slab-Z 2002 guide](https://www.slab-z.com/post/the-definitive-2002-naruto-card-game-vintage-guide-rookies-grails)** | Guide collection **巻ノ壱** (même jeu que FR/IT). Starter 40 / booster 6 / Carddass100×4 ; **PR忍-1** (flyer Jump Festa 2003) ≠ **PR忍-1-R** (foil). Jump Festa 2001 = merch Shueisha, pas le TCG. Ledger : `slab-z-2002-carddass.json`. **Pas** ingéré.                                                                                                                                     |
| **[carddas.com/naruto](https://www.carddas.com/naruto/)**                                                              | Site officiel JP Carddass CG. **Live 404** (2026-08-16) ; `carddass.com` → Club moderne. Corpus = Wayback (`carddas.com` plus riche). Miroir : `staging/carddas-jp/` via Sync locale ja. Faces officielles = specials sparses (`*_spc2.gif`, quelques `ju-*_dN`) → `art.carddas.*` **à côté** des autres dumps JA. `5th.shtml` = 第五幕 2008 ≠ 巻ノ五. Ledger : `carddas-com-naruto.json`.   |

### Hors scope / faible valeur catalogue FR

- apitcg / Scrydex / TCGdex — pas de couverture legacy observée
- Cardmarket — pas le jeu legacy en 1ʳᵉ classe
- narutocard.io — TCG 2027
- abel30567/NarutoCCGAPI — repo mort
- [Neokyo « Naruto cards guide »](https://neokyo.com/blog/naruto-cards-guide-rare-valuable-cards-and-how-to-identify-them/) — pitch proxy ; « pas un TCG » / « Japan-only » = faux (`neokyo-naruto-cards-guide.json`)

**Pas d’équivalent TCGdex** : catalogue = checklists Manga-News + images Coleka/Wayback (+ dataset maison).

**Identité print** : `naruto:s4-ta190` ; locale = axe exemplaire (`fr` / `en` / `jap`).
Matching FR↔EN = artwork / type / stats, **jamais** le numéro seul (déjà noté §1).

## 4bis. Wayback Machine — sondé 2026-08-12 (CDX)

Pas une piste vague : **les sites officiels sont archivés**, avec des **JPEG de cartes**.

### A. `www.carddass.fr/naruto/` — officiel FR (★ priorité dump)

Hub ~2007–2012, ex. [capture 2007-11-11](https://web.archive.org/web/20071111162612/http://www.carddass.fr/naruto/) :

- Catalogue starters / boosters : `catalogue.htm`, `catalogue_s1.htm` … `catalogue_s4.htm`
- FAQ cartes (refs `NI-…` / `TA-…`), tournois (classiques, régionaux, CdF), « carte de la semaine », deck du mois
- Mentions **série 5** dans les news hub

**Images cartes** sous `…/naruto/images/cartes/` — **~905 JPEG** (+ GIF/PNG) indexés CDX (collapse urlkey). Audit Placarr 2026-08-12 :

| Bucket                                                 |                                                                    ≈ | Placarr                                           |
| ------------------------------------------------------ | -------------------------------------------------------------------: | ------------------------------------------------- |
| Faces NI/TE/TA/CL parseables (art+back)                |                                                              **747** | `data/naruto/carddass/cards/` → **742** printKeys |
| `cartes_med/` miniatures                               | mappés → **move** `cards/…/thumb.jpg` ; seuls les non mappés restent | `staging/…/cartes_med/` (restes)                  |
| `cartes/promo/` collages / tin-box (hors faces typées) |      faces **NI-PR11/16** → **move** `cards/promo/…` ; reste staging | `staging/…/promo/` + packshots non utilisés       |
| Packshots / logos                                      |                             staging (sauf thumbs tin déjà installés) | `staging/…/packshots/`                            |
| Chrome site (UI, comment jouer, …)                     |                                                               **62** | `staging/carddass-fr/images/`                     |

**Verdict dump carddass.fr/images** : **exhaustif pour ce que Wayback a en bytes**
(0 miss sur les 747 faces typées CDX). **Pas** exhaustif pour tout le FR jouable :
l’index Apache S5 listait des JPEG **jamais crawlés** (6 MN S5 + 2 avers absents
avec seulement `-vc`). Détail recovery / pistes :
[naruto_carddass_fr_recovery.md](naruto_carddass_fr_recovery.md). Hors site =
Nouvelle Série 2012, promos shuriken, gap Coleka S2.

**Convention fichier ↔ printKey** (à normaliser au dump) :

- `NINJA-023` → `NI-023` ; `TACTIQUE-190` → `TA-190` ; `TECHNIQUE-030` → `TE-030` ; `CLIENT-018` / `CL-027` → `CL-…`
- `N-US097` → dossier `nus0097`, printKey `naruto:nus-0097` (≠ `n0097`)
- Promo dossier = variante / source tournoi (CdF, qualifs, tin) — croiser shuriken forum

Entrées CDX utiles :

```text
https://web.archive.org/cdx/search/cdx?url=www.carddass.fr/naruto/*&filter=statuscode:200&collapse=urlkey
https://web.archive.org/cdx/search/cdx?url=www.carddass.fr/naruto/images/*&filter=mimetype:image/jpeg&collapse=urlkey
```

Exemple face :  
`https://web.archive.org/web/20071018170742/http://www.carddass.fr/naruto/images/cartes/1/NINJA-001.jpg`  
`…/cartes/s4/TACTIQUE-190.jpg` (TA-190 _La fête_)

### B. `www.bandaicg.com/naruto/` — officiel EN CCG

- Hub + forums archive + **cardlists** : `cardlists_s1.html` … `s15+`, `cardlists_detail.php?s=&c=`
- Ex. [Path to Hokage list](https://web.archive.org/web/20081110102739/http://www.bandaicg.com/naruto/cardlists_s1.html) (`N-` / `J-` / `M-`)
- Images détail carte via `cardlists_detail.php` (captures nombreuses)

### C. JP `carddass.com` / `carddas.com`

- Live [`www.carddas.com/naruto/`](https://www.carddas.com/naruto/) = **404** (constaté 2026-08-16). `www.carddass.com` redirige vers le Club Carddass moderne.
- Produits / listes volumes encore sur Wayback (ex. [product 2016](https://web.archive.org/web/20160304124212/http://www.carddass.com/naruto/product/))
- Peu de JPEG **faces** utiles dans l’échantillon CDX (surtout chrome site) — moins prioritaire que FR `carddass.fr` pour la base EU. Ledger : `carddas-com-naruto.json`.

### D. Autres

- `carddas.com.tw/naruto/` — Data Carddass TW (autre ligne)
- `bandai.fr` — peu de pages Naruto JCC utiles trouvées en CDX ciblé (le vrai hub = **carddass.fr**)
- `www.bandai.com/naruto/images/` — même arbre que `bandaicg.com` ; Wayback a du s1 tôt, **0** capture `cards_s28`. Ledger : `curated/sources/bandai-com-naruto.json`. Faces Storm 3 = stop2shop, pas ce CDN.

### Implication dump

1. **CLI Placarr** : Catalogue Sync — CDX Wayback → faces FR sous **`cards/{set}/fr/`** **+** extras `staging/carddass-fr/images/`.
   - Sans option, la Sync en ligne relève aussi le Japon (carddas.com, naruto-card.jp) et l'Italie (série 6), une fois par mois au plus, et les visuels de produits.
   - `--locale fr|en|jap|s6it` (une seule langue) ; `--cdx-only` / `--cards-only` / `--limit N` / `--force` / `--index-only`
2. **FR** `cards/{set}/fr/` = Wayback `carddass.fr` — seule ligne catalogue pour l’instant.
3. **EN** `staging/bandaicg-en/{images,pages}/` = miroir officiel Wayback `bandaicg.com/naruto` (**hors forums** vBulletin). Images `cards_*` partielles (surtout thumbs) + cardlists HTML/PHP. **Pas** sous `cards/`. TCDB (S1–S3 2006) = même règle : `staging/tcdb-en/` si dump, jamais `cards/s1/en/` à côté du Carddass FR.
4. **JA** `staging/carddas-jp/{www.carddas.com,www.carddass.com}/naruto/` = miroir site officiel (HTML cardlists 巻ノ…, product, PDF règles, specials sparses). **Pas** sous `cards/`.
5. Compléter **hors site** (nikita / Coleka / …) seulement après épuisement de ces miroirs.

## 5. Clients digitaux & foil

| App / outil                                               | Rôle             | Assets foil dumpables ?                        |
| --------------------------------------------------------- | ---------------- | ---------------------------------------------- |
| Client officiel Bandai digital (legacy)                   | **N’existe pas** | —                                              |
| **TTS** Workshop (_Naruto CCG Complete Collection_, etc.) | Jouer EN CCG     | Cartes **plates** ; hors ToS pour dump produit |
| Apps / simulators modernes                                | Mythos ou 2027   | Autre jeu                                      |
| CSS foil générique (simey-like)                           | Analyse only     | **Pas** vérité Bandai Carddass                 |

**Conclusion foil** : holos physiques oui ; **aucun** pipeline Live / Unity / masks. Placarr = face plate + tag finish.

## 6. Implications Placarr

1. **Pack ombrelle `naruto`** (comme `pokemon` / `lorcana`) — **pas** un pack par ligne produit. Les lignes = **sets préfixés** :
   - Layout : `cards/{sN|promo}/{fr|en|jap}/` → printKey `naruto:s4-ta190` (lang hors clé)
   - Même pack pour les trois locales ; EN/JP encore staging jusqu’à promotion sous `cards/{set}/{en|jap}/`
2. **Catalogue fermé** (CACG FR) : candidat idéal pour une **DB locale terminée** (`data/naruto/…` : `catalog.sqlite` + images) — backlog **« Catalogues locaux finis »**, [data-layout.md](data-layout.md).
3. **Provider** : pas d’API live — index offline (Catalogue Sync), pas un poll réseau perpétuel.
4. **FR CACG d’abord** (~741 Coleka + promos + 2012) ; **Storm 3** (CCG Bandai USA set 28) = `cards/s28/en/` + copies FR `cards/s28/fr/` dans le même pack. Autres lignes (Panini Ninja Ranks, Ultra Challenge) = **lignes Catalogue** (`naruto/ninja-ranks`, `naruto/ultra-challenge`), pas des prefixes dans le Carddass.
5. **Finition** = propriété exemplaire (`foil` / holo / `promo`+shuriken) sans rendu.
6. **Prix** = secondaire.
7. **Data Carddass arcade / Mythos / Kayou / 2027** = jeux séparés (autre `game` / pack) — hors ombrelle CACG/CCG legacy si produit vraiment distinct.
8. **Faces** : chaque hôte écrit `art.<source>.<ext>` dans le dossier carte. On ne skippe que si _cette_ source est déjà là — jamais « déjà une illustration ». Affichage = re-rank Affiche (pixels + provenance + artKind) ; `face.json` = audit dig opt-in seulement ; `art.reconstructed` / `art.corrected` restent au-dessus.

## 6bis. GitHub / Reddit / archives machine-readable (2026-08-12)

### Utile pour une base finie

| Source                                                                      | Contenu                                        | Locale | Format                      | Intérêt                                                                                       |
| --------------------------------------------------------------------------- | ---------------------------------------------- | ------ | --------------------------- | --------------------------------------------------------------------------------------------- |
| **[RetroTCG — Naruto CCG](https://retrotcg.net/games/naruto-ccg)**          | ~4 486–4 504 cartes, main + TP + tins + promos | **EN** | Web (+ `/api/card-image/…`) | Archive « closed product line » bien cadrée ; **pas** FR `NI/TE/TA` ; dump bulk non documenté |
| **[vimbzy/NarutoCCG](https://github.com/vimbzy/NarutoCCG)**                 | Sets 1–5 EN (xlsx)                             | EN     | Excel                       | Partiel (5/28 sets) ; seed checklist EN                                                       |
| **CCG Trader** + sheets `r/Narutoccg`                                       | Inventory EN                                   | EN     | Web / Sheets                | Spreadsheets « complete inventory » (liens souvent fragiles / privés)                         |
| **[naruto.lineage2universe.com](https://naruto.lineage2universe.com/)**     | Search EN s1–s28 + tins/TP + set 29 custom     | EN     | HTML                        | Index vivant, pas un CDN                                                                      |
| **Manga-News** decks 1–5 + Nouvelle Série                                   | Noms + ids + rareté                            | **FR** | HTML                        | Meilleure graine **texte** FR                                                                 |
| **Coleka** Carddass FR                                                      | ~741 + images                                  | **FR** | HTML                        | Meilleure graine **visuelle** FR                                                              |
| **[narutocarddassfrance.1fr1.net](https://narutocarddassfrance.1fr1.net/)** | Promos shuriken, listes                        | **FR** | Forum mort                  | Compléter promos / trous                                                                      |
| **[tcg-db.nikita.jp nrt](https://tcg-db.nikita.jp/explist/nrt/)**           | ~428 + images (`N-`/`J-`/`S-`, 巻ノ…)          | JP     | HTML + `/img/card/nrt/`     | JP Carddass CG — dump staging ; **pas** FR                                                    |
| Wayback **carddass.fr** / bandaicg.com                                      | Officiel disparu                               | FR/EN  | Archive                     | Images / listes promo tournois                                                                |

### Faible / hors sujet pour la DB cartes

| Source                                       | Pourquoi                                   |
| -------------------------------------------- | ------------------------------------------ |
| **narutodb.xyz** / gustavonobreza/naruto-api | Lore personnages manga — **pas** TCG       |
| **abel30567/NarutoCCGAPI** + client RN       | App morte ; pas un dump catalogue          |
| **Vadstena/naruto-ccg-collection-manager**   | Tracker perso — **pas** de dataset inclus  |
| **joshdunk98/NarutoCCG**                     | App ; liste singles inutilisable           |
| TTS Workshop mods                            | Assets play ; pas source catalogue produit |

### Verdict « belle base finie »

- **FR** : **Wayback `carddass.fr`** = dump faces + catalogues officiels (~900 JPEG, séries 1–5 + s4 + amorce s6 + promo/). Assembler avec Manga-News (noms) → `data/naruto/carddass/catalog.sqlite`, **geler**.
- **EN** : bandaicg.com cardlists (Wayback) + RetroTCG / sheets.
- **Promos** : dossier `cartes/promo/` sur carddass.fr + forum shuriken — encore incomplet mais **plus vide**.

## 7. Prochaines recherches (avant code)

- Inventaire **site par site** (faces / dos / display / boosters / détails, FR IT EN JA) : [naruto_source_sites_backlog.md](naruto_source_sites_backlog.md).

- [x] Schéma numéro FR : **NI / TE / TA / CL**.
- [x] Promos FR = même id + **shuriken 1–3** — checklist complète **ouverte**.
- [x] Scan GitHub/Reddit/RetroTCG — pas de dump FR GitHub ; EN partiel.
- [x] **Wayback CDX** : `carddass.fr` + `bandaicg.com` (2026-08-12) — §4bis.
- [x] Pipeline scrape local : Catalogue Sync (`src/providers/naruto/narutocarddass/`) — CDX → JPEG → `data/naruto/carddass/catalog.sqlite` + `cards/`.
- [x] Checklist croisée Manga-News S1–S5 ↔ index : `Catalogue Sync -- --only checklist` → `data/naruto/carddass/logs/coverage.{json,md}` + cache HTML `staging/manga-news/` (layout Lorcana/Pokémon : pas de dossier `checklist/`).
- [x] Mapper Manga-News noms + rareté → `print_titles` + `cards-index.json` (`name` / `rarity`) via cache HTML + `Catalogue Sync -- --index-only` (**719**/742 titrés).
- [x] Mapper thumbs site `cartes_med` → **move** réel `cards/…/thumb.jpg` ; staging = uniquement non utilisés (inspectable).
- [x] Inventaire faces manquantes S5 comblées (reconstruct + `art.corrected`) — ledger `known-cards.*`.
- [x] `-vc` = version corrigée (pas verso) → `art.corrected.jpg` ; reconstruct hand-made → `art.reconstructed.webp` (priorité).
- [x] Trous S5 hors CDX comblés via reconstruct + Coleka (`ni232/236/252/253`, `ta221/226`, + `ni241`/`te212`) — [naruto_carddass_fr_recovery.md](naruto_carddass_fr_recovery.md).
- [x] Non publiées (`ta090` HTML-only + S6) dans `unreleased` — **conservées** dans le ledger, pas des suppressions.
- [x] Storm 3 (CCG Bandai USA s28) : scans boutique stop2shop → `cards/s28/en/` (120/120) + ledger `staging/stop2shop-uns3/`.
- [x] Storm 3 FR : scans Coleka `_r16649` (pas l’ombrelle `_r4102`) → `cards/s28/fr/` + ledger `staging/coleka-s28/`. Coleka imprime `NI/JU/MI` ; disque `n/j/m`. Photos collectionneur, pas des rendus Bandai. Pagination HTML souvent derrière le mur « Vérification ». Packshot display (boîte + booster) = rubrique Coleka Série 28 → SKU `display-s28` (pas un booster inventé).
- [x] Sage's Legacy FR : scans Coleka `_r15466` → `cards/{family}/{n|j|m}####/fr/` + ledger `staging/coleka-s24/`. Même mapping NI/JU/MI → `n/j/m`. Display déjà SKU `display-s24` (coleka-en-ccg-covers) — pas un second scellé. EN HD = Drive + Vintage 750×1050 (120/120) ; Coleka FR ≈ 1080×1500 photos collectionneur.
- [x] Dos par langue : `curated/cards/back.{fr|en|it|ja}.png` → `cards/back.{lang}.webp` (pas de `back.webp` générique). CCG Bandai USA = `back.en`.
- [x] Copies FR en main : Kisame `n1650` (mot de passe UNS3 `9EHS44A9ST`, mention `52B`) déjà au catalogue ; **4e Hokage `PR-096`** (`5CBNQ9W86S`) attesté, **pas** le booster s28 — `naruto:pr-0096` via `user-physical-ccg.json`. Face FR : Leboncoin 3233037633 (`art.leboncoin`, toploader). Face EN : Drive `pr096.png` + Coleka `_r38199` (101 promos US, `art.coleka`). « © 2002 MK – 2007 SP » ≠ millésime d’impression.
- [x] Titres attestés sans face : BGG EN S1 (127, `naruto:n-0001` ≠ `ni-0001`), Coleka FR S6 (hors `Carte NI-255`), Slab-Z JA rookies (4), checklist FR en comblement. Pas de `cards/s1/en/`.
- [ ] Inventaire Coleka fiche-par-fiche pour nommer les **~20** S2 (et ± S3/S5).
- [ ] Inventaire complet promo shuriken + Nouvelle Série 2012 (~118).
- [ ] Provider registry / recherche UI (plus tard).
- [ ] EN optionnel : cardlists bandaicg + RetroTCG (staging d’abord). TCDB S1–S3 = mapping `parseTcdbNaruto` prêt ; faces / checklists **pas** promues (`cards/s1/en/` collision FR).
- [ ] JP optionnel : nikita `nrt` / carddas → staging.

## 8. Note — revue ChatGPT

### `naruto_card_archives_sources.md` (2026-08)

**À garder** : schéma `NI/TE/TA/CL` + TA-190 ; Manga-News ; warning Vintage Naruto « French ≠ Bandai FR » ; hiérarchie FR Manga-News → Coleka → Wayback.

**Surévalué** : narutocardgame.gg (hub **2027**) ; matching multi-sources scores FR↔EN = plus tard.

### Share suite checklists ([6a7c988f…](https://chatgpt.com/share/6a7c988f-d050-83eb-8092-32606c2748b2))

Point **actionnable** qu’on n’avait pas encore chiffré en ancre produit :

| Série |   MN listées (deck) | Coleka (cible GPT) | Local carddass (printKeys) |
| ----- | ------------------: | -----------------: | -------------------------: |
| S1    |                 184 |            **184** |                    **184** |
| S2    |                 144 |            **155** |    **135** (−20 vs Coleka) |
| S3    |                 127 |            **128** |               **127** (−1) |
| S4    |                 116 |            **126** |               **127** (+1) |
| S5    | 162 (dont reprints) |            **147** |               **145** (−2) |

→ **Ne jamais prendre le total MN deck comme taille de set.** MN = texte + rareté ; Coleka = taille collection à valider ; carddass.fr = faces qu’on a. Prochaine exploitation : scrape / inventaire Coleka pour combler S2 (−20) et les 6 MN-only S5 sans face.

**CL** : 23 clients au total (continuité avec trous `12–13`, `20–25`) — GPT a d’abord mal borné S3/S4, puis corrigé via MN (`CL-14…17`, `CL-18/19/26`).

**Déjà fait de son plan Phase 1** : parse MN → titres/rareté ; Wayback carddass ; thumbs `cartes_med` mappés. **Pas fait** : Coleka fiche-par-fiche ; AnimeCollection ; export CSV checklist « set,type,number,name,rarity » versionné hors `coverage.json`.

## Réfs

- [one_piece_tcg.md](one_piece_tcg.md) — même gabarit recherche
- [tcg_support.md](tcg_support.md) — printKey, providers, doublons
- [data-layout.md](data-layout.md) — `data/<pack>/` + catalogues locaux finis
- [foil_effects.md](foil_effects.md) — contrat foil
- [backlog.md](backlog.md) — P2 catalogues locaux finis + autres TCG

## `naruto/en-ccg` supprimé, et la ligne Data Carddass ouverte (2026-08-19)

### Le pack EN était un moulage vide

`packs.ts` le disait déjà — « `naruto/en-ccg` is a disk / URL alias, not a
second catalogue » — et `narutoDataPackForCard()` renvoyait toujours
`naruto/carddass`. Sur le disque : `cards-index.json` à `{"cards":{}}`, sqlite à
zéro tirage, `products-index.json` portant **exactement les mêmes seize slugs**
que les seize SKU EN de carddass, et un `cards/` réduit à trois `back.webp`.

Les 50 Mo de `staging/`, eux, n'étaient pas vides. Deux choses n'existaient
nulle part ailleurs : **`bandaicg-en`, 3 635 fichiers / 38 Mo** (contre deux
côté carddass, alors que `scrapeBandaicgCards.ts` vise la voie carddass — un
scrape relancé aurait re-crawlé 2 647 pages Wayback déjà sur le disque), et
`bgg/narutotcglist.xls`. Les quatre autres dossiers étaient des copies exactes,
au fichier et à l'octet.

Fusionné en `--ignore-existing` — la copie écrite par le chemin de code actuel
gagne, la moisson ne comble que les trous — puis contrôlé : **zéro fichier sans
jumeau** avant suppression. Le seul écart, `pages/home.php` (35 057 o contre
31 141), ne tient qu'à du CSS et une balise `generator` vBulletin : aucune
donnée de carte.

Les 966 images du dump sont de l'habillage de site (en-têtes 200×144, boutons
290×80, fonds 770×699), et c'est attendu : le ledger `bandaicg-en-cardlist.json`
dit « Titles only — no faces ».

### Data Carddass : le modèle est prêt, la source manque

Décision du 2026-08-16 retournée sur demande. La ligne arcade entre au
catalogue : **même pack, familles à part**. Une carte Data Carddass se scanne
par code-barres dans une borne et sa numérotation n'a rien à voir avec
忍/術/作/依 — les mêler sous une même série ferait cohabiter deux univers.

| Cabinet                                        | Année | Préfixe | Famille         |
| ---------------------------------------------- | ----- | ------- | --------------- |
| ナルト ナルティメットカードバトル              | 2005  | `DN-…T` | `arcadeBattle`  |
| ナルト疾風伝 究極忍務 ナルティメットミッション | 2007  | `NM-`   | `arcadeMission` |
| ナルト疾風伝 ナルティメットクロス              | 2009  | inconnu | —               |

Deux pièges, tous deux sous test : `NM-` doit être lu **avant** `N-`, sinon la
borne mange le CCG américain ; et `DN-032T` colle son `T` au numéro sans tiret,
donc il est détaché en suffixe à la lecture — c'est lui qui marque le cabinet
2005, le jeter perdrait l'information.

Aucune carte n'est encore frappée : il manque une source. nikita ne porte que
`nrt` (428) et `nrts` (13) pour Naruto — son `dn` est ドレッドノート, son `das`
ドラゴン☆オールスターズ. Suruga répond **403** sur la catégorie 501080113
depuis ce conteneur, en `.jp` comme en `.com/en` ; il faudra le même chemin que
`suruga-ya-carddass-listings.tsv`, un relevé collé à la main.

## Deux faces sur la mauvaise carte, et l'outil pour trouver les suivantes (2026-08-20)

Signalées à la main : **NI-069** portait une STRATEGIA italienne
(「ANKO MITARASHI È QUI!」), **NI-025** une 依-25 (風花小雪). Deux causes
différentes.

### NI-069 — un appariement de boutique invérifiable

Une seule face avait été prise chez `cardgameclub`, et elle était fausse : **1
sur 1**. L'image vient du cache media de la boutique (`4-625.jpg`), un
identifiant interne sans numéro de carte — rien ne permet de recouper
l'appariement titre ↔ vignette fait sur la page de liste. Face retirée, les 121
entrées de `faces.json` gelées. Les **titres** de ce relevé restent valables :
ils viennent des pages de liste, pas des images.

### NI-025 — un titre de vendeur qui se contredit

`ナルトカードゲーム　依頼人　風花小雪　文字泊　忍-25` : le vendeur nomme la
famille 依頼人 et le personnage 風花小雪, puis écrit `忍-25`. La photo tranche,
la carte porte 依-25. `frilFamilyClash` refuse désormais un titre dont le mot
de famille et le numéro désignent deux familles.

**Le garde a failli coûter cinq bonnes faces.** Première version, il
reconnaissait `忍` et `術` seuls : sur les 123 annonces tenues il en rejetait 6,
dont 5 à tort — `作-50 忍という名の道具`, `忍法 風蜘蛛 術-271`,
`擬獣忍法・四脚の術 術-28`… Le 忍 y est dans le **nom de la carte**. Resserré à
`依頼人`, `作戦カード/札`, `騎士カード` : 122 passent, une seule tombe, la bonne.
Les cinq cas sont en test de non-régression.

### `auditFaceCollisions` — le même bug, à l'échelle

Chercher ces cartes une par une ne tient pas : 13 409 faces sur le disque. Le
signal objectif est que **les mêmes octets** soient classés sous deux numéros.

Relevé : **70 images partagées — 57 réimpressions** (mêmes titres : le jeu
rejoue les illustrations d'un set à l'autre) **et 13 à vérifier**.

Une seule est prouvée à ce jour et corrigée : `j1033 = j1043`. L'image porte
« Lightning Blade Single Slash / 術 699 », elle est donc à `j1043` ; `j1033`
est « Spatter's Rush / 術 1033 » et son visuel `drive` le montre. La copie
`vintage` fautive a été retirée de `j1033`.

### Les treize, tranchées une par une

Chaque image a été ouverte et lue. La carte dont le titre correspond au **nom
imprimé** garde la face, l'autre la perd. Détail complet dans
`curated/sources/face-collisions-2026-08-20.json`.

Le sens n'était pas devinable, et c'est le point : sur les familles 忍/作 le
numéro imprimé suit le numéro de disque — 忍 242 → `n0242`, vérifié six fois —
mais sur les sets **TP1/TP2 il ne le suit pas** : 術 699 n'est pas `j0699`
(c'est « Food Pills »). Une règle « le plus petit numéro gagne » aurait été
fausse trois fois sur treize.

Deux cas sortent du lot :

- **`m0963 = m0968`** — l'image est « Dehydration », 作 668 TP1, et ce nom
  **n'existe nulle part au catalogue**. Elle n'appartenait à aucun des deux :
  retirée des deux.
- **`n0849 = n0857`** — l'image est « Cursed Warrior », 忍 849. Le numéro
  désigne bien `n0849`, donc la face y est à sa place ; mais **notre titre pour
  `n0849` dit « Ghost Samurai »**. La face est réglée, le titre reste à
  vérifier.

Après correction : **57 collisions, toutes des réimpressions, 0 à vérifier**.
Aucun tirage n'a perdu sa dernière image. Sources en cause : `vintage` 11 fois,
`drive` 2.

### La cause racine : `vintage` numérote par le nom

En remontant le fil de `n0849`, la mécanique apparaît. Le relevé `vintage` dit
`n0849 = Anko Mitarashi` (168/198, s17) et `n0862 = Cursed Warrior` (181/198),
alors que la carte imprimée 忍 849 **est** Cursed Warrior. Treize de décalage
des deux côtés.

Le champ `number` du relevé n'est pas dérivé du numéro imprimé : il vient d'un
**rapprochement par nom** avec le catalogue. Quand un personnage revient
plusieurs fois — et Naruto, Sasuke ou Sakura reviennent à chaque set — le
rapprochement attrape la mauvaise occurrence.

Mesuré sur les 4 167 lignes numérotées : dans chaque couple set+famille, un
décalage domine (s17 ninja : +681, sur 76 lignes) et **547 lignes (13,1 %)**
s'en écartent. Toutes les treize erreurs prouvées étaient des écarts.

Un écart n'est pas une preuve — un set peut avoir des trous et des inserts. Mais
le tri suivant vaut d'être connu : sur les **3 810** fichiers `art.vintage.*` du
disque, **335** portent un numéro qui s'écarte, et seulement **11** de ceux-là
sont la face réellement **affichée**. Ces onze ont été recoupées : le nom du
relevé et notre titre **concordent sur les onze**. Rien à corriger de plus.

`titleMismatches` fait désormais ce recoupement en seconde passe, sans ouvrir
une image : c'est la signature commune des treize erreurs, et elle coûte une
lecture de JSON. Ce qu'elle ne verra jamais, ce sont deux tirages du **même
personnage** — les noms concordent, seul le numéro imprimé départage.

**Complément du 28 décembre 2026.** La vraie cause est en amont : les noms
étaient rapprochés de narutocards.ca, qui numérote à la suite à partir des
missions de la série 16. Les numéros viennent maintenant surtout de Goat, de
Collector's Comet et de la liste Bandai, et la Sync range à nouveau les images.
Détail : [sources-liens-cartes](backlog/2026-12-26-sources-liens-cartes.md).

### Le correctif « re-dériver les numéros » : essayé, mesuré, rejeté

L'idée tenait debout sur le papier — remplacer le rapprochement par nom par
`displayNumber + décalage dominant du set et de la famille`. Deux vérifications
l'ont écartée.

**Le téléchargeur, lui, est sain.** Sur quatre lignes reprises à la source,
trois rendent des octets identiques à ce que le disque tient déjà ; la
quatrième diverge, et c'est justement une ligne mal numérotée. Ce n'est donc
pas l'image qui se trompe de carte, c'est le numéro.

**Mais la re-dérivation casse plus qu'elle ne répare.** Sur les 547 lignes qui
s'écartent du décalage dominant :

| Ce que dit le nom de la ligne                                       | Lignes |
| ------------------------------------------------------------------- | -----: |
| La cible re-dérivée porte ce nom → la re-dérivation **répare**      |    112 |
| Le numéro **actuel** porte déjà ce nom → la re-dérivation **casse** |    163 |
| La cible n'existe pas au catalogue                                  |    118 |
| Ni l'un ni l'autre                                                  |    146 |

Réparer 112 en cassant 163 n'est pas un correctif. Le décalage dominant n'est
pas une règle : la numérotation `vintage` est réellement irrégulière, et une
bonne partie des « écarts » sont justes.

**Ce qui reste réellement à risque** : les 146 lignes dont le nom ne colle ni à
leur numéro actuel ni à la cible re-dérivée. Aucune n'a sa face `vintage`
affichée au catalogue — le risque existe dans le relevé, pas dans ce qu'on
montre.

Un vrai correctif demanderait la seule chose qui tranche vraiment : le **numéro
imprimé sur l'image**. Tant qu'on ne le lit pas, mieux vaut le contrôle en
seconde passe (`titleMismatches`) que le rebrassage de 3 810 fichiers.

## `n0849` : la boutique avait lu le texte d'effet (2026-08-20)

Le titre disait « Ghost Samurai », la carte imprime « Cursed Warrior ». J'ai
tiré la photo de Goat elle-même (`photos/372381/n849.jpg`) : elle montre
**Cursed Warrior, 忍 849 火**, avec le sous-titre
« Land of Birds | Cursed Warrior | SURGE ».

L'explication est dans le texte d'effet de la carte :
« search your Deck for 1 **"Ghost Samurai"** Ninja card ». La boutique a pris ce
nom-là pour le nom de la carte. Notre face était juste ; c'était le titre,
hérité de Goat, qui se trompait.

À noter : la vraie carte « Ghost Samurai » **manque au catalogue comme chez
Goat**.

### Un endroit pour dire qu'une source se trompe

Il n'y en avait aucun : toutes les étapes de fusion **remplissent** et aucune ne
corrige. `title-corrections.json` + `mergeTitleCorrections` comblent ça, en
dernier de la chaîne — une correction vérifiée passe après chaque relevé.

Le garde compte autant que la correction : **la ligne ne s'applique que si le
titre en place est exactement celui déclaré faux**. Si Goat se corrige, ou si un
autre nom arrive entre-temps, la ligne devient inerte au lieu de réécrire à
l'aveugle. On répare ce qu'on a vérifié, pas ce qu'on suppose.

Le résumé de run porte désormais `titlesCorrected`, à côté de
`hinokunianJaNamed`.

## Audit des scellés — le logo n'était pas un logo (2026-08-20)

### Ce qui allait bien

Les visuels ne sont pas mal appariés : **zéro image partagée** entre deux SKU, et
les cinq boosters français vérifiés à l'œil portent bien leur numéro de série
imprimé (Série 1 à 5). FR, IT et EN sont à **100 % de couverture** ; les 25 SKU
sans visuel sont tous japonais, ceux frappés sciemment sans image.

Le staging français est épuisé, lui aussi : sur 21 packshots, 16 sont réclamés
et les 5 restants ne sont pas des produits — un mini-doublon, une carte promo, un
brouillon de logo et **deux jaquettes de jeu PS2**.

### Le vrai défaut : le logo copiait le produit

Sur les **seize displays anglais**, `setLogo` était la photo du display
elle-même, **octet pour octet**. `collectLogoDumps` puisait dans les mêmes
fichiers que le visuel : une couverture Coleka ou Goat servait aux deux rôles.

Un doublon renseigne moins que rien, puisqu'il se fait passer pour une donnée.
Seuls les `logos_series/` de carddass.fr sont de vrais logos de série — 21 SKU
en ont un, les seize autres n'en ont plus. Deux assertions qui figeaient
l'ancien comportement ont été retournées, motif écrit dedans, et un test compare
désormais les octets pour que ça ne revienne pas.

### Un second défaut : le score récompensait le cadre

Deux SKU affichaient plus petit que ce qu'on avait — `booster-s3` 17k pixels au
lieu de 44k, `booster-s4` 60k au lieu de 143k.

La cause est dans le scorer d'affichage : sous son plancher de **0,2 mégapixel**
il applique la même pénalité à tout le monde, si bien qu'il ne reste que le bonus
de ratio. Or ce bonus mesure le **cadre**, pas le produit — une vignette de
boutique 200×300, rembourrée jusqu'au 2:3 idéal, scorait 656 contre 632 pour une
photo 286×500 qui montre deux fois plus de pack.

`areaDecidesBelow` est une option **opt-in** du sélecteur partagé : sous le
plancher, la taille tranche seule. Seuls les scellés l'activent, et un test
vérifie que les appelants qui ne la demandent pas gardent exactement l'ancien
comportement.

### kingslayercards

Consulté pour des logos de série : il n'en a pas, juste une image générique. En
revanche il porte une **liste de bannissement** du CCG anglais — ~90 bannies,
30+ limitées, 6 semi-limitées, avec les numéros (`J-074`, `N-155`, `C-015`). Le
catalogue n'a aucun statut tournoi côté Naruto, alors qu'il en a un côté DBS.
À récolter.
