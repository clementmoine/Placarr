# Lorcana — rendu foil du client Unity et écarts du moteur WebGL

Constat en lecture seule, 2026-12-16. Aucun fichier du dépôt modifié au moment du constat ; les écarts corrigés depuis
portent la mention « Fait » et leur commit (les numéros de ligne cités sont ceux d'avant). Scripts de sonde et sorties brutes :
`/private/tmp/claude-1750933457/s/532728785576/scratchpad/lorcana/` (`probe1..9.ts`, `out/`, `apk/`).
Chemins relatifs = racine du dépôt Placarr. « Non attesté » = pas de preuve dans les fichiers lus.

Abréviations : `R:` = `src/core/render/foil/webgl/renderer.ts`, `S/` = `data/lorcana/foil/shaders/`,
`M` = `data/lorcana/foil/manifest.json`, `s` = phase scalaire de défilement (voir § 2.2).

---

## 1. Inventaire

### 1.1 Versions

| Fait          | Valeur                                                                                         | Preuve                                                                                                                                                                                                                                                                   |
| ------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Unity         | **6000.3.17f1**                                                                                | en-tête UnityFS de `data/lorcana/staging/unity-data/data.unity3d` (octets 0x12–0x1D, `5.x.x` puis `6000.3.17f1`), idem `datapack.unity3d` ; `unityVersion` des 5 fichiers sérialisés (sonde `probe1.ts`) ; `src/providers/lorcana/lorcanatcg/extract/unityRevision.ts:2` |
| Plateforme    | Android, API graphique `GLES3Plus` seule                                                       | `platforms: ["GLES3Plus"]` sur chaque Shader (sonde `probe1.ts`)                                                                                                                                                                                                         |
| App           | `versionName` **2026.5**, `versionCode` **14571530**, paquet `com.ravensburger.disney.lorcana` | chaînes UTF-16 de `AndroidManifest.xml` dans `data/lorcana/staging/apks/base.apk` ; `data/lorcana/logs/apk-store-meta.json` (`versionCode`) ; `bundleVersion` « 2026.5 » dans PlayerSettings (octet 0x27C)                                                               |
| Produit       | « Ravensburger AG » / « Lorcana TCG »                                                          | PlayerSettings (`globalgamemanagers`, pathID 1), octets 0x28–0x47                                                                                                                                                                                                        |
| `boot.config` | `gfx-threading-mode=4`, `hdr-display-enabled=0`, pas de ligne d'espace colorimétrique          | `data/lorcana/staging/unity-data/boot.config`                                                                                                                                                                                                                            |
| Scripting     | IL2CPP, `global-metadata.dat` v39 (magic `af1bb1fa 27000000`)                                  | `base.apk:assets/bin/Data/Managed/Metadata/global-metadata.dat` ; `libil2cpp.so` dans `split_config.armeabi_v7a.apk`                                                                                                                                                     |

### 1.2 Espace colorimétrique du projet : **Gamma** (lecture positionnelle, corroborée)

Les fichiers sérialisés n'embarquent pas de typetree (`enableTypeTrees = false` sur les 5). Lecture brute de
l'objet PlayerSettings (classe 129, 820 octets, `out/obj_af0_c129_p1.bin`) :

```
0x0F0  600, 1000, 400, 640      defaultScreenWidth/Height, …Web
0x100  0                         m_StereoRenderingPath
0x104  0                         m_ActiveColorSpace  ← 0 = Gamma
0x108  0                         unsupportedMSAAFallback
0x10C  65535, 300                m_SpriteBatchMaxVertexCount / Threshold
0x114  01                        m_MTRendering
0x138  6 × int 1                 m_StackTraceTypes ; puis -1, -1 (ShowActivityIndicator)
```

L'ancrage (65535 / 300 / tableau de 6 / -1 -1) correspond à l'ordre des champs de `ProjectSettings.asset` ; le nom
du champ lui-même n'est pas dans le binaire, d'où « lecture positionnelle ». Corroboration indépendante : les
frags HOTFOIL contiennent l'encodage linéaire→sRGB (`pow(x, 0.41666)·1.055 − 0.055`, seuil par canal) appliqué aux
couleurs de gradient (`S/CardFoilLore___HOTFOILSURFACE_METALLIC___VARNISHTYPE_HOTFOIL.frag:354-366` et `:371-374`),
ce que Shader Graph n'émet que sous `UNITY_COLORSPACE_GAMMA` (souvenir du source Shader Graph, non vérifiable hors
ligne). Aucun frag ne contient de conversion sRGB→linéaire sur une texture.

Conséquence : textures lues telles quelles, sortie écrite telle quelle, couleurs de matériau non converties.
`m_ColorSpace = 1` sur toutes les Texture2D (`out/textures_raw.json`) est sans effet en Gamma.

### 1.3 Graphes de shader

Tous : `ShaderGraphTargetId = BuiltInCanvasSubTarget` (shader d'UI Canvas), `Queue = Transparent`, 1 sous-shader,
1 passe « Default », **Blend One OneMinusSrcAlpha** (`sourceBlend 1`, `destinationBlend 10`, couleur et alpha),
ZWrite off, Cull off, ZTest `unity_GUIZTestMode`, ColorMask `_ColorMask` (sonde `probe6.ts`).

| Graphe (pathID)                                                                                                                                                                 | Mots-clés propres                                                                                                                    | Variantes compilées (hors UI) | Extrait ?                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------- | --------------------------- |
| CardFoilLore (149)                                                                                                                                                              | `_VARNISHTYPE_{NONE,HIGHGLOSS,HOTFOIL}`, `_FOILOFFSETSRAINBOW`, `_HOTFOILSURFACE_{METALLIC,SNOW,COLORRAINBOW}`, `_USESECONDTOPLAYER` | 18 TILT + 18 TIME             | oui (36 frags)              |
| CardFoilFreeForm (150)                                                                                                                                                          | `_VARNISHTYPE_{NONE,HIGHGLOSS}`                                                                                                      | 2 + 2                         | oui                         |
| CardFoilSatin (157)                                                                                                                                                             | `_VARNISHTYPE_{NONE,HIGHGLOSS}`                                                                                                      | 2 + 2                         | oui                         |
| CardFoilSilver (148), CardFoilGlitter (155), CardFoilTempest (158), DefaultHoloFoil (159), CardFoilFreeFormGoldVarnish (154), CardVarnishRegular (147), CardVarnishSilver (151) | —                                                                                                                                    | 1 + 1 chacun                  | oui (14 frags)              |
| **SatinShatteredGlass (160)**                                                                                                                                                   | `_FOILOFFSETSRAINBOW`, `_VARNISHTYPE_{NONE,HIGHGLOSS}`                                                                               | 2 TILT + 2 TIME (blobs 4–7)   | **non**                     |
| HunnyRescueBackground, VerticalGradients, QuestThreatOverlay                                                                                                                    | —                                                                                                                                    | —                             | hors sujet (pas des cartes) |

Chaque graphe existe en 4 déclinaisons UI (`∅`, `UNITY_UI_CLIP_RECT`, `UNITY_UI_ALPHACLIP`, les deux) ; l'extracteur
ne garde que `∅` (`src/lib/unity/lorcanaShader.ts:151-156`). Total sur disque : 58 `.frag`
(`src/providers/lorcana/lorcanatcg/extract/shaders.ts:24`).

Les `.frag` sont **verbatim** : `diff` entre la section `#ifdef FRAGMENT` du blob et `S/CardFoilSilver.frag` = deux
`#define` (`HLSLCC_ENABLE_UNIFORM_BUFFERS 1→0`, `UNITY_SUPPORTS_UNIFORM_LOCATION 1→0`) et le `#endif` final
(`src/core/render/unity/webglFragment.ts:39-49`).

### 1.4 Matériaux, variantes référencées, variantes absentes

26 matériaux de carte dans le client, 25 dans `M`. Tous portent le mot-clé **`_SCROLLMODE_TIME`** et le flottant
`_SCROLLMODE = 0` (`KeywordEnum(Time, Tilt)`) : l'état sérialisé est le mode TIME ; TILT est posé à l'exécution
(§ 2.6). `_SrcBlend 1`, `_DstBlend 0`, `_ZWrite 1`, `_Stencil 0`, `_ColorMask 15` sont des restes, l'état réel vient
de la passe (`out/materials_raw.json`).

| Matériau (`M`)                         | Graphe                      | Mots-clés (hors SCROLLMODE)               | `_TimeFactor` |
| -------------------------------------- | --------------------------- | ----------------------------------------- | ------------- |
| CardFoilCalendarWave                   | CardFoilLore                | METALLIC, NONE                            | 0.4           |
| CardFoilGlitter                        | CardFoilGlitter             | —                                         | 0.4           |
| CardFoilLava                           | DefaultHoloFoil             | —                                         | 0.4           |
| CardFoilSatin                          | CardFoilSatin               | NONE                                      | 0.4           |
| CardFoilSatinHighGloss                 | CardFoilSatin               | HIGHGLOSS                                 | 0.4           |
| CardFoilSeaWave                        | CardFoilLore                | METALLIC, NONE                            | 0.4           |
| CardFoilSeaWaveHighGloss               | CardFoilLore                | METALLIC, HIGHGLOSS                       | 0.4           |
| CardFoilSilver                         | CardFoilSilver              | —                                         | 0.4           |
| CardFoilTempest                        | CardFoilTempest             | —                                         | 0.4           |
| CardFoilVertWave                       | DefaultHoloFoil             | —                                         | 0.4           |
| CardFreeForm1Foil / CardFreeForm2Foil  | CardFoilFreeForm            | NONE                                      | 0.4           |
| CardFreeForm2RainbowHotFoil            | CardFoilFreeFormGoldVarnish | —                                         | 0.4           |
| CardFreeForm2VarnishFoil               | CardFoilFreeForm            | HIGHGLOSS                                 | 0.4           |
| CardLoreMetallicHotFoil                | CardFoilLore                | FOILOFFSETSRAINBOW, METALLIC, HOTFOIL     | 0.4           |
| CardMagmaChromeRainbowHotFoilMaterial  | CardFoilLore                | FOILOFFSETSRAINBOW, COLORRAINBOW, HOTFOIL | 0.4           |
| CardMagmaFoil                          | CardFoilLore                | FOILOFFSETSRAINBOW, METALLIC, NONE        | 0.4           |
| CardMagmaMetallicHotFoil               | CardFoilLore                | FOILOFFSETSRAINBOW, METALLIC, HOTFOIL     | 0.4           |
| CardMagmaSnowHotFoil                   | CardFoilLore                | FOILOFFSETSRAINBOW, SNOW, HOTFOIL         | 0.4           |
| CardRainbowPillarsFoil                 | DefaultHoloFoil             | —                                         | 0.4           |
| CardSeaWaveMatteHotFoil                | CardFoilLore                | METALLIC, HOTFOIL                         | 0.4           |
| CardTinselChromeRainbowHotFoilMaterial | CardFoilLore                | COLORRAINBOW, HOTFOIL                     | 0.4           |
| CardTinselMaterial                     | CardFoilLore                | COLORRAINBOW, NONE                        | 0.4           |
| CardVarnishRegular / CardVarnishSilver | CardVarnish*                | —                                         | 0.33          |

- Frags référencés par `M` mais absents du disque : **aucun** (25 `fragment` + 25 `fragmentTime` présents).
- Frags présents non référencés par `M` : les 9 paires `___USESECONDTOPLAYER___` (18 fichiers). Cinq paires
  échantillonnent réellement `_SecondTopLayerMask` ; les quatre autres (`…VARNISHTYPE_NONE`, `…HIGHGLOSS`) l'ont
  compilé en `Xhlslcc_UnusedX`.
- **Matériau client absent de `M`** : `CardSatinShatteredGlassFoil` (graphe `Shader Graphs/SatinShatteredGlass`,
  mots-clés `_FOILOFFSETSRAINBOW _SCROLLMODE_TIME _VARNISHTYPE_NONE`, textures `ShatteredGlassPattern` 743×754
  filtre **point**, `RainbowGradientLore`, `RainbowGradientSeaWave`, `SatinFoilNoise`, `SilverShine`, `CardMasks`).
  Cause : le filtre `CARD_EFFECT_KEYS = ["Foil","Varnish","Holo"]` porte sur le nom du graphe
  (`src/lib/unity/lorcanaShader.ts:11` et `:43-48`), et ce nom n'en contient aucun. Le champ
  `_satinShatteredGlassMaterial` de `Lorcana.CardFX.FoilMaterial` existe dans `global-metadata.dat`. Aucune
  occurrence de « ShatteredGlass » dans `src/` ni `docs/`.

### 1.5 Textures (réglages du client, `out/textures_raw.json`)

| Texture                                                                           | Taille    | Format       | Mips   | Filtre   | Wrap U/V      | Aniso | Matériaux      |
| --------------------------------------------------------------------------------- | --------- | ------------ | ------ | -------- | ------------- | ----- | -------------- |
| CardMasks                                                                         | 1024×2048 | ASTC_RGB_6x6 | 1      | bilinear | repeat/repeat | 1     | 25             |
| SilverShine                                                                       | 512×512   | ASTC_RGB_6x6 | **10** | bilinear | repeat/repeat | 1     | 25             |
| VarnishSurface                                                                    | 256×256   | ASTC_RGB_6x6 | 1      | bilinear | repeat/repeat | 1     | 11             |
| VarnishShine                                                                      | 512×64    | ASTC_RGB_6x6 | 1      | bilinear | repeat/repeat | 1     | 6              |
| VarnishShineBroad                                                                 | 512×64    | ASTC_RGB_6x6 | **10** | bilinear | repeat/repeat | 1     | 5              |
| MagmaTexture                                                                      | 1024×1024 | ASTC_RGB_6x6 | **11** | bilinear | repeat/repeat | 1     | 4              |
| SeaWavePattern                                                                    | 512×512   | ASTC_RGB_6x6 | **10** | bilinear | repeat/repeat | 1     | 3              |
| SatinFoilNoise                                                                    | 512×512   | ASTC_RGB_6x6 | **10** | bilinear | repeat/repeat | 1     | 2              |
| InkwashMask                                                                       | 512×512   | ASTC_RGB_6x6 | **10** | bilinear | repeat/repeat | 1     | 1              |
| GlitterPattern                                                                    | 1024×1024 | ASTC_RGB_6x6 | 1      | bilinear | repeat/repeat | **8** | 2              |
| RainbowGradient{SeaWave,FreeForm,Gold,Inkwash,Lore,SatinWide}, GradientGold       | 1024×32   | ASTC_RGB_6x6 | 1      | bilinear | repeat/repeat | 1     | 11/4/3/2/1/1/1 |
| RainbowGradientSatin                                                              | 512×16    | ASTC_RGB_6x6 | 1      | bilinear | repeat/repeat | 1     | 1              |
| RainbowGradientTempestGlitter                                                     | 1024×32   | **RGB24**    | 1      | bilinear | repeat/repeat | 1     | 2              |
| CalendarWavePattern                                                               | 256×512   | ASTC_RGB_6x6 | 1      | bilinear | repeat/repeat | 1     | 1              |
| FreeForm1Pattern, LorePattern, TempestPatterns                                    | 1024×1024 | ASTC_RGB_6x6 | 1      | bilinear | repeat/repeat | 1     | 1              |
| VertWaveTexture                                                                   | 1024×1024 | ASTC_RGB_8x8 | 1      | bilinear | repeat/repeat | 1     | 1              |
| FreeForm2Pattern, TinselTexture, RainbowPillarsPattern                            | 512×512   | ASTC_RGB_6x6 | 1      | bilinear | repeat/repeat | 1     | 3/2/1          |
| card_001, card_001_mask, card_962, card_962_mask, card_962_varnish (échantillons) | 128×256   | ASTC_RGB_6x6 | 1      | bilinear | repeat/repeat | 1     | —              |
| card_9998, card_9998_mask, card_9998_normals (échantillons)                       | 128×256   | ASTC_RGB_6x6 | 9      | bilinear | repeat/repeat | 1     | —              |

`mipBias = 0` partout. Aucun canal alpha (ASTC_RGB / RGB24). `M` reproduit wrap, filtre et mips. Les textures
internes aux graphes sont aussi déclarées dans `Shader.nonModifiableTextures` ; elles pointent sur les mêmes
objets que les `texEnvs` des matériaux (aucune divergence, `out/shader_props.json`).

Contenu vérifié (`probe5.ts`, `probe9.ts`) :

- `cardmasks.webp` : **R** = carte d'usure / brillance de bord (0–204), **G** = silhouette de la carte (0 dans les
  coins et sur le liseré, 255 ailleurs ; pixel (0,0) = 0, (24,24) = 255), B = 0.
- `silvershine.webp` : R = bande de brillance, G = second motif ; `varnishshine.webp` : R et G distincts.
- Masques par carte servis par le catalogue : `mask.jpg` gris (R=G=B) 1468×2048 ; `varnish_mask.jpg` et
  `second_varnish_mask.jpg` = **carte de normales + couverture** (R,G centrés sur 127–128, B = couverture 0/255),
  1468×2048 (`data/lorcana/cards/14/fr/59/`, `data/lorcana/cards/13/en/244/`).

### 1.6 Vertex shader du client

Il n'est extrait nulle part sur disque (seuls les fragments le sont). Il est lisible : en Unity 6 chaque entrée du
blob contient vertex **et** fragment (`#ifdef VERTEX … #ifdef FRAGMENT`), et `progFragment` n'a aucun sous-programme
(`probe1.ts`). Copies : `out/raw_<graphe>__b<index>__<mots-clés>.glsl`. Variante sans mot-clé UI, identique pour
les 58 programmes extraits (même empreinte après normalisation des noms inutilisés) :

```glsl
in highp vec3 in_POSITION0; in highp vec3 in_NORMAL0; in highp vec4 in_COLOR0;
in highp vec4 in_TEXCOORD0; in highp vec4 in_TEXCOORD1;
out highp vec4 vs_INTERP0;  out highp vec4 vs_INTERP2;      // INTERP1/3/4 : locales, non émises
gl_Position = unity_MatrixVP * (unity_ObjectToWorld * vec4(in_POSITION0, 1));
vs_INTERP0 = in_TEXCOORD0;      // UV0 du maillage UI
vs_INTERP2 = in_COLOR0;         // couleur de sommet du Graphic UI, sans conversion
```

- `vs_INTERP0` : les frags ne lisent que `.xy` (`vs_INTERP0.xy` 408 fois, `.xyxy` 68, `.x` 8 ; jamais `.zw`).
- `vs_INTERP2` : `.xyz` multiplie la couleur finale, `.w` entre dans l'alpha (§ 2.4).
- Variante `UNITY_UI_CLIP_RECT` : ajoute `vs_INTERP1` (rectangle de découpe et douceur `_UIMaskSoftnessX/Y`).
- `_Motif` porte le drapeau `MainTexture` (flags 132) : c'est la texture du Graphic UI. `_MainTex` existe mais est
  inutilisé (`Xhlslcc_UnusedX_MainTex_TexelSize`).

Notre VS (`R:100-101`, `vs_INTERP0 = (uv,0,0)`, `vs_INTERP2 = vec4(1)`) est donc équivalent **si** l'UV0 du Graphic
couvre 0..1 sur la carte et **si** sa couleur est blanche opaque. Les deux hypothèses sont non attestées (scènes et
prefabs non lus) mais sont le cas par défaut d'un `RawImage`.

---

## 2. Modèle du rendu

### 2.1 Squelette commun (toutes familles)

Espace : UV de carte `uv = vs_INTERP0.xy` ∈ [0,1]², origine en bas à gauche. Aucune dépendance à la taille écran, à
la position monde, à la caméra ou à la lumière : pas de `dFdx`/`dFdy`/`fwidth`, pas de `textureLod`/`textureGrad`,
pas de `gl_FragCoord`, pas de `discard` dans les 58 frags (recherche exhaustive). Tout échantillonnage est un
`texture()` à LOD implicite : les chaînes de mips du client servent dès que le motif est minifié.

Briques, dans l'ordre (référence : `S/DefaultHoloFoil.frag`, numéros de ligne du fichier) :

1. **Grain procédural** (`:83-217`) : bruit de valeur (« Simple Noise ») à trois octaves, cellules à `uv·2000`,
   `uv·1000`, `uv·500`, poids 0.125 / 0.25 / 0.5 ; hash `fract(sin(dot(p,(12.9898,78.233)))·43758.5469)`. Défini en
   UV : 500 à 2000 cellules sur la largeur de la carte, quelle que soit la résolution de rendu.
2. **Bande de brillance** (`:218-234`) : UV tourné de `(_DeviceRotationDegrees + 70)°` autour du pivot (1,0)
   (pivot (0.5,0.5) pour Silver et Satin), échelle 0.4 (0.33 pour Satin), décalage `(s, 0.3)` →
   `SilverShine.xy` (repeat, mips).
3. **Base métal** (`:239-256`) : `motif = texture(_Motif, uv)` ; `lum = dot(motif, (0.2127,0.7152,0.0722))` ;
   `argent = (shine·(0.6,0.549,0.451) + grain·(0.3,0.2745,0.2255))³ · 1.7` ;
   `base = argent·|1 − shine·|1−lum|| + motif·(0.502 + 1.498·shine·|1−lum|)` ;
   `sortie = mask·base + |1−mask|·motif` avec `mask = texture(_MotifMask, uv).rgb` — **mélange par canal**.
4. **Arc-en-ciel** (`:233-238`, `:258-260`) : distance au point (0.5, 0.2) de l'UV de brillance, `t = fract(2·d)` →
   `_FoilColorGradient` en `(t, t)` (repeat).
5. **Motif** (`:261-275`) : `p = texture(_Texture, uv·_Tiling + _Offset).x + (1.26·s + 0.25)`, `fract`, puis bandes
   par rampes saturées ; chaque bande × `mask` × `|1 − shine|` × gradient × `_Inkwash_Strength`.
6. **Bord** (`:309-310`) : `+ SilverShine.g · (0.125,0.1404,0.15) · CardMasks.r`.
7. **Sortie** (`:311-318`) : § 2.4.

### 2.2 TILT contre `_SCROLLMODE_TIME`

La différence entre les deux variantes est **une seule expression** (diff des 29 paires) :

| Variante | Phase `s`                      | Exemple                                       |
| -------- | ------------------------------ | --------------------------------------------- |
| TILT     | `s = _Tilt.x + _Tilt.y`        | `S/CardFoilSilver.frag:217`                   |
| TIME     | `s = _TimeFactor · _CosTime.w` | `S/CardFoilSilver___SCROLLMODE_TIME.frag:231` |

- `_CosTime.w = cos(t)`, `t` en secondes (bloc `UnityPerCamera`, `S/CardFoilSilver___SCROLLMODE_TIME.frag:20-24`).
  Amplitude en TIME : `|s| ≤ _TimeFactor` = 0.4 (0.33 pour CardVarnish*), période 2π s.
- `_TimeFactor` est compilé inutilisé en TILT (`S/CardFoilSilver.frag:26`), `_Tilt` n'existe pas en TIME.
- `_Tilt` est un `vec2` **hors** du bloc `UnityPerMaterial` (`S/CardFoilSilver.frag:19`) dans tous les graphes sauf
  CardFoilSatin, où c'est une propriété de matériau (`S/CardFoilSatin___VARNISHTYPE_NONE.frag:29`, propriété
  `Vector`, flags 512). La valeur sérialisée `_Tilt = (0.25, 0, 0, 0)` (`M`, clé `colors._Tilt`) est un reste
  d'édition : le script l'écrase.
- 24 paires sur 29 ont un diff de 22 à 24 lignes (déclarations + cette expression). Cinq paires (Satin ×2,
  COLORRAINBOW HOTFOIL ×3) ont un diff plus long : le compilateur y a réordonné et renuméroté les temporaires, et
  la phase TIME y apparaît deux fois (`_TimeFactor·_CosTime.w` replié dans deux expressions). Relu à la main sur
  `CardFoilSatin___VARNISHTYPE_NONE` : seule la phase change. Pour les quatre autres, l'équivalence ligne à ligne
  n'a pas été démontrée ; chaque variante TILT n'a qu'un seul usage de `_Tilt`.

Où `s` agit : décalage horizontal de la bande de brillance et du reflet de vernis (UV + `(s, 0.3)`), phase du motif
(`1.26·s + 0.25` pour DefaultHoloFoil ; `_FoilMorphSpeed·s + _FoilMorphOffset.x` pour CardFoilLore,
`S/CardFoilLore___HOTFOILSURFACE_METALLIC___VARNISHTYPE_HOTFOIL.frag:299` ; `1.35·s + 0.25` pour Tempest,
`S/CardFoilTempest.frag:384-385`), et décalage du gradient pour Satin (`:97-101`).

### 2.3 `_DeviceRotationDegrees`

Propriété flottante de matériau (défaut 0, sérialisée à 0 partout). Usage unique : angle de rotation de l'UV de
brillance, `(_DeviceRotationDegrees + 70)·π/180` (58 frags) ; Satin tourne en plus l'UV du gradient de
`_DeviceRotationDegrees·π/180` (4 frags, `S/CardFoilSatin___VARNISHTYPE_NONE.frag:83`). Dans les vernis, la même
rotation oriente la normale de biseau lue dans `_TopLayerMask`.

### 2.4 Sortie, alpha, mélange

Queue identique dans les 58 frags (`S/CardFoilSilver.frag:241-250`) :

```glsl
a      = roundEven(vs_INTERP2.w * 255.0) * texture(CardMasks, uv).g;   // 0..255
color.w = 0.00392156886;  color *= vec4(vs_INTERP2.xyz, a);            // w = a/255
SV_TARGET0.xyz = color.www * color.xyz;   SV_TARGET0.w = color.w;
```

Donc : **alpha = CardMasks.g × alpha du Graphic** (quantifié sur 8 bits, la quantification d'alpha standard des
shaders UI), RGB prémultiplié par cet alpha, mélangé par `Blend One OneMinusSrcAlpha`. Le facteur 1/255 n'est pas
la valeur de l'alpha : il annule le ×255. Avec une couleur de sommet blanche opaque, alpha = `CardMasks.g`, soit 1
sur la carte et 0 dans les coins arrondis et sur le liseré. Il n'existe pas de « blit qui défait l'encodage ».

### 2.5 Gamma, précision

- Projet Gamma (§ 1.2) : pas de conversion de texture, de couleur de matériau ni de sortie.
- `precision highp float` ; samplers `mediump`. Le hash en `sin·43758.5469` dépend de la précision du GPU : le
  grain exact varie d'un GPU à l'autre, y compris dans le client.
- Tempest ajoute un bruit à hash entier (`u_xlatu`, `S/CardFoilTempest.frag`), valide en GLSL ES 3.00.

### 2.6 Qui fournit `_Tilt`, `_DeviceRotationDegrees`, les masques, les couleurs

Preuves : noms de types, méthodes, champs et littéraux de chaîne dans `global-metadata.dat` (`out/monoscripts.txt`,
recherches en § scratchpad). Le code IL2CPP (ARM) n'a pas été désassemblé.

| Élément                                                                                    | Constat                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Statut                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Scripts                                                                                    | `Lorcana.CardFX.DeviceTilt` (`TryEnableGyro`, `Recenter`, `GetTilt`, `CalculateTilt`, `_unSmoothedTilt`, `_smoothedTilt`, `GyroIsEnabled`), `Lorcana.CardFX.FoilMaterial` (`UpdateOncePerFrame`, `UpdateOncePerCard`, `SetScrollMode`, `SetHotFoilColors`, `GetOrCreateMaterialForFoilType`, `MaterialPool`), `Lorcana.CardFX.DeviceRotation` (`GetDeviceRotation`, `RotationProvider`, `BucketRotationProvider` avec `RangeMin`/`RangeMax`/`Orientation`, `DeviceIsUpright`, `_velocity`), `Lorcana.FoilTopLayerUtil`, `Lorcana.DisableFoilEffectButton` | attesté (noms)                                                                                                                                                                                                                                                                                                                         |
| Sources `\Assets\Lorcana\Code\CardFXRendering\{DeviceTilt,DeviceRotation,FoilMaterial}.cs` | chemins présents dans les métadonnées                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | attesté                                                                                                                                                                                                                                                                                                                                |
| Propriétés écrites par script (littéraux)                                                  | `_Motif`, `_MotifMask`, `_TopLayerMask`, `_SecondTopLayerMask`, `_Tilt`, `_DeviceRotationDegrees`, `_HotFoilColor`, `_SecondHotFoilColor` ; mots-clés `_SCROLLMODE_TIME`, `_SCROLLMODE_TILT`, `_USESECONDTOPLAYER`                                                                                                                                                                                                                                                                                                                                        | attesté                                                                                                                                                                                                                                                                                                                                |
| Propriétés **jamais** nommées par le code                                                  | `_VarnishLightColor`, `_LightColor`, `_TimeFactor`, tout `_Varnish*`, `_Foil*`, `_Inkwash*` : aucun littéral                                                                                                                                                                                                                                                                                                                                                                                                                                              | attesté (absence)                                                                                                                                                                                                                                                                                                                      |
| Mode par défaut                                                                            | TIME (mot-clé sérialisé) ; TILT posé par `SetScrollMode`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | attesté pour le défaut ; condition de bascule non attestée (le nom `GyroIsEnabled` la suggère)                                                                                                                                                                                                                                         |
| `_Tilt` global ou par matériau                                                             | uniforme hors `UnityPerMaterial` (sauf Satin) ; appel `SetGlobalVector` ou `Material.SetVector`                                                                                                                                                                                                                                                                                                                                                                                                                                                           | **non attesté**                                                                                                                                                                                                                                                                                                                        |
| Plage et signe de `_Tilt`                                                                  | `CalculateTilt` compilé ; constantes `TILT_ANIMATION_SPEED`, `GYRO_ROTATION_SPEED`, `SMOOTH_TIME`                                                                                                                                                                                                                                                                                                                                                                                                                                                         | **non attesté**. Indice : quatre flottants 0.7, 1.5, 0.5, 0.1 précèdent immédiatement `KEYWORD_TIME`/`KEYWORD_TILT` dans le blob des valeurs par défaut (offset 4609199), dans l'ordre des quatre constantes `UPRIGHT_THRESHOLD`, `TILT_ANIMATION_SPEED`, `GYRO_ROTATION_SPEED`, `SMOOTH_TIME` ; correspondance par ordre, non prouvée |
| Sens de `_DeviceRotationDegrees`                                                           | fourni par `DeviceRotation` ; les noms (`Orientation`, seaux `RangeMin`/`RangeMax`, `DeviceIsUpright`) décrivent l'orientation de l'appareil par paliers lissés, pas un cap                                                                                                                                                                                                                                                                                                                                                                               | sens exact **non attesté**                                                                                                                                                                                                                                                                                                             |
| Données par carte                                                                          | `foil_type`, `foil_mask_url`, `foil_top_layer`, `foil_top_layer_mask_url`, `second_foil_top_layer_mask_url`, `hot_foil_color`, `second_hot_foil_color`                                                                                                                                                                                                                                                                                                                                                                                                    | attesté (noms de champs JSON)                                                                                                                                                                                                                                                                                                          |

### 2.7 Familles

Toutes partent du squelette § 2.1 ; seules les différences sont listées. « CVL » = nœud `CalculateVarnishLayers`.

**DefaultHoloFoil** (Lava, VertWave, RainbowPillars) — squelette exact. Propriétés : `_Texture` (motif), `_Tiling`,
`_Offset`, `_FoilColorGradient`, `_Inkwash_Strength`. Trois bandes de motif, la dernière × grain × 5, au cube,
désaturée à 20 % (`:300-308`).

**CardFoilSilver** — étapes 1 à 3 et 6 seulement : ni gradient ni motif. Pivot de rotation (0.5,0.5), décalage
`(s + 0.22, 0.3)` (`S/CardFoilSilver.frag:213-220`). Aucune propriété réglable hors rotation.

**CardFoilLore** (CalendarWave, SeaWave, Magma, Tinsel, Lore, + vernis) — squelette avec `_FoilPattern`,
`_FoilTiling`, `_FoilOffset`, phase `_FoilMorphSpeed·s + _FoilMorphOffset.x`, intensités `_FoilMidToneStrength`,
`_FoilHighlightStrength` (× grain, au cube, × 3), `_BrightHighlightsReduction` (atténue le gradient par la
luminance du masque).

- `_FOILOFFSETSRAINBOW` : le gradient est lu en 2D, décalé par le motif.
- `_HOTFOILSURFACE_SNOW` : deux lectures de `GlitterPattern` à `uv·_GlitterSize` et second passage dans
  `_FoilColorGradient` ; `_HotFoilColor` est **compilé inutilisé**
  (`S/CardFoilLore___FOILOFFSETSRAINBOW___HOTFOILSURFACE_SNOW___VARNISHTYPE_HOTFOIL.frag:42`), seule
  `_VarnishLightColor` teinte (`:399`, `:415`).
- `_HOTFOILSURFACE_COLORRAINBOW` : lecture supplémentaire de `RainbowGradientGold`.
- `_VARNISHTYPE_HOTFOIL` (`…METALLIC___VARNISHTYPE_HOTFOIL.frag:334-382`) : `tl = texture(_TopLayerMask, uv)` ;
  normale `tl.xy·2−1` tournée de (rotation+70)° × `_VarnishBevelStrength` + `(s, 0.3)` ; distorsion
  `VarnishSurface.xy` à `uv·_VarnishDistortionTiling`, recentrée sur 0.2176, × `_VarnishDistortionStrength`, −
  `_HotFoilOffset` ; lecture `_VarnishShineTex.g` ; trois rampes → reflet × `_VarnishLightColor` + corps ×
  `_HotFoilColor` (passés par l'encodage linéaire→sRGB) ; contraste `(_HotFoilContrast + 0.5)` autour de 0.5 +
  `_HotFoilBrightness` ; `sortie = (1 − tl.z)·foil + saturate(tl.z·hot)`.
- `_VARNISHTYPE_HIGHGLOSS` : même chaîne, sans couleur de plaque ; assombrissement `_VarnishDarkenStrength`,
  reflet `_VarnishHighlightStrength`, contour `_VarnishOutlineStrength`.
- `_USESECONDTOPLAYER` : seconde chaîne identique sur `_SecondTopLayerMask`, second CVL, `_SecondHotFoilColor`.

**CardFoilFreeForm** — motif `_Texture.xy` à `uv·_Tiling + _Offset`, gradient `RainbowGradientFreeForm` lu en 2D,
`_Foil_Strength`. HIGHGLOSS : bloc vernis de CardVarnishRegular (`_LightColor`, CVL à tiling constant (0.25, 0.5)).

**CardFoilFreeFormGoldVarnish** — FreeForm + `_TopLayerMask` + deux gradients or (`GradientGold`,
`RainbowGradientGold`) ; aucune couleur réglable.

**CardFoilSatin** — pas de grain procédural : `SatinFoilNoise` à `uv·_FoilDisplacementTiling` sert de grain et de
déplacement (`_FoilDisplacementStrength`) du gradient `_RainbowGradientTex`, lu en 2D après rotation de l'UV
(échelle (0.5, 1)) ; `_RainbowStrength`. HIGHGLOSS : `_VarnishOffset`, `_VarnishRainbowDistortionStrength`,
`_VarnishOutlineStrength`, `_VarnishLightColor`.

**CardFoilGlitter** — squelette + deux lectures de `GlitterPattern` (`uv·_GlitterSize·(6,9) + (0.1,0)` et
`uv·_GlitterSize·(4,7)`, `S/CardFoilGlitter.frag:289-294`), gradient `RainbowGradientTempestGlitter`,
`_RainbowToMotifWeight`, `_Inkwash_Strength`.

**CardFoilTempest** — squelette + octaves de bruit supplémentaires (`uv·1700`, `850`, `425`), bruit à hash entier,
`TempestPatterns.xy` lu en `uv` non tuilé, phase `1.35·s + 0.25`. Aucune propriété réglable.

**CardVarnishRegular** (`S/CardVarnishRegular.frag:74-152`) — pas de foil : `tl = _TopLayerMask` ; reflet
`VarnishShine` à l'UV tourné·0.4 + biseau + distorsion (strength constante 0.04) − 0.0824 ; `SilverShine.r` sur la
zone **hors** vernis ; assombrissement `tl.z·_VarnishDarkenStrength·shine.g·_LightColor` ; arêtes calculées sur
`tl.xy` ; reflet `_VarnishHighlightStrength·_LightColor`. `_MotifMask` absent.

**CardVarnishSilver** — CardFoilSilver sous `_MotifMask` + bloc CardVarnishRegular.

Masques : `_Motif` (58×), `_MotifMask` (56×), `_TopLayerMask` (34×), `_SecondTopLayerMask` (10×) et `CardMasks`
sont **toujours** lus en `vs_INTERP0.xy` exact, jamais décalés ni tuilés. Texture par défaut de toutes les
propriétés : `"white"` (`out/shader_props.json`).

---

## 3. Écarts avec le moteur, par gravité visuelle

### A. Élevée

**A1 — La couleur de plaque écrase `_VarnishLightColor`, que le client ne touche jamais.**

**Fait (`a1ce3476`).** Transcription : le repli sur `_VarnishLightColor` est supprimé, la couleur de plaque ne va que sur
`_HotFoilColor`. Pas d'effet visible aujourd'hui, aucune carte Snow ou HighGloss du catalogue n'ayant de couleur.

- Moteur : `hotFoilStampUniforms` renvoie `_HotFoilColor` si le matériau l'a, sinon **`_VarnishLightColor`**
  (`src/core/render/foil/backend.ts:74-79`) ; appliqué en `R:1045-1056` dès que `surfaces.hotFoilColor` existe
  (`src/components/FoilCardImage.tsx:615`).
- Client : les seuls littéraux de couleur écrits par script sont `_HotFoilColor` et `_SecondHotFoilColor` (§ 2.6).
  `_VarnishLightColor` garde la valeur du matériau.
- Effet : `CardMagmaSnowHotFoil` (`M.CardMagmaSnowHotFoil.colors._VarnishLightColor = [0.858824, 0.937255,
0.952941, 1]`, pas de `_HotFoilColor`) reçoit la couleur de la carte à la place de son blanc bleuté, alors que
  dans le client la plaque Snow ne dépend pas de `hot_foil_color` (uniforme compilé inutilisé). Même écrasement
  pour tout matériau à `_VarnishLightColor` sans `_HotFoilColor` (`CardFoilSatinHighGloss`,
  `CardFoilSeaWaveHighGloss`) si une `varnishColor` est transmise.

**A2 — Amplitude, signe et forme de `_Tilt` inventés.**

- Moteur : `_Tilt = ((lumière% − 50)/50) · _TimeFactor` par axe (`src/core/render/foil/leanPolicy.ts:32-37`,
  `:65-74` ; `src/components/FoilCardImage.tsx:516-520`, `:526-530`, `:540`), donc `s = _Tilt.x + _Tilt.y` ∈
  ±0.8 (coin à coin), contre ±0.4 en TIME. Repli `FOIL_DUAL_FRAG_TIME_FACTOR = 0.4` (`leanPolicy.ts:16`).
- Client : `_Tilt` vient de `DeviceTilt.GetTilt` (gyroscope lissé) ; plage, signe et axes non attestés (§ 2.6).
  `_TimeFactor` n'entre pas dans la variante TILT (`S/CardFoilSilver.frag:26`).
- Effet : la vitesse de balayage sous le pointeur et l'excursion maximale sont un choix maison ; le lien
  amplitude ↔ `_TimeFactor` n'a aucun appui côté client.

**A3 — Chaînes de mips coupées sur le chemin ASTC, et jamais reprises du client.**

**Fait (`7e23f5d5`, `31c603ac`).** Les six motifs gardent leurs 10 ou 11 niveaux ASTC, téléversés tels quels.

- Moteur : `mipmaps` forcé à faux pour toute texture compressée (`R:655-661`, appel `R:835`) ; l'extraction ne
  garde que le niveau 0 (`src/providers/lorcana/lorcanatcg/extract/textures.ts:60-76`). Sur GPU sans ASTC, la
  chaîne est régénérée par `generateMipmap` depuis le WebP (`R:671`), pas celle du client.
- Client : 10 à 11 niveaux sur SilverShine, SatinFoilNoise, SeaWavePattern, MagmaTexture, InkwashMask,
  VarnishShineBroad (§ 1.5), filtrage bilinéaire → mip le plus proche.
- Effet : sur mobile (ASTC), les motifs minifiés (MagmaTexture 1024² sur une vignette, SilverShine à l'échelle
  0.4) scintillent et sont plus contrastés que dans le client. Sans effet quand la texture est agrandie.

### B. Moyenne

**B1 — Alpha de carte supprimé. Fait (`90c5810a`).** Transcription : la réécriture est supprimée, le fragment sort son alpha
prémultiplié. Mesuré : `CardMasks.g` = 253 à 255 à l'intérieur, 0 dans les coins, un ou deux pixels de texture seulement sur
les bords. Constat d'origine : `restoreOpaqueFoilOutput` remplace la queue § 2.4 par `rgb` non multiplié et
`w = 1` (`R:204-215`), au motif d'un « α = 1/255 » que « le blit de l'app défait » (`R:195-203`). Faux : alpha =
`CardMasks.g` × alpha du Graphic, mélange prémultiplié standard (§ 1.3, § 2.4). Effet : coins et liseré opaques
(couleur du `_Motif` au lieu de transparent) ; visible partout où le DOM ne redécoupe pas la carte à l'identique.
La détection par la constante `0.00392156886` est une heuristique de forme.

**B2 — `_DeviceRotationDegrees` nourri par le cap boussole.** Moteur : `setDeviceRotationDegrees(deviceTilt.alpha)`
(`src/components/FoilCardImage.tsx:704-709`), `alpha` = cap 0..360 continu (`src/core/render/deviceTilt.ts:10-14`,
dont le commentaire affirme que l'app fait de même). Client : valeur issue de `DeviceRotation` /
`BucketRotationProvider` (§ 2.6), sens non attesté mais dont les noms décrivent l'orientation de l'appareil par
paliers. Effet sur mobile : la bande de brillance, le biseau du vernis et le gradient Satin pivotent quand
l'utilisateur tourne sur lui-même. Sur ordinateur : 0, comme le matériau.

**B3 — Finish du client absent. Fait (`0f99cc23`, puis `4d8b2db6`).** L'extraction sort les 4 frags, le matériau et la
texture. Le pack lisait encore « SatinShatteredGlass » comme un finish : les métadonnées énumèrent `ShatteredGlass` parmi les
couches (`Foil_TopLayer`), avec la seule paire `Satin_ShatteredGlass`, et le pack suit désormais cette paire. Constat
d'origine : `CardSatinShatteredGlassFoil` / `Shader Graphs/SatinShatteredGlass` (§ 1.4) :
ni frags, ni matériau, ni texture `ShatteredGlassPattern`. Les cartes de ce finish tombent sur un autre matériau ou
sur le CSS.

**B4 — Variante « second vernis » non reconnue. Fait (`36f04c3e`).** La liste est remplacée par le manifeste, où
`_SecondTopLayerMask` n'est gardé que si un fragment du matériau (frère compris) le lit. Constat d'origine : `ACTIVE_SECOND_TOP_LAYER_FRAGMENTS`
(`src/effects/lorcana/manifest.ts:58-67`) liste 4 frags TILT ; le disque en a **5** qui échantillonnent
`_SecondTopLayerMask`. Manque
`CardFoilLore___HOTFOILSURFACE_COLORRAINBOW___USESECONDTOPLAYER___VARNISHTYPE_HOTFOIL.frag` (et sa variante TIME),
soit le frère de `CardTinselChromeRainbowHotFoilMaterial` : une carte Tinsel à second masque reste sur la variante
à un seul vernis (`secondTopLayerFragment`, `manifest.ts:83-93`).

**B5 — Textures de rôle : pas de mips, wrap forcé. Bloqué : `Lorcana.TextureLoader` est natif, ses réglages restent non attestés.** `R:653-661` : `clamp` et pas de mip pour `art`, `foilMask`,
`varnishMask`, `secondVarnishMask`. Les fichiers servis font 1468×2048 (§ 1.5) et sont affichés bien plus petits :
minification en `LINEAR` sans mip, donc crénelage de l'illustration, du masque et surtout de la carte de normales
du vernis. Côté client les réglages des textures téléchargées (`Lorcana.TextureLoader`, `TexturePool`) sont **non
attestés** ; les échantillons embarqués sont en `repeat`, avec 1 ou 9 niveaux selon la carte. Le `clamp` lui-même
est sans conséquence mesurable (lecture en `uv` exact, § 2.7).

### C. Faible ou conditionnelle

**C1 — Réglages de sampler mal extraits. Fait (`7e23f5d5`).** `src/providers/lorcana/lorcanatcg/extract/unityNode.ts:99-108` lit
`textureSettings.wrapU` et `.aniso` ; les champs réels sont `wrapMode`/`wrapV` et `anisotropicFiltering`
(`node_modules/unityfs-js/unityfs/classes/texture2d/model.js:21-29`). Les deux lectures tombent donc toujours sur
leur valeur par défaut : `wrap = "repeat"` (juste par coïncidence, tout est en repeat) et `aniso = 1` (faux pour
`GlitterPattern`, 8 dans le client ; `M` dit `"aniso": 1`). `wrapV` n'est jamais lu.

**C2 — `aniso` jamais appliqué. Fait (`31c603ac`) ; `QualitySettings` reste non lu.** Aucune occurrence d'anisotropie dans `src/core/render/foil/`. Seule
`GlitterPattern` est concernée, et elle n'a qu'un niveau de mip ; l'effet réel dans le client dépend de
`QualitySettings.anisotropicFiltering` (non lu, **non attesté**).

**C3 — Textures par défaut des rôles. Fait (`31c603ac`) : lues dans `shaderProps.json`, blanches partout.** Unity : `"white"` pour toutes les propriétés. Moteur
(`R:435-451`) : `art` gris 128, `secondVarnishMask` noir, `foilMask` et `varnishMask` blancs. Écart pour `art` et
`secondVarnishMask`, visible seulement pendant le chargement ou si un fichier manque. Rappel : `_TopLayerMask` est
une carte de normales + couverture, un blanc y vaut « couverture totale, biseau (1,1) ».

**C4 — Variantes UI ignorées.** `UNITY_UI_CLIP_RECT` (fondu d'alpha au bord d'un `RectMask2D`) et
`UNITY_UI_ALPHACLIP` écartées à l'extraction (`src/lib/unity/lorcanaShader.ts:151-156`). Ne change que l'alpha en
bord de zone défilante.

**C5 — Couleur de sommet.** `vs_INTERP2 = vec4(1)` (`R:101`) : exact si le Graphic est blanc opaque (non
attesté). Un fondu d'apparition du client (alpha < 1) n'est pas reproduit.

**C6 — Origine du temps.** `_CosTime.w = cos(t)` avec `t` = secondes depuis le premier abonné à l'horloge partagée
(`src/core/render/foil/clock.ts:68-71`, `R:167-176`, `R:1213-1217`). Formule conforme ; seule la phase initiale
diffère de celle d'Unity, sans conséquence visuelle.

**C7 — Inclinaison CSS au repos.** En mode TIME le moteur penche aussi la carte en CSS
(`src/core/render/foil/idleLean.ts:44-81`, `src/components/FoilCardImage.tsx:570-575`). Comportement de la carte
au repos dans le client : **non attesté** (`TiltAnimationContainer`, `TILT_ANIMATION_SPEED` existent).

### D. Conforme (vérifié)

- **Uniformes** : chaque uniforme actif des 58 frags (hors `_Tilt`, `_CosTime`, `_DeviceRotationDegrees`) a une
  valeur dans `M` pour chaque matériau qui le référence, y compris les frères `USESECONDTOPLAYER` complétés par
  `texturesForSecondTopLayer` (`src/effects/lorcana/manifest.ts:99-115`). Audit : 0 manquant. `bindStaticUniforms`
  les pose par réflexion (`R:1067-1090`).
- **Varyings** : `vs_INTERP0.xy = uv` suffit (jamais `.zw`) ; aucun autre varying lu.
- **Espace colorimétrique** : `linearOutput` n'est posé que pour un autre pack
  (`src/effects/pokemon/materials.ts:442`) ; Lorcana reste en RGBA8 brut sans encodage
  (`src/core/render/foil/capabilities.ts:171-182`, `R:1311-1313`), décodage `colorSpaceConversion: "none"`
  (`src/core/render/foil/cache.ts:107-111`). Cohérent avec un projet Gamma.
- **Wrap / filtre des textures de pack** : `repeat` + bilinéaire, `LINEAR_MIPMAP_NEAREST` quand il y a des mips
  (`R:406-417`) = filtrage bilinéaire d'Unity.
- **Mode au repos** : TIME par défaut des deux côtés (`R:562` ; mot-clé sérialisé).
- **Formule TIME** : `_TimeFactor` du matériau × `cos(t)`.
- **Orientation** : `flipY` au décodage (`cache.ts:109`) pour l'origine UV bas-gauche.
- **Réécritures sans objet pour ce pack** : `aspectCorrectSquareMotifUv`, `alignFragmentVaryings`,
  `packFrostEffectsLayers`, `encodeLinearFoilOutput` ne trouvent aucune de leurs cibles dans les 58 frags.

---

## 4. Piloté par les données contre codé en dur

### Piloté par les données (du client)

- Fragments verbatim, choix TILT/TIME par nom de fichier (`M.<mat>.fragment` / `fragmentTime`).
- Flottants, vecteurs et couleurs de matériau (`M.<mat>.floats`, `.colors`), arrondis à 1e-6
  (`src/providers/lorcana/lorcanatcg/extract/materials.ts:173-188`).
- Liaisons de texture, wrap, filtre, présence de mips, sidecar ASTC (`M.<mat>.textures`).
- Uniformes posés par réflexion du programme (`R:1027-1112`), samplers triés par nom (`R:1114-1140`).
- Masques et couleurs par carte depuis le catalogue (`src/effects/lorcana/packAssets.ts:73-101`).

### Codé en dur dans `src/core/` pour ce jeu

| Où                                                     | Quoi                                                                                      |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| `R:1034-1043`, `R:1165-1174`, `R:1187`, `R:1226-1228`  | noms `_Tilt` et `_DeviceRotationDegrees` (propriétés des scripts Lorcana), pilotes dédiés |
| `R:100-101`, commentaire `R:79`                        | varyings `vs_INTERP0` / `vs_INTERP2` et leur contenu supposé                              |
| `src/core/render/foil/backend.ts:74-79`, `R:1045-1065` | noms `_HotFoilColor`, `_SecondHotFoilColor` (règle de repli retirée, écart A1)            |
| `src/core/render/foil/leanPolicy.ts:16`, `:65-74`      | `FOIL_DUAL_FRAG_TIME_FACTOR = 0.4`, amplitude du tilt tirée de `_TimeFactor` (écart A2)   |
| `R:435-451`                                            | couleurs de repli par rôle                                                                |
| `R:653-661`                                            | `clamp` et absence de mips pour tout rôle                                                 |
| `R:558-562`, `R:1391-1394`                             | commentaires nommant le jeu                                                               |

### Codé en dur dans le pack ou l'extraction

| Où                                                            | Quoi                                                                                                  |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `src/lib/unity/lorcanaShader.ts:151-156`                      | rejet des variantes `UNITY_UI_*`                                                                      |
| `src/providers/lorcana/lorcanatcg/extract/materials.ts:11-17` | table propriété → rôle (`_Motif`, `_MotifMask`, `_TopLayerMask`, `_SecondTopLayerMask`, `_NormalMap`) |
| `…/extract/materials.ts:114-127`, `:160-171`                  | union des uniformes du frère `USESECONDTOPLAYER`, don de `DistortionTex`                              |
| `…/extract/unityNode.ts:99-108`                               | noms de champs de sampler erronés (écart C1)                                                          |
| `…/extract/shaders.ts:24`                                     | compte attendu de 58 frags                                                                            |
| `src/effects/lorcana/manifest.ts:74-75`                       | GUID du second `DistortionTex`                                                                        |
| `src/effects/lorcana/manifest.ts:38-44`, `:146-151`           | retrait du second masque fantôme, repli de `_SecondHotFoilColor`                                      |
| `src/effects/lorcana/resolveMaterial.ts:6-15`, `:25-29`       | suffixes de vernis, alias `VertWave` → `VerticalWave`                                                 |

---

## 5. Non attesté

1. Plage, signe, axes et lissage de `_Tilt` ; valeurs de `TILT_ANIMATION_SPEED`, `GYRO_ROTATION_SPEED`,
   `SMOOTH_TIME` (candidats 1.5 / 0.5 / 0.1 par ordre dans le blob, non prouvés).
2. `_Tilt` posé en global ou par matériau.
3. Condition exacte de bascule TIME → TILT.
4. Sens de `_DeviceRotationDegrees` (orientation par paliers supposée d'après les noms de classes).
5. UV0 du Graphic (0..1 sur la carte) et couleur de sommet (blanc opaque).
6. Réglages des textures de carte téléchargées à l'exécution (wrap, mips, filtre, taille).
7. `QualitySettings.anisotropicFiltering`.
8. Comportement de la carte au repos dans le client (animation d'inclinaison).
9. Nom du champ à l'offset 0x104 de PlayerSettings (`m_ActiveColorSpace = 0`) : identifié par position et
   corroboré par les frags, sans typetree.
10. Contenu compilé de `SatinShatteredGlass` (blobs présents, non analysés ici).
11. Usage réel des variantes `UNITY_UI_CLIP_RECT` / `ALPHACLIP` dans les écrans de collection.
