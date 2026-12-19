# Fusion World — rendu foil du client Unity (`Frost/Card`) contre le moteur WebGL

Constat du 2026-12-16, en lecture seule. Chaque affirmation cite un fichier:ligne du dépôt, une clé JSON, ou un objet Unity du client posé sous
`data/dragonball/fw/staging/xsolla/game/DBSCGFW.app/Contents/Resources/Data/` (abrégé `Data/`).
Les objets Unity ont été relus avec `src/lib/unity/loadUnityFs.ts` + `metalBlob.ts` par un script jetable
(`/private/tmp/claude-1750933457/s/532728785576/scratchpad/fw/dump.ts`, sorties dans `/private/tmp/claude-1750933457/s/532728785576/scratchpad/fw/out/`).
Les références « segment N » désignent le N-ième segment du blob Metal décompressé de `Frost/Card`
(même découpage que `metalSourcesFromBlob`, `src/lib/unity/metalBlob.ts:25-49`).

Chemins du dépôt relatifs à `/Users/clement.moine/Library/CloudStorage/SynologyDrive-Clément/Projets/Personnel/Web/Placarr/`.
`FrostCard.frag` = `data/dragonball/fw/foil/shaders/FrostCard.frag`.

« Non attesté » = je n'ai pas pu le prouver avec ce qui est sur disque. Rien n'a été rendu ni comparé à l'écran : tous les écarts ci-dessous sont établis par lecture du code et des dumps, pas par mesure de pixels.

---

## 0. Les six écarts qui comptent

1. **Varyings permutés. Fait (`556cb933`)** : le client envoie `INTERP1` = position monde et `INTERP2` = normale monde ; notre adaptation branche `INTERP1` sur la normale et `INTERP2` sur la position. Tout le holo (vecteur de vue, réflexion, décalage arc-en-ciel) est calculé avec une « normale » qui est la position du pixel. (§3.1)
2. **Temps 20 fois trop lent. Fait (`556cb933`)** : le shader lit `_TimeParameters.x` (secondes) ; l'adaptation le renomme `_Time` et le moteur y met `t/20`. Défilement des EffectsLayers, balayage du foil, bruit : tout tourne à 1/20 de la vitesse du client. (§3.2)
3. **Réflexion d'environnement supprimée** : le cubemap `DogCubemap`, échantillonné deux fois (reflet holo, couleur du foil doré), est remplacé par la constante `vec4(1.0)`. C'est le seul terme du foil doré qui dépend de l'inclinaison. (§3.3)
4. **Ordre des couches changé** : la plaque de texte est liée à `_CharaTex` (sous le holo) au lieu de `_Frame2Tex` (au-dessus du holo) ; `FrameTex` z=2, disque de coût et pastille sont recollés côté CPU dans cette même plaque. (§3.4)
5. **Espace colorimétrique** : le projet client est en Linear selon tous les indices ; notre pack ne pose pas `linearOutput`, donc textures sRGB échantillonnées brutes, constantes linéaires du shader, sortie non encodée. (§3.5)
6. **Matériaux écrits à la main** : les recettes ne sont pas lues du dump ; le matériau par print n'est conservé que pour cinq champs ; le choix du finish se fait sur le nom du dossier. (§4)

---

## 1. Inventaire

### 1.1 Versions, pipeline, espace colorimétrique

| Fait                                | Valeur                                                                | Preuve                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------- | --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unity                               | **2022.3.62f2** (build `7670c08855a9`)                                | en-tête de `Data/globalgamemanagers` (chaîne à l'offset 0x30) ; en-tête UnityFS de `packdata_assets_shader.bundle` (`UnityFS … 5.x.x 2022.3.62f2`) ; `Contents/Info.plist` → `CFBundleGetInfoString`, `UnityBuildNumber`                                                                                                                                                                                                                                                                                                                                                                                                          |
| Version de l'app                    | 14.0.2                                                                | `Contents/Info.plist` → `CFBundleShortVersionString`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Build CDN                           | `version` **98**, `buildId` 16741                                     | `data/dragonball/fw/staging/xsolla/version.json`. `docs/fusion_world_digital.md:114` dit encore « Build 97 » : périmé                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Pipeline                            | **URP**, Shader Graph, cible **Unlit**                                | `Frost/Card` → `m_ParsedForm.m_SubShaders[0].m_Tags` : `RenderPipeline=UniversalPipeline`, `ShaderGraphShader=true`, `ShaderGraphTargetId=UniversalUnlitSubTarget`, `UniversalMaterialType=Unlit` ; passe 0 nommée `Universal Forward` ; chaîne `UnityEngine.Rendering.Universal.UniversalRenderPipeline` dans `globalgamemanagers`                                                                                                                                                                                                                                                                                               |
| Éclairage                           | aucun (`lighting: false`, Unlit)                                      | `m_SubShaders[0].m_Passes[0].m_State.lighting` ; aucun uniforme de lumière lu dans le corps du fragment                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `PlayerSettings.m_ActiveColorSpace` | **non attesté** (typetree absent de `globalgamemanagers`, non décodé) | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Espace colorimétrique, indices      | **Linear**, par trois indices concordants                             | (a) les constantes de couleur du fragment, repassées en sRGB, tombent sur des entiers 8 bits exacts : `vec3(0.558340371, 0.0528606661, 0.0843762085)` → (197, 65, 82), `vec3(0.0930589736, 0.181164205, 0.450785816)` → (86, 118, 179), `vec3(0.686685324, 0.270497859, 0.0)` → (216, 142, 0) (`FrostCard.frag:975-979`) : Shader Graph ne convertit ses couleurs que dans un projet Linear ; (b) luminance `vec3(0.212672904, 0.715152204, 0.0721750036)` (`FrostCard.frag:1949`) = poids linéaires d'Unity ; (c) textures marquées `m_ColorSpace: 1` (sRGB) pour les faces et `0` pour les cartes de normales `HoloMap*` (§1.5) |
| HDR écran                           | désactivé                                                             | `Data/boot.config` → `hdr-display-enabled=0`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

### 1.2 Le shader `Frost/Card` : passes et variantes

`packdata_assets_shader.bundle` contient 94 `Shader`, 104 `Material`, 16 `Texture2D`, 2 `Cubemap` (comptage par `classID`).
`Frost/Card` : une seule plateforme (`platforms: [14]`, Metal), un blob de 3 876 700 octets, **120 segments**, dont **82 fragments et 16 vertex**.

Les 82 fragments ne sont pas 82 variantes du rendu de carte. Ils se répartissent sur quatre passes (`m_SubShaders[0].m_Passes`) :

| Passe                          | Fragments | Segments  |
| ------------------------------ | --------- | --------- |
| `Universal Forward` (le rendu) | **25**    | 26 à 50   |
| `DepthOnly`                    | 16        | 54 à 69   |
| `DepthNormalsOnly`             | 25        | 70 à 94   |
| `ShadowCaster`                 | 16        | 104 à 119 |

Mots-clés (`m_KeywordNames`, index) : 13 `ARTWORK_ON`, 14 à 20 `EFFECTS_LAYER_COUNT_ZERO…SIX`, 26 `_SURFACE_TYPE_TRANSPARENT`, 30 `_ALPHATEST_ON`.

Les 25 variantes de la passe Forward (`progFragment.m_PlayerSubPrograms`, `m_BlobIndex` → `m_KeywordIndices`) :

| Segments    | Mots-clés                                                                       | Extrait ?                        |
| ----------- | ------------------------------------------------------------------------------- | -------------------------------- |
| 26          | `COUNT_ZERO` seul (sans `ARTWORK_ON`, 20 Ko)                                    | non                              |
| 27 à 33     | `ARTWORK_ON` + `COUNT_ZERO…SIX` (opaque, sans alpha test)                       | non                              |
| 34          | `ARTWORK_ON` + `COUNT_ZERO` + `_SURFACE_TYPE_TRANSPARENT`                       | non                              |
| 35          | `COUNT_ZERO` + `_ALPHATEST_ON` (sans `ARTWORK_ON`)                              | non                              |
| **36 à 42** | **`ARTWORK_ON` + `COUNT_ZERO…SIX` + `_ALPHATEST_ON`**                           | **oui : ce sont les 7 fichiers** |
| 43          | `COUNT_ZERO` + `_SURFACE_TYPE_TRANSPARENT` + `_ALPHATEST_ON`                    | non                              |
| 44 à 50     | `ARTWORK_ON` + `COUNT_ZERO…SIX` + `_SURFACE_TYPE_TRANSPARENT` + `_ALPHATEST_ON` | non                              |

Les 8 `.frag` sur disque sont 7 programmes distincts : `FrostCard.frag` et `FrostCard__ARTWORK_ON__EFFECTS_LAYER_COUNT_ZERO.frag` sont le même texte (`src/lib/unity/frostCardExtract.ts:77-86`).
Le segment retenu est choisi par longueur de source (`scoreVariant`, `frostCardExtract.ts:15-27`), pas par mots-clés. Le résultat est le bon par chance d'égalité : les segments 36 et 44 ont la même longueur de source, le premier gagne (`score > bestScore`, `frostCardExtract.ts:56`). J'ai vérifié que `FrostCard.frag` se termine comme le segment 36 (`SV_Target0.w = … : 1.0`) et non comme le 44 (`… : u_xlat0.x`).
Le nom de fichier omet `_ALPHATEST_ON` alors que la variante le porte.

Les cinq matériaux de `card_materials` déclarent tous `m_ValidKeywords = [ARTWORK_ON, EFFECTS_LAYER_COUNT_{ZERO|ONE}, _ALPHATEST_ON]` : la famille extraite (36 à 42) est donc celle que ces matériaux utilisent. Les 18 autres variantes Forward manquent ; je n'ai trouvé aucun matériau qui les demande dans les deux bundles lus (les 2 922 bundles de cartes n'ont pas été balayés : **non attesté** pour eux).

### 1.3 Le vertex shader du client

Il n'est **pas extrait** par le dépôt (`frostCardExtract.ts:45-47` ne garde que `stage === "fragment"`), mais il est lisible dans le blob : segments 1 à 8 pour la passe Forward, tous identiques au mot-clé près.

Entrées : `POSITION0` (float3), `NORMAL0` (float3), `TEXCOORD0` (float4). Pas de tangente, pas de couleur de sommet, pas d'UV secondaire.

Sorties, lues dans le segment 2 :

| Varying            | Valeur exacte                                                             |
| ------------------ | ------------------------------------------------------------------------- |
| `mtl_Position`     | `unity_MatrixVP * (unity_ObjectToWorld * POSITION0)`                      |
| `INTERP0` (float4) | `TEXCOORD0` tel quel (UV du maillage, sans `_ST`)                         |
| `INTERP1` (float3) | **position monde** : `unity_ObjectToWorld * POSITION0`                    |
| `INTERP2` (float3) | **normale monde normalisée** : `normalize(NORMAL0 · unity_WorldToObject)` |

Le fragment les relit ainsi (segment 36, équivalent `FrostCard.frag:325-336`) : `normalize(INTERP2)` sert de normale `N` ; `normalize(_WorldSpaceCameraPos - INTERP1)` sert de vecteur de vue `V` quand `unity_OrthoParams.w == 0`, sinon `V` = troisième ligne de `unity_MatrixV`.

Le maillage de la carte (orientation de la face en espace objet, étendue des UV) : **non attesté**, je n'ai pas cherché d'objet `Mesh`. Seul indice : le fragment construit une direction fixe en espace objet `(0.35, -0.35, 0.85)` (`FrostCard.frag:493-499`), ce qui suggère une face tournée vers +Z objet.

### 1.4 Les matériaux de `packdata_assets_card_materials.bundle`

5 `Material`, 24 `Texture2D`. Tous pointent le même shader (`m_Shader.m_PathID = -1505224647521856919`, fichier externe 1), `m_CustomRenderQueue: 2450`, `stringTagMap: RenderType=TransparentCutout`.
État de rendu commun (`m_Floats` de `Card Foil_holo`) : `_Surface 0`, `_SrcBlend 1`, `_DstBlend 0` (pas de mélange), `_ZWrite 1`, `_ZTest 4`, `_Cull 2`, `_AlphaClip 1`, `_AlphaToMask 1`, `_Alpha 1`.

Valeurs qui diffèrent des défauts du shader (`m_PropInfo.m_Props`) et textures liées :

| Matériau                   | Mots-clés COUNT | Floats ≠ défaut                                                                                                                                                                                                                                                                                                 | Textures liées (les autres sont à `m_PathID 0`)                                                                                                                                                                                                                                                                                               |
| -------------------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Card`                     | ZERO            | `_UseFront 1`, `_UseMainTex 0`, `_BackgroundOpacity 1`, `_HoloReflectionPower 2`, `_HoloReflectionMultiplier 0.5`, `_RainbowScale 4`, `_Screen_Mask 0`, `_TeleportThreshold 0`                                                                                                                                  | `_FrontTex` (externe), `_HoloMap` = `HoloMap` du bundle shader, `_RainbowTexture` = `HoloRainbow` du bundle shader                                                                                                                                                                                                                            |
| `Card Variant dummy`       | ZERO            | identique à `Card`                                                                                                                                                                                                                                                                                              | identique à `Card`                                                                                                                                                                                                                                                                                                                            |
| `Card Foil_holo`           | ZERO            | `_HoloFoilEnabled 1`, `_FoilType 2`, `_FoilShadow 1`, `_ShowMiddleTex 1`, `_UseFrame 1`, `_UseFrame2 1`, `_UseFront 1`, `_UseMainTex 0`, `_BackgroundOpacity 1`, `_HoloReflectionMultiplier 0.3`, `_RainbowColorMultiplier 2`, `_RainbowScale 2`, `_EffectsLayer1Rotation 0.5`, `_EffectsLayer1Color (0,0,0,0)` | `_FrontTex` = `ST01-004_PARA_Back`, `_MiddleTex` = `ST01-004_PARA_Front`, `_Frame2Tex` = `ST01-004_PARA_Text_En`, `_FrameTex` (externe), `_FoilMask` = `ST01-004_PARA_Foil_En`, `_HoloMask` = `ST01-004_PARA_Holo`, `_HoloMap` = `HoloMap` **de card_materials** (256×256), `_RainbowTexture` = `HoloRainbow` **de card_materials** (256×256) |
| `Card Tabac_holo`          | ONE             | `_HoloFoilEnabled 1`, `_BackgroundOpacity 0.8`, `_HoloReflectionMultiplier 1`, `_RainbowColorMultiplier 2`, `_RainbowScale 2`, `_EffectsLayer1MotionSpeed 3`, `_UseFrame 1`, `_UseFrame2 1`, `_UseFront 1`, `_UseMainTex 0`, `_EffectsLayer1Color (0.6132, 0.6132, 0.6132, 0.5098)`                             | `_FrontTex` = `ST01-020_Card`, `_Frame2Tex` = `ST01-020_PARA_HOLO_Text_En`, `_FrameTex` (externe), `_HoloMask` = `Tabac_Holo`, `_HoloMap` = `HoloMap_main2`, `_RainbowTexture` = `Rainbow`, `_EffectsLayer1Tex` = `uv_pattern00` (premiumtex), `_EffectsLayer1Motion` = `ef_mask01`                                                           |
| `Card Variant Energy_holo` | ZERO            | `_HoloFoilEnabled 1`, `_ShowMiddleTex 1`, `_BackgroundOpacity 1`, `_HoloReflectionPower 2`, `_HoloReflectionMultiplier 0.5`, `_RainbowColorMultiplier 2`, `_RainbowScale 4`, `_UseFrame 1`, `_UseFrame2 1`, `_UseFront 1`, `_UseMainTex 0`                                                                      | `_FrontTex` = `E-106_PARA_Back`, `_MiddleTex` = `E-106_PARA_Front`, `_Frame2Tex` = `E-106_PARA_Text_En`, `_FrameTex` (externe), `_HoloMask` = `FW_E-106_PARA_Holo`, `_HoloMap` = `Energy_holo_map`, `_RainbowTexture` = `Energy_holo_Texture`                                                                                                 |

Dans les cinq : `_UseChara 0`, `_UseCostNumberTex 0`, `_CharaTex` et `_CostNumberTex` non liés, `_MainTex` et `_MasksTex` non liés.
Trois textures sont imposées par le shader lui-même (`m_NonModifiableTextures`) et reprises dans chaque matériau :
`_CubemapAsset_e260c396…_Out_0_Cubemap` = `DogCubemap`, `_Texture2DAsset_32da5d23…` = `CardHologram`, `_Texture2DAsset_461be14e…` = texture externe (`m_FileID 2`, nom **non attesté** ; c'est l'atlas 4×4 lu dans le bloc de coût, `FrostCard.frag:748-758`).

### 1.5 Textures partagées et réglages Unity

Codes : `m_TextureFormat` 10 = DXT1, 12 = DXT5, 25 = BC7, 4 = RGBA32 ; `m_FilterMode 1` = bilinéaire ; `m_WrapU 0` = Repeat, `1` = Clamp ; `m_ColorSpace 1` = sRGB, `0` = linéaire ; `m_LightmapFormat 3` = carte de normales.

`packdata_assets_shader.bundle` :

| Texture                | Taille   | Format | Mips | sRGB | Wrap   | Aniso | Note                     |
| ---------------------- | -------- | ------ | ---- | ---- | ------ | ----- | ------------------------ |
| `HoloMap`              | 512×512  | DXT5   | 10   | non  | Repeat | 2     | carte de normales        |
| `HoloMap_PARA`         | 512×512  | DXT5   | 10   | non  | Repeat | 2     | carte de normales        |
| `HoloRainbow`          | 128×128  | DXT1   | 1    | oui  | Repeat | 2     |                          |
| `PakipakiFoil`         | 512×1024 | DXT5   | 1    | oui  | Repeat | 2     |                          |
| `CardHologram`         | 512×1024 | BC7    | 1    | oui  | Repeat | 2     | texture inline du shader |
| `CardFrameMask`        | 512×512  | DXT5   | 10   | oui  | Repeat | 2     |                          |
| `DogCubemap` (Cubemap) | 1024     | DXT1   | 11   | oui  | Clamp  | 2     | cubemap inline du shader |

`packdata_assets_card_materials.bundle` : `HoloMap` 256×256 DXT5 9 mips linéaire normales ; `HoloRainbow` 256×256 DXT1 9 mips sRGB ; `HoloMap_main` 512×1024, `HoloMap_main2` 869×1213 RGBA32, `HoloMap_main3` 512×512, `Energy_holo_map` 512×1024 : tous linéaires, normales, 10 ou 11 mips ; `Rainbow` 128×128 DXT1 8 mips ; `Energy_holo_Texture` 512×512 DXT1 10 mips ; `Tabac_Holo`, `ST01-004_PARA_Holo`, `FW_E-106_PARA_Holo`, `ST01-004_PARA_Foil_En` 512×1024 DXT1 11 mips sRGB ; `ef_mask01` 512×1024 DXT5 11 mips. Tous en Repeat sauf `E-106_PARA_Front`, `E-106_PARA_Text_En`, `FW_E-106_PARA_Holo` (Clamp). Bilinéaire, aniso 2, `m_MipBias 0` partout.

`packdata_assets_card_premiumtex.bundle` (39 textures `uv_*`, `ef_*`) : DXT1 sauf `ef_flash01` et `uv_line2` (DXT5), sRGB, Repeat, bilinéaire, aniso 2, 7 à 11 mips. **`m_MipBias -0.5`** sur 21 d'entre elles (`uv_shine`, `uv_line_rainbow`, `uv_pattern00`, `ef_flash01`, `ef_ocian`…), `0` sur les autres.

Attention : il existe **deux** `HoloMap` et **deux** `HoloRainbow` de tailles différentes (bundle shader et bundle card_materials). `Card Foil_holo` lie ceux de card_materials ; `Card` lie ceux du bundle shader.

**Ces réglages de texture ne commandent presque rien** : le fragment n'utilise l'échantillonneur de la texture que pour `_HoloMap`, `_DistortionTexture` et `_DistortionMask`. Tout le reste passe par des échantillonneurs inline du shader (§2.6).

---

## 2. Modèle du rendu `Frost/Card` (variante `ARTWORK_ON + _ALPHATEST_ON`)

Lignes de `FrostCard.frag`, sauf mention « segment 36/37 » quand la traduction a perdu l'information.

### 2.1 Ordre exact des couches

1. **Main** : `_MainTex` à `uv * _MainTex_ST`, mis à zéro si `_UseMainTex == 0` (`:345-346`, `:379-380`).
2. **Distorsion d'UV** : deux échantillons de `_DistortionTexture` défilant avec le temps, pondérés par `_DistortionMask.xy`, canaux choisis par `_DistortionChannels` ; décale l'UV de Front, Middle et Chara (`:347-362`).
3. **Front** : `_FrontTex` à l'UV distordu, zéro si `_UseFront == 0`, posé « over » sur Main (`:363-387`).
4. **Frame z=0** : `_FrameTex` (tableau, tranche 0), seuil alpha `>= 0.001`, « over » (`:406-416`).
5. **Middle** : `_MiddleTex`, zéro si `_ShowMiddleTex == 0`, « over » (`:388-405`, `:417-421`).
6. **Frame z=2** : `_FrameTex` tranche 2, « over » (`:422-432`).
   Les étapes 4 et 6 ne sont gardées que si `_UseFrame != 0` ; sinon le résultat est Front + Middle seuls (`:433-436`).
7. **Chara** : `_CharaTex`, zéro si `_UseChara == 0`, « over » (`:437-457`).
8. **EffectsLayers 1…N** (variantes COUNT ≥ 1) : additifs, juste après Chara et **avant** le holo (segment 37, lignes 506-531).
9. **Holo** si `_HoloFoilEnabled != 0` (`:458-673`).
10. **Frame2** : `_Frame2Tex`, « over », si `_UseFrame2 != 0` (`:674-694`). C'est le slot de la plaque de texte dans tous les matériaux du dump.
11. **Coût** : `_CostNumberTex` si `_UseCostNumberTex`, puis disques de coût procéduraux pilotés par `_ColorCost`, `_TotalCost`, `_TotalCostColor`, avec l'atlas inline `_Texture2DAsset_461be…` (`:695-1239`).
12. **Foil estampé** si `_FoilType != 0` (`:1240-1811`).
13. **Hologramme de championnat** si `_ChampionshipHologram != 0`, avec `CardHologram` (`:1812-1947`).
14. **Finition** : désaturation à 0,85 (`:1949-1951`), teinte `_FrameColor` pondérée par `_MasksTex.x` (`:1948`, `:1952-1954`), `* _Color` (`:1955`), vignette si `_Vignette` (`:1956-1965`), téléportation, niveaux de gris si `_GrayScale`, pulsation rouge si `_Alert` (`:2356-2359`).
15. **Alpha** (§2.7).

### 2.2 Le holo, d'où vient l'angle

Trois termes s'additionnent dans l'UV de `_RainbowTexture` (`:458-508`) :

- **La carte de normales** `_HoloMap` : `xy` décompressé depuis `.xyw` avec `x *= w` (`:458-460`).
- **Le temps** : `atan2(_SinTime.y, _CosTime.y)`, soit `t/4` replié sur ±π, multiplié par `1/2π` (`:461-489`). Le motif arc-en-ciel se décale donc d'une unité d'UV toutes les 25 s environ, **carte immobile**. La composante `.z` (`t/2`) est calculée puis jamais utilisée.
- **La vue** : `R = reflect(-V, N)`, puis `V * R - L` (produit composante par composante), où `L = normalize(ObjectToWorld * (0.35, -0.35, 0.85))` ; le tout ramené en espace objet par `unity_WorldToObject`, normalisé, et ses `xy` ajoutés (`:490-506`).

Puis `* _RainbowScale` et `textureLod(_RainbowTexture, uv, 0.0)` (`:507-508`).

S'y ajoute un **reflet d'environnement** : normale bruitée (bruit de valeur à 800, 400 et 200 cellules), réflexion, échantillon du cubemap au niveau 4, plus grand canal, élevé à `_HoloReflectionPower`, moins 0,5, fois `_HoloReflectionMultiplier` (`:509-639` ; l'échantillon lui-même, segment 36 ligne 658).

Composition (`:640-673`) : `_BackgroundOpacity` dose entre « face multipliée par la luminance du holo » et le holo seul ; `_HoloMask.x` est **inversé** (`1 - x`) et multiplié par `_ForegroundOpacity` pour rendre la face là où le masque est blanc ; l'arc-en-ciel est multiplié par `_RainbowColorMultiplier` puis par 0,66342.

**Ce qui pilote l'inclinaison dans le client** : uniquement la géométrie réelle de la carte, par `unity_ObjectToWorld`, `unity_WorldToObject`, `_WorldSpaceCameraPos` et les varyings du VS. Il n'existe **aucun uniforme d'inclinaison** dans `UnityPerMaterial` (liste complète : segment 36, struct `UnityPerMaterial_Type`) ni dans `FGlobals`. Quel script fait tourner la carte, avec quelle amplitude, et si la caméra est perspective ou orthographique : **non attesté** (code IL2CPP non lu).

### 2.3 Rôle des propriétés

| Propriété                                                                                                  | Rôle                                                                                     | Lignes                                     |
| ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------ |
| `_UseMainTex`, `_UseFront`, `_ShowMiddleTex`, `_UseChara`                                                  | mettent à zéro l'échantillon de la couche                                                | `:379-382`, `:404-405`, `:453`             |
| `_UseFrame`                                                                                                | choisit la pile avec ou sans les deux tranches de `_FrameTex`                            | `:436`                                     |
| `_UseFrame2`, `_UseCostNumberTex`                                                                          | activent Frame2 et CostNumber ; `_UseFrame2` active aussi le bloc de coût                | `:693-696`, `:717-718`                     |
| `_HoloFoilEnabled`                                                                                         | active tout le bloc holo                                                                 | `:672-673`                                 |
| `_HoloMask`                                                                                                | où le holo se voit (sombre = holo fort)                                                  | `:660-665`                                 |
| `_BackgroundOpacity`, `_ForegroundOpacity`                                                                 | dosage holo / face                                                                       | `:642-644`, `:662-665`                     |
| `_RainbowScale`, `_RainbowColorMultiplier`                                                                 | échelle d'UV et gain de l'arc-en-ciel                                                    | `:507`, `:666`                             |
| `_HoloReflectionPower`, `_HoloReflectionMultiplier`                                                        | courbe et gain du reflet d'environnement                                                 | `:636-639`                                 |
| `_FoilType`                                                                                                | `!= 0` active l'estampe ; `[2, 4]` et `>= 5.5` choisissent des branches de couleur       | `:697-699`, `:1235`, `:1786`, `:1808-1809` |
| `_FoilMask`                                                                                                | `.z` = phase du balayage animé ; `.x` ou `.y` relus à un UV décalé = ombre               | `:1750-1755`, `:1798-1807`                 |
| `_FoilShadow`                                                                                              | active l'ombre du foil                                                                   | `:672`, `:1807`                            |
| `_FoilAnimationType`, `_FoilAnimationSpeed`, `_FoilAnimationThickness`                                     | `Type > 0` : vitesse et épaisseur du matériau ; sinon 0,75 et −0,3 codés dans le shader  | `:1240-1241`, `:1734`, `:1756`             |
| `_FoilPakipaki`                                                                                            | ajoute un terme de bruit et divise l'or par deux                                         | `:1732-1733`, `:1781`                      |
| `_ChampionshipHologram`, `_ChampionshipHologramPosition`                                                   | hologramme losange avec `CardHologram.yz`                                                | `:1903-1947`                               |
| `_EffectsLayerSolo`                                                                                        | 0 ou 1 : garde la couche 1                                                               | segment 37, lignes 506-507                 |
| `_EffectsLayerN{Pivot,Scale,Position,Rotation}`                                                            | UV de la plaque quand `MotionSpeed == 0` ; la rotation est `temps * Rotation`            | segment 37, lignes 509-521                 |
| `_EffectsLayerNMotion`, `MotionSpeed`                                                                      | `Motion.xy` = UV de la plaque, `y` défilé par le temps ; `Motion.w` = poids de la couche | segment 37, lignes 522-526                 |
| `_EffectsLayerN{Color,ColorMultiplier}`                                                                    | teinte, alpha et gain ; résultat plafonné à 5, ajouté                                    | segment 37, lignes 527-531                 |
| `_MasksTex`, `_FrameColor`, `_Color`                                                                       | teinte finale                                                                            | `:1948-1955`                               |
| `_Alpha`, `_Dissolve*`, `_Teleport*`, `_ScreenEdgeFade`, `_Screen_Mask`, `_MaskRect`, `_UseLeaderIconMask` | alpha de sortie                                                                          | `:2484-2533`                               |

`_Gloss`, `_FrameColor2`, `_DissolveEmissionColor` sont déclarés mais jamais lus dans le corps.

### 2.4 Dépendance au temps

Le client lit `_TimeParameters.x`, c'est-à-dire **le temps en secondes** (URP : `_TimeParameters = (t, sin t, cos t, 0)`). Preuve : struct `FGlobals_Type` du segment 36 (`float4 _TimeParameters;`, pas de `_Time`).

| Usage                                  | Expression du client                                                        | Lignes                           |
| -------------------------------------- | --------------------------------------------------------------------------- | -------------------------------- |
| Pulsation d'alerte                     | `sin(5 t)`                                                                  | `:342-344`                       |
| Distorsion                             | `t * _DistortionSpeed`                                                      | `:349`                           |
| EffectsLayers (défilement et rotation) | `0.05 t * MotionSpeed`, `0.05 t * Rotation`                                 | segment 37, lignes 391, 512, 523 |
| Dérive du bruit du foil                | `0.2 t`                                                                     | `:1242`                          |
| Balayage du foil                       | `fract(vitesse * t)`, vitesse 0,75 par défaut : une passe toutes les 1,33 s | `:1751-1752`, `:1765`            |
| Bruit de téléportation                 | `t`                                                                         | `:2038`                          |
| Décalage du holo                       | `_SinTime.y`, `_CosTime.y` (`t/4`)                                          | `:461-489`                       |

### 2.5 Lumière, gamma

Aucune lumière de scène : cible Unlit, `lighting: false`. La seule « lumière » est la direction objet fixe `(0.35, -0.35, 0.85)` du bloc holo et le cubemap `DogCubemap`.
Le fragment ne contient aucune conversion gamma : il suppose des textures décodées en linéaire par le GPU et un framebuffer qui encode. L'encodage réel de la cible du client : **non attesté** directement (voir §1.1).

### 2.6 Échantillonneurs, mips, wrap

Lus dans les segments 36 et 37 (la traduction GLSL perd le nom de l'échantillonneur) :

| Texture                                                                                                         | Échantillonneur                                                          | LOD                                                |
| --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------- |
| `_MainTex`, `_MasksTex`, `_LeaderIconMask`                                                                      | `SamplerState_Linear_Clamp_Aniso2`                                       | automatique + `_GlobalMipBias.x`                   |
| `_FrontTex`, `_MiddleTex`, `_CharaTex`, `_Frame2Tex`, `_CostNumberTex`, `_HoloMask`, `_FoilMask`, atlas `461be` | `SamplerState_Linear_Clamp_Aniso2`                                       | **explicite** : `max(0, min(lod, mips − 1) − 1.5)` |
| `_FrameTex` (tableau, `round(z)`)                                                                               | `SamplerState_Linear_Clamp_Aniso2`                                       | explicite, celui de Front puis de Middle           |
| `_HoloMap`                                                                                                      | `sampler_HoloMap` : réglages de la texture (Repeat, bilinéaire, aniso 2) | automatique + biais                                |
| `_RainbowTexture`                                                                                               | `SamplerState_Linear_Repeat`                                             | niveau 0                                           |
| `_EffectsLayerNTex`                                                                                             | `SamplerState_Linear_Repeat`                                             | niveau 0                                           |
| `_EffectsLayerNMotion`                                                                                          | `SamplerState_Linear_Clamp`                                              | niveau 0                                           |
| `DogCubemap` (reflet holo)                                                                                      | `SamplerState_Linear_Repeat`                                             | **niveau 4**                                       |
| `DogCubemap` (couleur du foil)                                                                                  | `SamplerState_Linear_Clamp_Aniso2`                                       | **niveau 5**                                       |
| `CardHologram`                                                                                                  | `SamplerState_Linear_Repeat`                                             | automatique + biais                                |
| `_DistortionTexture`, `_DistortionMask`                                                                         | ceux des textures                                                        | automatique + biais                                |

Le LOD explicite est un biais de **−1,5 niveau** (plus net que l'automatique), borné par le nombre réel de mips de la texture (`get_num_mip_levels()`, segment 36 lignes 409, 434, 483, 691, 720, 746, 804, 1781).
Conséquence pour l'inventaire : le wrap `Repeat` des plaques de carte dans leurs réglages Unity est sans effet, le shader impose Clamp ; et le `m_MipBias -0.5` des premiumtex est sans effet, elles sont lues au niveau 0.

### 2.7 Alpha de sortie

Variante `_ALPHATEST_ON` (`:2484-2549`) : alpha = `_Alpha`, ou la valeur de dissolution si `_Dissolve`, modulée par téléportation, bord d'écran, rectangle de masque et masque d'icône de leader ; puis `discard` si l'alpha passe sous le seuil ; enfin `SV_Target0.w = _AlphaToMaskAvailable != 0 ? couverture : 1.0`.
Sans dissolution ni masque, la carte sort **opaque, alpha 1**, sans mélange (`_SrcBlend 1`, `_DstBlend 0`).
La valeur de `_AlphaToMaskAvailable` à l'exécution (dépend du MSAA) : **non attesté**.

---

## 3. Écarts avec notre moteur, par gravité visuelle

### Gravité 1 — le holo et l'animation ne sont pas ceux du client

#### 3.1 Varyings permutés : la normale est la position, la position est la normale

**Fait (`556cb933`).** Vérifié dans le bundle : les 16 vertex de `Frost/Card` écrivent la position dans `INTERP1` et la normale dans `INTERP2`. `UIHologram` porte une couleur de sommet dans `INTERP1`, ce qui décale les deux autres d'un rang (`INTERP2` position, `INTERP3` normale) : l'ancienne table, figée par rang, était juste pour lui et fausse pour `Frost/Card`. L'adaptation ne suppose plus de rang : `interpolatorRoles` (`src/lib/unity/webglAdapt.ts`) suit, dans le vertex Metal du même blob, chaque interpolateur jusqu'à l'attribut `POSITION` ou `NORMAL`. Mise sur disque : voir la note sous §3.2. Ce qui suit décrit l'état d'avant.

- Client : `INTERP1` = position monde, `INTERP2` = normale monde (§1.3, segment 2).
- Nous : `src/lib/unity/webglAdapt.ts:374-383` écrit `vec3 INTERP1 = vs_NORMAL0;` et `vec3 INTERP2 = vs_TEXCOORD4.xyz;`. Résultat sur disque : `FrostCard.frag:182-183`.
- Notre VS : `vs_NORMAL0 = N` et `vs_TEXCOORD4 = vec4(worldPos, 1.0)` (`src/core/render/foil/webgl/renderer.ts:126-127`).

Donc dans `FrostCard.frag:325-333`, la « normale » est `normalize(worldPos)` : un vecteur couché dans le plan de la carte, qui tourne autour du centre et y est indéfini (division par zéro au pixel central, `:326-327`). Le « point vu » est la constante `N`. Le reflet, le décalage arc-en-ciel lié à la vue et le bruit du foil (`:1243-1246`) sont calculés sur cette géométrie fausse.
L'en-tête de `webglAdapt.ts:3-4` décrit pourtant bien `vs_NORMAL0` comme la normale et `vs_TEXCOORD4` comme la position : c'est la table de correspondance des `INTERP` qui est inversée pour ce shader.

#### 3.2 Temps : 20 fois trop lent, et l'astuce d'inclinaison n'a presque aucun effet

**Fait (`556cb933`).** Vérifié dans le bundle : les fragments de rendu de `Frost/Card` et `UIHologram` déclarent `_TimeParameters` et aucun ne lit `_Time`. L'adaptation garde ce nom et le déduit de l'horloge du moteur : `_TimeParameters = (_Time.y, sin, cos, 0)`. Le renderer et les autres packs ne changent pas. La phase d'inclinaison ajoutée au temps, passée de 0,075 s à 1,5 s au plus avec cette correction, est retirée depuis (F3, ci-dessous).

**Mise sur disque (3.1 et 3.2).** L'adaptation tourne à l'Extract : `data/dragonball/fw/foil/shaders/` garde les anciens fragments tant que l'étape shaders n'est pas rejouée. **Rejouée le 2026-12-16** depuis le client 98 déjà posé : les 9 fichiers sont réécrits, identiques au texte vérifié à l'écran. Sur une autre machine, le Sync admin la **saute** pour la version 98 déjà extraite (`kit.shadersOk` dans `version.json`, `foilKitStepFresh`). Ce n'est plus le cas : `FOIL_KIT_ID` (`dbsfw/extract/foil.ts`) est passé à `client-scene-v3` après ce changement (`733f314d`), et une recette différente du tampon fait rejouer les étapes du kit à la Sync suivante. C'est le moyen de rejouer le kit après un changement de l'adaptation ; les scripts `extractFusionWorld*` sont retirés (19 décembre).

**Vu à l'écran** (2026-12-16, banc et playroom, réponses `.frag` remplacées dans la page par le texte régénéré, SHA-256 identique) : les fragments 0, 1 et 2 couches compilent et s'animent, holo moins centré sur `foil-holo`. Inclinaison coupée, écart moyen entre deux images à 250 ms : `tabac-holo` 0,15 → 0,50, les autres finishes sans écart net. Non vus : `UIHologram`, les variantes 3 à 6 couches, le client en marche.

**F3, fait (`47ffc3c0`) : l'inclinaison ne décale plus le temps.** `foilEffectsLeanTimePhase`, `foilEffectsClockSeconds` et leurs constantes 0,85 et 0,65 sont supprimées ; `_Time`, `_SinTime` et `_CosTime` reçoivent l'horloge telle quelle. Test : `webgl/rendererClock.test.ts`. Seuls les matériaux avec un `_EffectsLayer{i}MotionSpeed` non nul étaient touchés, donc aucun autre pack.

- **Attesté** (Metal de `Frost/Card`, relu) : 57 des 82 fragments lisent le temps, toujours par `_TimeParameters`, `_SinTime` ou `_CosTime` ; aucun des 16 vertex ne le lit ; aucun uniforme ni aucune propriété de matériau ne porte une inclinaison ou une phase. L'inclinaison n'agit que par la géométrie (§2.2). Le retrait est donc une transcription, pas un réglage.
- **Non attesté** : ce qui fait tourner la carte, de combien, et sa pose au repos. Les noms de `global-metadata.dat` ne désignent aucun script d'inclinaison de carte au gyroscope ; le code IL2CPP n'est pas lu. Notre amplitude (±18°) et notre balancement au repos restent des choix.

Mesure (banc, colonne « Actuel », 600 × 838, horloge de la page pilotée à 60 images/s ; écart moyen par canal, sur 255, entre deux images) :

| Finish                      | Phase                        | Saut du temps en une image, avant | Après   | Écart d'image, avant | Après |
| --------------------------- | ---------------------------- | --------------------------------- | ------- | -------------------- | ----- |
| `tabac-holo`                | repos                        | 0,015 à 0,019 s                   | 0,017 s | 0,05                 | 0,05  |
| `tabac-holo`                | entrée du pointeur (coin)    | **−1,52 s**                       | 0,017 s | **3,45**             | 0,05  |
| `tabac-holo`                | balayage en 0,3 s            | +0,175 s                          | 0,017 s | 0,49                 | 0,07  |
| `tabac-holo`                | balayage inverse             | −0,141 s (temps à rebours)        | 0,017 s | 0,40                 | 0,07  |
| `superpara`                 | entrée du pointeur (maximum) | −1,20 s                           | 0,017 s | 0,83                 | 0,11  |
| `foil-holo` (couches fixes) | balayage                     | 0,017 s                           | 0,017 s | 0,48                 | 0,36  |

`foil-holo` sert de témoin : son temps n'a jamais été décalé, et l'écart entre ses deux passages vient de l'instant de départ, non aligné.

**Conséquence visible** : sous le pointeur, les couches mobiles ne suivent plus le doigt, elles défilent à leur vitesse. Reste la réaction du holo à la vue, faible sur `tabac-holo` (0,07 contre 0,05 au repos) ; le reflet d'environnement qui manque (§3.3) et la scène (F13) y participent peut-être, non vérifié.

Vu aussi dans le playroom, après correction seulement : `tabac-holo` et `superpara`, carte inclinée, décalage nul. Non vus : `effects-uv-rainbow` (pas de rendu WebGL sur cette machine, ni sur le banc ni dans le playroom, avant comme après sur le banc), le gyroscope d'un téléphone, le client en marche, et le mouvement à l'œil nu (volet masqué : mesures et captures fixes).

Ce qui suit décrit l'état d'avant F1, F2 et F3.

- Client : `_TimeParameters.x` = `t` secondes (§2.4).
- Nous : `webglAdapt.ts:342` renomme `_TimeParameters` en `_Time` ; `renderer.ts:1222-1225` y écrit `(clock / 20, clock, clock * 2, clock * 3)`, la convention de `_Time` du pipeline Built-in. Le fragment lit `.x` (`FrostCard.frag:342, 349, 1242, 1751, 1765, 2038`), donc `t/20`.

Effets : balayage du foil toutes les 26,7 s au lieu de 1,33 s ; défilement des EffectsLayers à `t/400 * MotionSpeed` au lieu de `t/20 * MotionSpeed` ; pulsation d'alerte et distorsion ralenties d'autant. `_SinTime` et `_CosTime`, eux, sont justes (`renderer.ts:167-193`).

`foilEffectsClockSeconds` (`src/core/render/foil/leanPolicy.ts:136-142`) ajoute au temps jusqu'à `0.85 + 0.65` seconde selon l'inclinaison, pour que les EffectsLayers « réagissent » au pointeur. Trois remarques :

- ce pilotage du temps par l'inclinaison **n'existe pas dans le client** (§2.2 : aucun uniforme d'inclinaison, le temps est le temps) ;
- divisé par 20 par l'erreur ci-dessus, il vaut au plus 0,075 s : quasi invisible aujourd'hui, il deviendra un à-coup visible si l'on corrige l'échelle du temps sans le retirer ;
- il décale aussi `_SinTime` et `_CosTime` (`renderer.ts:1213-1221`), donc l'angle du holo.

#### 3.3 Cubemap remplacé par du blanc : plus de reflet d'environnement

- Client : `DogCubemap` échantillonné au niveau 4 (reflet holo) et au niveau 5 (couleur du foil estampé), selon le vecteur réfléchi (segment 36, lignes 658 et 1627).
- Nous : `webglAdapt.ts:85-91` retire tout échantillonneur dont le nom contient `cubemap`, et `webglAdapt.ts:229-232` remplace l'appel par `vec4(1.0)`. Résultat : `FrostCard.frag:621` et `:1590`.

Conséquences : le reflet holo devient la constante `(1^Power − 0.5) * Multiplier`, ajoutée uniformément à l'arc-en-ciel (`:630-639`) ; la couleur du foil doré perd sa seule composante dépendante de l'angle (`:1590-1723`). Le cubemap n'est d'ailleurs pas extrait : `data/dragonball/fw/foil/textures/` n'en contient aucun.

#### 3.4 Texte sous le holo, calques recomposés côté CPU

**Fait (`2a4ea276`, `be58564f`, constat §3.5).** Texte dans `_Frame2Tex`, cadre en tableau, tranches 0 et 2 lues par le shader. Le coût reste collé sur la plaque de texte : aucun matériau ne le porte.

- Client : la plaque de texte est dans `_Frame2Tex` avec `_UseFrame2 1`, posée **après** le holo (§2.1 étape 10 ; §1.4, `Card Foil_holo`, `Card Tabac_holo`, `Card Variant Energy_holo`). `_UseChara 0`, `_CharaTex` non lié.
- Nous : `src/effects/dbsfw/index.ts:289` lie `_CharaTex: { role: "ink" }` et `index.ts:303-304` force `_UseFrame2: 0`, `_UseChara: 1`. Chara est posé **avant** le holo (`FrostCard.frag:437-457` contre `:458-673`). Le holo et les EffectsLayers passent donc par-dessus le texte, alors que le client garde le texte net au-dessus.

Dans cette même plaque « ink », le moteur colle côté CPU trois calques que le shader sait poser lui-même (`renderer.ts:1002-1019`, `layerComposite.ts`) :

- `FrameTex` tranche 2 (`frameTopUrl`). Cause : `webglAdapt.ts:407-419` rétrograde `_FrameTex` de `sampler2DArray` à `sampler2D`, et `rewriteDemotedSamples` (`:293-320`) jette l'indice de tranche. `FrostCard.frag:408` et `:424` lisent donc deux fois la même image ; le client lit z=0 puis z=2 (segment 36, lignes 445 et 461).
- le disque de coût (`costRingUrl`) : dans le client il est dessiné par le shader après Frame2 (§2.1 étape 11), à partir de `_ColorCost` et `_TotalCost`, que nous laissons à zéro (`src/effects/dbsfw/cardSheet.ts:80`, `:63`).
- la pastille (`badgeUrl`) : `_CostNumberTex` dans le client, `_UseCostNumberTex` laissé à 0 chez nous (`cardSheet.ts:65`).

Ces trois calques se retrouvent sous le holo au lieu d'au-dessus, et la distorsion d'UV de Chara s'y appliquerait.

#### 3.5 Espace colorimétrique incohérent avec le client

**Fait (`be58564f`, constat §3.5).** Textures décodées, sortie encodée, y compris sans `layout`. Le drapeau sRGB des fichiers DXT était lu dans un champ absent (`ed727f39`).

- Client : Linear selon les indices de §1.1 (réglage du projet non attesté directement).
- Nous : `clientMaterial` ne pose pas `linearOutput` (`index.ts:276-322` ; seul `src/effects/pokemon/materials.ts:442` le pose). Donc : textures téléversées en `RGBA8` brut, sans décodage sRGB (`src/core/render/foil/capabilities.ts:172-177`, `renderer.ts:785-791`) ; pas d'encodage en sortie (`capabilities.ts:180-182`, `renderer.ts:1311-1313`).

Pour une couche simplement recopiée, les deux oublis s'annulent. Ils ne s'annulent pas dès que le shader calcule : fusions « over » à alpha partiel, luminance du holo, gain `_RainbowColorMultiplier`, ajout des EffectsLayers plafonné à 5, désaturation, et toutes les constantes de couleur du shader, qui sont en linéaire (ors du foil `vec3(1.0, 0.603827417, 0.0998987332)`, `FrostCard.frag:1781`). Les sidecars DXT sont aussi téléversés en format non sRGB (`s3tcFormatConstant`, non vérifié dans le détail).
Deux textures doivent rester linéaires quoi qu'on décide : les `HoloMap*` (`m_ColorSpace 0`).

Remarque : `encodeLinearFoilOutput` cherche `layout(location = 0) out … vec4 …` (`renderer.ts:364`). Le fragment Frost déclare `out vec4 fragColor;` sans `layout` (`FrostCard.frag:177`). Poser `linearOutput` sur ce pack ne suffirait donc pas : l'encodage serait un no-op silencieux.

### Gravité 2 — valeurs et textures de matériau qui ne sont pas celles du dump

#### 3.6 Portes de couches forcées

**Fait (`be58564f`, constat §3.5).** Les portes viennent du matériau de la carte, sauf `_UseFrame` et `_UseFrame2`, ouvertes : le client pose cadre et texte d'une carte de base à l'exécution.

`index.ts:300-309` écrase, pour tous les finishes : `_UseFront: 1`, `_UseFrame: 1`, `_UseFrame2: 0`, `_UseChara: 1`, `_ShowMiddleTex: 1`, `_AlphaToMaskAvailable: 0`.

| Porte                     | Client                                                                                      | Nous                                                                                                                                    |
| ------------------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `_ShowMiddleTex`          | par matériau : 1 pour `Card Foil_holo` et `Energy_holo`, 0 pour `Card` et `Card Tabac_holo` | toujours 1 ; la présence du fichier `layer.middle.webp` sert de porte (`index.ts:306-309`, `docs/fusion_world_digital.md:209`)          |
| `_UseFrame`               | par matériau (0 pour `Card`)                                                                | toujours 1 ; la règle `frostUsesFrame` de `docs/fusion_world_digital.md:211` vit à l'extraction, pas dans le matériau                   |
| `_UseMainTex`             | 0 dans les cinq matériaux                                                                   | 0 en catalogue, **1 dans le playroom** hors feuilles `effects` (`index.ts:273-274`), avec `_MainTex` = la face aplatie (`index.ts:282`) |
| `_UseFrame2`, `_UseChara` | 1 et 0                                                                                      | 0 et 1 (§3.4)                                                                                                                           |

Un calque absent est remplacé par une texture 1×1 transparente (`renderer.ts:447-450`), ce qui rend ces forçages visuellement neutres pour la pile de la face ; ils restent une réinterprétation du matériau.

#### 3.7 Textures holo : une seule paire pour tous les finishes

**Fait (`ed727f39`, `be58564f`, constat §3.5).** Chaque matériau lie ses textures ; les deux `HoloMap` et les deux `HoloRainbow` ont chacune leur fichier. `_ChampionshipHologram` sert bien : 47 matériaux, motif rétabli. `PakipakiFoil` reste sans usage connu ; `_FoilPakipaki` vaut 1 sur 2 matériaux (`fb04/129`).

- `_RainbowTexture` est toujours `client-holorainbow.webp` (`index.ts:250`). Dump : `Rainbow` pour Tabac, `Energy_holo_Texture` pour Energy.
- `_HoloMap` en mode « covers » est toujours `client-holomap.webp` ou `client-pakipakifoil.webp` (`index.ts:234-237`). Dump : `HoloMap_main2` pour Tabac. Les fichiers `client-holomap-main2.webp`, `client-rainbow.webp`, `client-energy-holo-texture.webp` sont extraits mais jamais liés.
- `client-holomap.webp` vient du bundle shader (`preferBundle: "shader"`, `src/providers/dragonball/dbsfw/extract/foilTextures.ts:67`), soit la texture 512×512 ; `Card Foil_holo` lie la `HoloMap` 256×256 de card_materials. Que les deux images soient identiques : **non attesté**.
- `PakipakiFoil` lié comme `_HoloMap` (`index.ts:235-236`) et `CardHologram` lié comme `_HoloMap` (`index.ts:241-243`) : aucun matériau du dump ne fait cela. `CardHologram` est la texture inline `_Texture2DAsset_32da…` du bloc championnat, que la traduction a remplacée par zéro (§3.9). `PakipakiFoil` n'est lu par aucune variante de `Frost/Card` (absent de la liste des textures du segment 36) : son usage réel est **non attesté**.
- `_MasksTex` est lié à la plaque de couverture du holo (`index.ts:257, 260, 265`). Dans le dump il n'est jamais lié (blanc par défaut). Sans effet tant que `_FrameColor` vaut `(1,1,1,1)`.

#### 3.8 Masques : plaque inversée, substituts, canaux réécrits

**Fait (`ed727f39`, `be58564f`, constat §3.5).** Plaques brutes de la carte, liées par fichier : ni inversion, ni réécriture de canaux ; défaut du shader (noir pour `_FoilMask`) sans plaque. `mask.webp` est bien la texture `_HoloMask` des matériaux relus.

- `foilTextures.ts:441-452` écrit un frère **inversé** (`255 − rgb`) de chaque `*_PARA_Holo` (`client-*-holomask.webp`) et le playroom lie celui-là comme `_HoloMask` pour E-111 (`src/effects/dbsfw/clientRenders.ts:132-135`). Le client lie la plaque brute ; le shader fait déjà `1 − x`. L'inversion double donc le sens voulu par le dump. Elle n'est pas appliquée à ST01-004 (`clientRenders.ts:91-92`) : deux prints du même modèle sont traités en sens opposé.
- En catalogue, `_HoloMask` = `mask.webp` du print (`index.ts:209-210`, `src/providers/dragonball/dbsfw/masks.ts:160-161`). Quelle texture Unity devient `mask.webp`, et si c'est bien celle liée à `_HoloMask` dans le matériau du print : **non attesté** (règle `fusionWorldMaskTexture` non lue).
- Sans URL, `_HoloMask` et `_FoilMask` tombent sur du blanc opaque (`renderer.ts:440-442`). Unity donne blanc pour `_HoloMask` (défaut `white`) mais **noir** pour `_FoilMask` (défaut `black`, `m_PropInfo`).
- `recoverFoilMaskRgb` recopie l'alpha dans R, G, B quand la plaque est « blanche à alpha variable » (`renderer.ts:465-503`, appelé en `:1021-1022`). Le shader lit trois canaux distincts de `_FoilMask` (`.x`, `.y`, `.z`, §2.3) : cette réécriture heuristique les confond.

#### 3.9 Autres échantillonneurs remplacés par des constantes

`webglAdapt.ts:79-91` retire toujours `_DistortionTexture`, `_DistortionMask`, `_LeaderIconMask` et tout `Texture2DAsset_*`, remplacés par `vec4(0.0)` :

| Remplacé                                 | Ligne                          | Effet                                                                                              |
| ---------------------------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------- |
| `_DistortionTexture`, `_DistortionMask`  | `FrostCard.frag:350, 354, 356` | distorsion d'UV nulle ; aucun des cinq matériaux ne les lie, donc neutre pour eux                  |
| atlas `_Texture2DAsset_461be…`           | `:773`                         | chiffres du coût total absents                                                                     |
| `CardHologram` (`_Texture2DAsset_32da…`) | `:1897`                        | hologramme de championnat sans motif : la feuille `card-hologram` ne peut pas ressembler au client |
| `_LeaderIconMask`                        | `:2526`                        | neutre tant que `_UseLeaderIconMask` vaut 0                                                        |

Le commentaire `webglAdapt.ts:52-55` justifie ces retraits par la limite de 16 unités de texture.

#### 3.10 Mips et filtrage

**Fait (`2a4ea276`, `ed727f39`, `be58564f`, constat §3.5).** Nombre de niveaux tiré de la taille, `*_TexelSize` fournis, mips générés pour les plaques et lus dans les DXT. L'anisotropie 2 des échantillonneurs inline n'est pas reprise.

- Client : LOD explicite à −1,5 niveau, borné par le nombre réel de mips ; aniso 2 (§2.6).
- Nous : `webglAdapt.ts:242` remplace `get_num_mip_levels()` par `1u`, donc le LOD calculé vaut toujours 0 (`FrostCard.frag:372-378`). Les `*_TexelSize` ne sont jamais fournis (§3.12). Aucune texture n'a de chaîne de mips : les rôles l'interdisent (`renderer.ts:657-661`), les sidecars DXT ne gardent que le niveau 0 (`foilTextures.ts:479-484`), et aucune liaison du pack ne pose `mipmaps` (`index.ts:98-101`). Pas d'anisotropie.

Résultat : niveau 0 partout. Sur le détail en grand, c'est proche du client (qui biaise déjà vers le net). Sur une carte réduite, le client descend dans les mips et nous non : scintillement et moiré possibles sur le texte et les trames.

#### 3.11 Wrap

**Fait (`ed727f39`, `be58564f`, constat §3.5).** L'échantillonneur que le fragment impose est lu dans la source Metal (`shaderProps.json`, `samplers`).

- Rôles forcés en Clamp (`renderer.ts:653-654`) : conforme, le shader impose Clamp à toutes les plaques de carte.
- Liaisons par fichier : Repeat par défaut (`renderer.ts:654`). Conforme pour `_RainbowTexture`, `_HoloMap`, `_EffectsLayersTex`.
- **Non conforme** : `_EffectsLayersMotion` hérite du Repeat (`renderer.ts:759`, état pris sur `layers[0]`), le client impose Clamp (segment 37, ligne 522).
- `_FoilMask` et `_HoloMask` liés par fichier dans le playroom (`index.ts:204-213`) passent en Repeat, le client impose Clamp. `_FoilMask` est relu à un UV décalé (`FrostCard.frag:1798`) : le bord peut reboucler.

#### 3.12 Uniformes actifs sans valeur fournie

Liste obtenue en comparant les `uniform` de `FrostCard.frag:5-176` réellement lus dans le corps à `cardSheet.ts` et à `bindStaticUniforms` (`renderer.ts:1027-1112`). Tous les floats et couleurs de `UnityPerMaterial` lus par le corps ont une valeur dans `cardSheet.ts`. Restent, à zéro par défaut WebGL :

| Uniforme                     | Usages                                     | Conséquence                                                                                                            |
| ---------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `_ScaledScreenParams`        | `:338-341`                                 | division par zéro ; le résultat ne sert qu'aux branches téléportation, bord d'écran et masque d'écran, toutes éteintes |
| `_GlobalMipBias`             | `:346, 458, 1948`                          | 0 : valeur plausible du client, **non attesté**                                                                        |
| `_ProjectionParams`          | `:337`                                     | sans effet tant que le précédent est inerte                                                                            |
| `unity_OrthoParams`          | `:329`                                     | `w == 0` : branche perspective. Caméra du client : **non attesté**                                                     |
| `hlslcc_mtx4x4unity_MatrixV` | `:334-336`                                 | lu seulement en orthographique                                                                                         |
| `*_TexelSize` (8 uniformes)  | `:363, 388, 437, 645, 674, 700, 758, 1735` | LOD calculé faux, masqué par §3.10                                                                                     |

Fournis par une règle générique : `_MainTex_ST` → `(1,1,0,0)` (`renderer.ts:1091-1093`), `_WorldSpaceCameraPos` → `(0, 1.7, 1.3)` (`renderer.ts:1082-1086`, `lightDirection.ts:181-185`), `unity_ObjectToWorld` et `unity_WorldToObject` → identité (`renderer.ts:1100-1108`).

#### 3.13 Géométrie d'un autre jeu

Le VS maison place la carte dans le plan XZ, face vers +Y, sous une caméra fixe `(0, 1.7, 1.3)`, avec un demi-haut de 0,12 et un rapport `0.7187859711391763` documentés comme ceux de la carte d'un autre client (`renderer.ts:59-75`, `:111-127`). Les matrices objet restent l'identité même quand la carte penche : seule la normale du VS bouge (`u_CardLean`).
Pour `Frost/Card`, la direction `(0.35, -0.35, 0.85)` et le passage en espace objet (`FrostCard.frag:493-506`) supposent une face vers +Z objet et des matrices qui suivent la rotation de la carte. Même une fois §3.1 corrigé, les axes resteront faux tant que le maillage et les matrices ne sont pas ceux du client (maillage **non attesté**, §1.3).

### Gravité 3 — fidélité du pipeline

- **Variante mal nommée, choisie par longueur** : §1.2. Un nouveau build où les longueurs changent peut faire basculer l'extraction sur la variante `_SURFACE_TYPE_TRANSPARENT` (alpha de sortie différent) sans que rien ne le signale.
- **Repli silencieux de variante** : si `FrostCard__…COUNT_N.frag` manque, le moteur charge `FrostCard.frag` (`renderer.ts:1316-1327`), qui n'échantillonne aucune EffectsLayer. Le finish s'affiche sans ses couches, sans erreur.
- **Alpha** : conforme pour le cas courant (opaque, `_AlphaToMaskAvailable 0` → alpha 1, `index.ts:305`). `restoreOpaqueFoilOutput` (`renderer.ts:204-230`) ne touche pas ce fragment (ses motifs visent `SV_TARGET0`).
- **`aspectCorrectSquareMotifUv`** (`renderer.ts:243-316`) ne touche pas ce fragment : il lit `vs_INTERP0`, pas `vs_TEXCOORD0`.
- **Alpha prémultiplié au décodage** : `createImageBitmap` est appelé sans `premultiplyAlpha: "none"` (`src/core/render/foil/cache.ts:108-111`). Le shader multiplie lui-même `rgb` par `a` sur chaque couche (`FrostCard.frag:386, 415, 420, 456`) et lit `_HoloMap.x * .w`. Si le navigateur prémultiplie, les bords des calques sont assombris deux fois et la carte de normales faussée (hors chemin DXT). Comportement réel : **non attesté**, non testé.

### Constantes et branches propres à ce jeu logées dans `src/core/` ou `src/lib/unity/`

| Lieu                                                                            | Ce qui s'y trouve                                                                       |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `src/core/render/foil/webgl/renderer.ts:1322-1323`                              | nom de fichier `FrostCard.frag` et motif `FrostCard__` en dur                           |
| `renderer.ts:19`, `:1301-1307`                                                  | import et appel de `packFrostEffectsLayers`, test sur `_EffectsLayer[1-6](Tex\|Motion)` |
| `renderer.ts:1002-1019`                                                         | branche `role === "ink"` qui recolle `frameTop`, `costRing`, `badge`                    |
| `renderer.ts:1370`                                                              | rôles `front`, `frame`, `ink` tolérés absents                                           |
| `renderer.ts:465-503`, `:1021-1022`                                             | heuristique `recoverFoilMaskRgb`                                                        |
| `src/core/render/foil/types.ts:7, 14, 63, 163, 175` et `webgl/webglTypes.ts:12` | rôles `middle`, `holoMask`, `arrayLayers` documentés par les noms d'uniformes Frost     |
| `src/lib/unity/webglAdapt.ts:56-91`                                             | listes `SAMPLER_KEEP` et `SAMPLER_DROP` de noms d'uniformes Frost                       |
| `webglAdapt.ts:117-186`                                                         | `packFrostEffectsLayers`                                                                |
| `webglAdapt.ts:342`                                                             | renommage `_TimeParameters` → `_Time`                                                   |
| `webglAdapt.ts:364-390`                                                         | table `INTERP0…3` → varyings                                                            |
| `src/lib/unity/frostCardExtract.ts`, `frostCardVariants.ts`                     | modules entiers nommés d'après ce shader                                                |

Les gardes de cécité cherchent des identifiants de fournisseur et de jeu ; « Frost » est un nom de shader et passe donc au travers. L'en-tête de `renderer.ts:54-56` (« the renderer knows no shader by name ») n'est plus vrai.

---

## 4. Piloté par les données ou codé en dur

### Lu du client à chaque Sync

- Le texte des 7 fragments (`src/providers/dragonball/dbsfw/extract/shaders.ts:113-134`), aux adaptations de §3 près.
- Les textures partagées et leurs sidecars DXT (`extract/foilTextures.ts`), le drapeau sRGB de chacune (`foilTextures.ts:471`).
- Par print : calques, masques, et **cinq champs** du matériau `Card` du print, dans `layers.compose.json` → `material` : `frontTex`, `middleTex`, `useFront`, `useFrame`, `showMiddle` (exemple : `data/dragonball/fw/cards/en/st01/004-p1/layers.compose.json`). `src/providers/dragonball/dbsfw/frostCardMaterial.ts:27-41` lit aussi les portes Frame2, Chara, CostNumber, mais rien d'autre : ni `_FoilType`, ni `_HoloFoilEnabled`, ni les réglages arc-en-ciel, ni les EffectsLayers, ni les mots-clés.

### Écrit à la main

- **`src/effects/dbsfw/cardSheet.ts`** : copie manuelle des floats et couleurs de `Card Foil_holo` (`cardSheet.ts:1`). Valeurs conformes au dump, mais ce socle sert à **tous** les finishes.
- **`src/effects/dbsfw/materialRecipes.ts`** : 12 recettes littérales. L'en-tête dit « Dump-accurate » (`:1-5`) ; aucune n'est lue d'un fichier. Écarts constatés avec le dump :

| Recette                                             | Écart avec le matériau Unity                                                                                                                                                                                                                                                                |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `card` (`:81-97`)                                   | pose `_UseFrame: 1`, `_RainbowColorMultiplier: 1` ; n'a pas `_HoloReflectionPower 2` ni `_HoloReflectionMultiplier 0.5` (hérite 1 et 0,3). Sans effet visible : holo éteint                                                                                                                 |
| `foil-holo` (`:98-114`)                             | conforme sur les valeurs propres ; hérite le reste du socle, qui est son propre matériau                                                                                                                                                                                                    |
| `tabac-holo` (`:115-134`)                           | manque `_BackgroundOpacity 0.8` (hérite 1) et `_HoloReflectionMultiplier 1` (hérite 0,3) ; hérite `_EffectsLayer1Rotation 0.5` de Foil_holo alors que Tabac vaut 0, donc sa couche 1 tournerait si `MotionSpeed` valait 0 ; `_HoloMap` et `_RainbowTexture` ne sont pas ceux du dump (§3.7) |
| `energy-holo` (`:135-151`)                          | manque `_HoloReflectionPower 2` et `_HoloReflectionMultiplier 0.5` ; `_ShowMiddleTex` forcé ailleurs ; `_RainbowTexture` n'est pas `Energy_holo_Texture`                                                                                                                                    |
| `para` (`:152-169`)                                 | pas de `unityMaterial` : recette déduite, justifiée par un commentaire d'aspect (« orange gold wash »)                                                                                                                                                                                      |
| `superpara` (`:170-187`)                            | pas de `unityMaterial` ; `COUNT_TWO`, vitesses 3 et 3, couches `uv_shine` + `ef_flash01` (`clientRenders.ts:147-150`) : aucune source de dump citée                                                                                                                                         |
| `effects-uv-shine`, `effects-ef-flash` (`:189-225`) | démonstrations inventées (« Solo premiumtex demos », `:52-53`), couleur blanche et gain 2 choisis à la main                                                                                                                                                                                 |
| `effects-uv-rainbow` (`:226-258`)                   | valeurs dites du matériau `Card` de FB02-036 (`:55-72`), recopiées à la main ; je ne les ai pas revérifiées contre le bundle : **non attesté**                                                                                                                                              |
| `pakipaki`, `card-hologram` (`:259-287`)            | pas de `unityMaterial` ; liaisons de texture sans équivalent dans le dump (§3.7)                                                                                                                                                                                                            |

- **`src/effects/dbsfw/clientRenders.ts`** : quelles plaques vont dans quelles couches, quel print sert de démonstration, tout est littéral (`:75-230`).
- **`src/effects/dbsfw/frostLeaf.ts:63-86`** : le finish d'un print est déduit du **nom de son dossier** (`superpara`, `para-holo`, `para-1an`, `pakipaki`, `para-1anv`, suffixe `-pN`), pas de son matériau. Le commentaire `:74` (« Tabac_holo dumps live under … ») est une hypothèse de nommage.
- **`src/effects/dbsfw/index.ts:300-309`** : portes de couches forcées (§3.6).

### Ce que cela implique pour l'objectif « aucun réglage à la main par finish »

Chaque bundle de carte contient un `Material` nommé `Card` complet (`m_ValidKeywords`, `m_Floats`, `m_Colors`, `m_TexEnvs`) : c'est déjà lui que `frostCardMaterial.ts:65-68` ouvre. Tout ce que les recettes devinent s'y trouve. La transcription générique passe par la persistance de ce matériau entier par print, pas par l'ajout de recettes. Je n'ai pas vérifié sur l'ensemble des bundles que ce matériau est toujours présent et complet : **non attesté** au-delà des cinq de `card_materials`.

---

## 5. Liste des « non attesté »

1. `PlayerSettings.m_ActiveColorSpace` (Linear seulement par indices).
2. Format et encodage de la cible de rendu du client ; valeur de `_AlphaToMaskAvailable` et de `_GlobalMipBias` à l'exécution.
3. ~~Ce qui pilote l'inclinaison de la carte, et le type de caméra~~ : lus dans le prefab `CardViewer` (F13, constat §3.4).
4. ~~Le maillage de la carte~~ : `CardPaperMesh`, face vers −Z objet, UV de 0 à 1 (F13, constat §3.4).
5. Le nom de la texture externe `_Texture2DAsset_461be14e…` (atlas du coût) et le contenu des `_FrameTex` externes.
6. L'usage réel de `PakipakiFoil` (lu par aucune variante de `Frost/Card`).
7. L'identité de contenu entre les deux `HoloMap` et les deux `HoloRainbow` (bundle shader et bundle card_materials).
8. ~~Quelle texture Unity devient `mask.webp`~~ : la texture `_HoloMask` du matériau.
9. ~~Les matériaux `Card` des 2 922 bundles de cartes~~ : relus, tous en `ARTWORK_ON` + `COUNT_*` + `_ALPHATEST_ON` ; aucune des 18 autres variantes ne sert.
10. Les valeurs de la recette `effects-uv-rainbow` contre le bundle FB02-036.
11. Le comportement de prémultiplication de `createImageBitmap` dans les navigateurs visés.
12. Tout écart en pixels : aucun rendu n'a été produit ni comparé au client.
