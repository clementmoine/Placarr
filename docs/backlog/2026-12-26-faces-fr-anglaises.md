# Faces anglaises rangées en français, Pokémon papier (2026-12-26)

Codé, et appliqué par la Sync Pokémon du 27 décembre : `ex7`, `ecard3` et `base4`
n'ont plus de face française dans l'index. Complément du 28 décembre en bas de
page, à appliquer par la Sync suivante.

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

## Complément du 28 décembre

- **Un faux positif corrigé.** La Sync a écarté 445 faces, une de trop : `dpp`
  DP55 de PokéCardex, bien française. Sa référence anglaise, venue depuis de
  pokemontcg.io, est elle-même française, comme celle de TCGdex. DP54 et DP55 de
  pokemontcg.io sont ajoutées au relevé.
- **Le relevé fait à l'œil est suivi.** Une série était relue seulement si un
  fichier changeait : corriger `foreign-scans.json` n'avait donc aucun effet.
  Chaque série garde maintenant l'empreinte de ses lignes.
- **`2013bw`, `2018sm-fr`, `2019sm-fr`** n'existent qu'en français. La zone
  « US » de PokéCardex y répète les scans français (80 fichiers sur 92 identiques
  à l'octet près) : leurs 92 faces sont écartées de l'anglais.
- **Japonais contrôlé, rien à écarter.** 3 780 comparaisons avec l'anglais et le
  français du même numéro : aucun texte commun. Pour les séries propres au Japon
  (16 791 faces), une carte par série et par source, soit 176, vue à l'œil :
  toutes japonaises. C'est un échantillon, pas un contrôle carte par carte.
- **Rejoué sur les vraies images**, relevé écrit hors de `data/` : 444 faces
  écartées du français, 96 de l'anglais, DP55 rendue au français.

La Sync suivante doit donc annoncer 444 anglaises, et ne relire que `dpp`,
`smp`, `pop4`, `pop9`, les trois séries McDonald's et les séries modifiées.

## Tri à l'œil des 444 (28 décembre)

Les 444 faces écartées ont été regardées une par une (titre et texte) :
**444 anglaises, 0 douteuse, 0 faux positif**. Le seul faux positif de la Sync du
27 décembre est DP55, déjà corrigé ci-dessus.

- Elles touchent 414 cartes. **17 ont une vraie face française** d'une autre
  source : `pop1` 1, `pop2` 4, `pop3` 6, `pop4` 5, `pop9` 1. Il en manque une à
  397 cartes.
- **Une anglaise a échappé au tri** : `xyp` XY178 de PokéCardex, vue en
  contrôlant ces remplaçantes. À ajouter au relevé. Les autres faces gardées
  n'ont pas été toutes regardées : d'autres oublis sont possibles.
- **Garde à prévoir** : une « référence anglaise » elle-même française condamne
  la bonne face française du même numéro. Quand une source n'a qu'une face
  isolée au même texte dans une série, la noter à relire plutôt que l'écarter.
