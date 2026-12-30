# Foil effects — contrat commun (Lorcana + Pokémon)

> Les **matériaux** viennent de sources différentes. La **manière** de les
> ranger, de les résoudre et de les afficher est la même. Unification runtime
> complète = plus tard (DRY) ; fidélité source = maintenant.

## 1. Sources de vérité (fidélité)

| Pack        | Surface | Source                                                                                            | Où ça vit                                                                                             |
| ----------- | ------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| **Pokémon** | WebGL   | TCG Live (Unity / HoloFoil GLES3)                                                                 | `data/pokemon/foil/shaders` + `effects/pokemon/materials*`                                            |
| **Pokémon** | CSS     | Feuilles de **Simey**, choisies par rareté ; images, masques et gravures TCG Live ; sinon `flare` | `data/pokemon/foil/web/*.css` + `simey.json` ; `effects/pokemon/simeyStyle.ts`, `FoilSheetLayers`     |
| **Lorcana** | CSS     | Site officiel `cards.disneylorcana.com`                                                           | `dumpWeb` → textures **+** `recipes.json` ; runtime `holoShader` / `cssRecipes` (pas le radial Simey) |
| **Lorcana** | WebGL   | App Lorcana TCG (Unity)                                                                           | `data/lorcana/foil/shaders` + `manifest.json`                                                         |

**Règles :**

1. Ne pas forcer une bijection entre CSS et WebGL du même pack — ce sont deux
   médias, deux sources. On mappe **par intention visuelle** (finish / leaf).
2. Lorcana : pas de `.css` upstream au runtime. `dumpWeb` extrait les
   règles `.foil-inner` vers `data/lorcana/foil/web/recipes.json` ; le runtime
   lit ce dump (plus de transcription manuelle des looks).
3. Assets officiels : faces sous `data/<pack>/cards/`, kit rendu sous `data/<pack>/foil/` → URL `/assets/<pack>/…`.
4. Pokémon : les feuilles de Simey sont servies en CSS, isolées sous une classe
   au Sync (ADR-055). Jamais recopiées dans le code, jamais ses scans anglais.
   Voir [foil_css_sources.md](foil_css_sources.md).

**Plaques CastAndCure Live (vérifié 2026-11-28) :** le `shadersbundle` actuel
ne livre plus `FX_T_Northern_Cross`, `TEX_CC_PB` ni `TEX_CC_MB`. Ses plaques
sont `TEX_SouthernCross` (étoiles, SunPillar CC), `TEX_SVPokeBall`,
`TEX_SVMasterBall` et `TEX_StitchedRings`, les mêmes noms que les suffixes de
`longFormId` (`…_CastAndCure_SouthernCross`). `TEX_SouthernCross` arrive en RGB
sur noir (étoiles R + G, une par sample du frag) : l'extract cuit le canal le
plus fort en alpha pour le `carve` CSS (`ensureCssStencilAlpha`), à chaque
Sync. Les deux plaques Poké Ball ont déjà leur alpha.

**Client Live `cf40df27e3ae` (vérifié 2026-12-15) :** deux changements de
l'amont, sortis par une Sync en périmètre catalogue.

- Un 28e shader, `DoubleRainbow`, avec son spectre
  (`FX_T_Spectrum_DoubleRainbow`). **Aucune carte ne le porte encore** : à juger à
  l'œil dans le playroom dès qu'une carte sort.
- La fiche `PikachuFoil` livre maintenant `_UseCCFoil = 0`, comme
  `SunPillar`. La plaque `TEX_StitchedRings` reste allumée au rendu par le
  `foil_mask` `CastAndCure` : les 60 cartes PikachuFoil du dump le portent.

**Finitions maison (2026-12-26) :** un foil imprimé que TCG Live ne livre pas
peut reprendre le shader du client le plus proche avec un motif de Placarr
(`effects/pokemon/houseFoils.ts`). Il n'entre jamais dans la liste des
finitions extraites. Première : `SquareConfetti` (promos McDonald's 2011 à
2024 et 2026), shader `Celebrations` et éclats anguleux irréguliers au lieu de points ronds, aux
couleurs du motif du client. Le masque suit la même règle que partout : officiel s'il existe
pour l'illustration, sinon mesuré sur les scans ; sans l'un ni l'autre, la carte
garde son scan, sans foil (`src/providers/pokemon/README.md`, « Foils absents de
TCG Live »). Deux autres : `Refractor` (arc-en-ciel uni à fines lignes) et
`Shining` (miroir argenté, sans motif ni couleur), shader `SwHolo`, dont la texture maison
règle l'ondulation (rouge) et l'éclat des lignes (bleu).

**Motifs dessinés (2026-12-27) :** `core/render/motifTile.ts` dessine un carreau SVG
par motif (gerbes, emblèmes, moulin, balles, paillettes, sequins, carrés, points). Le même dessin sert au CSS, posé en
une seule image (un fond répété laisse un trait à chaque raccord), et à la texture
`_TexDots` du shader `Celebrations`, où chaque canal est une phase de lumière.
Emplois : `Fireworks`, `EnergySymbols`, `EnergyCosmos`, `Pinwheel`, `PokeBalls`,
`PokeBallsDeep`, pour les reverses de 2002 à 2005 ; `BigGlitter`, `Sequin`, `AcidWash`
et `Disco`, au catalogue de foils seulement. Un motif ne reprend jamais le nom d'un
rendu Lorcana (`holoShaderIds.ts`) : c'est ce dernier qui s'afficherait. Tailles et formes sont mesurées
sur des photos de vraies cartes (`docs/backlog/2026-12-26-motifs-foil-pokemon.md`).

**Dose du masque (2026-12-30) :** `mask.dose` d'une finition maison. Un masque du
client dit où le foil brille _et combien_ ; les nôtres, blancs ou noirs, ne disent que
où. À pleine force, `Celebrations` remplace la carte au lieu de la teinter : texte
illisible, illustration cachée. La dose est la médiane, en lumière, des plaques holo de
TCG Live : 0,53 (829 cartes, 107 séries ; ses reverses sont à 0,31). C'est un plafond :
une plaque officielle déjà grise n'est pas dosée deux fois. `mask.opaqueInk` éteint le
foil sous l'encre noire quand il passe sous le texte (`Fireworks`, `BigGlitter`), comme
sur les vraies cartes ; en CSS, `overlay` joue ce rôle. Calcul :
`core/render/foil/webgl/maskDose.ts`. Dosées : `Fireworks`, `Pinwheel`, `BigGlitter`,
`Sequin`, `AcidWash`, `Disco`. Pas encore : `EnergySymbols`, `EnergyCosmos`,
`PokeBalls`, `PokeBallsDeep`, `SquareConfetti`.

**Holos d'avant 2011 (2026-12-26) :** motifs du client (`Galaxy`, `Cosmos`) et
masques de la communauté, posés par la Sync. Le catalogue leur joint la feuille
CSS par `simeyStyleForPattern` : sans `finishSheets`, le rendu CSS reste plat
(`src/providers/pokemon/README.md`, « Holos d'avant 2011 »).

**Masques calculés, tous jeux (2026-12-27) :** `providers/shared/cardFoilMask`
détoure le sujet et compose le masque d'après la mise en page déclarée par le jeu
(`MaskLayout` : fenêtre, zone, bord, parties mates). Un masque officiel passe toujours
avant. Un détourage vide, trop large, hésitant ou collé à tout un côté est refusé :
la carte garde alors son scan sans ce foil. Essai libre sur toute carte : Admin,
Outils, « Banc d'essai des masques » ; un pack y propose ses cadres par
`maskLayouts`. Mesures et inventaire :
`docs/backlog/2026-12-26-masques-foil-automatiques.md`.

**Rendus WebGL à l'écran (2026-12-27) :** le navigateur limite le nombre de rendus
ouverts. `useWebglSlot` donne une place aux tuiles visibles et la reprend quand elles
sortent ; l'illustration simple reste visible tant que le rendu n'a pas démarré.

## 2. Couches (même partout)

```
Provider (effectPack id)
  → effects/<pack>/          finish → CSS ids + FoilMaterial
  → core/render/holoShaders* looks CSS (bibliothèque, pas de finish map)
  → core/render/foil/*       contrat pack, backend auto, WebGL, pointer/idle
  → FoilCardImage / HoloCardImage
```

| Couche                     | Responsabilité                                   | Partagé ?                 |
| -------------------------- | ------------------------------------------------ | ------------------------- |
| `effects/<pack>/`          | Map finish→recette, dump topology, join identité | Non — un dossier = un jeu |
| `core/render/holoShaders*` | Définitions de looks CSS                         | Oui (ids stables)         |
| `core/render/foil/`        | `EffectPackModule`, pool, WebGL, pointer         | Oui                       |
| UI                         | `FoilCardImage`, playroom admin                  | Oui                       |

**DRY cible (pas maintenant) :** factoriser ce qui est vraiment commun
(pointer/idle, mask overlay, backend select, playroom shell) ; **ne pas**
fusionner les dumps ni inventer un « mega-shader » unique. Les packs restent
plug-and-play comme les providers.

**Source de chaque foil (2026-12-26) :** tout pack déclare `foilSource(nom,
{ backend, sheet })` → `{ name, url }`, obligatoire au contrat
(`EffectPackModule`). Elle dépend du rendu : pour un même foil, le WebGL vient
de l'app du jeu et le CSS d'un site. `foilSourceOf`
(`core/render/foil/foilSource.ts`) répond « Placarr », sans URL, pour
tout rendu écrit ici (balayage par défaut, lenticulaire en CSS et en WebGL) ; un pack
sans extraction n'a rien à écrire. Le catalogue de foils l'affiche sous la carte.

**Autres noms d'un foil (2026-12-27) :** `foilAliases(nom)`, facultatif, rend les
noms des collectionneurs, chacun avec la page qui l'emploie. Le nom du client reste
le nom du foil ; l'alias s'affiche sous la carte et se cherche dans la liste de
l'onglet Rendu. On n'en pose un qu'après comparaison des images.

### Lenticulaire (2026-12-29)

Une planche = plusieurs images de la même carte, rangées en colonnes et en rangées.
Rendu maison, déclenché par `lenticularGrid` seul : aucun jeu n'est nommé, et une
autre ligne qui déclare une grille l'obtient telle quelle.

| Fichier (`src/core/render/lenticular/`) | Rôle                                                                  |
| --------------------------------------- | --------------------------------------------------------------------- |
| `optics.ts`                             | l'optique commune : fondu, pas des lentilles, anticrénelage           |
| `motion.ts`                             | la vue suit le geste puis se pose sur l'image la plus proche          |
| `registration.ts`, `sheet.ts`           | calage des images entre elles, puis place de chacune dans la carte    |
| `shader.ts`, `webglRenderer.ts`         | WebGL : fiche, plein écran, banc                                      |
| `components/LenticularStripArt.tsx`     | CSS : tuiles, attente du WebGL, repli, et image fixe à plat (tactile) |

- **Fondu, pas de tranches.** L'ancien rendu découpait 40 bandes nettes quelle que
  soit la taille. Ici l'image suivante se fond sur la première, et le passage
  traverse la carte : l'œil voit chaque bord sous un angle un peu différent.
- **Calage mesuré.** Les images d'une planche sont décalées entre elles (jusqu'à
  2,7 px sur 320, soit environ 2,5 mm sur la carte). `registerPanels` aligne leurs
  contours ; sans lui, le cadre se dédouble pendant le passage.
- **Repos pile sur une image** (`lenticularIdleNorm`), jamais entre deux.
- **Trame** de 75 lentilles par pouce, en pixels entiers, effacée sous 3 px : pas de
  moiré sur une tuile. Le canvas se dessine donc à la densité réelle de l'écran.
- **Lumière (WebGL).** Lampe et œil fixes, carte qui pivote ; reflet étiré de petits
  cylindres. Les images se mélangent en lumière linéaire, comme dans l'œil.
- **Limite connue** : les planches font 320 × 450 px, donc environ 135 px de large par
  image. Le plein écran est doux parce que le scan l'est, pas à cause du rendu.

Références : [lentilles](https://en.wikipedia.org/wiki/Lenticular_lens) et
[impression lenticulaire](https://en.wikipedia.org/wiki/Lenticular_printing) (angle de
vue, fantômes dus au calage), [US6405464](https://patents.google.com/patent/US6405464)
(dédoublement et zone de transition),
[GPU Gems, ch. 25](https://developer.nvidia.com/gpugems/gpugems/part-iv-image-processing/chapter-25-fast-filter-width-estimates-texture-maps)
(anticrénelage par moyenne). Projets comparés, sans code repris :
[Native-Cook](https://github.com/Native-Cook/native-cook),
[lenticular-sticker](https://github.com/artbit/lenticular-sticker),
[lenticular](https://github.com/subhadeeproy3902/lenticular) (origine des anciennes
tranches). Aucune des applications déjà extraites dans `data/` n'a de lenticulaire.

## 3. Forme d’un pack (`src/effects/<id>/`)

Même skeleton pour tout nouveau jeu :

| Fichier              | Rôle                                                                                           |
| -------------------- | ---------------------------------------------------------------------------------------------- |
| `index.ts`           | `EffectPackModule` + `registerEffectPack`                                                      |
| `cssRecipes.ts`      | `resolveCss(finish, varnish)` → ids `HoloShader`                                               |
| WebGL resolve        | Lorcana : `manifest.ts` + `resolveMaterial.ts` · Pokémon : `materials.ts` + `resolveEffect.ts` |
| `faceOrientation.ts` | quarts de tour Face (BREAK, etc.)                                                              |
| `playroomArt.ts`     | art de banc (recommandé)                                                                       |
| tests                | `cssRecipes` / material resolve / face                                                         |

Disk / URL (voir [data-layout.md](data-layout.md)) :

```
data/<pack>/cards/  →  /assets/<pack>/cards/…   (faces + back.webp)
data/<pack>/foil/   →  /assets/<pack>/…          (shaders, textures FX, web, …)
```

Défauts et réglages du client (ADR-053) : `shaderProps.json` donne ce que vaut
une propriété que la fiche n'écrit pas, texture vide comprise ; `textureFlags.json`
(Lorcana : `manifest.json`) le wrap, le filtre, les mips et l'anisotropie de chaque
texture partagée. `shaderProps.json` nomme aussi les cubemaps qu'un shader impose
(`cubemaps`, fichiers `.cube` du kit). Le pack les attache (`FoilMaterial.shaderDefaults`, réglages de
la liaison), le moteur les applique sans nom de jeu. Pokémon ajoute
`laminates.json` (plaque du laminé par carte, champ `_cc`), Fusion World
`cardMaterials.json` (matériau entier par carte).

Fragments Pokémon : `foil/shaders/` est la dernière version du client, telle
quelle. Pas de fragment repris d'une version antérieure, pas de valeur changée
pour corriger un comportement surprenant (décision du propriétaire, 2026-12-17).

Scène du client (ADR-053) : `data/<pack>/foil/scene.json`, écrit
par l'extraction, chaque valeur avec sa preuve. Le pack l'attache à ses
matériaux (`FoilMaterial.scene`), le moteur l'applique sans nom de jeu.
Branché aujourd'hui (Pokémon) : `mesh.uvRect` ; `pose.rest`, la base monde de la
carte au repos `{ tangent, bitangent, normal }`, dans le repère de la lumière du
client ; `camera.distance` (avec `mesh.size`, en unités d'objet du mesh) et
`camera.fovDeg`, lus dans la vue que le pack déclare
(`effects/pokemon/clientView.ts`) ; `propertyBlock`, les valeurs que le client pose sur toute carte, par nom
d'uniforme, qui priment sur la fiche ; `globals`, la loi `{ speed, wrap }` d'un
global de temps. Le serveur Next garde ce fichier en mémoire : après un Extract,
il faut le redémarrer.

Pose (`core/render/foil/cardPose.ts`) : la carte pivote, la lumière et la caméra
sont fixes. Le vertex reçoit la base inclinée et les matrices objet ↔ monde la
suivent. Sans `pose.rest`, le moteur garde sa pose neutre (face vers +Y,
matrices à l'identité) ; sans caméra ou sans taille de mesh, sa distance et sa
taille neutres, ensemble. L'inclinaison sous le pointeur (`FOIL_MAX_TILT_DEG`,
`leanPolicy.ts`) et le balancement au repos (`idleLean.ts`) sont des choix
d'interaction de l'app, pas des valeurs d'un client.

Sync produit : Catalogue Extract (admin / worker in-process) ·
`/admin?tab=catalogue` (backends **Auto | WebGL | CSS**).

## 4. Backend runtime

`selectFoilBackend` : **auto** / **webgl** → WebGL2 si matériau + caps + pool,
sinon CSS. Playroom force WebGL / CSS pour comparer les deux sources du **même**
finish.

Chaîne produit (tous les TCG) :

1. WebGL si demandé et matériau disponible
2. sinon CSS du finish / leaf demandé quand porté
3. sinon house **`flare`** (`HOUSE_FOIL_FALLBACK_CSS_ID`) — « shiny, pas encore
   de look dédié »

Idle vs pointer : glare figé / opacity 0 en idle ; motif + tilt restent actifs
(`foil/pointerCss`) — commun aux packs.

## 5. Checklist « prochain jeu »

1. Identifier **deux** sources (CSS de référence + shaders/app) — ou une seule
   et documenter le fallback.
2. Dump sous `data/<id>/foil/` + scripts `scripts/<id>/`.
3. Pack `src/effects/<id>/` au skeleton §3 ; register dans `effects/index.ts`.
4. Provider stamp `effectPack: "<id>"` uniquement (pas de literal hors module).
5. Dos pack obligatoire (`cardBackUrl`) ; masques par carte si le médium l’exige.

## 6. Nouveau finish (Simey / Live / site / app)

Quand une source upstream ajoute un effet : dump ou re-vendor →
admin foil-status (`computeFoilGaps`) → map → ship. Checklist par surface :
[foil_new_finish.md](foil_new_finish.md).

## 7. Docs liées

| Doc                                                      | Contenu                          |
| -------------------------------------------------------- | -------------------------------- |
| [foil_new_finish.md](foil_new_finish.md)                 | Checklist opérateur (4 surfaces) |
| [data-layout.md](data-layout.md)                         | Disque, URLs, CLI                |
| [foil_css_sources.md](foil_css_sources.md)               | Pokémon : simey ↔ Live leafs     |
| [tcg_support.md](tcg_support.md)                         | Produit TCG, dumps, Face/Dos     |
| [archive/tcglive_effects.md](archive/tcglive_effects.md) | Handoff Live (historique)        |
