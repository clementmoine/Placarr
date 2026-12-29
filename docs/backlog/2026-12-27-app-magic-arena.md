# Application officielle Magic: The Gathering Arena (2026-12-27)

Question : Arena a-t-il des masques de foil pour des tirages papier que Magic Online ne
couvre pas ?

**Presque pas : trois dessins. Verdict : `skip` pour une récolte de masques.** Les 14 274
illustrations qui ont un calque « foil » ont **toutes** été lues. **Trois** ont un vrai masque :
Shock, Runaway Steam-Kin et Luminous Bonds. Arena livre surtout des cartes de **profondeur** et
de **distorsion** pour ses styles animés, ce qui est autre chose. Deux pistes restent ouvertes
(`recheck`) : ces trois dessins, et 36 cartes Secret Lair « vitrail ».

**Correction du même jour** : la première version de cette note disait « zéro masque », sur
387 illustrations. La lecture complète a trouvé les trois exceptions.

## Fiche

| Élément                    | Valeur                                                                                                                      |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Version PC lue             | [0.1.15161.1351882](https://mtgarena.downloads.wizards.com/Live/Windows64/version), installeur de 152 Mo non téléchargé     |
| Paquet Android             | [`com.wizards.mtga`](https://play.google.com/store/apps/details?id=com.wizards.mtga), APK non téléchargé, contenu public lu |
| iPhone                     | [2026.66.20](https://apps.apple.com/us/app/magic-the-gathering-arena/id1496227521), 282 Mo                                  |
| Contenu listé par le jeu   | 28 655 fichiers, 12,7 Go ; dont 23 856 paquets d'illustrations, 5,2 Go                                                      |
| Téléchargé pour cette note | 1 057 Mo, tous chez Wizards : 8 358 paquets entiers (SHA-256 tous justes), et le seul morceau utile de 6 450 autres         |

Les paquets lus viennent des versions **PC et Android**, qui contiennent les mêmes fichiers.

### Adresses

Sans compte ni clé, racine `https://assets.mtgarena.wizards.com/` :

1. la version donne
   [`External_15161_1351882.mtga`](https://assets.mtgarena.wizards.com/External_15161_1351882.mtga),
   32 caractères ;
2. ces caractères nomment le manifeste,
   [`Manifest_a1d32805a869b48b8898af88c1f2caee.mtga`](https://assets.mtgarena.wizards.com/Manifest_a1d32805a869b48b8898af88c1f2caee.mtga)
   (JSON gzip, 2,9 Mo) : nom, taille, empreinte et chemins de chaque paquet ;
3. chaque paquet est à la racine, sous son nom. Les fichiers marqués `wrapper: gz` ont
   un `.gz` en plus.

Le pointeur Android porte un autre nom :
[`External_2026.66.20.7545.1351882-android.mtga`](https://assets.mtgarena.wizards.com/External_2026.66.20.7545.1351882-android.mtga).
Ses paquets sont près de trois fois plus légers (4,4 Go au lieu de 12,7).

La base de cartes `Raw_CardDatabase_…` est un SQLite : 27 778 fiches, avec extension,
numéro et illustration (`ArtId`). `src/lib/unity/` ouvre les paquets sans modification.

## Ce que le client contient

| Fichiers de `CardArt/`                  | Nombre                               | Contenu                                                           |
| --------------------------------------- | ------------------------------------ | ----------------------------------------------------------------- |
| `<n>_AIF`                               | 23 856 paquets                       | illustration ; profondeur dans le canal alpha                     |
| `<n>_AIF_util`                          | 14 274 paquets, dont un nommé `_uil` | distorsion, canal vert ; foil, canal rouge, presque toujours vide |
| `<n>_AIF_SG`, `_SG_e`, `_n`, `_r`, `_s` | 36 illustrations                     | style « vitrail » : dessin, lueur, relief, reflets                |
| `<n>_AIF_text`                          | 35                                   | illustration avec son texte                                       |
| `_A`, `_B`, `_E`, `_W`, ` 1` et rares   | moins de 60 chacun                   | autres dessins ou recadrages, un exemple regardé de chaque        |

Aucun des 61 714 chemins du manifeste ne contient le mot « foil ».

### Le canal « foil » existe, et il est presque toujours vide

- Le shader de carte `Shader_CardAdvanced` déclare une texture
  « Secondary (**R: Foil**, G: Distortion) », nommée `_DepthFoilDistTex`. Les 77 paquets de
  shaders ont été ouverts : seuls celui-ci et sa variante `Stencil` parlent de foil.
- **Le jeu ne lit jamais le rouge**, sur aucune version lue. Tous les programmes qui chargent
  cette texture n'emploient que le vert : 1 200 en Direct3D et 1 200 en GLSL sur PC, 240 sur
  Android. Arena n'affiche donc pas ces masques aujourd'hui.
- **Le rouge ne dessine presque jamais rien** :

| Rouge du calque `_util`                    | Illustrations |
| ------------------------------------------ | ------------- |
| Vide                                       | 13 572        |
| Aplat uni, sans dessin                     | 569           |
| Copie du dessin de distorsion              | 124           |
| Résidu d'export (liseré au bord, un point) | 6             |
| **Dessin propre : vrai masque de foil**    | **3**         |
| Total lu : toutes                          | 14 274        |

**Les trois vrais masques** suivent le métal de l'image, pendant que le vert suit ce qui bouge :

| Illustration | Carte             | Tirages papier foil présents sur Arena                                                                               | Même illustration, autres tirages                                                                                                          | Le rouge couvre        | Le vert couvre       |
| ------------ | ----------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------- | -------------------- |
| 401425       | Shock             | [M19 156](https://scryfall.com/card/m19/156/shock), [M20 160](https://scryfall.com/card/m20/160/shock)               | [AER 98](https://scryfall.com/card/aer/98/shock), [BBD 184](https://scryfall.com/card/bbd/184/shock)                                       | l'or de l'armure       | l'éclair             |
| 404869       | Runaway Steam-Kin | [GRN 115](https://scryfall.com/card/grn/115/runaway-steam-kin)                                                       | promos [PGRN 115p](https://scryfall.com/card/pgrn/115p/runaway-steam-kin) et [115s](https://scryfall.com/card/pgrn/115s/runaway-steam-kin) | le cuivre des machines | la fumée             |
| 402723       | Luminous Bonds    | [RIX 12](https://scryfall.com/card/rix/12/luminous-bonds), [M19 25](https://scryfall.com/card/m19/25/luminous-bonds) | aucune                                                                                                                                     | l'or gravé des murs    | les liens de lumière |

Cela fait neuf tirages papier foil, **aucun avec un masque Magic Online**. Les trois dessins
datent des premières séries d'Arena (2018) : sans doute un essai vite abandonné, ce que rien ne
prouve. C'est un choix fait pour le jeu, **pas le masque d'impression**. **`recheck`** : comparer
avec une photo de la carte papier inclinée avant de poser quoi que ce soit.

Le lien entre `_util` et cette texture est déduit : même canal vert, même rôle. Le client
le fait pendant le jeu, et son code C# n'a pas été lu.

### Profondeur et distorsion

- **Profondeur** : alpha de l'illustration. Le shader s'en sert pour le relief au
  mouvement. Formes floues, peintes au pinceau.
- **Distorsion** : traits qui font onduler l'eau, le feu ou les cheveux. Souvent 128 × 64.
- 17 980 fiches, hors jetons, acceptent ce style (code `DA`).

**La profondeur ne remplace pas un masque de foil.** Corrélation avec le masque Magic
Online déjà posé, dans la fenêtre d'illustration :

| Carte   | Avec la profondeur | Avec la clarté de l'image |
| ------- | ------------------ | ------------------------- |
| BLB 65  | −0,11              | 0,83                      |
| BLB 217 | 0,16               | 0,46                      |
| BLB 220 | −0,39              | 0,73                      |
| BLB 252 | −0,22              | 0,80                      |
| DSK 247 | 0,07               | 0,42                      |
| DFT 12  | −0,82              | 0,84                      |
| FDN 122 | −0,26              | 0,87                      |
| FDN 216 | −0,60              | 0,02                      |

À retenir pour les masques calculés : sur ces cartes, le masque officiel ressemble à
l'image en gris, **personnage assombri**. Huit cartes seulement : une piste, pas une règle.

### Cadres et illustrations

- **Cadres premium** : reflets et relief génériques, plus des matériaux propres aux styles
  d'Arena (« Elemental »). Rien par carte, rien sur le foil papier.
- **Illustrations** : le plus souvent 512 × 256, 512 × 512 ou 512 × 1024, déformées pour
  tenir dans ces formats. Aucun intérêt pour le catalogue, qui a déjà les scans Scryfall.

## Comparaison carte par carte

Tirages papier foil de Scryfall (`default_cards`, 2026-12-27), masques Magic Online calculés
par le code de la Sync, base de cartes d'Arena. Rapprochement par extension et numéro.

| Tirages papier foil                   | Nombre |
| ------------------------------------- | ------ |
| Tous                                  | 65 271 |
| Avec masque Magic Online              | 3 693  |
| Aussi sur Arena, selon Scryfall       | 16 208 |
| … avec un calque de distorsion Arena  | 10 515 |
| … et sans masque Magic Online         | 7 986  |
| **Avec un vrai masque de foil Arena** | **5**  |

Les cinq sont M19 25, M19 156, M20 160, GRN 115 et RIX 12.

495 des 16 208 tirages n'ont pas été retrouvés par leur numéro (SPG 74, SNC 71, DMU 49…).

Par famille, avec tous les numéros présents dans la base d'Arena (18 518) :

| Famille         | Papier foil | Masque Magic Online | Sur Arena | Distorsion Arena | Masque de foil Arena |
| --------------- | ----------- | ------------------- | --------- | ---------------- | -------------------- |
| Cadre courant   | 31 265      | 2 781               | 11 599    | 9 101            | 5                    |
| Ancien cadre    | 15 888      | 0                   | 593       | 333              | 0                    |
| Univers infinis | 10 598      | 576                 | 3 719     | 1 576            | 0                    |
| Sans bordure    | 3 344       | 336                 | 1 154     | 19               | 0                    |
| Vitrine         | 2 289       | 0                   | 1 430     | 43               | 0                    |
| Art étendu      | 1 887       | 0                   | 23        | 21               | 0                    |

Chaque tirage est compté une fois, dans la première famille qui convient : Univers infinis,
ancien cadre, art étendu, vitrine, sans bordure, puis courant. Les découpages diffèrent donc
un peu de ceux de la [note Magic Online](2026-12-27-masques-magic.md).

Les familles que Magic Online laisse à plat sont aussi celles où Arena a le moins de calques.

## L'autre piste ouverte : 36 vitraux Secret Lair

Les 36 illustrations `_SG` sont les planeswalkers de War of the Spark. Leurs noms
correspondent un pour un aux cartes papier **SLD 501 à 536**
([exemple : SLD 510](https://scryfall.com/card/sld/510)), toutes foil et **absentes de Magic
Online**.

- `_SG_r` est une carte de reflets nette : verre clair, traits de plomb noirs.
- Sept ouvertes : six montrent la même illustration que la carte papier. **Gideon (SLD 503)
  a un autre dessin**, sa carte ne conviendrait pas.
- C'est un réglage de matière fait pour le jeu, **pas un masque d'impression**. Aucune source
  trouvée ne dit si, sur le papier, le plomb reste mat et le verre brille.

**Verdict `recheck`** : rien n'est posé. Il faut une photo ou une vidéo d'une carte SLD 501 à
536 inclinée sous la lumière.

### Branchement, seulement si la photo confirme

1. Nouvelle étape de la Sync Magic : version, pointeur, manifeste, puis les 36 paquets `_SG`
   (94 Mo), relus seulement si leur empreinte change.
2. Lien par le nom de la carte dans la base d'Arena, limité à SLD 501 à 536.
3. Recaler `_SG_r` sur le scan : l'illustration d'Arena est en hauteur, la carte papier n'en
   montre qu'une fenêtre. Refuser toute carte qui ne se recale pas, dont SLD 503.
4. Même registre que Magic Online, avec adresse du paquet, date, et une confiance plus basse.

## Couverture

### Vu

**Toute la liste des fichiers** : 28 655 paquets, 61 714 chemins. Aucun chemin ne contient
« foil ». 18 familles de paquets sur 158 ont été ouvertes, choisies parce qu'elles touchent la
carte elle-même :

| Famille                                              | Paquets | Mo (PC) | Ouverts                       | Contenu                                          |
| ---------------------------------------------------- | ------- | ------- | ----------------------------- | ------------------------------------------------ |
| Illustrations                                        | 23 856  | 5 179   | 7 954, et un morceau de 6 450 | dessin, profondeur, distorsion, foil             |
| Cadres : textures remplacées                         | 85      | 260     | 85                            | textures des cadres de chaque style              |
| Cadres : textures de matière                         | 20      | 63      | 20                            | cadres animés, un relief « DragonHoard »         |
| Cadres : pièces, dont cadre premium                  | 32      | 60      | 32                            | reflets génériques `overlay_premium_*`           |
| Cadres : montage et réglages                         | 81      | 10      | 35                            | assemblage, matières, réglages de profondeur     |
| Shaders, dont ceux de base                           | 78      | 35      | 78                            | aucun autre canal de foil                        |
| Tables `ALT` et bases `Raw` (sans chemin)            | 54      | 89      | 51                            | tables de liens en texte, base de cartes         |
| Illustrations spéciales et petites textures de carte | 11      | 12      | 11                            | variantes, dos, surbrillance ; rouge sans dessin |

**Les calques « foil + distorsion » : tous lus.** 14 283 calques pour 14 274 illustrations (neuf
en ont deux), dans les 200 extensions et les 243 combinaisons de styles concernées. Pour cette
version du jeu, il n'y a donc pas d'autre masque dans ce canal.

| Groupe                           | Illustrations | Vrais masques |
| -------------------------------- | ------------- | ------------- |
| Premières séries, d'Ixalan à M20 | 1 055         | 3             |
| Toutes les autres                | 13 219        | 0             |

Les calques viennent surtout de la version Android, compressée. Le tri est automatique (rouge
vide, uni, ou identique au vert) ; tous les cas restants ont été relevés un par un, et les plus
marqués regardés à l'œil.

**D'autres listes de fichiers**, comparées chemin par chemin à la version PC actuelle :

| Liste                               | Paquets | Différence avec le PC actuel                                      |
| ----------------------------------- | ------- | ----------------------------------------------------------------- |
| Android 2026.66.20 (actuelle)       | 28 651  | aucune : les 61 714 mêmes chemins                                 |
| Android 2026.65.0 (octobre)         | 28 600  | 14 chemins en plus : fonds d'écran, boutique, une illustration    |
| macOS 2026.65.0 (octobre)           | 28 593  | les 14 mêmes                                                      |
| PC 0.1.14517 (octobre)              | 27 927  | 20 chemins en plus : un compagnon, boutique, la même illustration |
| Langues (`Manifest_Localization_…`) | 1       | une base de textes de 6 Mo                                        |

Aucun chemin « foil » dans ces listes. Soixante calques lus à la fois en PC et en Android
donnent le même résultat.

### Non vu

- **Environ 9 450 illustrations sans calque « foil »**, sur 9 582 : la liste de leurs fichiers ne
  montre que des dessins, aucun calque à part.
- **140 familles, 4 438 paquets, 7 Go**, jugées sur leurs noms de fichiers seulement :

| Groupe                                      | Paquets | Mo    |
| ------------------------------------------- | ------- | ----- |
| Événements, boutique, boosters, récompenses | 565     | 2 240 |
| Compagnons et avatars                       | 427     | 1 810 |
| Dos de cartes                               | 2 447   | 1 481 |
| Champs de bataille                          | 212     | 777   |
| Effets de jeu                               | 326     | 320   |
| Polices, symboles, icônes                   | 243     | 204   |
| Vidéo                                       | 1       | 122   |
| Interface et divers                         | 217     | 58    |

- **Dans les familles ouvertes** : 46 montages de cadre sur 58 et 3 bases de textes (crédits,
  textes d'ambiance).
- **Installeur PC (152 Mo) et APK** : la configuration du client, donc ses adresses exactes, n'a
  pas été lue. Les adresses de cette note viennent d'outils publics et ont été testées.
- **Liste audio** : son nom (`Manifest_Audio_…`) est connu par
  [MTGA_Swapper](https://github.com/BobJr23/MTGA_Swapper), pas son adresse.
- **iPhone et macOS actuels** : les noms essayés répondent 404. Rien n'indique un contenu à part.

### Inaccessible sans compte

- **Le service qui annonce au client ses listes du moment**, dont la liste « Future »
  téléchargée avant une mise à jour. Selon un
  [outil de suivi public](https://github.com/1996Neil/mtga-chinese-updates/blob/main/mtga-watch/README.md),
  il répond 401 sans connexion. Non essayé ici.
- Conséquence : un contenu préparé pour la prochaine version peut exister sans être visible.

## Reflets « premium » regardés (29 décembre)

Quinze images `overlay_premium_*`, communes à toutes les cartes brillantes d'Arena, ouvertes depuis les paquets
déjà téléchargés : ce sont des ombres de bord, du noir au gris très foncé (48 sur 255 au plus). **Aucun motif de
foil à reprendre.** Les trois vrais masques et les vitraux présents sur le disque sont rangés en PNG dans
`data/mtg/staging/arena/utiles/` (35 Mo).

## Ce qui n'est pas proposé

- **Profondeur pour un effet de relief** : possible (jusqu'à 14 273 illustrations), mais ce
  n'est pas du foil et une carte papier ne bouge pas ainsi. À rouvrir si le propriétaire
  le demande.
- **APK Android** : inutile ici, les paquets Android sont publics.

## Fichiers gardés

Dans `data/mtg/staging/arena/`, hors dépôt : manifeste, `bundles/` (PC), `android/` (paquets
entiers et `couches/` lues seules), `autres-manifestes/`, `decoded/`, et cinq planches dans
`planches/` (**vrais masques de foil**, profondeur / foil / distorsion, canal rouge non vide,
profondeur contre masque Magic Online, vitraux contre papier). Images de l'éditeur, usage privé.

Lecture des paquets : [MTGA_Swapper](https://github.com/BobJr23/MTGA_Swapper) a donné la
piste des suffixes ; rien n'en est repris.
