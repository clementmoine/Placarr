# Masques de foil générés (2026-12-26)

Demande du propriétaire : appliquer le procédé des promos McDonald's 2026
(`src/providers/pokemon/tcgdex/scrape/reprints/`) à toutes les cartes brillantes
absentes de TCG Live, avec un outil qui **génère** le masque. Ni pinceau ni
retouche manuelle. Un masque officiel peut servir de base à une variante,
gardée à part ; l'original n'est jamais modifié.

## Ce qui existe

- **Jeux de masques faits par la communauté** (recherche GitHub du 2026-12-26, qui
  corrige une première recherche trop rapide) :
  - [kblauer/poke-tcg](https://github.com/kblauer/poke-tcg/tree/main/apps/web/public/holo-masks) :
    679 masques PNG (5,7 Mo), un par carte, de `base1` à `ex16`, au cadre
    600 × 825 des scans TCGdex. Détourés par BiRefNet (`rembg`) ; les cas douteux
    sont revus à l'œil par l'auteur, les autres non. Quelques cartes en gros plan
    n'ont pas de détourage, le foil couvre alors toute la fenêtre.
  - [APINKSHRIMP/Pokemon-TCG-Legacy](https://github.com/APINKSHRIMP/Pokemon-TCG-Legacy/tree/main/Image_Assets/Card_Foil_Masks) :
    723 cartes en 30 planches et un index (3 Mo), dont 612 aussi dans le premier jeu ; même famille de modèles, avec
    fenêtre mesurée par série, pastille d'évolution et cartes Star à part.
  - [cheyras/foilkit](https://github.com/cheyras/foilkit) (données CC0) : Écarlate &
    Violet et Méga-Évolution, déjà couverts par TCG Live.

  Les deux premiers ne portent **aucune licence** : usage privé dans `data/`, jamais
  dans le dépôt, avec nom et URL de la source. Rien d'équivalent trouvé pour
  Diamant & Perle, Platine, HGSS ni le Japon.

- Détourage de personnages dessinés, modèles ONNX libres d'après leurs fiches :
  - `skytnt/anime-seg` (ISNet, Apache-2.0) : `isnetis.onnx`. Le paquet Flutter
    `card_fx`, un rendu de cartes brillantes, utilise ce modèle converti.
  - `sprited/birefnet-toonout-onnx` (BiRefNet ToonOut, MIT) : tourne sous
    ONNX Runtime pour Node.

  Ils sont entraînés sur des personnages d'anime. Le premier est mesuré plus bas.

## Fait : promos McDonald's 2011 à 2024 (2026-12-26)

Rejoué par la Sync (`syncReprintFoils`), sans modèle de détourage ni retouche.

| Série     | Brillantes | Foil posé | Masque officiel | Mesuré sur scan      | Refusées |
| --------- | ---------- | --------- | --------------- | -------------------- | -------- |
| 2011      | 12         | 3         | 0               | 3                    | 9        |
| 2012      | 12         | 12        | 0               | 12                   | 0        |
| 2013 (FR) | 12         | 12        | 0               | 12                   | 0        |
| 2014      | 12         | 12        | 3               | 9                    | 0        |
| 2015      | 12         | 12        | 3               | 9                    | 0        |
| 2016      | 12         | 12        | 1               | 11                   | 0        |
| 2017      | 12         | 12        | 3               | 9                    | 0        |
| 2018      | 12         | 11        | 1               | 10                   | 1        |
| 2019      | 12         | 12        | 2               | 10                   | 0        |
| 2021      | 25         | 18        | 17              | 0 (1 repris de 2016) | 7        |
| 2022      | 6          | 6         | 1               | 5                    | 0        |
| 2023      | 6          | 6         | 4               | 2                    | 0        |
| 2024      | 7          | 7         | 7               | 0                    | 0        |

- Mesure sur scan comparée aux masques officiels : 90 % de la fenêtre bien classée
  en moyenne sur 39 cartes. Ce chiffre est la référence à battre pour un modèle
  de détourage.
- Refusées : 2011 n° 1, 3, 4, 6 à 11, dessins absents de TCG Live ; 2018 n° 9,
  scan trop sombre ; 2021 n° 1, 2, 4, 10, 12, 20, 25, aucun scan où le foil se voit.
  Un scan de la version brillante suffit pour 2018 et 2021 : la Sync refait la
  carte dès qu'il arrive. Pour 2011, il manque l'image nette.
- Rugit-Lune 2024 (n° 11), **confirmé le 2026-12-28** : la
  [photo TCGplayer de l'exemplaire McDonald's](https://product-images.tcgplayer.com/fit-in/1000x1000/614380.jpg)
  montre les carrés dans la fenêtre, sur le bord et dans le décor « Temps passé »
  du bas de carte, comme le masque officiel. Rien à changer.

### Scans plus nets, recherche du 2026-12-28

- **2018 n° 9, trouvé** : [Pokéllector](https://den-cards.pokellector.com/265/Dratini.MCD8.9.24574.png),
  570 × 790. Essai sur une copie des données : carte reconstituée, masque mesuré
  sur ce scan. Défaut vu : une tache du corail blanc reste mate.
- **2021 n° 1, 2, 4, 10, 12, 20, 25, introuvables** : TCGplayer, Scrydex,
  Pokéllector et Face to Face Games ne montrent que la version mate, même sous
  l'étiquette « Holo ». La mesure se trompe sur quatre de ces images (Bulbizarre,
  Germignon deux fois, Ouisticram) : son seuil ne protège pas d'un scan mat.
- **2011 n° 1, 3, 4, 6 à 11, pas d'image sans foil** : TCGplayer sert le scan que
  nous avons déjà (corrélation de 0,98 à 0,995). Pokéllector a un autre
  exemplaire, aux carrés placés autrement, avec son logo en bas de carte. Piste
  non essayée : croiser les exemplaires pour effacer les carrés.
- Non lus : CardTrader (403) et Bulbapedia (refus connu).

## Fait : kits du dresseur et Battle Academy (2026-12-26)

31 holos relevées, **aucun foil ajouté** :

- 11 sont des cartes d'extension ou promo déjà au catalogue : Battle Academy
  2020 (`sm115` 9, 20, 31), 2022 (`swsh8-43`, `swsh4-43`, `swshp` SWSH065),
  2024 (`svp` 105, 106, 110) ont leur foil TCG Live. `smp` SM127 et SM128
  (Sablaireau et Feunard d'Alola) ont un motif, mais TCG Live n'a pas leur masque.
- 20 holos de kits (EX, DP, HGSS, NB, XY, SL) gardent leur scan : aucune source
  trouvée ne nomme leur motif, et le défaut `SquareConfetti` serait une
  invention. L'index note `no-attested-foil`.
  **Depuis**, 7 d'entre elles (4 EX, Manaphy DP, 2 HGSS) ont reçu `Cosmos` par
  les jeux de la communauté ; il en reste 13.
- La Sync lit leur finition vendue (465 cartes, `finishes` de
  `curated/set-foils.json`) : Scalproie et Grodoudou n° 30 passent de « normal »
  à « holo ».

Une photo inclinée d'une vraie carte suffirait à nommer le motif d'une série.

## Mesuré : `isnetis.onnx` ne suffit pas (2026-12-26)

Fichier de [skytnt/anime-seg](https://huggingface.co/skytnt/anime-seg)
(176 069 933 octets, SHA-256 `f15622d8…a6e99`), essayé hors du dépôt, rien de
branché. Fenêtre d'illustration seule, image nette de TCG Live, comparée au masque
officiel (seuil à mi-gris) sur 120 holos simples prises dans 60 séries :

- 70 % de la fenêtre bien classée en moyenne, contre 90 % pour la mesure sur scan
  (relevée sur d'autres cartes, les McDonald's) et 52 % en déclarant tout brillant.
- Tout ou rien : 22 cartes sur 120 à 90 % ou plus, avec un contour très juste ;
  57 sous 70 %, où il ne voit souvent aucun personnage.
- Miroir, image réduite au centre, moyenne des essais : pas mieux (60 cartes).
  Leur **accord** sert en revanche de contrôle : en exigeant 70 % de recouvrement
  entre les trois essais, il reste 14 cartes sur 60, à 93 % en moyenne, dont une
  mauvaise (`swsh7-050`).
- Vieux scans et cartes japonaises, à l'œil, sans masque pour comparer : 19 cartes
  françaises de Base à HGSS et 10 japonaises. Net sur quelques-unes (Mewtwo de
  `base1`, Lucario de `dp1`, Caninos japonais) ; rien du tout sur Dracaufeu,
  Léviator, Florizarre, Lugia ou Typhlosion.

`birefnet-toonout-fp16.onnx` (MIT, 492 Mo), arrêté à 41 cartes sur les 60 prévues :
74 % en moyenne, contre 71 % pour `isnetis` sur les mêmes. Pas assez non plus,
et 15 s et 3 Go de mémoire par carte.

## Fait : jeux de la communauté branchés (2026-12-26)

Rejoué par la Sync (`syncCommunityFoils`) : 641 holos de Base à EX Power Keepers
ont leur foil, 507 en français (24 faces françaises, trop mal cadrées, restent sans foil). Le bord des Pokémon-ex est couvert. Détail,
règles et cartes écartées : `src/providers/pokemon/README.md` et
`tcgdex/curated/community-foils.json`.

## Fait : Diamant & Perle à L'Appel des Légendes (2026-12-26)

`BiRefNet-general-epoch_244.onnx` (MIT, 973 Mo, publié par rembg) :

- 85 % de la fenêtre bien classée contre 74 % pour ToonOut, sur 27 cartes communes ;
  83 % sur 73 cartes. Mesure arrêtée là, sur environ 120 prévues.
- 244 holos ordinaires essayées, 229 acceptées par le contrôle automatique, puis
  relues sur planche. Avec les LV.X, 20 cartes au contour incomplet sont écartées.
- Résultat : 271 foils détourés, et 30 cartes reprises aux dépôts de la communauté
  (22 Star, 6 Énergies d'`ex9`, 2 Shining de `neo3`). Total 942 foils, 783 en
  français. Preuve des motifs :
  [2026-12-26-motifs-foil-pokemon.md](2026-12-26-motifs-foil-pokemon.md).

## Fait : reflets unis, Déchaînement, Triomphe, Prime et Brillants (2026-12-26)

1 075 cartes ont un foil (942 avant), dont 915 avec une face française.

- `Refractor`, 77 cartes, et `Shining`, 8 cartes : deux foils dessinés ici, WebGL et
  CSS. Références dans la note des motifs.
- `Cosmos` posé sur `hgss2`, `hgss4`, les Prime, `col1-SL1` à `SL10` et le Léviator du kit.
- Écartés après relecture sur planche : `ex11-1` (la tour brillait), `ex11-14` (ailes
  oubliées), `hgss4-2` (rochers mats), `hgss4-8` (flammes du décor).

## Fait : LÉGENDE, POP, détourages relus et reverses (2026-12-27)

1 106 holos ont un foil (1 075 avant).

- LÉGENDE : 18 moitiés, toute la surface. La face française montre la carte entière.
- POP : `pop1-16`, `pop2-17`, `pop3-17`, `pop4-6`. `pop4-11` (Gobou) est écarté : l'eau
  était prise pour le Pokémon.
- Neuf détourages refusés par le contrôle, justes à l'œil : liste `reviewed`.
- Reverses de 2002 à 2011 : 2 870 cartes recensées, 2 797 avec leur foil (2 725 en français). Restent 73 cartes d'`ex5` à `ex10` : 47 détourages refusés par le contrôle, 26 à l'œil (`refused`). Règles : `src/providers/pokemon/README.md`.

## Outil commun à tous les jeux et banc d'essai (2026-12-27)

Le détourage est sorti de Pokémon : `src/providers/shared/cardFoilMask/`
(`foilMask` compose le masque, `cardSubjects` détoure et garde le résultat,
`subjectModel` ouvre le modèle). Un jeu ne déclare que ses mises en page. Le banc
d'essai (Admin, Outils) prend n'importe quelle carte de n'importe quel jeu, montre
l'image, le masque calculé, les masques connus avec leur accord, et le foil posé.
Rien n'y est enregistré.

**Contrôle** : un détourage qui couvre tout un côté de l'illustration est refusé.
17 masques officiels sur 471 le font, et Pikachu SM04 (les arbres de gauche pris
pour lui) était dans ce cas. Sur 819 détourages, 24 étaient visés ; relus sur planche,
11 sont justes et passent par `reviewed`. Les règles du contrôle entrent dans la
signature de chaque masque : les changer fait refaire les masques.

**Foils vendus** (choix du foil par exemplaire) : 848 cartes attestées, 102 masques
détourés et relus, 178 à calculer par les Syncs suivantes, 15 sans sujet net.

**Cadrages essayés** sur 12 cartes à masque officiel, accord avec lui : image simple
90,1 %, en miroir 89,9, avec marge 83,8, carte entière 46,9, combinaisons 87 à 89.
L'image simple reste donc la règle.

**Défaut vu sur une vraie carte** : Boustiflor `ex6-51` en reverse. Le motif (symboles
d'énergie), sa zone (l'illustration seule) et le souffle mat concordent avec les
photos ; les montagnes de gauche, elles, brillent, et notre masque les laisse mates.
Photos : [PriceCharting](https://storage.googleapis.com/images.pricecharting.com/corrwwbckqlc6chlolk6/1600.jpg),
[exemplaire PSA](https://cdn.gradedcardcenter.com/image/width=1000/item/YYB4X4vQU5p1yO7AfzElO).

### Masques officiels par jeu

| Jeu                      | Sur le disque                                                 | Nature                      |
| ------------------------ | ------------------------------------------------------------- | --------------------------- |
| Pokémon                  | 8 870 `mask`, 9 576 `mask-ph` (anglais)                       | personnage détouré, reverse |
| Lorcana                  | 14 027 `mask`, 1 423 vernis                                   | dégradé de brillance        |
| Dragon Ball Fusion World | 1 237 `mask-foil`, 392 `mask`, 292 `mask-field`, 5 276 effets | personnage, cadre, effets   |
| Magic                    | étape `foil-masks` de la Sync, dix cartes d'essai posées      | dégradé, clair = brillant   |
| Yu-Gi-Oh!                | 34 547 faces sur 74 190 (9 605 fichiers)                      | zones par rareté et époque  |
| Dragon Ball Masters      | aucun jeu complet ; gabarits dans `dbscg/curated/template/`   | cadre seul                  |
| One Piece, Naruto        | aucun trouvé                                                  | —                           |

- Dragon Ball Masters : les gabarits donnent la fenêtre et l'imprimé. Sur 7 cartes
  essayées, 4 détourages très propres, 1 partiel, 2 inutilisables. La zone brillante
  des C, UC, R et SR n'est pas attestée : rien n'est posé.
- Naruto Mythos : le [guide officiel](https://www.narutotcgmythos.com/collection-guide)
  montre des paires normale / holo : personnage mat, le reste brille.
- Magic : [note du 2026-12-27](2026-12-27-masques-magic.md) ; 3 693 cartes attendues de la
  prochaine Sync complète. Magic Online publie aussi l'illustration seule : des paires
  prêtes pour l'entraînement.
- Yu-Gi-Oh! : [note du 2026-12-27](2026-12-27-masques-yugioh.md).

### Modèles

Deux tâches distinctes : détourer le personnage (Pokémon, Fusion World) ou doser la
brillance (Lorcana, Magic). Ordre retenu :

1. réunir les masques officiels ;
2. comparer les modèles existants sur les cartes ratées :
   [SAM 3 Compact](https://huggingface.co/CardAnvilModels/sam3-ONNX) (942 Mo, licence SAM)
   choisit le sujet d'après un texte ; BiRefNet massive
   ([rembg](https://github.com/danielgatis/rembg/releases), 973 Mo, MIT) ;
3. entraîner un modèle mixte depuis
   [BiRefNet_lite](https://huggingface.co/ZhengPeng7/BiRefNet_lite) (178 Mo, MIT), puis
   une version par jeu ; des cartes mises de côté décident laquelle sert.

### Comparaison du 2026-12-27

SAM 3 Compact et BiRefNet massive téléchargés avec l'accord du propriétaire. Mesure sur 42
cartes Pokémon dont le masque officiel est connu (part commune entre les deux masques) :

| Modèle                            | Moyenne | Médiane | Cartes sous 80 % |
| --------------------------------- | ------- | ------- | ---------------- |
| BiRefNet general (remplacé)       | 75,7 %  | 87,2 %  | 17               |
| BiRefNet massive                  | 64,9 %  | 81,5 %  | 20               |
| **SAM 3 Compact, mot `creature`** | 82,2 %  | 87,0 %  | 16               |
| **SAM 3 branché dans la Sync**    | 80,2 %  | 88,8 %  | 14               |
| BEN2                              | 74,4 %  | 80,4 %  | 21               |
| Personnages anime (RTMDet)        | 46,6 %  | 59,0 %  | 34               |

- Le gain est sur les cartes ratées : Kyurem-EX passe de 7 à 50 %, Yveltal-EX de 21 à 69 %.
  Sur les cartes déjà réussies, les deux se valent.
- Quarante cartes difficiles sans masque officiel, relues à l'œil : SAM 3 isole presque
  toujours le bon sujet là où BiRefNet general garde le décor. Il échoue sur `me01-122`
  (confiance 0,11, donc repérable) et prend parfois un second sujet (cactus, dresseur).
- **Choix : SAM 3 pour le sujet**, avec la méthode de
  [2026-12-27-gabarits-naruto.md](2026-12-27-gabarits-naruto.md). BiRefNet massive est
  écarté. Entraîner un modèle attend de voir ce que SAM 3 laisse.
- **Branché le 2026-12-27** dans la Sync et le banc d'essai (ADR-063) : mots `character` et
  `weapon`, puis nettoyage. Une fois passé le contrôle de la Sync, chacun pose 37 masques sur
  42 : 86,8 % de moyenne contre 78,8 pour BiRefNet general, et un seul masque sous 60 % contre
  six. Refusés avec SAM 3 : `bwbsp_en_063`, `bw6_en_081`, `smbsp_en_209` (confiance),
  `bwbsp_en_037`, `bwbsp_en_038` (sujet trop large). Vu en vraie Sync le 2026-12-27
  (Diamant & Perle, 50 premières cartes, aucune refusée).
- **Sans puce graphique** (conteneur, NAS) : même résultat, environ 30 s par carte et
  5 Go de mémoire. À vérifier avant d'y lancer cette étape.

- **Concurrents essayés ensuite**, avec l'accord du propriétaire :
  [BEN2](https://huggingface.co/PramaLLC/BEN2) (223 Mo, MIT) mêle décor et sujet sur les
  images chargées ; le
  [détoureur anime](https://huggingface.co/Faor-Mati/anime-character-segmentation) (415 Mo,
  sans licence indiquée) ne voit pas la plupart des Pokémon et garde les symboles des
  cartes Naruto. Écartés tous les deux.
- **46 cartes déjà détourées par la Sync**, relues : presque toutes aussi bonnes ou
  meilleures. Perdus : l'arbre de Torterra (`hgss2-10`), Spiritomb (`sv01-129`) et les
  cartes d'objets (`me01-116`, `sv04-178`), refusées car le modèle cherche un personnage.
  45 des 1 078 détourages existants sont des objets ou outils. Les mots `creature`,
  `object`, `item` et `toy` ne règlent pas ce cas de façon fiable.
- **Cartes d'objets : un mot à elles (2026-12-27).** Vingt-trois mots essayés sur 12 cartes Objet
  et Outil à masque officiel, puis les quatre meilleurs sur 45 autres. `isolated object`
  est le seul dont le modèle soit sûr à chaque fois. Avec le nettoyage et le contrôle de la
  Sync, sur ces 57 cartes :

  | Mot               | Refusées | Accord moyen avec l'officiel |
  | ----------------- | -------- | ---------------------------- |
  | `character`       | 38       | 21,5 %                       |
  | `isolated object` | 0        | 74,4 %                       |

  Les notes basses relues à l'œil viennent surtout de choix du masque officiel : verre ou
  reflet laissé brillant, éclairs gardés mats, masque inversé (`bw5_en_111`). Défauts vrais :
  chaîne de `bw9_en_107`, flammes de `xyalt_en_056`, éclats de `svalt_en_047`. Un stade est un
  paysage, sans sujet : il garde l'ancien mot, qui le refuse le plus souvent.
  La mise en page le déclare (`depicts: "object"` dans `curated/sold-foils.json`).

  Sur les 48 vraies cartes que la Sync doit traiter, relues une à une : 34 refusées avant,
  aucune maintenant. Le modèle doute du mot sur trois disques CT et sur `me02-094` (0,23 à
  0,42) mais les détoure bien : pour un objet, le seuil de confiance est 0,2. Reste un peu
  de décor au bord de `me03-070`, `sv04.5-090` et `sv04-159` ; retirer les morceaux du bord
  améliore trois masques officiels et en abîme quatre, la règle n'est pas retenue.

### Modèle réentraîné (2026-12-27)

BiRefNet_lite réentraîné sur les masques officiels : 3 763 cartes Pokémon, 451 Lorcana et
112 Fusion World, à 640 px, deux passes de 1 600 puis 1 200 étapes. Accord moyen
avec l'officiel sur des cartes exclues de l'entraînement, deuxième passe :

| Cartes                          | SAM 3 seul | Les deux ensemble |
| ------------------------------- | ---------- | ----------------- |
| Pokémon, tirage neuf (40)       | 81,6 %     | 87,7 %            |
| Fusion World (24)               | 86,8 %     | 91,8 %            |
| Pokémon, témoins (42)           | 81,0 %     | 88,7 %            |
| Pokémon, flammes et queues (40) | 78,4 %     | 84,2 %            |
| Lorcana (22)                    | 58,6 %     | 83,3 %            |

Les deux premières lignes sont mesurées avec le code de la Sync ; les trois autres, avec le
même vote mais sans le nettoyage final, et Lorcana avec son propre réglage, qui n'est pas livré.

- **Plafond** : deux masques officiels d'une même illustration Pokémon s'accordent à 95,1 % en
  moyenne quand ils ont été refaits (104 paires).
- **Défauts restants** : décor de premier plan gardé (`me5-5_en_065`, `smalt_en_020`),
  traits noirs (`ja-sb01-025`).
- **Suite** : trier les masques officiels ratés, entraîner plus longtemps, ajouter des
  cartes des jeux sans masque officiel où les deux modèles sont d'accord.

## À faire

1. `pop4-17`, `pop5-14` et `pop5-15` en `Refractor` d'après Collexy : à prouver.
2. Détourages impossibles : `hgss1-1`, `hgss1-7`, `hgss2-4`, `hgss4-4`, `col1-9`,
   `col1-14`, `tk-hs-r-30`.
3. Reverses : `ex11` à `ex16` (TCGdex n'en déclare aucune), Aquapolis et Skyridge
   (motif inconnu), logo de série et symbole du texte des rares.
4. Star : le pourtour du texte brille aussi, le masque ne couvre que l'illustration.
5. Reverses qui brillent sur tout le corps : les masques officiels de TCG Live laissent
   briller le texte mais découpent les symboles d'énergie, la pastille d'évolution et les
   filets du cadre (vu sur `bw1` 40, `xy1` 50, `sm3` 60, `sv1` 50) ; la Cizayox géante 7/12
   montre la même chose. Nos masques communs, un par mise en page, ne les découpent pas.

Holos d'avant 2011 chez TCGdex, version anglaise. Relevé d'avant cette dernière
étape, gardé pour les totaux :

| Famille                   | Holos | Foil posé | Écartées | Sans foil |
| ------------------------- | ----- | --------- | -------- | --------- |
| Base à e-Card             | 330   | 319       | 11       | 0         |
| EX                        | 448   | 320       | 104      | 24        |
| Unown (`exu`)             | 28    | 0         | 0        | 28        |
| Diamant & Perle et promos | 219   | 0         | 0        | 219       |
| Platine                   | 109   | 0         | 0        | 109       |
| HGSS, Appel des Légendes  | 167   | 0         | 0        | 167       |
| Nintendo et POP 1 à 9     | 87    | 0         | 0        | 87        |

Les kits et McDonald's 2011 sont traités plus haut. Les 24 cartes EX sont vues
dans un seul dépôt et ne montrent aucun foil sur leur scan : sans doute une erreur
de TCGdex.

Limites : le détourage donne le Pokémon, pas les autres zones sans foil d'une
illustration ; l'image nette n'existe que si TCG Live a la même illustration.

## Inventaire des autres familles (2026-12-26, aucun code écrit)

TCG Live commence à Noir & Blanc (`bw1`) : aucune carte d'avant 2011 n'y a d'image
nette ni de masque. Comptes relevés chez TCGplayer (tcgcsv.com), versions
anglaises ; « holo » et « reverse » comptent les fiches vendues dans cette
finition, une carte peut être dans les deux.

| Famille                                        | Séries | Cartes | Holo | Reverse | Motif d'époque                                         |
| ---------------------------------------------- | ------ | ------ | ---- | ------- | ------------------------------------------------------ |
| Wizards 1999–2002 (Base à Legendary)           | 13     | 1 282  | 234  | 110     | Starlight pour Base, Jungle et Fossil ; Cosmos ensuite |
| e-Card 2002–2003                               | 3      | 533    | 96   | 440     | Cosmos ; reverse à relever                             |
| EX 2003–2007                                   | 16     | 1 722  | 440  | 1 498   | Cosmos ; reverse propre à chaque série, à relever      |
| Diamant & Perle 2007–2008                      | 7      | 844    | 140  | 808     | Cosmos                                                 |
| Platine 2009                                   | 4      | 517    | 102  | 471     | Cosmos ; Cracked Ice dans les decks                    |
| HGSS et Appel des Légendes 2010–2011           | 5      | 521    | 136  | 446     | Cosmos                                                 |
| Promos et petites séries d'avant mars 2011     | 14     | 505    | 150  | 65      | variable, à relever                                    |
| Kits du dresseur et Battle Academy (2004–2024) | 17     | 861    | 31   | 0       | cherché, non trouvé (voir plus haut)                   |

Sources des motifs, lues dans les résultats de recherche et non carte par carte :
[Bulbapedia, Holofoil](https://bulbapedia.bulbagarden.net/wiki/Holofoil)
(Starlight, Cosmos de Base Set 2 à Call of Legends, Cracked Ice depuis Platine),
[CGC](https://cgccards.com/news/article/12072) (Cosmos japonais, Galaxy Star
anglais), [Bleeding Cool](https://bleedingcool.com/games/a-holographic-history-of-the-pokemon-tcg-galaxy-foil).
Starlight, Tinsel ou Cracked Ice sont des noms de collectionneurs.

**Japon** : 13 361 cartes au catalogue, 2 239 de Base à PCG (1996–2006)
et 11 003 depuis Soleil & Lune. TCGdex ne donne ni rareté ni finition pour
elles : le nombre de brillantes est **inconnu**. Bulbapedia note que le bord des
holos japonaises brille aussi à certaines époques.

Méthode possible, par ordre d'intérêt :

1. **Kits et Battle Academy** : fait, voir plus haut ; il manque une preuve du motif.
2. **Japon depuis Soleil & Lune** : même illustration que la carte internationale,
   donc masque officiel réutilisable tel quel. Texte et cadre diffèrent, l'image
   nette doit venir d'une source japonaise. Préalable : une source de finitions.
3. **Avant 2011** : les motifs `Cosmos`, `Galaxy` (Starlight, vu sur `xy12`) et
   `CrackedIce` existent dans TCG Live, donc rien à inventer pour le rendu. Il manque
   l'image nette, et la mesure sur scan s'appuie dessus. De Base à EX, les masques de
   la communauté règlent la question ; Diamant & Perle à HGSS sont détourés par la
   Sync (voir plus haut).
4. **Reverse d'avant 2011** : chaque série a son motif, sans équivalent dans le
   client. À laisser après les holos.

## Faces japonaises : contrôlées (2026-12-26)

Les images sont justes ; c'est la clé qui est commune à deux cartes. Faces et foils
sont séparés (ADR-062). À décider : une clé distincte pour les 252 tirages japonais
concernés, sans quoi leurs liens restent ceux de la carte occidentale.
