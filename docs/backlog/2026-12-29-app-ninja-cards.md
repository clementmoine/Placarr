# Naruto Ninja Cards (`gg.sekai.nnc`, Unity IL2CPP) — reverse foil (2026-12-29)

But : confirmer et compléter le repérage de masques holo + shaders déjà fait, et voir
si on peut faire mieux. Autorisation : travail demandé, usage privé.

Copie de travail : `data/naruto/kayou/staging/app-ninja-cards-1.2.29/`
(APK de base `gg.sekai.nnc.apk` 56 Mo + `UnityDataAssetPack.apk` **923 Mo** +
`config.arm64_v8a.apk`). Moteur : **Unity IL2CPP** (`libil2cpp.so`, `libunity.so`).

## Verdict : vrai foil procédural, le meilleur des apps vues

C'est la seule app avec un **vrai traitement foil holographique par carte**, à l'opposé de
Kayou (boîte plate) et de Neuron (aucun foil). Système = shader holo + **masque par carte**
(`_MaskTexture`) + **rampe de dégradé partagée** (`_GradientTexture`) + bruit de dissolve,
réactif à l'inclinaison et au temps.

## Ce qui est DANS l'APK (extraction APK seul confirmée)

Rejoué le 2026-12-29 avec UnityPy 1.25.4 sur `UnityDataAssetPack.apk` (voir script
`extract_ninja_foil.py` à côté) :

- **12 shaders de foil**, tous livrés dans l'APK :
  - `Custom/HolographicFlat_WithDissolve2SIDED` — le principal (c'est le corps GLSL déjà
    noté `decoded/shaders/holo-principal.glsl.txt`) ;
  - `Custom/HolographicCard_WithSpecular`, `Custom/HolographicFlat_Simplified` ;
  - `Custom/Cards/EventGold` (= `event-gold.glsl.txt`, 84 Ko) ;
  - `Shader Graphs/SG_Simple_Panner_Radiant_RainBow` (l'irisation arc-en-ciel) ;
  - `Shader Graphs/SG_DissolveShader_01_DualFace`, `RubfishVFX/StandardDissolve`,
    `r8/SH_VFX_R8_Card_Motion`, `Sekai/Cards/Rive Quad`, et le pipeline Rive.
- **68 textures de foil** exportées en PNG : rampes de dégradé partagées
  (`rainbow`, `holostar`), bordures holo (`S1_BorderHolo_maskUpgraded` 596×799…), et
  **2 masques de carte échantillons** livrés en dur : `S1_070_mask`, `S1_Epic_mask`.

### Le cœur du shader holo (lu dans `holo-principal.glsl.txt`)

Fragment `HolographicFlat_WithDissolve2SIDED`, uniforms clés :
`_HologramOpacity`, `_GradientAngle`, `_GradientScale`, `_GradientSpeed`, `_CameraEffect`
(inclinaison), `_ReflectionPower`, `_DissolveBorderWidth/Color`, et 4 textures
`_BaseTexture / _MaskTexture / _NoiseTexture / _GradientTexture`.

- Coordonnée de dégradé = f(`_GradientAngle`, `_Time·_GradientSpeed`, `_CameraEffect·sin`)
  - `maskR` + `baseR·0.6`, puis `fract` → échantillonne la rampe `_GradientTexture`.
- Quantité d'holo = `clamp(maskR·1.5)·_HologramOpacity·maskA` : **le masque rouge pilote où
  et combien ça brille**, son alpha active/coupe la zone.
- Spéculaire = `pow(baseR, _ReflectionPower)` mélangé par-dessus.
- Dissolve = bruit `_NoiseTexture` comparé à l'alpha de sommet, bord coloré
  (`_DissolveBorderColor`) — c'est l'animation de révélation, pas le foil lui-même.

C'est donc un foil **data-driven, réutilisable** : un shader générique + une rampe partagée

- un masque rouge par carte. Exactement le modèle de nos packs d'effets `src/effects/`.

## Ce qui N'EST PAS dans l'APK : les masques par carte

Les masques **par carte** (`S1_042`…`S2_xxx`) ne sont PAS dans l'APK : ils arrivent par
**Unity Addressables téléchargés**. Travail antérieur les a déjà récoltés dans
`masques-rare/lots/` (bundles `s1_cards_assets_cards_layered_rare_s1_XXX_mask_<hash>.bundle`)
et décodés dans `masques-rare/images/` : **100 PNG, 82 cartes** uniques (S1 + S2 ; certaines
ont des variantes thématiques : `snowfall_konoha`, `sand_leaf`, `sasuke`).

- Extraction APK seul : **partielle**. L'APK donne tout le _traitement_ (shaders, rampes,
  bordures) + 2 masques échantillons. Les masques par carte exigent de tirer les
  Addressables (CDN Ninja Cards). Source/accès du CDN des Addressables : non caractérisé ici.

## Limite produit (déjà notée par le propriétaire)

Ces masques sont ceux du **modèle numérique de l'app**, pas forcément calés sur une carte
**papier** du catalogue. `gg.sekai.nnc` est une app de collection numérique (éditeur
« Sekai »), pas un scan de carte Kayou/Naruto physique. Avant tout branchement, il faudrait
prouver que le masque d'une carte se cale sur notre face papier de la même carte (comme la
preuve par corrélation de contours faite pour Master Duel). Non fait.

## Rejouable

`data/naruto/kayou/staging/app-ninja-cards-1.2.29/extract_ninja_foil.py` (gitignored,
hors dépôt) :

```
python3 -I extract_ninja_foil.py apks/UnityDataAssetPack.apk <sortie>
```

Sort `shaders_foil.txt` (12 noms) + `textures/` (68 PNG). Le corps GLSL des shaders se tire
avec AssetRipper/AssetStudio (UnityPy 1.25 ne décompile pas le blob de sous-programmes) ;
les 4 déjà faits sont dans `decoded/shaders/*.glsl.txt`.

## Reste ouvert

- Prouver le calage masque ↔ face papier avant tout usage catalogue.
- Caractériser le CDN Addressables (masques par carte) : public ? clé ? — pour une Sync
  rejouable des masques au-delà des 82 déjà récoltés.
- Décider si ce foil « modèle » entre dans la galerie « Rendu » comme Shine/Royal de
  Master Duel (décision produit, cf. bilan Yu-Gi-Oh).
