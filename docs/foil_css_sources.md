# Foil CSS — Pokémon : les feuilles de Simey, telles quelles

Contrat commun CSS + WebGL : [foil_effects.md](foil_effects.md). Décision :
ADR-055. Étude des sources (communauté, sites officiels) :
[backlog/2026-12-17-css-pokemon.md](backlog/2026-12-17-css-pokemon.md).

Sources : [pokemon-cards-css](https://github.com/simeydotme/pokemon-cards-css)
(`poke-holo`, avant Écarlate et Violet) et
[pokemon-cards-151](https://github.com/simeydotme/pokemon-cards-151)
(`poke-151`, depuis). Licence GPL-3.0, celle de Placarr.

## 1. Qui fournit quoi

| Élément                     | Source                                                           |
| --------------------------- | ---------------------------------------------------------------- |
| Style de chaque rareté      | Feuille de Simey, servie en CSS, jamais recopiée dans le code    |
| Image, masque et gravure    | TCG Live, dans la langue de la carte ; jamais les scans de Simey |
| Rareté et variante          | Index TCG Live (`live_cards.rarity_code`, `variant`)             |
| Correspondance des raretés  | `src/effects/pokemon/simeyStyle.ts` : la seule table écrite      |
| Lumière (pointeur, capteur) | `core/render/foil/pointerCss.ts`, avec les formules de Simey     |

## 2. Au Sync (étape `simey`)

`live/foil/simeyWeb.ts`, au commit amont figé :

1. lit `index.html` (ordre des feuilles) et `Card.svelte` (ordre des couches) ;
2. copie les feuilles dans `foil/simey/<arbre>/` et les images partagées dans
   `foil/textures/simey_*.webp` ;
3. assemble `foil/web/<arbre>.css` (`simeySheet.ts`) : chaque règle passe sous
   une classe, les images deviennent les nôtres, la mise en place de la carte
   (échelle, rotation, dos) est laissée ;
4. écrit `foil/simey.json` : adresse, couches, raretés, lecture des masques.

Une image citée sans copie est signalée dans le journal (`ATTENTION`).

```bash
NODE_OPTIONS="--conditions=react-server" pnpm exec tsx src/providers/pokemon/live/foil/syncSimeyCss.ts --force
```

## 3. Au rendu

Le catalogue joint à chaque finition un `FoilSheetStyle`
(`PrintCandidate.finishSheets`). `FoilSheetLayers` pose la structure que la
feuille attend et ses attributs ; le navigateur fait la cascade.

- **Reverse** (`ph`) : style reverse, quelle que soit la rareté imprimée. Poké
  Ball et Master Ball (variantes `sph` et `mph`, lues aussi dans le nom du
  masque) ont le leur. `Cosmos` est le seul effet rangé à part.
- **Époque** : `poke-151` pour les séries `sv*` et `me*`, sinon `poke-holo` ; à
  défaut, la feuille qui connaît la rareté.
- **Zone brillante** : le masque TCG Live de la carte, le même qu'en WebGL. Les
  fenêtres fixes de Simey (`clip-path: var(--clip…)`, l'illustration d'un Pokémon
  de base) sont remplacées au Sync par ce masque, ou par son contraire pour le
  halo d'un reverse. Sinon un cadre apparaît sur les énergies.
- **Gravure** : `poke-holo` attend des traits clairs sur noir, la gravure Live est
  donc projetée (`simeyPaintSpace.ts`) ; `poke-151` la prend telle quelle.
- **Sans masque**, la face reste nue. **Sans feuille** (Sync pas encore passé),
  le balayage de la maison (`flare`).

## 4. Couverture (2026-12-17, cartes brillantes en anglais)

17 369 cartes : 16 120 ont le style de leur rareté, 1 249 le plus proche
(`nearest`, déclaré comme tel), aucune n'est sans style. `rare rainbow alt` est
le seul style que rien n'appelle : Simey le réserve à une liste de cartes écrite
à la main.

## 4 bis. Images officielles ajoutées aux styles de Simey

`simeyStyle.ts` peut ajouter aux styles de Simey une couche faite des images
TCG Live de l'effet (`FoilSheetStyle.accent`) : son arc-en-ciel, en rayons pour
`SunBeam`, ou découpé par son motif là où Simey n'a qu'un dessin générique
(holo, reverse). Le motif remplace alors les barres de Simey.

**Rien n'y est réglé à l'œil.** `scripts/measureFoilAccent.ts` dessine la même
carte avec le shader du client et avec notre CSS, sous sept angles, pour chaque
couple effet | style d'au moins 30 cartes. Il garde les réglages du plus petit
écart de couleur (Lab), vérifie sur un tiers des cartes non vues, et ne retient
l'ajout que s'il réduit l'écart d'un quart. Résultats et réglages :
`src/effects/pokemon/accentFit.json`. Un couple absent garde Simey seul.

L'écart compare la répartition des couleurs, leur variation avec l'angle et le
long de la carte, pas les points un à un (les motifs n'ont pas la même phase). Il
peut préférer une absence d'effet quand le client est discret : les modes qui
recouvrent la carte (`normal`) ne sont essayés qu'avec un motif. Une vérification
à l'image a confirmé les couples retenus le 2026-12-18.

**Comparé à nos anciens styles** (recopiés à la main, supprimés le 2026-12-17),
sur les 29 couples les plus courants : l'ajout mesuré fait mieux presque
partout. Leur seul atout, les images officielles, est repris ici. Les 273
finitions de holofoil n'ont rien apporté qu'un effet presque invisible.

| Effet \| style | Cartes mesurées            | Simey seul | Avec l'ajout | Retenu |
| -------------- | -------------------------- | ---------- | ------------ | ------ |
| `SunBeam       | rare holo`                 | 9          | 121,49       | 36,12  | oui |
| `Rainbow       | rare ultra`                | 9          | 74,54        | 26     | oui |
| `ClassicFoil   | rare holo`                 | 12         | 60,04        | 17,04  | oui |
| `SvHolo        | rare holo`                 | 9          | 55,08        | 54,71  | non |
| `Rainbow       | rare secret`               | 9          | 54,19        | 14,71  | oui |
| `Rainbow       | masterball holo`           | 9          | 51,38        | 12,88  | oui |
| `SunBeam       | reverse holo`              | 9          | 49,62        | 16,23  | oui |
| `Rainbow       | rare shiny`                | 9          | 44,34        | 17,75  | oui |
| `AngledPillars | rare holo`                 | 9          | 43,53        | 26,45  | oui |
| `Rainbow       | rare holo`                 | 9          | 43,46        | 32,73  | non |
| `Rainbow       | pokeball holo`             | 9          | 41,79        | 15,53  | oui |
| `SunPillar     | rare shiny`                | 9          | 40,93        | 19,57  | oui |
| `SunPillar     | rare ultra`                | 9          | 40,15        | 17,96  | oui |
| `Galaxy        | rare holo`                 | 12         | 39,27        | 16     | oui |
| `Rainbow       | rare holo v`               | 9          | 39,2         | 15,74  | oui |
| `Thatch        | rare holo`                 | 8          | 37,95        | 38,28  | non |
| `Rainbow       | rare shiny v`              | 9          | 37,17        | 11,98  | oui |
| `Rainbow       | rare rainbow`              | 9          | 36,5         | 13,99  | oui |
| `Tinsel        | rare holo`                 | 12         | 35,37        | 16,1   | oui |
| `SunLava       | rare holo`                 | 9          | 35,08        | 16,31  | oui |
| `AceFoil       | ultra rare`                | 9          | 34,96        | 15,9   | oui |
| `SunPillar     | ultra rare`                | 9          | 32,12        | 20,17  | oui |
| `SunLava       | rare holo v`               | 9          | 32,12        | 12,1   | oui |
| `SunPillar     | rare holo vmax`            | 9          | 31,78        | 12,98  | oui |
| `SvUltra       | hyper rare`                | 9          | 31,76        | 31,38  | non |
| `Squares       | rare secret`               | 9          | 31,1         | 29,42  | non |
| `SunPillar     | double rare`               | 9          | 30,37        | 14,51  | oui |
| `SunPillar     | illustration rare`         | 9          | 30,31        | 19,79  | oui |
| `FlatSilver    | rare holo`                 | 9          | 29,95        | 30,39  | non |
| `Cosmos        | rare holo cosmos`          | 9          | 29,91        | 25,28  | non |
| `Rainbow       | reverse holo`              | 9          | 29,35        | 10,42  | oui |
| `CrackedIce    | rare holo`                 | 4          | 27,8         | 13,13  | oui |
| `SvUltra       | special illustration rare` | 9          | 26,71        | 26,89  | non |
| `SwHolo        | rare holo`                 | 9          | 24,94        | 26,1   | non |
| `SunPillar     | rare holo v`               | 9          | 24,42        | 10,47  | oui |
| `SwSecret      | rare secret`               | 9          | 22,71        | 14,03  | oui |
| `PikachuFoil   | rare holo`                 | 12         | 19,96        | 12,51  | oui |
| `SvUltra       | ultra rare`                | 9          | 18,39        | 8,93   | oui |
| `Rainbow       | trainer gallery rare holo` | 9          | 17,98        | 18,08  | non |
| `SvUltra       | double rare`               | 9          | 16,62        | 9      | oui |
| `SwSecret      | rare rainbow`              | 9          | 16,16        | 17,84  | non |
| `SunPillar     | rare holo vstar`           | 9          | 14,87        | 7,87   | oui |
| `FlatSilver    | pokeball holo`             | 9          | 11,68        | 11,8   | non |
| `FlatSilver    | masterball holo`           | 9          | 9,9          | 9,95   | non |
| `FlatSilver    | reverse holo`              | 9          | 8,56         | 8,51   | non |

**Poké Ball et Master Ball gravées** (Évolutions Prismatiques) : leur motif est la
grande Ball de la gravure TCG Live. Elles prennent le style reverse, qui lit la
gravure (écart 22,6), et pas les petites Balls de la série 151 (50,5).

## 4 ter. Matrice des finitions

| Finition                                                   | CSS                                            |
| ---------------------------------------------------------- | ---------------------------------------------- |
| Holo, reverse, Cosmos, V, VMAX, VSTAR, Radiant, Amazing    | Simey, tel quel                                |
| Rainbow, secrète, chromatique, ex, illustration, hyper     | Simey, tel quel                                |
| Poké Ball, Master Ball                                     | Simey 151, ou gravure officielle               |
| Love Ball, Quick Ball, Dusk Ball… (reverses Méga)          | Reverse ; le motif est dans le masque TCG Live |
| Cracked Ice, Tinsel, Galaxy, 30e anniversaire              | Motif officiel, mesuré                         |
| EX, GX, BREAK, Prism, HIGH-TECH, Pokémon personnage        | Style le plus proche (`nearest`)               |
| Mega Hyper Rare, Mega Attack Rare, Black White Rare        | Style le plus proche (`nearest`), 22 cartes    |
| Séries d'avant Noir & Blanc (Starlight, e-Reader, Gold ★…) | Rien : absentes de TCG Live, donc sans masque  |

TCGdex nomme la finition imprimée (`variants_detailed[].foil`), mais pour 57
cartes sur 1 006 sondées le 2026-12-17 : trop peu pour choisir un style.

## 5. Vérifier

- `foil-status` liste les raretés Live sans style choisi (`pokemon-css-rarity`) et
  les styles de Simey sans emploi (`simey-unused`).
- Banc admin, **Comparer → CSS | Simey** : notre carte à côté de sa
  démonstration.
- Fidélité : le 2026-12-17, la même carte a été rendue avec sa feuille brute et
  avec la nôtre, pour chaque rareté (Pokémon et Dresseur). Les styles calculés
  par le navigateur sont identiques, hors placement. Depuis, les fenêtres fixes
  sont remplacées (§3) : c'est le seul écart voulu.
