# Masques de foil Magic (2026-12-27)

But : faire briller chaque carte foil là où elle brille vraiment. Magic Online
(MTGO) publie pour ses cartes le « white underprint » (WUP), le masque préparé à
la main pour l'impression. La Sync du pack Magic le reprend. Code :
`src/providers/mtg/underprint/`.

**Lancer la Sync complète** : Admin → **Catalogue** → **Cartes** → choisir
« Magic: The Gathering » → bouton **Sync**. Lancée le 28 décembre à 11 h 17, elle a été
annulée à 11 h 41 avant tout masque : dix cartes d'essai seulement sont posées. `--only foil-masks` ou `--skip foil-masks` pour
isoler l'étape.

## Clair = brillant : les preuves

- L'éditeur du jeu décrit le WUP comme un masque fait à la main qui dit quelles
  parties seront imprimées avec l'effet foil, posé en général sur les zones
  claires de l'illustration :
  [cartes premium de Duskmourn](https://www.mtgo.com/news/duskmourn-premium-cards-on-mtgo),
  et [refonte des cadres](https://www.mtgo.com/news/frame-refactor) (21 janvier 2025), avec deux vidéos avant / après sur Plumecreed
  Escort (BLB 65). Les plumes claires du masque y brillent, le bord noir reste mat.
- Le client mélange carte et foil en proportion de la clarté du masque (lu dans ses
  shaders, aucun code repris).
- Contrôle sur dix cartes : ciel, flammes et éclats clairs ; personnage sombre.

## Où se place le masque

`frame.db` donne le rectangle de chaque illustration dans une carte de
744 × 1039 : 57,5 / 116,5 / 629 × 461 pour le cadre courant, toute la carte sans
bordure. La Sync empile, comme le client : fond noir, illustration, cadre, tampon,
plaque de force, puis coupe au bord de la carte.

Vérifié à l'œil contre le scan Scryfall, dix cartes sur dix alignées : BLB 65,
217, 220, 252 ; DSK 247 ; DFT 12 ; FDN 122, 216, 339 ; INR 1. Elles couvrent
couronne légendaire, hybride, trois couleurs, terrain, artefact, véhicule, ciel
étoilé, sans bordure et incolore.

**Vitrines ajoutées le 2026-12-28** (291 tirages) : sept cadres propres à une
extension, contrôlés chacun sur deux cartes, quatorze sur quatorze alignées.

| Cadre du client           | Code | Tirages | Contrôlées sur   |
| ------------------------- | ---- | ------- | ---------------- |
| `CanvasOutlineText`       | 240  | 61      | TLE 8, 22        |
| `ECLBedtimeStoryShowcase` | 242  | 50      | ECL 329, 341     |
| `Borderless_Scene`        | 239  | 46      | TLA 305, TMT 203 |
| `EOEShadowLand`           | 228  | 45      | EOS 46, 60       |
| `EOEStarfieldLand`        | 229  | 45      | EOS 1, 15        |
| `TMTSewerShowcase`        | 244  | 30      | TMT 228, 232     |
| `TLAElementalShowcase`    | 238  | 14      | TLA 340, 341     |

Les règles viennent de `frame.db` : `AssetLayers` dit quels calques un style dessine,
`FrameLayouts.AssetVariant` ce qu'il ignore (couronne, texture, couleur…). Un
cadre à encadré de texte déplacé (`TEXT_POSITION`) est refusé ; aucun tirage retenu
n'est concerné aujourd'hui.

Vues dans l'app le 28 décembre, une carte par cadre (TMT 228, TLA 305 et 341, ECL 341,
TLE 22, EOS 15 et 46) : le masque se charge et s'applique. Les masques étaient servis
depuis un dossier temporaire, pas par une vraie Sync.

## Adresses

Racine : `http://mtgo.patch.daybreakgames.com/patch/mtg/live/`

| Quoi                          | Adresse                                                         |
| ----------------------------- | --------------------------------------------------------------- |
| Version en cours              | `client/MTGO.application`, qui mène à `MTGO.exe.manifest`       |
| Places et masques disponibles | `client/<version>/frame.db`                                     |
| Fiches de cartes              | `client/<version>/CardDataSource/client_<SET>.xml` (311, 97 Mo) |
| Masque d'illustration         | `Graphics/Card_Art_WUP/<illustration>_m15_standard.jpg`         |
| Masques du cadre              | `Graphics/Frame_Textures_WUP/<style>/…`                         |
| Forme de la carte             | `Graphics/Frame_Textures/<style>/Border_Mask/…`                 |

Lien avec nos cartes : le numéro `mtgo_id` de Scryfall, relevé pendant
l'amorçage dans `data/mtg/sources/scryfall-foils.json`.

## Ce que la Sync écrit

- `data/mtg/foil/textures/underprint/<set>/<numéro>.webp` ;
- `data/mtg/sources/mtgo-underprints.json` : pour chaque carte, fichier, adresse
  du masque d'illustration, date et empreintes ; plus la version du client ;
- `data/mtg/sources/mtgo-cards.json` : fiches de cartes, relues seulement quand
  l'empreinte d'une extension change.

Une relance ne télécharge que le nouveau ou le modifié (vérifié : 0 écrit, 10 déjà
là). Le registre est écrit toutes les 100 cartes et à l'arrêt.

Les images viennent du client de l'éditeur, sans licence de réemploi : usage privé,
dans `data/` seulement, jamais dans le dépôt.

## Comptes attendus

Mesurés le 2026-12-27 sur le fichier `default_cards` de Scryfall et le client
3.4.161.4724, avec le code de la Sync.

| Tirages papier foil                | Nombre |
| ---------------------------------- | ------ |
| Tous                               | 65 271 |
| **Masque officiel prévu**          | 3 984  |
| **Surge, toute la carte**          | 2 906  |
| Foil traditionnel présent sur MTGO | 41 195 |

À télécharger la première fois : **environ 940 Mo**, soit autour de 50 minutes au
rythme de l'essai (dix cartes en dix secondes, deux téléchargements à la fois).

- 3 519 illustrations, environ 820 Mo (207 Ko en moyenne, 510 Ko pour les vitrines,
  sur 221 fichiers) ;
- 232 calques de cadre, 23 Mo (tous mesurés) ;
- 97 Mo de fiches de cartes, déjà lues pendant l'essai.

Sur disque : environ 325 Mo (82 Ko par masque sur les dix). La première Sync relit
aussi le gros fichier Scryfall (environ 400 Mo compressés), car le relevé des foils
n'existe pas encore.

Masques par extension (83) :

DFT 355, FDN 343, ECL 321, TLA 289, DSK 283, BLB 281, EOE 271, TDM 267, INR 252, TMT 246, TLE 182, EOS 90, SPG 77, SOI 50, EMN 42, CMM 40, VOW 39, MID 38, UMA 28, 2X2 24, 2XM 23, BLC 22, M21 22, DMU 21, A25 20, CMR 20, M20 18, EMA 17, MM3 17, M19 16, DOM 15, DMR 13, IMA 13, DSC 10, DTK 10, TDC 10, TMC 10, ELD 9, MH3 9, BRO 8, KTK 8, RIX 8, THB 8, FRF 7, GRN 7, IKO 7, AKH 6, BFZ 6, MH1 6, MM2 6, RVR 6, STX 6, KLD 5, M15 5, ORI 5, XLN 5, ZNR 5, DRC 4, NEO 4, SNC 4, WOE 4, ECC 3, KHM 3, LCI 3, MH2 3, OTJ 3, RNA 3, WAR 3, AER 2, EOC 2, HOU 2, MOM 2, ONE 2, BBD 1, C17 1, C21 1, CLB 1, MAT 1, MKM 1, OGW 1, TSR 1, V14 1, V16 1.

MTGO ne publie le WUP complet que depuis Bloomburrow (été 2024). Avant, seules
quelques illustrations rééditées en ont un.

## Ce qui reste à plat, et pourquoi

Illustration avec masque publié, mais carte refusée :

| Famille                                               | Tirages | Raison                                     |
| ----------------------------------------------------- | ------- | ------------------------------------------ |
| Autres cadres                                         | 1 216   | cadre sans masque, ou autre mise en page   |
| dont Univers infinis (style 85)                       | 271     | aucun masque de cadre dans `frame.db`      |
| dont art étendu (styles 66 et 143)                    | 414     | le masque ne couvre pas les côtés imprimés |
| dont anciens cadres 1997 et 2003                      | 347     | aucun masque de cadre                      |
| Effet premium spécial (vitrines japonaises et autres) | 36      | ce n'est pas du foil traditionnel          |
| Sans bordure, ciel étoilé ou miracle                  | 23      | calque absent de `frame.db`                |
| Sans bordure (style 212)                              | 14      | masque publié pour un autre format         |

- **Art étendu** : vérifié, impossible avec cette source. MTGO montre ces cartes dans
  le cadre ordinaire, illustration recadrée à 629 px de large ; l'imprimé va d'un
  bord à l'autre. 35 tirages ont en plus un fichier `_m15_extended_art.jpg` (729 ×
  597), mais `frame.db` ne dit ni sa place ni son cadre.
- **Univers infinis** : l'illustration a son masque, le cadre non. Un masque réduit à
  l'illustration dirait que le cadre est mat, ce que rien n'atteste.
- **Etched** : 16 tirages ont un WUP, tous dans un cadre non pris en charge.
- **Textured, galaxy, neon, serialized…** : aucune source ne dit la zone, rien n'est
  posé.
- **Surge** : « toute la carte » vient de deux sources de la communauté,
  [MTG Wiki](https://mtg.wiki/page/Foil) et
  [Draftsim](https://draftsim.com/?p=160235). Aucun article officiel trouvé.

## Limites connues

- Le reflet est le look maison `flare`, commun aux autres jeux ; ce n'est pas le
  dessin arc-en-ciel de MTGO.
- Le filigrane de guilde ou de faction a son propre masque chez MTGO : non repris.
- Tampon holographique : le client n'a pas de calque pour lui sur les cadres sans
  bordure ni sur la plupart des ciels étoilés. On fait comme lui, rien n'est ajouté.

## Suite possible

1. Mises en page à part, quelques dizaines de tirages : planeswalkers, sagas,
   recto verso, terrains de base d'EOE (code 231).
2. Donner ces couples illustration / masque à l'entraînement du modèle :
   `Card_Art/` contient l'illustration seule, au même nom que `Card_Art_WUP/`.
