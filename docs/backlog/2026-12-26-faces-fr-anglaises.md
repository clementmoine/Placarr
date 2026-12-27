# Faces anglaises rangées en français, Pokémon papier (2026-12-26)

Codé, non commité. Aucun fichier de `data/` n'a été modifié : la prochaine Sync
Pokémon applique la correction.

## Cause

**La source sert l'anglais sous une adresse française, et notre code l'a cru.**

- Les faces de `fr/ex7` sont toutes des `art.tcgdex.webp` du 23 novembre. Le
  26 décembre, `https://assets.tcgdex.net/fr/ex/ex7/1/high.png` (et 4, 14) répond
  200 avec la carte **anglaise**, dans un autre scan que `/en/`. Le fichier du
  disque est bien ce que TCGdex sert encore.
- TCGdex ne publie pourtant pas ces séries en français :
  `api.tcgdex.net/v2/fr/sets/ex7`, `ecard3` et `base4` répondent 404.
- Avant `a1fa22a0` (29 novembre), le miroir demandait chaque langue pour chaque
  carte et gardait toute réponse 200. Depuis, il ne demande plus que les langues
  publiées, mais il saute les fichiers déjà présents : les anciens sont restés.
- Pour les séries publiées en français (`mep`, `pop*`), ce correctif ne suffit
  pas : TCGdex y sert aussi des scans anglais. PokéCardex (`/FR/`) et pkmcards
  ont le même défaut sur quelques promos.

## Ampleur

La passe a tourné en lecture seule sur les 203 séries (40 080 faces
françaises). Les cas ont été recoupés par OCR ; des planches d'images ont
servi de contrôle, y compris sur des faces françaises gardées. Total : **444 faces anglaises en français**.

| Série                        |  TCGdex | PokéCardex | pkmcards |   Total | Cartes sans autre face FR |
| ---------------------------- | ------: | ---------: | -------: | ------: | ------------------------: |
| `ecard3` Skyridge            |     148 |            |          |     148 |                       148 |
| `ex7` Team Rocket Returns    |     111 |            |          |     111 |                       111 |
| `mep` promos Méga-Évolution  |      40 |            |          |      40 |                        40 |
| `base4` Base Set 2           |      35 |            |          |      35 |                        35 |
| `pop7`                       |      15 |         15 |          |      30 |                        15 |
| `smp` promos Soleil et Lune  |         |         26 |          |      26 |                        26 |
| `pop2`                       |       5 |          9 |          |      14 |                         5 |
| `pop3`                       |       7 |          5 |          |      12 |                         3 |
| `pop9`                       |       6 |          5 |          |      11 |                         5 |
| `xya` promos alternatives XY |         |          6 |          |       6 |                         6 |
| `pop4`                       |       5 |            |          |       5 |                         0 |
| `pop1`                       |       2 |          1 |          |       3 |                         1 |
| `xyp` n° XY178, Absol        |       1 |            |          |       1 |                         1 |
| `ex4` (n° 18, Sharpedo)      |       1 |            |        1 |       2 |                         1 |
| **Total**                    | **376** |     **67** |    **1** | **444** |                   **397** |

Dans l'autre sens, deux faces du dossier anglais sont françaises :
`dpp` DP54 et DP55 (TCGdex).

## Correction

- `scrape/printedText.ts` compare le **texte imprimé** (titre et attaques), pas
  l'illustration : deux langues partagent toujours le dessin.
- `scrape/faceLanguage.ts` compare chaque face française à l'anglaise du même
  tirage. Si une source sert au moins 80 % d'anglais sur une série (10 faces
  nettes au minimum), ses faces indécises de cette série suivent. Une face dont
  le texte est vraiment autre reste française, sauf si la série n'a jamais été
  publiée en français. Exemple : `pop7` n° 3 et 4, seules vraies françaises,
  sont gardées.
- `curated/sources/foreign-scans.json` : 30 faces relues à l'œil que la
  comparaison ne tranche pas (26 `smp`, `pop4` n° 8, `pop9` n° 12, DP54, DP55).
- Le résultat va dans `data/pokemon/sources/foreign-faces.json`.
  `disk/faceChoice.ts` écarte ces faces partout : checklist, galerie, foils,
  recherche de trous. La checklist ne retombe pas non plus sur l'adresse `/fr/`
  de TCGdex.
- **Rien n'est effacé.** Une carte sans face française reste ajoutable, « sans
  image ». Si le fichier change de taille, l'ancien verdict ne vaut plus.
- Une série n'est relue que si un de ses fichiers a changé.

## Ce que la prochaine Sync doit montrer

1. Dans le journal, l'étape « Pokémon — faces françaises qui montrent
   l'anglais », puis « langue des faces : … 444 anglaises écartées du français ».
   Le nombre peut monter si une étape précédente rapporte de nouveaux scans.
2. Le fichier `data/pokemon/sources/foreign-faces.json`.
3. `ex7`, `ecard3` et `base4` sans face française ; `pop4` n° 1 avec le scan
   français de PokéCardex au lieu de l'anglais de TCGdex.
4. Un premier passage long : environ 40 000 faces, quinze minutes mesurées sur une
   machine chargée. Les suivants ne relisent que les séries modifiées.

## Limites

- Les énergies, LÉGENDE, TURBO et V-UNION ne sont pas comparées une à une.
  Les 325 faces d'énergies spéciales hors séries écartées ont été lues par OCR :
  une seule anglaise, `pop4` n° 8, ajoutée au relevé.
- Les faces françaises sans équivalent anglais ne peuvent pas être comparées. Les
  90 existantes ont été lues par OCR : cinq sont anglaises (pkmcards, dossiers
  `sm2/1a`, `sm3/5a`, `sm5/9a`, `sm9/2a`, `sm10/9a`). Aucun tirage du catalogue
  n'utilise ces dossiers : elles ne s'affichent pas.
- `en/2013bw`, `en/2018sm-fr` et `en/2019sm-fr` contiennent des cartes
  françaises : ces séries n'existent qu'en français. Non traité.
- Les autres langues que le français n'ont pas été contrôlées.
