# Masques de foil Yu-Gi-Oh! (2026-12-27)

But : faire briller chaque carte là où sa rareté brille. Avant ce travail, le
pack ne posait aucun foil. Code : `src/providers/yugioh/foil/`.

## Comment ça marche

- `rarityZones.ts` : les zones de chaque rareté, par époque, avec l'adresse exacte
  de la révision Yugipedia lue le 2026-12-27.
- `cardFrames.ts` : les cadres mesurés sur nos images (actuel, ancien, Pendule,
  Lien) et la lecture du nom.
- `syncFoilMasks.ts` : la Sync dessine les masques dans
  `data/yugioh/foil/textures/masks/`, puis écrit l'index
  `data/yugioh/sources/foil-masks.json`. `--skip foils` saute l'étape.
- `sources/yugipediaSets.ts` : date des séries absentes de Fullset.fr et de CCG
  Trader, en une requête groupée gardée 30 jours. 26 séries datées sur 38.

Seuls les tirages dont le masque est écrit reçoivent un foil. Le rendu est le
reflet commun `flare`. Les motifs propres à chaque rareté ne sont pas dessinés.

## Mesures

- **Cadres** : moyenne de 40 cartes par sorte. Les scans récents se calent sur le
  gabarit à 2 % près, décalage de 3 px au plus sur 600. Un seul jeu de masques sert
  donc toutes les sources.
- **Ancien cadre** : seulement sur les scans français sortis avant le 2010-08-17.
  Les images YGOPRODeck sont toutes remontées au cadre actuel, même pour une carte
  de 2002. Les séries de mai à août 2010 sont intermédiaires, à 1,5 % près.
- **Nom** : seuil d'encre dans le bandeau, essayé sur 42 cartes de 14 sortes. Les
  42 sont propres sur les images YGOPRODeck. Sur les scans français, le filigrane
  et l'or sombre salissent le détourage : le nom n'y brille pas.
- **Format commun 600 × 825** : il convient, car le masque est étiré sur la face.
  En revanche `MaskLayout` de `foilMask.ts` ne sait décrire ni plusieurs zones
  allumées, ni un filet, ni « toute la carte sauf le texte ». Seuls son cadre et ses
  types sont repris.

## Couverture

Faces du catalogue par rareté. « Nom » : cartes prévues avec le nom détouré.

| Rareté               | EN    | EN foil | EN nom | FR    | FR foil |
| -------------------- | ----- | ------- | ------ | ----- | ------- |
| Rare                 | 3942  | 3940    | 3940   | 3008  | 0       |
| Super                | 4979  | 4965    | —      | 4298  | 4266    |
| Ultra                | 4592  | 4584    | 4579   | 4012  | 3997    |
| Secrète              | 2272  | 2271    | 2271   | 1977  | 1976    |
| Prismatic Secret     | 483   | 483     | 479    | 423   | 421     |
| Ultimate             | 462   | 462     | 462    | 658   | 658     |
| Ghost                | 54    | 54      | 54     | 52    | 52      |
| Ghost/Gold           | 6     | 6       | 6      | 6     | 6       |
| Gold                 | 330   | 330     | 330    | 329   | 329     |
| Gold Secret          | 97    | 97      | 97     | 97    | 97      |
| Premium Gold         | 105   | 105     | —      | 106   | 106     |
| Platinum             | 44    | 44      | —      | 44    | 44      |
| Platinum Secret      | 393   | 393     | —      | 20    | 20      |
| Quart de siècle      | 341   | 341     | —      | 1057  | 1057    |
| Starlight            | 307   | 307     | —      | 587   | 585     |
| Collector's          | 643   | 642     | —      | 214   | 214     |
| Starfoil             | 23    | 23      | —      | 432   | 432     |
| Mosaic               | 53    | 53      | —      | 215   | 215     |
| Parallel             | 70    | 70      | —      | 10    | 10      |
| Duel Terminal        | 756   | 756     | —      | 97    | 97      |
| Pharaonique          | 10    | 10      | 10     | 21    | 20      |
| Extra Secret         | 6     | 6       | —      | 0     | 0       |
| Ultra Secret         | 1     | 1       | 1      | 0     | 0       |
| 10000 Secret         | 1     | 1       | —      | 1     | 1       |
| Shatterfoil          | 29    | 0       | —      | 287   | 0       |
| Grand Master         | 36    | 0       | —      | 0     | 0       |
| Commune              | 18884 | 0       | —      | 14954 | 0       |
| Rareté vide ou autre | 197   | 0       | —      | 2169  | 0       |

Total : 34 547 faces ont un masque, sur 74 190, pour 9 605 fichiers (38 Mo).
6 146 d'entre elles n'ont pas leur image sur le disque. Le dessin complet prend
7 minutes ; les Sync suivantes ne refont que ce qui manque.

Contrôle : planche de 84 combinaisons rareté × langue × cadre relue à l'œil, tous
les fichiers de l'index présents sur le disque.

## Corrigé hors du pack : le masque glissait dans la fiche

Au survol, un second nom apparaissait environ 12 px sous le vrai en plein écran.
`HoloCardImage` plafonnait la boîte de la carte à la hauteur du cadre : une carte plus
étroite que 5:7 était rognée, son masque non. La boîte garde maintenant les proportions
du scan (`artSurfaceStyle`) et le cadre rogne les deux ensemble. Mesuré dans l'app le
2026-12-27 sur `mp24-en109` : image et reflet dans la même boîte.

## Laissé mat, et pourquoi

- **Shatterfoil** : la source parle d'une image en verre brisé, sans dire où. Nos
  scans de `bp03` ne le montrent pas.
- **Grand Master** : illustration débordante, aucun cadre mesuré ne lui va.
- **Ultra Blasonnée** (`blmm`), **Ultra Argent** (`blc1`), **Secret Rare
  Blasonnée** : Yugipedia ne renvoie rien sur ces noms.
- **Rare en français** : seul le nom brille, et il n'est pas lisible proprement.
- **Flèches Lien d'une Starlight** : la source allume les flèches actives seulement,
  notre catalogue ne dit pas lesquelles. Boîte Pendule : non attestée.

Approximations connues : une Ultimate d'avant 2006 ou d'après 2014 n'a qu'un foil
partiel dans le dessin, la page ne dit pas où, le dessin entier brille. Pour les
Super, Ultra et Secrète, le foil est en réalité derrière le personnage : le dessin
entier brille en attendant un détourage.

## Client officiel examiné : masques de mise en page, et un masque propre à 62 cartes

Corrigé le 2026-12-27 : la première version disait « pas de masque par carte ».

- **Mise en page** : Master Duel a un masque par gabarit (normal, Pendule, Lien, manga).
  Celui de l'illustration est un rectangle qui tombe à 0,7 point de nos zones mesurées :
  le brancher n'apporterait rien.
- **Cartes débordantes** : le jeu recopie la transparence de l'image de la carte en
  second masque, lu par ses finitions Shine et Royal. Le paquet en liste 62, sans leurs
  images : elles arrivent au premier lancement. Le lien avec ces illustrations vient d'un
  outil tiers, il n'a pas été vu sur une image officielle. **À reprendre**.
- Détail, preuves et couverture : [2026-12-27-app-yugioh.md](2026-12-27-app-yugioh.md).

## À reprendre

- 15 945 faces françaises notées dans `catalog.sqlite` manquent sur le disque
  (ScanFlip 12 057, ygocards 3 527, copies 361).
- Le relevé YGOPRODeck garde la première rareté d'un code imprimé. Un code vendu en
  plusieurs raretés (`ra0x`, Starlight, `bp01` à `bp03`) n'a donc qu'un foil.
- `dl13` n° fr018 montre une carte de `ra01` (RA01-FR051).
