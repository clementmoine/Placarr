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

## 4 bis. Images officielles dans les styles génériques

Simey n'a qu'un dessin pour tous les reverses, et un seul pour les holos
ordinaires. Là, et là seulement, `simeyStyle.ts` peut ajouter une couche
(`FoilSheetStyle.accent`) faite des images TCG Live de l'effet : son arc-en-ciel,
en rayons pour `SunBeam`, ou découpé par son motif, qui remplace alors les barres
de Simey.

**Rien n'y est réglé à l'œil.** `scripts/measureFoilAccent.ts` dessine la même
carte avec le shader du client et avec notre CSS, sous sept angles, et garde les
réglages du plus petit écart de couleur (Lab). Un tiers des cartes sert seulement
à vérifier. Les valeurs sont dans `src/effects/pokemon/accentFit.json`. Un effet
absent de ce fichier n'a pas d'ajout.

| Effet         | Cartes mesurées | Simey seul | Avec l'ajout |
| ------------- | --------------- | ---------- | ------------ |
| `ClassicFoil` | 12              | 60,04      | 17,04        |
| `CrackedIce`  | 4               | 27,8       | 13,13        |
| `FlatSilver`  | 12              | 8,83       | 8,77         |
| `Galaxy`      | 12              | 39,27      | 16           |
| `PikachuFoil` | 12              | 19,96      | 12,51        |
| `Rainbow`     | 12              | 34,09      | 14,73        |
| `SunBeam`     | 12              | 42,88      | 13,71        |
| `Tinsel`      | 12              | 35,37      | 16,1         |

L'écart compare la répartition des couleurs, leur variation avec l'angle et le
long de la carte. Il ne compare pas point à point : les motifs n'ont pas la même
phase des deux côtés. Répétitions et angle des motifs viennent du shader.

`FlatSilver` (4 900 reverses) reste à Simey seul : l'ajout n'approche pas du
client. Le premier réglage, fait à l'œil, l'en éloignait (24,3).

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
