# Bilan : motifs des foils Pokémon d'avant 2011 (28 décembre 2026)

Session de recherche seule : aucun code écrit. Tous les constats, carte par carte et avec
liens, sont dans `docs/backlog/2026-12-26-motifs-foil-pokemon.md` (« le document » ci-dessous).
« Posé » = présent dans `data/pokemon/sources/*-foils.json`, lu le 28/12 à 10 h 46 ; je n'ai
pas regardé le rendu dans l'app.

## 1. Demandé

- 26/12, tâche transmise par « Backlog reprise » : nommer, preuve par l'image à l'appui, le motif
  et la zone brillante des familles sans preuve, dans cet ordre :
  1. holos ordinaires de Diamant & Perle, Platine, HGSS et Appel des Légendes ; LV.X, Prime et
     LÉGENDE à part ;
  2. Espèces Delta (`ex11`, `ex13`, `ex14`, `ex15`) ;
  3. Pokémon Star, Shining, Pokémon-ex d'`ex15` ;
  4. énergies brillantes EX, POP 1 à 9, promos Nintendo, Unown `exu`, holos des kits ;
  5. reverses, série par série.
- Avec : exceptions carte par carte, lien profond daté, deux sources si possible, rapprochement
  avec les motifs de TCG Live, « inconnu » quand rien ne prouve.
- Limites : un seul fichier livré, ni commit ni push, aucun contournement de refus d'accès, zéro
  requête vers picclick.it, aucun compte, aucun téléchargement de logiciel ou de modèle.
- « continue » dans la conversation : seconde recherche sur les inconnus.
- 28/12, « Backlog reprise » : ce bilan, puis arrêt.

## 2. Fait et vérifié

- **Document livré**, une ligne par famille. Première version commitée par une autre session dans
  `595a9772` (27/12).
- **Ajout non commité**, seul fichier modifié par cette session :
  `docs/backlog/2026-12-26-motifs-foil-pokemon.md` (42 lignes ajoutées, 39 retirées, surtout du
  réalignement de tableaux). Contenu : reverses `hgss2-4`, `hgss2-33`, `hgss3-18`, `pl3-69` ;
  holo de `pop1-2` ; bord jaune mat sur ces quatre reverses ; trois avis « non holo » sur les
  Star de POP 5.
- Vérifié : images regardées une à une ; les 68 liens de la première version et les 3 de
  l'ajout répondaient 200. Aucun test lancé, le livrable étant un document.

## 3. Commencé, pas fini

### 3a. Déjà posé par la session pilote : rien à refaire

Contrairement à ce que laissait penser la demande de bilan :

- **Reverses `hgss2`, `hgss3`, `pl3`** : posées, avec toutes celles de `dp1` à `pl4` et de `hgss1`
  à `col1` (foil `Rainbow`, tout sauf l'illustration et le bord). Mes photos confirment ce choix,
  bord mat compris.
- **Holos `hgss2`, `hgss4` et kits HGSS** : posées en `Cosmos`. La session pilote s'appuie sur le
  guide Collexy et dit avoir regardé des scans de Shaymin, Ursaring, Mamochon et Celebi. Je n'ai
  pas vérifié cette source.
- **Aussi posés** : LÉGENDE, Prime, Brillants `col1`, presque toutes les Espèces Delta, ex
  d'`ex15`, Shining, énergies, `pop1-16`, `pop2-17`, `pop3-17`, `pop4-6`, les 4 holos des kits EX,
  `tk-dp-m-4`, reverses `lc`, `ecard1` et `ex1` à `ex10`.

### 3b. Prouvé, mais pas posé

38 cartes holo :

| Cartes                                                                                          | Nombre | Pourquoi                                                       |
| ----------------------------------------------------------------------------------------------- | ------ | -------------------------------------------------------------- |
| `pop1-2` Metagross (`Cosmos`, fond)                                                             | 1      | Preuve trouvée après le travail de la session pilote           |
| `pop4-11` Mudkip                                                                                | 1      | Détourage faux, l'eau prise pour le Pokémon (`refused`)        |
| `dp2-6`, `dp3-20`, `dp5-5`, `dp5-10`, `dp6-4`, `dp6-5`, `pl1-10`, `pl3-2`, `pl3-11`, `hgss1-12` | 10     | Détourage incomplet (`refused`)                                |
| LV.X `dp3-131`, `dp4-104`, `dp6-143`, `dp6-146`, `dp7-97`, `pl1-124`, `pl4-96`                  | 7      | Détourage incomplet (`refused`)                                |
| `ex11-1`, `ex11-14` (Delta)                                                                     | 2      | Détourage faux (`refused`)                                     |
| `dp4-7`, `dp7-3`, `pl2-111`, `pl4-97`, `np-39`                                                  | 5      | Absentes de l'index, hors liste `refused` ; cause non cherchée |
| Unown C, D, I, M, O, P, S, U, V, `!`, `?`                                                       | 11     | Idem ; les 17 autres sont posés                                |
| Promo HGSS20 Entei (`Cosmos`, fond et bord argenté)                                             | 1      | Série `hgssp` absente de l'index des holos                     |

Reverses et zones :

- **Reverses `ex11` à `ex16`** : motif et zone prouvés en photo, rien de posé, car TCGdex ne
  déclare aucune reverse pour ces séries.
- **Reverses `ex5` à `ex10`** : posées, sauf 73 cartes sans masque (compte de la session pilote).
  Ni le logo de série ni le symbole foil dans le texte des rares ne sont rendus.
- **Star** : le pourtour de la boîte de texte brille aussi ; le masque ne couvre que
  l'illustration.

Prochain geste : ajouter `pop1-2` à la série `pop1` déjà déclarée, puis reprendre les détourages.
Aucun patch n'existe.

### 3c. Inconnu, faute de preuve par l'image

- Cartes sans point visible, laissées sans foil : `dp1-14`, `pl1-17` ; `pl4-5` et `pl4-8` (points
  trop ténus).
- POP : tout sauf `pop1-2`, `pop1-16`, `pop2-17`, `pop3-17`, `pop4-6`, `pop4-11`. `pop6-14` semble
  `CrackedIce`, sans preuve. `pop8-6`, `7`, `8`, `13` le sont d'après un texte ; `8` et `13` sont
  posées d'après TCGdex.
- Star de POP 5 : `pop5-16`, `pop5-17`, dites non holo par trois collectionneurs, alors que TCGdex
  déclare une holo d'Umbreon.
- Promos Nintendo 1, 2, 3, 8, 10, 16 à 19, 22.
- Kit DP, Lucario `tk-dp-l-3` : points faibles, à confirmer.
- Reverses d'Aquapolis et Skyridge.
- Reverses `hgss1`, `hgss4`, `pl1`, `pl2`, `pl4` : texte seul ; posées quand même.
- Holos `hgss2`, `hgss4` et kit HGSS : je n'ai trouvé aucune photo (voir 3a pour la source pilote).

## 4. Pas commencé ou signalé en route

- Le document dit encore « inconnu » pour les holos `hgss2`, `hgss4` et le kit HGSS, alors que
  l'app les pose d'après Collexy : à accorder.
- `Refractor` est décrit dans le README Pokémon comme un miroir « sans motif ni couleur ». Mes
  images montrent un arc-en-ciel uni sur les Delta et les ex d'`ex15` : rendu à comparer aux photos.
- TCGdex range `dp7-SH1` à `SH3` avec les LV.X, à tort ; déjà traité par la session pilote.
- `pop4-17`, `pop5-14`, `pop5-15` en `Refractor` d'après Collexy : à prouver (liste de la session
  pilote).

## 5. Décisions du propriétaire

1. Garde-t-on `Cosmos` sur `hgss2`, `hgss4` et le kit HGSS, d'après un guide et non d'après mes
   photos ? Recommandation : oui, en écrivant cette source dans le document.
2. Peux-tu photographier sous une lampe, si tu les as, une holo de `hgss2`, une de `hgss4` et une
   reverse d'Aquapolis ou de Skyridge ? Recommandation : oui, c'est le plus court pour trancher.

## 6. Données officielles

Cette session n'a rien récolté d'officiel ni rien branché dans la Sync : ses preuves sont des scans
TCGdex, pokemontcg.io et TCGplayer, des photos Elite Fourum et des articles.

État des index écrits par la Sync, fait par la session pilote :

| Index                          | Cartes | Détail                                                                                                        |
| ------------------------------ | ------ | ------------------------------------------------------------------------------------------------------------- |
| `community-foils.json` (holos) | 1 111  | masque pour 1 111 faces EN et 912 FR ; `Cosmos` 954, `Refractor` 77, `Galaxy` 66, `Shining` 8, `CrackedIce` 6 |
| `reverse-foils.json`           | 2 870  | 2 797 avec leur foil, dont 2 725 en FR (compte de la session pilote)                                          |

Reste à récolter, dans le périmètre de cette session : les 38 holos du 3b et les reverses
`ex11` à `ex16`, dont je n'ai pas compté les cartes. Les masques d'avant 2011 ne sont pas
officiels : TCG Live n'en livre pas.

## 7. À garder avant archivage

- L'ajout non commité du document (partie 2). C'est la seule chose à ne pas perdre.
- Dossier temporaire `/private/tmp/claude-1750933457/s/653625646033/scratchpad/w`, 134 Mo :
  `sheets/` 64 Mo (planches), `ph/` 44 Mo (photos et messages Elite Fourum), `tcg/` 21 Mo (images
  et listes TCGplayer), et six petits scripts (`sheet.sh`, `frsheet.sh`, `tcgsheet.sh`, `srch.py`,
  `post.py`, `phget.py`). Un redémarrage peut l'effacer. Il se refait depuis les liens du
  document : pas nécessaire de le garder. Rien n'a été effacé.

## 8. Archivable ?

**Oui, dès que l'ajout de `docs/backlog/2026-12-26-motifs-foil-pokemon.md` est commité.** Tout le
reste est dans ce bilan ou dans le document.
