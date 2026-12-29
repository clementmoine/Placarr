# Cartes sans image — 29 décembre 2026

Demande : traiter les cartes du catalogue sans image (Pokémon, Yu-Gi-Oh!, Naruto Carddass).
Compte lu dans l'administration (`/api/admin/catalogue-cards`, `missingArt=1`).

**Sync Pokémon faite le 29 décembre à 13 h 50** : 799 images écrites, aucun échec, 23 titres retirés. Lu dans
l'administration : FR 12, EN 0, JA 0, comme calculé.

**Complément de 15 h 53** : Coleka comble quatre des douze cartes françaises restantes. FR : **8**.

## Avant, après

| Jeu             | Langue | 29/12, avant | Code seul, avant la Sync | Après la Sync, sans aucun accord | Après la Sync du 29/12, accords donnés |
| --------------- | ------ | ------------ | ------------------------ | -------------------------------- | -------------------------------------- |
| Pokémon         | FR     | 810          | **802**                  | 782                              | **12**                                 |
| Pokémon         | EN     | 23           | 23                       | 20                               | **0**                                  |
| Pokémon         | JA     | 9            | 9                        | 9                                | **0**                                  |
| Yu-Gi-Oh!       | FR     | 51           | 51                       | 51                               | 51                                     |
| Yu-Gi-Oh!       | EN, JA | 1 et 1       | 1 et 1                   | 1 et 1                           | 1 et 1                                 |
| Naruto Carddass | JA     | 15           | 15                       | 15                               | 15                                     |
| Naruto Carddass | FR     | 2            | 2                        | 2                                | 2                                      |

« Sans aucun accord » est calculé sur une copie de l'index ; les autres colonnes Pokémon sont lues dans l'application.
Contrôle après la Sync : les 770 fichiers Poképédia sont lisibles, sans doublon, et 18 regardés sur planche (toutes les
séries) montrent la bonne carte en français.

## Pokémon, par cause

| Cartes                                                                         | Nombre | Cause                                                                                                                                                          | Traitement                                                           |
| ------------------------------------------------------------------------------ | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| FR `xya` (6), `xyp` XY94 et XY178                                              | 8      | Image officielle TCG Live **déjà sur disque**, numéro mal rapproché (`XY94` ≠ `94`, `24a` ≠ `89`)                                                              | Corrigé (`effects/pokemon/liveJoin.ts`)                              |
| FR `pop7` (15), `pop9` 1, 6, 8, 12, 14                                         | 20     | **Jamais traduites** : [catégorie Poképédia](https://www.pokepedia.fr/Catégorie:Pas_de_traduction_française)                                                   | Titre français retiré (`curated/unpublished-titles.json`)            |
| EN `dpp` DP54, DP55                                                            | 2      | **Jamais sorties en anglais** : [DP54](<https://www.pokepedia.fr/Porte_de_départ_(Promo_DP_54)>), [DP55](<https://www.pokepedia.fr/Zone_ultime_(Promo_DP_55)>) | Titre anglais retiré                                                 |
| EN `det1-25`                                                                   | 1      | Carte fantôme : TCGdex répond 404 et compte 18 cartes dans la série                                                                                            | Titre retiré                                                         |
| FR Pocket `a3b` 107, `a4a` 105, `b1` 331, `b2a` 131                            | 674    | Absentes chez TCGdex et Limitless (404 et 403 revérifiés)                                                                                                      | Poképédia, **fait**                                                  |
| FR `tk-hs-r` (30)                                                              | 30     | Kit sorti en France, jamais scanné ailleurs                                                                                                                    | Poképédia, fait                                                      |
| FR `tk-xy-b` (30), `tk-xy-w` (30), `hgssp` 06, 12, 13, 16, 17                  | 65     | Cartes françaises du seul JCC Online d'après Poképédia ; sortie papier française des deux kits non établie (sources contradictoires)                           | Poképédia, fait                                                      |
| FR `2019sm-fr` 33b                                                             | 1      | Dessin de Naoyo Kimura, à ne pas confondre avec le 33                                                                                                          | Poképédia, fait                                                      |
| EN `tk-sm-r` (11 énergies), `mfb` 33 et 34                                     | 13     | Scans anglais présents chez PokéCardex. La correspondance s'apprend sur les titres français, que ces cartes n'ont pas                                          | PokéCardex, fait                                                     |
| EN `tk-xy-n` 23, 29, `tk-xy-w` 11, 13, 15, 16, 28                              | 7      | Fichiers vides chez PokéCardex                                                                                                                                 | [PkmnCards](https://pkmncards.com/set/xy-trainer-kit-noivern/), fait |
| JA `bw8a` 052 à 058                                                            | 7      | Étape TCGplayer limitée à l'anglais                                                                                                                            | TCGplayer, fait                                                      |
| JA `neo2-057`, `neo4-229`                                                      | 2      | `229` est le numéro de Pokédex de わるいヘルガー, 24ᵉ carte de la série ; `057` est le second « Mur en ruines »                                                | PokéCardex, fait                                                     |
| FR `pop1` 4, `pop2` 1, 2, 4, 6, 17, `pop3` 4, 8, 9, `ex4-18`, `tk-xy-latia-14` | 11     | Seules images connues : **photos de vente** reprises par Poképédia                                                                                             | Rien d'enregistré, liens ci-dessous                                  |
| FR `2021swsh-12` Ouisticram                                                    | 1      | TCGdex la nomme à tort « Chimpenfeu » (Monferno) : « Ouisticram » est imprimé sur la carte                                                                     | Coleka, fait ; titre corrigé (`curated/title-corrections.json`)      |

La correction des numéros sert aussi au foil officiel : les 216 promos `xyp` et 96 promos `bwp` présentes des deux côtés ont
le même nom anglais dans TCG Live et chez TCGdex, sans exception.

**Photos de vente, à regarder seulement :**
[pop1-4](https://www.pokepedia.fr/images/e/e6/Carte_POP_S%C3%A9rie_1_4.png),
[pop2-1](https://www.pokepedia.fr/images/5/51/Carte_POP_S%C3%A9rie_2_1.png),
[pop2-2](https://www.pokepedia.fr/images/0/06/Carte_POP_S%C3%A9rie_2_2.png),
[pop2-4](https://www.pokepedia.fr/images/2/2b/Carte_POP_S%C3%A9rie_2_4.png),
[pop2-6](https://www.pokepedia.fr/images/7/79/Carte_POP_S%C3%A9rie_2_6.png),
[pop2-17](https://www.pokepedia.fr/images/a/a4/Carte_POP_S%C3%A9rie_2_17.png),
[pop3-4](https://www.pokepedia.fr/images/7/73/Carte_POP_S%C3%A9rie_3_4.png),
[pop3-8](https://www.pokepedia.fr/images/4/44/Carte_POP_S%C3%A9rie_3_8.png),
[pop3-9](https://www.pokepedia.fr/images/6/60/Carte_POP_S%C3%A9rie_3_9.png),
[ex4-18](https://www.pokepedia.fr/images/8/82/Carte_EX_Team_Magma_VS_Team_Aqua_18.png),
[tk-xy-latia-14](https://www.pokepedia.fr/images/f/fc/Carte_XY_Kit_du_Dresseur_Latias_14.png).

## Les douze dernières, cherchées ailleurs (29 décembre, après-midi)

| Carte                                             | Résultat                                                                                        |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `2021swsh-12` Ouisticram, `tk-xy-latia-14` Latias | Coleka, face française nette : **fait**                                                         |
| `pop1-4` Jungko, `pop2-2` Roucarnage              | Coleka, face française, mais petite (160×225) : **fait**, à remplacer si mieux                  |
| `ex4-18` Sharpedo de Team Aqua                    | Coleka n'a que la **reverse**, même numéro mais autre finition : non posée                      |
| `pop2` 1, 4, 6, 17, `pop3` 4, 8, 9                | Coleka montre l'**anglais**. Seules faces françaises connues : les photos de vente de Poképédia |

- **Accès à Coleka** : ses pages sont derrière un CAPTCHA, non franchi. Sa liste d'offres (`providers/shared/coleka/deals.ts`)
  est ouverte et rend l'adresse de l'image de chaque objet qui a une offre. Rubriques : POP 1 `207`, POP 2 `208`, POP 3 `209`,
  Team Magma VS Team Aqua `176`, kit Latias `226`, McDonald's 2021 `19130`.
- **Dexocard : à ne pas utiliser.** Ses faces françaises sont nettes et couvrent les dix cartes POP et `ex4`, mais elles sont
  **redessinées** : « Donphan LV.1 », « 8/777 », « Lumay un Pokémon ex », « Sharpedo de la Team Aqua ».
- **LorenZone, Blazing Tail** : mêmes photos que Poképédia, aux mêmes dimensions.
- **ZebraDex, JCC Pokémon.tf, Cards Hunter, Pokedexia, PokéValue, Manakodex** : faces anglaises, ou reprises de TCGdex.
- **PokéItem, Sparkl** : contrôle anti-robot, non franchi. PWA Grading : site en pause.

## Ce qui est branché

- `tcgdex/scrape/checkedScans.ts` + `curated/sources/checked-scans.json` : images relevées une à une, demandées en
  dernier, seulement pour un tirage sans aucune face dans sa langue, une image à la fois. Chaque entrée cite sa page.
- **Verrou d'accord** : une source dont `approved` vaut `null` n'est jamais demandée, car la boucle automatique du worker
  relance l'extraction Pokémon à chaque redémarrage. Les cinq sources sont datées du 29 décembre.
- `tcgdex/unpublishedTitles.ts` + `curated/unpublished-titles.json` : titres retirés d'une seule langue. La carte garde sa
  clé et reste ajoutable dans les autres.

| Source     | Images | Taille                                             | Conditions lues                                                                           |
| ---------- | ------ | -------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Poképédia  | 770    | ≈ 284 Mo (Pocket 218 Mo, relevé par l'API du site) | CC BY-NC-SA 3.0 ; pages de Pocket : fichiers du jeu ; `tk-hs-r` : aucune origine indiquée |
| PokéCardex | 15     | < 1 Mo                                             | Déjà lue par la Sync ; scans avec filigrane                                               |
| TCGplayer  | 7      | ≈ 1,1 Mo                                           | Déjà lue par la Sync pour les trous anglais                                               |
| Coleka     | 4      | 0,3 Mo                                             | Accord du site d'après le propriétaire ; images par la liste d'offres ouverte             |
| PkmnCards  | 7      | non relevée                                        | Images du JCC Online d'après sa page « About » ; `robots.txt` n'interdit que la recherche |

## Yu-Gi-Oh! : 51 FR, 1 EN, 1 JA — aucune source

- **48 cartes conseil** (`DB` 14, `DR1` 10, `DR2` 14, `DP11` 9, `DP10-FR04`) : textes de conseils, sans page chez Konami ni
  scan publié. Déjà essayés : ScanFlip, base Konami, Yugipedia, Finalyugi, Fullset, Le Repaire du Dragon, Parkage.
  Nouvelles recherches du 29/12 par titre français : rien.
- **`DR2-FR33` Gigantes** : vraie carte ; seule image connue, la face anglaise, déjà retirée.
- **`OP25-FR027`, `OP26-FR030`** (jetons) : l'existence est attestée, sans image française. La galerie de Yu-Gi-Oh! Fandom
  affiche un contrôle anti-robot : non franchi.
- **`SBC2-ENA10`** (EN et JA) : la fiche [TCGplayer 600125](https://www.tcgplayer.com/product/600125) existe, son image
  répond 404. À revérifier plus tard. La version « JA » est la même carte, vendue en anglais.

## Naruto Carddass : 15 JA, 2 FR

- **JA** : `maki2-ni0041`, `maki12` ta0252, ta0254, te0253, `maki14` ni0325, ni0326, ni0329, te0290, `maki15` cl0038, cl0039,
  ni0362, `maki16-cl0040`, `maki17` ta0326, ta0337, te0350. Toutes attestées par
  [noihjp](http://naruto.noihjp.com/Goods/Carddas/16.php) (titres sans image). GIF officiels de carddas.com jamais
  archivés ; recherches japonaises du 29/12 par numéro et par nom : listes sans image, ou photos de vente.
- **FR** : `s6-ni0309` n'a jamais été imprimée en français ; `s2-ta0090` n'existe que dans une liste HTML, jamais vue sur
  papier. Elles restent visibles par choix antérieur (`isNarutoFrUnpublishedHtmlNumber`).

## À décider par le propriétaire

Les huit cartes restantes : les laisser vides (choix actuel), ou accepter les photos de vente reprises par Poképédia.
Pour Sharpedo, la photo de la version reverse de Coleka est une autre possibilité.

## Vu en passant, non traité

- Pocket `b1a` (103) et `b2` (234) n'ont aucun titre français au catalogue, donc ne comptent pas comme manquants ; Poképédia
  a leurs images.
- Autres catalogues, même filtre : JCC Dragon Ball 269 EN, 55 FR, 20 JA ; Data Carddass Naruto 226 ; Naruto Shippuden 140 ;
  Ninja Ranks 1. Non étudiés.
