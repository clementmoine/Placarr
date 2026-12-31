# Applications officielles Kayou, Bandai et Ninja Cards (27 décembre 2026)

Demande du propriétaire : inspecter les applications mobiles comme pour Pokémon TCG Live et
Lorcana, c'est-à-dire ouvrir le client et dire s'il contient des masques de foil, des
effets de finition ou des faces de cartes papier.

**État : terminé pour les six applications ouvertes le 27 décembre 2026** (Kayou, One Piece
Teaching FR/EN et JP, Masters Tutorial, TCG+, NARUTO: Ninja Cards). Les cinq premières ne
contiennent ni masque de foil ni texture de finition par carte. **Ninja Cards a de vrais effets
holo et dorure**, au code lisible, et 100 masques holo par carte, mais pour des cartes
numériques seulement. Les deux applications d'apprentissage Bandai contiennent en
revanche des **faces officielles sans mention SAMPLE**, branchées dans la Sync avec BANDAI TCG+.
Ce que chaque application télécharge après l'installation est relevé dans « Couverture ».

## Reste ouvert au 30 décembre 2026

Compté le 30 décembre à 10 h 30, dans les index et sur le disque.

- [x] Masters : Sync du 28 décembre allée au bout (12 h 59). 8 698 tirages, 371 produits. Les 8 685 titres
      EN et 7 429 FR ont tous une image. Rectos deckplanet : 9 141 EN ; Tutorial : 106 ; TCG+ : 694 EN, 410 FR.
- [x] Masters, contenus : 3 999 lignes. Le repère « 4 013 au moins » n'était pas un minimum : dbscards
      n'affiche qu'une quinzaine de cartes par produit et en change d'une lecture à l'autre (251 lignes
      parties, 262 arrivées depuis l'index d'octobre).
- [x] One Piece : Teaching posé (62 EN, 62 JA). Promos TCG+ : 22 EN, 4 JA, 0 FR. Non rattachées faute de
      preuve que l'image montre le bon tirage : `P-040` et `P-137` en EN, `P-108` (deux images) et
      `ST10-006` en FR. Sans image : les 262 DON!! EN et 262 FR, dont la copie japonaise a été retirée.
- [x] Fusion World : Sync du 28 décembre à 23 h 30. 4 835 tirages, tous avec une image (4 819 EN,
      3 440 JA) ; image dbscards d'un autre tirage refusée pour 1 034 d'entre eux (960 EN, 74 JA).
- [x] **Série de Sync lancée le 29 décembre à 23 h 53**, coupée le 30 à 2 h 44 : l'application Claude, d'où
      `pnpm dev` était lancé, s'est mise à jour seule et a fermé ses programmes. Relancée à 10 h 45.
      Masters finie à 12 h 15 (371 produits, 4 105 contenus, 7 506 titres FR), la série à 14 h 07, sans échec.
- [x] Naruto Mythos 009 vu dans l'application le 30 décembre : versions « Normale » (sans reflet) et
      « Holofoil », où la bande de reflet éclaire le décor et laisse le personnage mat.
- [x] Fusion World : 8 fiches sur 2 350 échouaient à chaque Sync (`E-91`, `E-92`, `FP-022`, `FP-023`, `FP-084`,
      `FP-085`, `FP-093`, `FP-094`), vides sur le site anglais. Codé le 30 décembre : elles sont lues sur le
      [site japonais](https://www.dbs-cardgame.com/fw/jp/cardlist/detail.php?card_no=E-91) (les huit pages essayées),
      avec couleur, coût et puissance ; nom, traits et texte restent en japonais. L'anglais est redemandé à chaque
      Sync et prend la place s'il paraît. Vérifié le 31 décembre : 2 350 fiches sur 2 350.
- [ ] Masters, decks : dbscards montre une quinzaine de cartes et les change d'une lecture à l'autre. Codé le
      30 décembre : les cartes déjà lues restent tant que le nombre déclaré ne change pas. `SD21` n'avait pas
      perdu son contenu, comme noté d'abord : sa liste validée tenait 19 cartes sur 20, seul l'aperçu était
      retombé à 15. `TB1-003`, lue sur [sa fiche](https://www.dbscards.fr/products/decks/sd21-starter-deck-ultimate-awakened-power)
      le 20 octobre, la complète. Vérifié le 31 décembre : 20 cartes dans la liste validée. L'aperçu, déjà à 15 avant
      la correction, y est resté : le maintien des cartes lues n'a pas encore été vu à l'œuvre.
- [x] Masters : 22 Merit Cards (`MC-001` à `MC-022`) absentes de la liste Bandai, dont les 12 « Championship 2019
      Warrior » que leur sachet cite. Codé le 30 décembre, depuis la liste dbscards. Vérifié le 31 décembre : les 22
      y sont, en anglais, et plus aucun contenu ne cite une carte absente.
- [x] Pokémon : 420 produits scellés, dont 414 avec leur contenu, le 30 décembre.
- [ ] `apksigner` dans l'image Docker, sinon ces applications ne seront pas lues sur le NAS.
- [ ] Corriger le tableau de la partie 2 de `docs/one_piece_tcg.md` : renvoyer à sa partie 4c.
- [x] Fichiers de travail des applications (environ 5,6 Go dans `data/`) : gardés, décision du 29 décembre.

## Résumé

| Application                                     | Moteur                    | Foil               | Faces papier                                        | Verdict                                                |
| ----------------------------------------------- | ------------------------- | ------------------ | --------------------------------------------------- | ------------------------------------------------------ |
| **DB Super Card Game Tutorial** 2.4.1           | Unity 6000.0.58f2, IL2CPP | aucun              | 120 faces EN sans SAMPLE                            | **harvest** (faces)                                    |
| **ONE PIECE Teaching JP** 1.5.0                 | Unity 6000.0.58f2, IL2CPP | aucun              | 64 cartes EN et JA sans SAMPLE                      | **harvest** (faces)                                    |
| **ONE PIECE Teaching FR/EN** 1.3.2              | Unity 6000.0.58f2, IL2CPP | aucun              | 34 cartes, toutes dans la version JP                | **skip** (doublon)                                     |
| **BANDAI TCG+** 2.72.1                          | Cordova (page web)        | aucun              | aucune dans l'APK ; API publique, 640 × 894, SAMPLE | **harvest** (API), APK : skip                          |
| **卡游 (Kayou)** 1.54.0                         | React Native, Expo        | aucun              | aucune dans l'APK ; serveur fermé                   | **skip**                                               |
| **Combat Navigator** (FW)                       | pas ouvert                |                    |                                                     | **recheck** : iPhone seul                              |
| **BANDAI データカードパス**                     | pas ouvert                |                    |                                                     | **skip** : boutiques, missions, points                 |
| **NARUTO: Ninja Cards** 1.2.29                  | Unity 6000.7.0f1, IL2CPP  | **holo et dorure** | cartes numériques, hors catalogue                   | effets et 100 masques holo : **à garder comme modèle** |
| **Naruto Mythos**, **Super Dragon Ball Heroes** |                           |                    |                                                     | aucune application trouvée                             |

## Versions et tailles relevées

| Paquet Android                            | Version | Mise à jour | Taille            | Fiche                                                                                                          |
| ----------------------------------------- | ------- | ----------- | ----------------- | -------------------------------------------------------------------------------------------------------------- |
| `com.kayou.carddrawing`                   | 1.54.0  | 2026-11-29  | 79,7 Mo           | [Tencent](https://sj.qq.com/appdetail/com.kayou.carddrawing) ; absent de Google Play (404)                     |
| `com.bandai.onepiece.card.gameteachingf`  | 1.3.2   | 2025-10-27  | 99,3 Mo (XAPK)    | [Google Play](https://play.google.com/store/apps/details?id=com.bandai.onepiece.card.gameteachingf)            |
| `com.bandai.onepiece.card.gameteaching`   | 1.5.0   | 2026-08-07  | 116,3 Mo (XAPK)   | [Google Play Japon](https://play.google.com/store/apps/details?id=com.bandai.onepiece.card.gameteaching&gl=JP) |
| `com.bandai.bandaitcgplus`                | 2.72.1  | 2026-12-18  | 25,2 Mo (XAPK)    | [Google Play](https://play.google.com/store/apps/details?id=com.bandai.bandaitcgplus)                          |
| `com.bandai.dbscgapp`                     | 2.4.1   | 2025-10-27  | 101,4 Mo (XAPK)   | [Google Play](https://play.google.com/store/apps/details?id=com.bandai.dbscgapp)                               |
| `com.bandai.datacardpass`                 | 1.0.7   | 2026-10-16  | 142,7 Mo (XAPK)   | [Google Play Japon](https://play.google.com/store/apps/details?id=com.bandai.datacardpass&gl=JP)               |
| `gg.sekai.nnc`                            | 1.2.29  | 2026-12-23  | 1 021,9 Mo (XAPK) | [Google Play](https://play.google.com/store/apps/details?id=gg.sekai.nnc)                                      |
| (iPhone seul) `com.dbs.cardgame.teaching` | 1.0.1   | 2026-12-17  | 468 Mo            | [App Store Japon](https://apps.apple.com/jp/app/id6823013242)                                                  |

Les quatre fichiers Bandai viennent d'APKPure (`d.cdnpure.com`), miroir tiers que le projet
utilise déjà (`apkStoreFetch`). Contrôles : signature Android v2 et v3 valide, et tampon
d'origine Google Play (SourceStamp) valide sur les quatre. Kayou vient de Tencent ; taille
et MD5 (`F436381511AD5F5CC95F887931563F5D`) sont ceux publiés par la fiche.
La page [3363.cn](https://www.3363.cn/android/1629.html) est un site de téléchargement
tiers : à ne pas utiliser.

## Kayou

### Dans l'application

- 24 modules JavaScript en clair, dont `card`, `diycard` et `model`. Le module `model` a un
  vrai écran 3D WebGL (`GLCube`, `RoundedCubeGeometryGenerator`), absent du site mobile. Son
  shader reçoit une seule image par face, la pose sur fond blanc et peint la tranche en
  blanc. **Ni lumière, ni masque, ni reflet.** Ses données : recto, verso, épaisseur, coins.
- Ressources : 1 156 webp, 649 png, 9 vidéos. Ce sont des cadres, des boîtes et des
  animations d'ouverture ; un reflet blanc générique balaie un cadre vide. Vues : les 40 plus
  gros fichiers image et les 9 vidéos. Aucune face de carte parmi eux.
- Le code Java est protégé par un outil anti-copie (`libnesec`) : non ouvert, ce serait
  contourner une protection. Un effet écrit uniquement là resterait donc invisible.

### Sur le site mobile

Sur le site mobile officiel [miniapp.superiorkayou.com](https://miniapp.superiorkayou.com/)
(titre « 卡游H5 », domaine cité par la fiche Tencent), écrit en Vue avec uni-app :

- L'écran « 3D » (`events-cardDetail-card3D-index.js`) empile deux images, recto et verso,
  et les fait tourner en CSS (`rotateY`). Ses champs : image recto, image verso, forme des
  coins, épaisseur. **Aucun masque, aucune texture, aucun shader**, et aucun appel WebGL
  dans les 25 modules de cartes lus ni dans le script principal.
- Le champ `masterProduct3dImageVO` est une suite de photos qui tourne : elle sert aux
  **produits**, pas aux cartes. Certaines cartes ont une vidéo (`videos`).
- L'image de carte est donc une photo ou un rendu où l'effet est déjà peint.
- Le catalogue ne s'affiche pas sans compte (page ouverte le 27 décembre : « 网络异常 »), et
  les réponses du serveur sont chiffrées. Non déchiffrées : ce serait contourner une
  protection.
- Nous avons déjà recto et verso officiels des séries vendues à l'étranger par
  [kayouofficial.com](https://www.kayouofficial.com/en-US/ip-collections), sans connexion
  (1 217 × 1 712 px sur la carte NRSA04-SE-001L5).

## ONE PIECE Teaching et Masters Tutorial

Comptes Unity (`assets/bin/Data`) ; seuls des fichiers sans objet n'ont pas été lus :

| Application      | Textures | Shaders | Matériaux | Faces de cartes                                         |
| ---------------- | -------: | ------: | --------: | ------------------------------------------------------- |
| One Piece FR/EN  |      271 |      37 |        99 | 34 numéros (`ST01`, `ST04`) en JA, EN, KO, ZH           |
| One Piece JP     |      403 |      37 |       100 | les mêmes, plus `OP13` (14), `OP17` (15), `OP05-097`    |
| Masters Tutorial |      909 |     108 |       480 | 121 images EN (`BT1` 65, `BT6` 19, `SD8` 12, autres 25) |

**Foil : rien.** `EDGEX/BattleCard` (One Piece), `ICE/CardColor` et `ICE/CardColorAlpha`
(Masters) affichent l'image, au plus teintée ou assombrie. Les seuls « masques » de carte
(`EDGEX/BattleCardMask`, `Card_mask3`) découpent la forme ou les coins. Le reste sert aux
effets de combat. Les dorures des cartes `S` et `SPR` Masters sont peintes dans l'image.

**Faces : utiles.** Images nettes, sans SAMPLE, en 512 × 512 (la carte est écrasée en carré,
à remettre au format 63 × 88). Trois faces coréennes sont en 868 × 1 213.

| Ligne              | Face Bandai chez nous | Application       | Gain                               |
| ------------------ | --------------------- | ----------------- | ---------------------------------- |
| Masters EN         | 260 × 363, SAMPLE     | 512 × 512, propre | net : plus fine et propre          |
| One Piece EN et JA | 600 × 838, SAMPLE     | 512 × 512, propre | propre, mais moins fine en hauteur |

Pièges relevés :

- La langue se lit dans la table des ressources (`globalgamemanagers`) : `images/cards` = JA,
  `images_en`, `images_ko`, `images_zh_cn`. Le nom de la texture seul ne la donne pas.
- `images_ko` contient les images **japonaises** pour les 30 cartes `OP`. La carte DON!! est
  japonaise aussi dans les dossiers EN et ZH.
- `ST01-007` et `ST01-008` montrent un autre cadrage que nos cartes : à ne pas relier.
- Le texte peut différer : `ST01-001` et `ST01-007` EN disent « 1 rested DON!! », notre face
  « up to 1 rested DON!! ».
- Masters : la texture `BT1-028B` est en fait la carte `SD8-10`. Restent 120 faces justes.
- Masters : `F` = recto du Leader, `B` = face éveillée, `S` = version dorée. `SD1-05`,
  `SD8-02` et `SD9-04` existent avec et sans `S` : à relier au bon tirage, ou à laisser.

### Branchement dans la Sync (codé le 27 décembre 2026)

- **Téléchargement branché** (101 et 116 Mo), avec l'accord du propriétaire du 27 décembre 2026.
  Masters Tutorial a été téléchargé par la Sync du 28 décembre à 0 h 03, signature contrôlée ;
  ses 115 images sont posées (106 rectos, 9 versos). ONE PIECE Teaching est posé depuis la Sync du
  28 décembre (62 EN, 62 JA).
- La Sync reprend elle-même les deux applications à l'adresse stable d'APKPure et contrôle leur
  signature. Le fichier reste en place : il n'est repris que si une version plus récente sort,
  et relu une fois par mois.
- Une panne de téléchargement garde les faces en place et paraît dans le relevé de la Sync.
- **Reste** : `apksigner` manque dans l'image Docker ; sans lui, la lecture est refusée.
- **Coupure réseau de la nuit du 27 au 28 décembre** (Mac en veille) : les listes dbscards de
  Masters et les produits scellés (Masters 321 → 133, contenus 4 013 → 0 ; Pokémon, 1 fiche lue sur
  420 produits) ont été réécrits à moitié vides. Corrigé pour les deux
  (`scrapeList.ts`, `scrapeProducts.ts`) : une lecture coupée garde le connu et sera relue. Une Sync lancée 12 h après la coupure
  relit tout : dès 10 h 33 le 28 décembre pour Masters, 17 h 20 pour Pokémon.
  Autres lecteurs de `shared/tcgcards/` et `shared/cardCatalogue/` relus le 28 décembre : aucun
  autre ne remplace une bonne liste par une liste coupée.
  Même défaut corrigé dans la moisson du JCC (`dbsjcc/scrape/dbzcollection.ts`).
- **À contrôler** après ces Syncs : voir « Reste ouvert ».
- Essai sur les applications déjà téléchargées, hors de `data/` : **62 cartes JA et 62 EN** pour
  One Piece ; seules `ST01-007` et `ST01-008` restent dehors, comme prévu.
- Masters : **115 faces EN**, tirage de base seulement ; `BT1-028B` et `SD9-04` restent dehors. Une carte de tournoi (`BT1-080` PR) porte un tampon
  « Judge » que l'image de l'application n'a pas.
- Code : `shared/unityApp/cardFaces.ts`, `lib/unity/resourcesTable.ts`,
  `dbscg/sources/tutorialApp.ts`, `onepiece/sources/teachingApp.ts`.

## BANDAI TCG+

La doc du projet disait « pas une cardlist HD connue ». **C'est faux.** L'application
demande un compte, mais le site [bandai-tcg-plus.com](https://www.bandai-tcg-plus.com/) lit
un catalogue public :

`https://api.bandai-tcg-plus.com/api/user/card/list?game_title_id=3&limit=2&offset=0`

| N°  | Jeu et langue          | Entrées |
| --- | ---------------------- | ------: |
| 1   | Dragon Ball Masters EN |   8 339 |
| 3   | Dragon Ball Masters FR |   7 403 |
| 4   | One Piece EN           |   5 359 |
| 8   | One Piece JP           |   5 290 |
| 13  | One Piece FR           |   4 993 |
| 10  | Fusion World EN        |   4 459 |
| 11  | Fusion World JP        |   3 327 |

Une entrée est une ligne de leur catalogue : un même numéro revient pour ses versions
parallèles, et peut-être pour ses rééditions (à compter).

Six images ouvertes (une par jeu et langue, sauf One Piece EN) : 640 × 893 ou 894 px, fond
transparent. Toutes portent la mention SAMPLE, pâle sur Dragon Ball, très visible sur One
Piece. Comparaison avec nos fichiers sur une seule carte par jeu :

| Carte                      | Nous                 | TCG+      | Gain                        |
| -------------------------- | -------------------- | --------- | --------------------------- |
| Masters FR `BT18-147` GDR  | 260 × 363 (Bandai)   | 640 × 893 | net                         |
| One Piece FR `OP13-012` p1 | 600 × 838 (Bandai)   | 640 × 894 | faible, même mention SAMPLE |
| Fusion World EN `FB01-104` | 733 × 1 024 (client) | 640 × 894 | aucun                       |

À vérifier avec la liste complète : les séries françaises `ST-05` et `ST-08` de One Piece
existent chez TCG+ et nous n'avons aucune face française pour elles ; One Piece FR compte
4 993 entrées contre 3 752 faces françaises chez nous.

Piège : l'API répond 403 si l'en-tête de navigateur est incomplet (`Mozilla/5.0` seul) ;
avec l'en-tête habituel du projet elle répond.

### Branchement dans la Sync (codé le 27 décembre 2026)

- Une lecture commune (`shared/bandaiTcgPlus/`), une liste par langue et par semaine. La fiche par
  carte n'apporte ni rareté ni version de plus : 39 170 lectures évitées.
- La source s'appelle `tcgplus-sample` : elle ne passe jamais devant une face propre.
- Masters : tirages qui n'ont que la petite image Bandai (209 FR, 528 EN) et faces éveillées
  absentes (24 FR, 68 EN).
- One Piece : seulement les promos absentes (24 EN, 3 JA, 2 FR). Le « trou » français n'en est
  pas un : `ST-05`, `ST-08` et les autres séries d'avant la sortie française y sont en anglais.

L'APK n'ajoute rien : `bundle.js` appelle la même API et ne contient ni shader de carte ni
face.

### Fiche détaillée publique (trouvée au second passage)

L'application et le site appellent aussi, sans compte :

- `…/api/user/card/<id>?app_version=2.72.1` : rareté, extension, notes, texte, type
  d'illustration (One Piece), et pour un Leader la **face éveillée** (`backcard_image_url`,
  `backcard_card_name`).
- `…/api/user/card?game_title_id=3&app_version=2.72.1` : liste des séries avec date de sortie,
  liste des raretés, des personnages et des ères.
- Filtre : `config01={"search_type":2,"value":"LEADER"}` sur `card/list`. Il rend 548 entrées
  FR (412 numéros) et 573 EN (416 numéros), dont quelques cartes qui ne sont pas des Leaders.

Intérêt : il nous manque sur le disque la face éveillée de 24 Leaders FR (12 numéros) et 68 EN
(55 numéros). TCG+ connaît 11 des 12 numéros FR et 54 des 55 EN ; seul `P-763` manque. Fiches
ouvertes : `BT32-001`, `BT32-020`, `P-713` et `BT18-001`, dans les deux langues, toutes avec
leur face éveillée. Trois images testées par en-tête répondent (217 à 268 Ko), non ouvertes.

Piège : pour la version SLR de `BT32-001` et `BT32-020`, le recto est l'image de la version UC
et la rareté affichée reste « Uncommon ». Seul le nom du fichier de la face éveillée
(`_Leader_B_SLR_`) dit la version.

## NARUTO: Ninja Cards

Jeu de cartes **numériques** de Sekai (`gg.sekai.nnc`). Aucune carte papier : rien à ajouter au
catalogue. Seuls les effets nous intéressent.

### Fichier

1 021 858 590 octets, APKPure, version 1.2.29, MD5 `a1f8b7f5bedbe65ddf232557d9755289`. Signature
Android valide et tampon d'origine Google Play valide sur les trois APK. Contenu lu : 2 355
textures, 174 shaders et 699 matériaux dans les données de base ; 1 294 textures, 114 shaders et
1 347 matériaux dans les 381 lots Addressables livrés avec l'application.

### Effets trouvés

| Shader                                | Rôle                              | Entrées                                               |
| ------------------------------------- | --------------------------------- | ----------------------------------------------------- |
| `Custom/HolographicFlat_WithDissolve` | reflet holo d'une image           | image, masque, dégradé, bruit (sert à la disparition) |
| `Custom/HolographicCard_WithSpecular` | le même, plus un éclat qui tourne | image, masque, dégradé                                |
| `Custom/Cards/EventGold`              | dorure des cartes d'événement     | image, masque (`S1_Epic_mask`), trois teintes d'or    |

Cités dans l'application mais non lus : `Custom/HolographicBorder`, `HolographicCard`,
`HolographicFlat`, `HolographicFlat_Simplified` et `HolographicFlat_WithDissolve2SIDED`.

**Formule holo**, lue dans le code du shader (`uv` = position sur la carte, `t` = temps) :

```text
phase  = fract(masque.r + 0,6 × image.r
               + échelle × (rotation(uv − 0,5 ; angle).x + t × vitesse)
               + 0,1 × caméra × sin(0,8 × t + 0,5 × vue.x))
reflet = dégradé(phase) × 1,2
force  = min(1 ; 1,5 × masque.r) × opacité × masque.a
base   = mélange(image ; reflet ; force)
r      = image.r ^ puissance
final  = mélange(base ; r × image ; 0,5 × r)
```

Donc : le **rouge** du masque dose et décale le reflet, son **alpha** le découpe. Le mouvement vient
surtout du temps ; `caméra` vaut 0 sur 62 des 64 matériaux holo.

**Dorure** (`EventGold`) : tout est calculé, sans image d'or. Brossage et grain par bruit, relief
tiré du masque et de la clarté de l'image, trois teintes (ombre, moyen, clair), reflet qui suit
l'inclinaison. Réglages du matériau `M_EventGold` : ombre (0,211 ; 0,083 ; 0,015), moyen
(0,83 ; 0,46 ; 0,085), clair (1 ; 0,91 ; 0,62), relief 0,8, grain 0,127, puissance 7,5, échelle
17,8, angle 143°, caméra 3,78.

Le code nomme les versions d'une carte : `flat`, `parallax`, `holographic`,
`holographic_parallax`, `animated_parallax`, `gold_foil`, plus une version d'événement.

### Masques et images

- Dans l'application : masques de **bordure** holo communs à toutes les cartes
  (`S1_BorderHolo_mask`, `S1_BorderHolo_maskUpgraded`), 18 cadres par rareté, dégradés
  arc-en-ciel, et 85 illustrations de la série S1 en 512 × 512.
- Un seul masque de carte livré : `S1_081_mask`, en deux tailles. C'est une **découpe** noire, pour
  le personnage qui dépasse du cadre. Son rouge vaut 0 : la formule ne lui donne aucun reflet.
- Le mot « mask » dans un nom de fichier ne prouve donc pas un masque de foil.

### Ce que l'application télécharge

Son catalogue (`aa/catalog.bin`) cite 3 497 lots : 381 livrés, **3 116 en ligne, 375,1 Mo**, sous
`https://assets.narutoninjacards.com/bundles/prod/Android/`. Cinq adresses testées par en-tête :
toutes répondent sans compte, à la taille annoncée. Seuls les 100
masques « rare » ont été téléchargés. Le catalogue en
ligne a changé depuis la sortie de l'application : ces comptes sont ceux du catalogue livré.

| Lots en ligne                          | Nombre |    Poids |
| -------------------------------------- | -----: | -------: |
| Cartes (S1, S2, S3, SR, SE et SS)      |  1 507 | 199,8 Mo |
| dont masques des cartes « rare »       |    100 |  11,2 Mo |
| dont masques « epic » et « legendary » |     93 |   0,5 Mo |
| dont masques des cartes animées        |     11 |   0,1 Mo |
| Avatars et fichiers communs            |  1 609 | 175,3 Mo |

### Masques « rare » : de vrais masques holo par carte

Avec l'accord du propriétaire, les 100 lots ont été téléchargés le 27 décembre 2026 (11 155 286
octets, tailles conformes au catalogue) et tous décodés et regardés.

- **100 masques : 73 cartes, plus 27 versions d'événement** (`sasuke_01`, `sand_leaf_01`,
  `snowfall_konoha_01`). Séries S1, S2, S3 et SR. En gris, 707 × 1 024 à 984 × 1 415.
- Même recette partout : le personnage est **détouré** (transparent, donc mat), le fond porte une
  texture de fumée, de tissu ou d'éclaboussures. Les mêmes textures reviennent d'une carte à
  l'autre ; chaque événement a la sienne. Selon la carte, 7 à 70 % de la surface brille.
- Essai de la formule sur `S1_051`, `S1_052` et `S1_057`, avec l'image livrée dans l'application :
  masque et dessin se superposent, seuls le fond et les bulles prennent l'arc-en-ciel. Le dégradé et
  les réglages de l'essai sont **choisis par nous** : le matériau que l'application pose sur ces
  cartes n'a pas été identifié.
- Les masques « epic » et « legendary » (4 à 9 Ko, presque tous) n'ont pas été ouverts. Leur
  poids est celui d'une forme simple, comme la découpe `S1_081`.

### Pour Placarr

- Ces masques suivent des dessins numériques : ils ne vont sur aucune carte papier. La **recette**,
  elle, se réutilise : détourer le personnage et poser une texture commune sur le fond.
- À prendre comme modèle, si le propriétaire veut un effet or ou holo pour une ligne sans client
  officiel (Kayou par exemple). Ce serait un effet **inspiré**, à marquer comme tel : rien ne
  relie ces réglages à une carte papier.
- Piège de lecture : Unity 6000.7 écrit des lots au format 9 (8 octets de plus par bloc) et des
  fichiers au format 26. `unityfs-js` ne lit ni ces lots ni ces shaders ; ils ont été ouverts par
  des scripts temporaires. À prévoir si Pokémon TCG Live ou Lorcana passe à cette version.

## Couverture : ce que les applications téléchargent après l'installation

Méthode : recherche des adresses et des mots foil, mask, holo, parallel, finish et rarity dans
tous les fichiers des cinq premières applications (Ninja Cards a sa partie au-dessus) ; pour les applications Unity, lecture des textes et des
constantes du code (`global-metadata.dat`). Adresses testées le 27 décembre 2026, sans compte.

### Vu

| Application             | Paquets distants                                                | Ce qui répond en ligne                                                                                               |
| ----------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| One Piece Teaching (×2) | aucun : ni Addressables, ni catalogue, ni paquet Android à part | `version.php` : un numéro de version (`1.2.0`), rien d'autre                                                         |
| Masters Tutorial        | prévu dans le code, **éteint** (voir plus bas)                  | `version.php` : `2.3.0`, rien d'autre                                                                                |
| TCG+                    | aucun ; les données viennent de l'API                           | API de cartes et images publiques (partie précédente)                                                                |
| Kayou                   | habillages d'ouverture en ZIP, adresse donnée par le serveur    | 50 fichiers fixes testés sur environ 200 cités : tous répondent. Aucun ne porte un nom de face ou de masque de carte |

- **Jeux de cartes plus récents en ligne : non**, pour les trois applications Teaching et
  Tutorial. Les listes de decks One Piece sont écrites dans le code (`ST1`, `ST4`, et `OP13`,
  `OP17` dans la version JP). Un nouveau jeu n'arrive qu'avec une nouvelle version de
  l'application.
- **Masters Tutorial** garde le reste d'un ancien jeu en ligne : comptes, tirages, tournois,
  téléchargement de paquets (`AssetBundleURL`, `AssetBundleDLList`). L'interrupteur
  `IS_CONNECT` vaut faux et aucune adresse de serveur de jeu n'est écrite. Sa table cite
  159 numéros de cartes ; 51, tous de la série `BT1`, n'ont pas d'image dans l'application.
  Ces images étaient sans doute dans les paquets distants. Rien ne permet de les demander.
- **One Piece** ouvre aussi le site [tutorial.onepiece-cardgame.com](https://tutorial.onepiece-cardgame.com/) :
  352 images listées, surtout des schémas d'aide en JA, EN, FR et ZH. Quatre ouvertes : une boîte
  de deck `ST-18` (malgré son nom `OP05-060-en.png`), et trois schémas de 644 px de large où des
  cartes sans SAMPLE (Luffy, Katakuri, DON!!) sont posées dans le dessin, plus petites que
  nos faces. L'ancienne page de loterie de l'application répond 404.
- **Kayou**, images fixes par rareté (`card/cardRarity/`, 14 fichiers, 15,2 Mo, juin 2024) : des
  cadres lumineux animés, vides au centre, choisis selon un niveau (`RARE`, `PRECIOUSNESS`,
  `ACME`). Deux ouvertes. C'est un effet d'écran autour de la carte, pas sa finition.
  Les 10 vidéos `pick/video/`, nommées par rareté, sont des animations d'ouverture : celle
  ouverte (`ACME_single`) montre des cubes dorés puis un éclat, sans carte.
- **Mots cherchés** (hors Ninja Cards) : « foil » et « holo » ne désignent une finition de carte
  nulle part. Les
  « mask » trouvés découpent une forme ou servent aux animations. Les modules lisibles de Kayou
  ne contiennent aucun des mots chinois pour laser, dorure, relief ou procédé d'impression
  (镭射, 烫金, 浮雕, 工艺).

### Non vu, mais possible

| Quoi                                           | Ce qu'il faudrait                                                     | Intérêt                                  |
| ---------------------------------------------- | --------------------------------------------------------------------- | ---------------------------------------- |
| Liste complète TCG+ et fiches (39 170 entrées) | accord pour le branchement, puis lecture par la Sync                  | fort : rareté, versions, faces éveillées |
| Images d'aide du site One Piece (352)          | les ouvrir une par une                                                | faible                                   |
| Environ 150 autres fichiers fixes Kayou        | même test d'en-tête ; ce sont surtout des images de niveaux de membre | très faible                              |
| **BANDAI データカードパス** 1.0.7              | accord pour télécharger 142,7 Mo (XAPK, APKPure)                      | faible : boutiques, missions, points     |
| Paquets que データカードパス téléchargerait    | l'ouvrir d'abord ; aucun relevé possible avant                        | inconnu                                  |

### Inaccessible sans compte ou derrière une protection

| Quoi                                        | Pourquoi                                        | Ce que ça pourrait contenir                                                                |
| ------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Kayou, réponses du serveur                  | compte demandé, réponses chiffrées              | recto, verso, niveau de rareté, forme des coins, épaisseur, et parfois une vidéo           |
| Kayou, habillages d'ouverture (ZIP)         | leur adresse arrive dans ces réponses           | fonds, boutons et vidéos d'ouverture de paquets                                            |
| Kayou, code Java                            | protégé par `libnesec`                          | la mise à jour des modules, et un effet éventuel absent des 24 modules lisibles            |
| **Combat Navigator** (Fusion World, 468 Mo) | iPhone seul, App Store Japon, donc compte Apple | faces Fusion World et effets ; notre client Fusion World donne déjà des images 733 × 1 024 |
| TCG+ : profil, decks enregistrés, tournois  | compte demandé                                  | rien sur les cartes                                                                        |

Pour Kayou, le seul moyen propre est que le propriétaire ouvre lui-même l'application avec son
compte et montre la fiche d'une carte brillante : on verrait tout de suite si un reflet bouge.
Même chose pour Combat Navigator sur son iPhone. Aucun des champs lisibles de Kayou ne porte un
masque, donc rien n'annonce une texture de foil.

## Défauts trouvés chez nous au passage

### Leaders Masters : recto et face éveillée inversés

**Corrigé dans le code le 27 décembre 2026, pas encore passé par une Sync.** Compte des
Leaders qui ont les deux images dbscards :

| Langue | Leaders | Inversés | Dont affichés | Même image deux fois | Corrects | Sans recto à la source |
| ------ | ------: | -------: | ------------: | -------------------: | -------: | ---------------------: |
| FR     |     501 |      331 |           331 |                    2 |      168 |                      0 |
| EN     |     190 |      186 |            95 |                    0 |        2 |                      2 |

- Cause : sur le site, `X.webp` est le recto et `X-back.webp` la face éveillée, mais la tuile
  de la liste étiquette `X-back.webp` « recto ». Notre lecture croyait l'étiquette.
- `BT1-001` et `BT1-002` FR : recto pris par l'ancienne règle, puis « verso » pris par la
  nouvelle, soit deux fois le recto.
- `P-069` et `P-069` PR EN : les deux images du site sont des faces éveillées. Le recto reste
  faux après la Sync.
- La prochaine Sync Masters redemande une fois les deux images de 689 Leaders (501 FR,
  188 EN), soit 1 378 fichiers, et ne remplace que si les deux répondent.
- Sans face éveillée sur le disque : 24 FR (BT32, P-713, P-763) et 68 EN, absents de la liste
  dbscards. L'adresse Bandai (avec SAMPLE) est connue pour les 92.
- **Même défaut dans Fusion World, corrigé dans le code** : environ 72 Leaders EN et 8 JA de
  dbscards sont inversés d'après l'image Bandai. De plus, 81 Leaders parallèles du client par
  langue avaient leur face éveillée comme recto : l'étape foil les refait.
- Planche avant correction : `data/dragonball/cg/staging/controle-leaders/`.

### Masters EN : autre tirage affiché à la place de la carte de base

Sur 77 faces dbscards comparées à celles de l'application, 12 montrent un autre dessin :
`BT1-014`, `BT1-055`, `BT1-109`, `BT5-023`, `BT6-004`, `BT6-005`, `BT6-007`, `BT6-008`,
`BT6-009`, `BT6-014`, `BT7-023`, `SD8-05`. D'autres portent un tampon de tournoi.

### Masters : versions parallèles identiques à la base

Masters FR `BT18-147` GDR affiche la carte **SCR** : `147/art.dbscards.webp` et
`147-gdr/art.dbscards.webp` sont le même fichier. La face Bandai du même dossier et celle
de TCG+ montrent la bonne carte. Comptage des versions parallèles dont le fichier dbscards
est identique à celui de la carte de base :

| Langue | Comparées | Identiques | Dont affichées |
| ------ | --------: | ---------: | -------------: |
| FR     |       860 |        391 |            391 |
| EN     |     1 042 |        901 |            660 |

Une version peut avoir le même dessin : seul `BT18-147` est prouvé faux. Les autres sont à
comparer aux images Bandai (fait, voir plus bas).

### Compte complet et correction (27 décembre 2026)

Comparaison de toutes nos faces à l'image Bandai du tirage exact (Leaders à part) :

| Ligne           | Autre tirage sur le disque        | Même dessin, à redemander une fois |
| --------------- | --------------------------------- | ---------------------------------: |
| Masters FR      | 453 (173 de base, 280 parallèles) |                                447 |
| Masters EN      | 920 (461 de base, 459 parallèles) |                                307 |
| Fusion World EN | 1 805 parallèles                  |                                  — |
| Fusion World JA | 47 parallèles                     |                                  — |

Affichées aujourd'hui : les 453 FR, et 326 des 920 EN. Les cartes à redemander sont un minimum :
les tampons posés sous l'illustration n'étaient pas encore comptés.

La Sync met ces faces de côté sans les supprimer, essaie les autres images du même numéro, puis
se rabat sur Bandai ou TCG+. Restent sans adresse exacte : 10 parallèles Fusion World EN et 75 JA.

## Fichiers gardés

Applications et images décodées, hors dépôt : `data/onepiece/staging/app-teaching-*`,
`data/dragonball/cg/staging/app-*`, `data/naruto/kayou/staging/app-kayou-1.54.0` (environ
2 Go en tout). Ninja Cards : `data/naruto/kayou/staging/app-ninja-cards-1.2.29` (3,6 Go), avec le
code des shaders dans `decoded/shaders/` et, dans `masques-rare/`, les 100 masques, leur planche
et l'essai de la formule. Rien n'a été installé sur un téléphone, aucun compte créé.
