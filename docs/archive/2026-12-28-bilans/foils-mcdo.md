# Bilan — foils McDonald's, kits, liens et decks Pokémon (28 décembre 2026)

Session des foils McDonald's Pokémon, lancée par « Backlog reprise ». Aucun message tapé
directement par le propriétaire, sauf « continue » le 28 décembre.

## 1. Demandé

1. 26 déc. : étendre aux promos McDonald's 2011 à 2024 le procédé de 2026 (image nette de TCG Live,
   masque calculé, foil `SquareConfetti`), rejoué par la Sync. Inventaire des autres familles.
2. 26 déc. : kits du dresseur et Battle Academy avec leur vrai motif ; une carte refaite puis
   refusée ne montre plus son ancienne image.
3. 26 déc. : liens entre cartes Pokémon, puis decks (83 fichiers officiels, Limitless).
4. 28 déc., « continue » : finir ce qui restait, dont les Pokémon visibles sans être nommés.
5. 28 déc. : scans plus nets de 2018 n° 9, 2021 (7 cartes), 2011 (9 cartes) ; confirmer Rugit-Lune.

## 2. Fait et vérifié

### McDonald's, année par année

Motif : `SquareConfetti` partout. « Attesté » : article
[Bleeding Cool](https://bleedingcool.com/games/a-holographic-history-of-the-pokemon-tcg-mcdonalds-sparkles)
de 2011 à 2024 (sauf 2013), scan PokéCardex pour 2013, fiche TCGplayer pour 2026. Chiffres lus dans
`data/pokemon/sources/reprint-foils.json` le 28 décembre. « Officiel » : masque dessiné par l'éditeur.

| Série           | Brillantes | Foil posé    | Officiel        | Mesuré sur scan            | Langues | Scan à remplacer                                    |
| --------------- | ---------- | ------------ | --------------- | -------------------------- | ------- | --------------------------------------------------- |
| 2011 `2011bw`   | 12         | 3 (2, 5, 12) | 0               | 3                          | fr, en  | 1, 3, 4, 6 à 11 : il manque une image **sans** foil |
| 2012 `2012bw`   | 12         | 12           | 0               | 12                         | fr, en  | aucun                                               |
| 2013 `2013bw`   | 12         | 12           | 0               | 12                         | fr      | quelques numéros un peu rugueux                     |
| 2014 `2014xy`   | 12         | 12           | 3 (2, 3, 4)     | 9                          | fr, en  | idem                                                |
| 2015 `2015xy`   | 12         | 12           | 3 (1, 3, 5)     | 9                          | fr, en  | idem                                                |
| 2016 `2016xy`   | 12         | 12           | 1 (2)           | 11                         | fr, en  | aucun                                               |
| 2017 `2017sm`   | 12         | 12           | 3 (1, 3, 4)     | 9                          | fr, en  | aucun                                               |
| 2018 `2018sm`   | 12         | 11           | 1 (11)          | 10                         | en      | 9 : trouvé, dans le patch                           |
| 2019 `2019sm`   | 12         | 12           | 2 (2, 6)        | 10                         | en      | aucun                                               |
| 2021 `2021swsh` | 25         | 18           | 17              | 0, et n° 18 repris de 2016 | fr, en  | 1, 2, 4, 10, 12, 20, 25 : foil jamais visible       |
| 2022 `2022swsh` | 6          | 6            | 1 (5)           | 5                          | fr, en  | aucun                                               |
| 2023 `2023sv`   | 6          | 6            | 4 (1, 2, 3, 11) | 2                          | fr, en  | aucun                                               |
| 2024 `2024sv`   | 7          | 7            | 7               | 0                          | fr, en  | aucun ; Rugit-Lune confirmé                         |
| 2026 `m26`      | 7          | 7            | 4               | 3                          | fr, en  | aucun                                               |

- `2018sm-fr` et `2019sm-fr` sont mates : ne pas les déclarer.
- **Rugit-Lune 2024 n° 11, confirmé** : la [photo TCGplayer](https://product-images.tcgplayer.com/fit-in/1000x1000/614380.jpg)
  montre les carrés dans la fenêtre, sur le bord et dans le décor du bas, comme le masque officiel.
- Contrôle : toutes les cartes posées vues sur planche et à l'écran le 26 décembre. Mesure sur scan
  comparée aux masques officiels : 90 % de la fenêtre bien classée (39 cartes).

### Le reste

- **Kits et Battle Academy** : 465 finitions vendues lues ; retrait de l'ancienne image d'une carte
  refusée (couvert par les tests). 0 foil ajouté par cette session.
- **Liens Pokémon** : 34 665 tirages, 24 991 cartes, 9 819 évolutions, 1 417 « Montre aussi »
  (liste Elite Fourum : 854 cartes reliées sur 866, 478 Pokémon).
- **Decks** : 676 dans l'index du 28 décembre (188 officiels, le reste de Limitless).

**Commité** avant aujourd'hui : foils McDo, kits, liens et decks (`595a9772`, `c6eb86ba` et voisins).

**Non commité** (dans le dépôt, posé le 28 vers 10 h 35) :

- `src/providers/pokemon/README.md`
- `src/providers/pokemon/tcgdex/cardRelations.ts` et `cardRelations.test.ts`
- `src/providers/pokemon/tcgdex/catalog.ts` et `catalog.refreshLogs.test.ts`
- `src/providers/pokemon/tcgdex/relations/buildRelations.ts`
- `src/providers/pokemon/tcgdex/relationSources.test.ts`
- `src/providers/pokemon/tcgdex/scrape/elitefourum/cameos.ts` (nouveau, `git add -N` fait)
- `docs/backlog.md`, `docs/backlog/2026-12-26-masques-foil-automatiques.md`,
  `docs/backlog/2026-12-26-sources-liens-cartes.md` : seulement mes passages, d'autres sessions y
  ont écrit aussi.

Vérifié : tests ciblés et ESLint verts, index écrit par le code de la Sync, liens de trois cartes
relus avec le code du core. **Pas fait** : `tsc`, suite complète, contrôle à l'écran de « Montre
aussi » (le port 3000 était arrêté).

## 3. Commencé, pas fini

- **Minidraco 2018 n° 9** : patch `pose-2026-12-28/app-pokemon-minidraco.patch` (8 fichiers, avec
  tests ; `git apply --check` passe, aucun fichier commun avec les autres patchs au moment du dépôt).
  Il prend le [scan Pokéllector](https://den-cards.pokellector.com/265/Dratini.MCD8.9.24574.png).
  Essai réussi sur une copie des données. Défaut vu : une tache du corail blanc reste mate.
  Prochain geste : poser le patch, puis Sync Pokémon.
- **Étape Elite Fourum** : branchée dans la Sync, jamais passée dans une Sync complète.

## 4. Pas commencé ou signalé en route

### Sources déjà essayées sans résultat : ne pas les refaire

| Cartes                   | Source                                  | Constat                                                         |
| ------------------------ | --------------------------------------- | --------------------------------------------------------------- |
| 2021, les 7              | pokemontcg.io (déjà chez nous)          | image sans foil visible                                         |
| 2021 n° 1                | Scrydex                                 | même image que pokemontcg.io (même taille, à l'octet)           |
| 2021, les 7              | TCGplayer, une image par produit        | version mate                                                    |
| 2021, les 7              | Pokéllector                             | version mate                                                    |
| 2021 n° 2, 4, 10, 20, 25 | Face to Face Games, étiquette « Holo »  | version mate ; 200 px sauf n° 2 et 20                           |
| 2021 n° 1, 12            | Face to Face Games                      | seule l'image « Non-Holo » trouvée                              |
| 2021                     | PokéCardex FR (déjà chez nous)          | foil invisible                                                  |
| 2011, les 9              | TCGplayer                               | même scan que le nôtre (corrélation 0,981 à 0,995)              |
| 2011 n° 1                | Scrydex, Face to Face Games, Card Codex | même scan, à l'œil ; Scrydex à l'octet                          |
| 2011, les 9              | Pokéllector                             | autre exemplaire (0,52 à 0,78), foil visible, logo en bas       |
| 2011, les 9              | TCG Live                                | dessin absent                                                   |
| 2018 n° 9                | TCGplayer ; Scrydex (321 × 448)         | foil trop peu visible pour la mesure (8,35 et 8,60, seuil 8,95) |
| toutes                   | CardTrader 403, Bulbapedia refus connu  | non lus, pas de contournement                                   |
| 2021 et 2024             | eBay                                    | annonces vues dans la recherche, non ouvertes, non reprises     |

- **Piste 2011 non essayée** : croiser notre scan, celui de PokéCardex et celui de Pokéllector ; les
  carrés n'y sont pas au même endroit.
- **Piège** : `showsFoil` (`scrape/reprints/foilWindow.ts`) accepte quatre images mates de 2021 :
  Bulbizarre et Ouisticram (Pokéllector), Germignon (Pokéllector et TCGplayer). Dernière mesure
  coupée avant Tiplouf (Pokéllector, Face to Face Games) et Pikachu. Ne pas étendre `foilScan` à
  2021 sans regarder l'image.
- **Kits** : 13 holos sans motif attesté : `tk.dp.l-3`, `tk.bw.e/z-30`, huit `tk.xy.*-30`,
  `tk.sm.l/r-30`. Les 7 autres (EX, `tk.dp.m-4`, HGSS) ont reçu `Cosmos` d'une autre session.
- **SM127 et SM128** (Battle Academy) : motif connu, masque absent de TCG Live.
- **Liens** : cartes japonaises reliées seulement par le Pokémon ; 75 exemplaires de cartes non
  résolus dans les decks officiels (énergies notées `swsh1-0`, et 3 en `ecard2`) ; apparitions
  après janvier 2023 absentes (tableur RotomAmiti non lu) ; 12 lignes de la liste sans tirage.
- Le copyright des cartes refaites garde l'année d'origine ; le ® du M doré n'est pas repris.
- McDonald's au Japon : nombre de brillantes inconnu, aucune source de finitions.

## 5. Décisions du propriétaire

1. As-tu une carte brillante McDonald's 2021 parmi les n° 1, 2, 4, 10, 12, 20, 25 à scanner ?
   Recommandation : oui, un seul scan par carte suffit et la Sync refait le reste.
2. As-tu une holo de kit NB, XY ou SL à photographier inclinée ? Recommandation : oui, une par
   série suffit à nommer le motif.
3. Tente-t-on de croiser trois exemplaires pour les 9 cartes de 2011 ? Recommandation : plus tard ;
   le scan actuel est net et montre déjà le vrai foil.

## 6. Données officielles

- **Masques officiels TCG Live** : 46 cartes McDonald's (42 de 2011 à 2024, 4 de 2026), par la Sync.
- **Faces nettes** : TCG Live, français et anglais. Sans TCG Live : 9 cartes de 2011.
- **Finitions** : TCGplayer (tcgcsv.com), par série ; 2013 par les scans PokéCardex.
- **Liens** : fiches TCGdex (fr, en, ja), decks `pokemon-tcg-data` (API arrêtée le 1er mars 2027, copie
  dans `data/pokemon/sources/`), Limitless, liste Elite Fourum (fan, anglais). Tout est dans la Sync.
- **Reste à récolter** : 1 scan (2018 n° 9, patch prêt), 7 scans brillants de 2021, 9 images de 2011.

## 7. À garder avant archivage

Dans ce dossier de notes :

- `mcdo-foils/` (11 Mo) : une planche par série, plus l'avant / après de 2026.
- `bilans/foils-mcdo-preuves/` (4,9 Mo) : `minidraco-pokellector-24574.png`,
  `rugit-lune-tcgplayer-614380.jpg`, planches 2011, 2018 et 2021, `dratini.jpg` (résultat de
  l'essai), `moon.jpg` (carte face au masque), liste Elite Fourum brute, `scripts/`.
- `pose-2026-12-28/app-pokemon-minidraco.patch`.

Dossier temporaire `/private/tmp/claude-1750933457/s/877458129944/scratchpad` (2,1 Go) : copies de
`src/` et de données d'essai, planches et scripts du 26 décembre. Rien d'indispensable, mais un
redémarrage du Mac peut l'effacer. Je n'ai rien supprimé.

## 8. Archivable ?

**Oui, une fois** le patch Minidraco posé et les fichiers du point 2 commités. Aucune commande de
cette session ne tourne encore. Après la Sync Pokémon, vérifier que Minidraco 2018 a son foil et que
la fiche de `base1-78` affiche « Montre aussi : Aspicot ».
