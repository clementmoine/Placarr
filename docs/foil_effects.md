# Foil effects — contrat commun (Lorcana + Pokémon)

> Les **matériaux** viennent de sources différentes. La **manière** de les
> ranger, de les résoudre et de les afficher est la même. Unification runtime
> complète = plus tard (DRY) ; fidélité source = maintenant.

## 1. Sources de vérité (fidélité)

| Pack        | Surface | Source                                                                                    | Où ça vit                                                                                             |
| ----------- | ------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| **Pokémon** | WebGL   | TCG Live (Unity / HoloFoil GLES3)                                                         | `data/pokemon/foil/shaders` + `effects/pokemon/materials*`                                            |
| **Pokémon** | CSS     | **Chorégraphie Simey** + **paint multi-locale Live** (faces / masks / FX) ; sinon `flare` | `holoShadersSimey` + ports ; `HoloCardImage` (`--foil-etch`, wp)                                      |
| **Lorcana** | CSS     | Site officiel `cards.disneylorcana.com`                                                   | `dumpWeb` → textures **+** `recipes.json` ; runtime `holoShader` / `cssRecipes` (pas le radial Simey) |
| **Lorcana** | WebGL   | App Lorcana TCG (Unity)                                                                   | `data/lorcana/foil/shaders` + `manifest.json`                                                         |

**Règles :**

1. Ne pas forcer une bijection entre CSS et WebGL du même pack — ce sont deux
   médias, deux sources. On mappe **par intention visuelle** (finish / leaf).
2. Ne pas charger les `.css` upstream au runtime : `dumpWeb` extrait les
   règles `.foil-inner` vers `data/lorcana/foil/web/recipes.json` ; le runtime
   lit ce dump (plus de transcription manuelle des looks).
3. Assets officiels : faces sous `data/<pack>/cards/`, kit rendu sous `data/<pack>/foil/` → URL `/assets/<pack>/…`.
4. Trees simey = foil reference `data/pokemon/foil/simey/` (textures = `foil/textures/simey_*`)
   (Simey CSS sync) — **même rôle** que le dump web Lorcana.
5. **Pokémon CSS :** (a) **recette** = compositing Simey (staging) ;
   (b) **données** = faces + masks + textures FX **Live multi-locale**
   (jamais rasters EN Simey) ; (c) pas d’amont Simey → **`flare`**.
   WebGL = Live. Voir [foil_css_sources.md](foil_css_sources.md) §0.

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
  (`FX_T_Spectrum_DoubleRainbow`). Même ossature que `Rainbow` : rendu CSS
  `rainbowHolo`, par parenté. **Aucune carte ne le porte encore** : à juger à
  l'œil dans le playroom dès qu'une carte sort.
- La fiche `PikachuFoil` livre maintenant `_UseCCFoil = 0`, comme
  `SunPillar`. La plaque `TEX_StitchedRings` reste allumée au rendu par le
  `foil_mask` `CastAndCure` : les 60 cartes PikachuFoil du dump le portent.

**Statut Pokémon (2026-09-06) :** WebGL = Live ; CSS = Simey-backed only
(`LIVE_FINISH_CSS`), sinon `flare`. Pas d’invention CSS pour leaves sans
amont Simey. Voir [foil_css_sources.md](foil_css_sources.md) §0.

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

Fragments Pokémon : `foil/shader-versions/<version>/` garde ceux de chaque version
du client ; `foil/shaders/`, ce qui est servi, reprend la version courante, sauf
pour un fragment qui multiplie deux temps et accélérerait sans fin : il vient alors
de la version la plus récente sans ce défaut (`shaderVersions.ts`). Les facteurs de
vitesse qu'il lit sont dans `scene.json` (`speedFactors`).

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
