# Gabarits de cartes Naruto (27 décembre 2026)

Demande du propriétaire : se servir du gabarit du Google Drive de la communauté pour les
masques de foil et, **plus tard**, pour créer des cartes françaises.

## Ce qui existe

Dossier « Custom Card Creator » du
[Drive Naruto CCG](https://drive.google.com/drive/folders/1KtPPkiqJHZkdZCUPoAD5HI0x0YIXuxc5),
relevé dans `narutocarddass/curated/sources/naruto-ccg-drive.json` :

- [Final Templates](https://drive.google.com/drive/folders/1LbWQ86SrqqLHPu8pZrpx4rjQ19kG0K5U) :
  neuf fichiers Photoshop, 181 Mo en tout : `Client`, `Forbidden Jutsu`, `Full Art`,
  `Jutsu`, `Mission`, `Ninja`, `Reinforcement`, `Squad`, `Tool` ;
- [polices](https://drive.google.com/drive/folders/1LY7TxUpMbUAw_T16Wzg2wQwSCn9JuAw2)
  (Allencon, Elan, Kaiu, Visigoth) et éditeur d'attributs de combat ;
- fonds et symboles par élément en PNG, dans `_Archive/Msc Photos`.

Le dossier voisin « Print Template » ne sert qu'à imprimer des planches (750 × 1 050 px
par carte). Rien de tout cela n'est gardé dans `data/` : la documentation annonce le Drive
archivé dans `staging/naruto-ccg-drive/`, ce dossier n'existe plus.

## Quelles cartes ont ce cadre

Comparé à nos faces le 2026-12-27 :

| Cartes                                        | Cadre               | Gabarit utilisable |
| --------------------------------------------- | ------------------- | ------------------ |
| Anglaises (s1 à s28)                          | américain (CCG)     | oui, à vérifier    |
| **Françaises s11 (33), s24 (120), s28 (120)** | américain (CCG)     | oui, à vérifier    |
| Françaises s1 à s6                            | japonais (Carddass) | non, autre dessin  |
| Italiennes, japonaises                        | japonais (Carddass) | non                |

Les promos françaises `pr0011` à `pr0100` (6) sont à regarder une par une.

## 1. Masques de foil : cartes au cadre américain

- Les calques donnent la fenêtre et le cadre exacts par type de carte. Le personnage
  reste à détourer par modèle : il dépasse du cadre et n'est pas dans le gabarit.
- Un masque calculé sur la face anglaise nette sert aussi à la française de même numéro,
  une fois l'alignement contrôlé.
- La zone brillante doit être attestée par série avant de poser un masque (décor brillant
  relevé pour les séries 1 à 9 seulement ; s11, s24 et s28 restent à attester).
- Les neuf fichiers ont été ouverts le 2026-12-27 (accord du propriétaire) : 54 à 114
  calques chacun, 750 × 1 050 px à 4 px près. Cadre, encadré de texte et décor de chaque
  élément sont séparés. Le décor correspond aux cartes à cadre doré (vu à partir de la
  série 11), pas à celles à cadre argenté (vues de la série 1 à la 9), et ses teintes
  diffèrent de nos scans.

### Détourer le personnage : SAM 3

Retenu le 2026-12-27 après relecture à taille réelle de seize Ninja de seize séries (s1 à
s28, 750 × 640 px), dont six jamais vus pendant les réglages :

1. donner à SAM 3 l'illustration seule (haut de la carte), pas la carte entière : son
   masque ne fait que 288 points de côté ;
2. demander `character`, puis `weapon` pour les sabres, rouleaux et tissus tenus. L'objet
   est gardé dès 0,5 de confiance, ou plus bas s'il recouvre une zone où le personnage
   hésite ;
3. refermer les coutures, retirer les miettes, adoucir le bord.

Résultat : quinze personnages nets, sans reste de décor visible. Défauts connus : trous
dans le rouleau écrit de Tenten (`n0477`, série 12, en bas à gauche) ; la citation
imprimée en bas de l'illustration suit le personnage au lieu d'être traitée à part. Une
douzaine de secondes par carte, sur une machine chargée.

Pistes écartées :

- **Décor commun** (soustraire ce que des dizaines de cartes du même élément ont à
  l'identique). Un premier essai à 250 × 350 px avait été noté « dix détourages propres »
  sur douze : c'était faux, les vignettes cachaient des bords en escalier et du décor
  resté sous les bras. En pleine résolution, le centre de la carte n'est vu par aucune
  voisine, ce qui laisse des restes ou des trous. Quatre cartes sur seize n'ont pas assez
  de voisines.
- **Décors entiers** (`_Archive/Msc Photos/011` à `017`, 2 100 × 2 940 px) : bien calés sur
  nos cartes au bord, mais leur centre est inventé (le cercle du vent y est tracé deux
  fois, un nuage manque). Ils ne prouvent rien là où nos cartes ne montrent rien.
- **BiRefNet guidé par SAM 3** (fond aplati en gris) : il détoure la tache, pas le
  personnage.

À faire : Client, Squad, Jutsu et Mission ; traiter la citation ; brancher dans la Sync
par `cardFoilMask`, sans nommer de jeu.

## 2. Plus tard : créer des cartes françaises

**D'abord s11, s24 et s28.** Ces 273 cartes existent en français, mais nous n'en avons que
des photos de collectionneurs (Coleka : ombres, reflets, couleurs passées). Les 273 ont
une face anglaise nette du même numéro (`art.drive.webp`). Refaire la carte : illustration
et cadre de l'anglaise, texte français relu sur la photo, polices du gabarit. Vu sur sept
paires : même illustration, même mise en page. Le texte est donc attesté, rien n'est
traduit par nous.

- Restent différents à l'impression : le mot de l'élément (« Foudre » pour « Lightning »),
  la citation parfois absente ou déplacée, le code en haut à droite propre à l'exemplaire
  (à ne pas recopier).
- Séries 1 à 6 : il faudrait un gabarit au cadre Carddass, à tirer de nos faces et des
  reconstitutions déjà faites (`art.reconstructed`, 28 cartes de la série 6).
- Séries jamais sorties en français : une traduction, donc une création ; à trancher.
- Une face refaite est marquée comme reconstitution et la photo authentique est gardée,
  comme pour `art.reconstructed`. Une carte jamais imprimée ne compte dans aucune
  complétion. Même question que « Gabarits de cartes / cartes personnalisées (DBS) » dans
  `docs/backlog.md`.
