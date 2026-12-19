# Foil : écarts entre les clients Unity et notre moteur (2026-12-16)

Spike en lecture seule sur le rendu existant. Branche `spike/foil-unity-deltas`,
aucun fichier de `src/core/render/**`, `src/effects/**` ni du playroom n'est
modifié. Le constat porte sur les trois clients dumpés : Pokémon TCG Live,
Lorcana, Dragon Ball Super Card Game Fusion World.

Détail par jeu, avec toutes les références fichier:ligne :

- [annexe Lorcana](2026-12-16-foil-ecarts-clients-unity/annexe-lorcana.md)
- [annexe Fusion World](2026-12-16-foil-ecarts-clients-unity/annexe-fusion-world.md)
- Pokémon : ce document (le client livre son code managé en clair, la
  lecture a pu aller jusqu'aux scripts).

Banc de comparaison : `/admin/foil-deltas` (§5).

Règle de lecture : toute affirmation sur un client cite le fichier extrait
qui la porte. « Non attesté » veut dire qu'aucun fichier lu ne la prouve.
Rien n'a été comparé pixel à pixel à un client en marche : ce constat dit
ce que les shaders et le code du client calculent, pas ce qu'un écran montre.

## Résumé

Notre moteur exécute les fragments des clients tels quels. Les écarts ne
sont donc presque jamais dans le shader : ils sont dans **ce qu'on lui
donne**. Un fragment Unity attend une scène (UV du mesh, matrices de la
carte, caméra, lumière), un matériau complété par ce que le code du client
pose à l'exécution, et des textures réglées comme dans le projet. Là où le
dump ne donnait pas ces entrées, le moteur les a remplacées par des réglages
à l'œil, souvent par finish, dans `src/core/`.

Les cinq écarts qui pèsent le plus :

1. **Pokémon, animation figée sur tous les foils. Corrigé (`7e601dbb`,
   voir P1 au §3.2).** Depuis le client `cf40df27e3ae`, 26 fragments sur 28
   lisent `_GlobalHolofoilAnimTime` ; seul `SwSecret` lit encore
   `_GlobalReducedMotionSetting`, le seul global que nous posions.
   L'uniforme restait à 0 : tout ce qui défile dans le temps était arrêté.
2. **Pokémon, UV du mesh. Corrigé (`9009bea4`, voir P2 au §3.2).** Le mesh
   `Card` n'occupe que `u ∈ [0,142 ; 0,858]` de sa texture carrée. Les
   fragments calculent leurs motifs dans ces UV ; nous leur donnions `0..1`.
   Tous les motifs étaient comprimés de 28 % en largeur. Une réécriture par
   nom d'échantillonneur le compensait pour une partie des finishes
   seulement. Corrigé (`9009bea4`).
3. **Pokémon, scène inventée.** Dans le client la lumière est fixe et la
   carte pivote. Chez nous la lumière tourne avec le pointeur autour d'un axe
   lu dans la fiche du matériau, valeur que le client écrase par un bloc de
   propriétés. La lumière est corrigée (`963fa23c`, P6) ; reste la matrice
   monde → objet, l'identité alors que la carte est inclinée (P4).
4. **Fusion World, position et normale permutées. Corrigé (`556cb933`, voir F1
   et F2 au §3.4).** L'adaptation Metal →
   GLSL lie la normale à la place de la position et l'inverse. Vue,
   réflexion et décalage arc-en-ciel du holo sont calculés sur de mauvaises
   grandeurs. Le temps est par ailleurs 20 fois trop lent.
5. **Lorcana, alpha de carte supprimé (corrigé, `90c5810a`, voir L4 au §3.3)
   et phase d'inclinaison doublée.**
   Lorcana est le pack le plus conforme (projet Gamma, aucun uniforme sans
   valeur, varyings équivalents), mais la carte perdait ses coins transparents
   et sa phase sous le pointeur balaie ±0,8 quand le client au repos balaie
   ±0,4.

Cas déclencheur, `DoubleRainbow` : les bandes verticales viennent bien du
shader, leur largeur et leur réaction non, et la couverture du texte vient de
la carte d'exemple, pas du rendu (§3.1).

## 1. Inventaire des sources

|                       | Pokémon TCG Live                                                            | Lorcana                                                                 | Fusion World                                                                 |
| --------------------- | --------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Unity                 | 6000.3.5f2 (`data/pokemon/staging/desktop-client/Data/level0`)              | 6000.3.17f1 (en-tête de `data.unity3d`)                                 | 2022.3.62f2                                                                  |
| Client                | bureau, build `548eff18…` (`boot.config`), shaders du client `cf40df27e3ae` | Android, 2026.5 / `versionCode` 14571530                                | Mac, app 14.0.2, build CDN 98                                                |
| Code                  | **Mono, assemblages lisibles** (`Data/Managed/*.dll`)                       | IL2CPP (natif)                                                          | IL2CPP (natif)                                                               |
| Pipeline              | graphes Amplify (`TPCi/Cards3D/HoloFoil/*`)                                 | Shader Graph, cible UI Canvas                                           | URP, Shader Graph, Unlit                                                     |
| Fragments extraits    | 28 `.frag` GLES3                                                            | 62 `.frag` GLES3 (31 paires TILT / `_SCROLLMODE_TIME`)                  | 9 `.frag` traduits de Metal                                                  |
| Vertex                | non extrait (bundle purgé)                                                  | lisible dans le blob, non extrait                                       | lisible dans le blob, non extrait                                            |
| Matériaux             | `materialSheets.json` (floats, couleurs), `shared-motifs.json` (textures)   | `manifest.json` complet (mots-clés, textures avec wrap / filtre / mips) | 5 matériaux de `card_materials` ; 12 recettes écrites à la main dans le pack |
| Textures              | 112 WebP, drapeau sRGB seul (`textureFlags.json`)                           | 27 WebP + 26 ASTC, niveau 0 seul                                        | 74 WebP + 69 DXT                                                             |
| Mesh                  | `card-uv-rect.json` (rectangle d'UV, ratio)                                 | non lu                                                                  | non lu                                                                       |
| Espace colorimétrique | non attesté (traité Linear)                                                 | **Gamma** (PlayerSettings, lecture par position)                        | Linear par indices, non attesté                                              |

Ce qui manque, par jeu.

**Pokémon.** Le vertex shader n'est pas extrait. Les défauts des propriétés,
les réglages d'import et le champ `_cc` le sont depuis le 2026-12-17 (§3.5). Le
`shadersbundle` est purgé à la fin d'un Sync réussi
(`src/providers/pokemon/live/extract/liveStagingPurge.ts`), après leur
extraction. Les valeurs sérialisées dans les scènes et prefabs n'ont pas d'arbre
de types : le spike les lit quand même (§2.2 et §5), sauf la taille de la carte
à l'écran, que le client calcule à l'exécution.

**Lorcana.** Un finish compilé n'était pas extrait : `Shader
Graphs/SatinShatteredGlass` (4 variantes), écarté par un filtre de nom,
retiré depuis (L6, §3.3). Le script qui pose `_Tilt` est natif :
plage, signe et lissage sont non attestés.

**Fusion World.** La passe de rendu a 25 variantes, 7 sont extraites
(celles que demandent tous les matériaux de carte, relus le 2026-12-17). Le
matériau entier de chaque carte est extrait (§3.5). Le cubemap `DogCubemap`
l'est aussi, depuis le 2026-12-17.

## 2. Modèle du rendu de chaque client

### 2.1 Ce qui est commun

Les trois clients font la même chose, et c'est du Unity ordinaire :

1. **Un mesh** avec des UV, une normale, parfois une tangente. Le vertex
   passe les UV bruts et des vecteurs monde. Le fragment applique lui-même
   `_ST` aux textures qui en ont.
2. **Un matériau** : mots-clés (qui choisissent la variante compilée),
   flottants, couleurs, textures.
3. **Des valeurs posées à l'exécution par script**, qui écrasent ou
   complètent le matériau : bloc de propriétés par carte, globaux de shader.
4. **Des textures avec leurs réglages** : sRGB ou donnée, wrap, filtre,
   mips, biais de mip.
5. **Un mélange** : cible opaque (l'alpha du fragment ne compte pas) ou
   prémultiplié (il découpe la carte).
6. **Une interaction** : la carte tourne (Pokémon, Fusion World) ou un
   script traduit le gyroscope en un uniforme (Lorcana).

Un moteur qui restitue ces six entrées n'a besoin d'aucune connaissance du
finish. C'est la proposition du §4.

### 2.2 Pokémon TCG Live

Un seul passage, cible opaque, un fragment par finish.

**UV.** `vs_TEXCOORD0` est l'UV du mesh `Card`, qui couvre `u ∈ [0,1421 ;
0,8579]`, `v ∈ [0 ; 1]` de textures de carte carrées
(`data/pokemon/foil/card-uv-rect.json`). Preuve que le fragment travaille
dans ces UV et non dans `0..1` : quatre lectures d'une texture de carte se
font à `vs_TEXCOORD0.xy` brut, sans `_ST` (`RGBFoil.frag:218`,
`SunPillar.frag:127`, `SunPillar.frag:304`, `SvUltra.frag:91`), à côté de
lectures de la même texture avec un `_ST` identité. Elles ne peuvent tomber
au même endroit que si l'UV indexe le carré. Conséquence : dans ces UV, un
pas de `u` et un pas de `v` couvrent la même distance sur la carte (0,716
de large pour 1 de haut, ratio de la carte 0,7188). Les motifs écrits
`vs_TEXCOORD0.xy * vec2(s, s)` sont donc isotropes dans le client.

**Varyings.** Deux conventions, lisibles dans les fragments :

- La plupart des fragments : `TEXCOORD1..3 = (T.i, B.i, N.i, posMonde.i)`. La normale
  monde se lit `(T1.z, T2.z, T3.z)`, la position `(T1.w, T2.w, T3.w)`
  (`DoubleRainbow.frag:92-104`, `:295-298`).
- `FlatSilver` et `SvUltra` : `TEXCOORD1 = tangente`, `2 = normale`,
  `3 = bitangente`, `TEXCOORD4 = position monde`, `NORMAL0 = normale objet`
  (`FlatSilver.frag:162-173`, `:218`).

Le vertex n'étant pas extrait, ces deux lectures sont déduites de l'algèbre
des fragments.

**Matrices.** Presque tous les fragments ramènent la normale monde en
espace objet par `unity_WorldToObject`, puis la renvoient dans le monde par
la base tangente (`DoubleRainbow.frag:92-104`). Pour un mesh plat, la
normale objet est constante : le résultat est la normale monde, qui varie
quand la carte tourne. C'est le moteur de la réaction à l'inclinaison.

**Lumière et ombre.** `N·L` borné en bas par `_ShadowDarknessLimit`, dosé
par `_CardLighting_On` (`DoubleRainbow.frag:354-360`). Les valeurs ne
viennent pas de la fiche du matériau : `CardMaterialProperties.Default`
(`TPCI.RainierClient.dll`) pose par bloc de propriétés
`_OverallBrightness = 1`, `_ShadowDarknessLimit = 0,7`,
`_LightDirection = (0, 0, −1, 0)`, `_UseCCFoil = 0`, `_CardLighting_On = 0`.
`Card3DGraphicLoader.Awake` remplace ensuite la lumière par
`CardLightDirectionSetting.ToVector()`, qui ne connaît que deux valeurs :
face `(0, 0, −1, 0)` et à plat `(0, 1, 0, 0)`, et `_CardLighting_On` par le
booléen sérialisé `_useCardEdgeShading`. **La lumière est une constante du
monde.**

Valeurs sérialisées, lues dans les scènes et prefabs du client : sur 16
`Card3DGraphicLoader`, 15 ont le préréglage « de face » et l'ombrage
**coupé** (`_CardLighting_On = 0`), un seul a « à plat » et l'ombrage
allumé. **Pour une carte vue de face, le client n'applique donc aucun
ombrage `N·L`** : ni la direction de lumière ni la limite d'ombre n'y
agissent.

**Inclinaison.** `DragRotator` fait pivoter le `Transform` de la carte :
la cible est `(dx, dy, profondeur)`, bornée en norme, et la rotation est
`Quaternion.LookRotation(cible, Vector3.up)` avec un retour élastique
(`LookAtTargetProvider.GetLookAtTarget`,
`ElasticSphericalRotationInterpolator`). Le constructeur pose
`dragLimit = 1000` et `dragResolution = 1200`, mais les 23 instances
sérialisées disent toutes autre chose : `dragLimit = 1000`,
`dragResolution = 1800`, `dragSensitivity = 3`, `invertLookVector = true`,
`reverseControls = false`, retour en 0,5 s. **L'inclinaison est donc bornée
à 29,1°**, atteinte à 333 pixels du centre de la carte. La caméra ne bouge
pas.

**Caméra et taille de la carte.** Le client pose la carte dans un
rectangle d'interface et la met à l'échelle `largeur du rectangle / 6,4`
(`RectTransformExtensions.GetCardFitScale`, `Card3D.cardWidth`). Les
canevas sont en mode caméra : ils remplissent exactement la vue de leur
caméra, toujours perspective. La distance de la caméra en hauteurs de carte
se calcule donc, sans rien supposer : taille du canevas (2560×1440,
hauteur fixe), ancres et marges des rectangles, ajusteur de ratio 0,716,
champ de la caméra. Le client contient 26 rectangles de carte ; les
principaux :

| Vue (canevas / rectangle)                              | Carte à l'écran | Champ | Distance, en hauteurs de carte | Caméra        |
| ------------------------------------------------------ | --------------- | ----- | ------------------------------ | ------------- |
| `OverlayCanvas_BigCard` (achat en boutique)            | 85 %            | 60°   | 1,03                           | sans rotation |
| `OverlayCanvas_PurchaseCard`                           | 69 %            | 60°   | 1,35                           | sans rotation |
| `OverlayCanvas_FullCard` (fiche de la collection)      | 61 %            | 60°   | 1,43                           | sans rotation |
| `…BattleLandscapeCanvasesHolder / CardParent` (combat) | 58 %            | 20°   | 4,80                           | plonge de 63° |
| `MatchResultsCanvas / MvpCardMover` (fin de partie)    | 59 %            | 15°   | 6,51                           | sans rotation |

Deux conséquences. **La caméra est proche dans les menus** (1 à 1,4
hauteur de carte) : la direction de vue varie beaucoup d'un bord à l'autre
de la carte, ce que les termes de vue des shaders traduisent. **En combat
la carte inspectée n'a pas la même pose monde** : la caméra plonge vers la
table, la normale monde de la carte vaut `(0 ; 0,89 ; −0,46)` et non
`(0 ; 0 ; −1)`. Les fragments qui lisent la normale monde (la plupart) ne
rendent donc pas le même foil en combat et dans les menus.

Réserves : les objets natifs (`Transform`, `Canvas`, `Camera`) n'ont pas
d'arbre de types et sont lus par position, pour Unity 6000.3 (les valeurs
voisines attendues, ouverture 16 et capteur 36×24, tombent juste) ; les
calculs valent à 16:9 (un second réglage d'échelle maison,
`CustomCanvasScaler`, n'est pas lu) ; les interfaces rangées hors écran
(`BigCard`, `FullCard`) ne donnent pas leur position à l'affichage ; une
animation peut changer une échelle sérialisée.

**Temps.** `HolofoilAnimManager.Update` pose le global
`_GlobalHolofoilAnimTime = (cumul + deltaTime × vitesse) % 800`. La
vitesse suit l'option d'accessibilité « animation du foil » ; l'instance
sérialisée donne `OFF = 0`, `Reduced = 0,5`, `Standard = 1`, et 1 au
départ.
26 fragments le lisent ; 8 d'entre eux le multiplient encore par `_Time.y`
(`DoubleRainbow.frag:109`), ce qui les fait accélérer sans fin (P1, §3.2).

**Textures par carte.** `MaterialManager.DefaultPreparation`
(`TPCICardShaders.dll`) lie quatre textures nommées par le manifeste de la
carte : `_CardColorDiffuse`, `_CardEtch`, `_CardWhitePlateMask`,
`_CardColdFoilMask`. `TrySetTexture` ne pose rien quand le nom est vide :
le slot garde alors la texture par défaut du shader (non attestée).
`CardBasicGraphicLoader.ApplyCardMaterialProperties` lit le champ `_cc` du
manifeste : s'il est rempli, il charge cette texture du bundle de shaders
dans `_CCPatternTex` et met `_UseCCFoil = 1`. **Le laminé est une donnée de
la carte, pas une règle.**

**Masques.** Le foil est multiplié par `_CardWhitePlateMask` au carré
(`DoubleRainbow.frag:135-154`) : là où la plaque est noire, pas de foil.
`_CardEtch` module le reflet et sert de carte de relief
(`DoubleRainbow.frag:270`, `:277-289`). Les textures de carte sont lues en
quatre échantillons décalés par `dFdx` / `dFdy` (anticrénelage maison).

**Gamma.** Les fragments ne contiennent aucune conversion. Le projet est
traité Linear (drapeaux `sRGB` par texture dans `textureFlags.json`, cartes
de direction marquées non sRGB). Le réglage du projet lui-même n'est pas
lisible sans arbre de types : non attesté.

### 2.3 Lorcana

Détail : annexe Lorcana §2.

Shaders d'UI Canvas, un passage, `Blend One OneMinusSrcAlpha`. Le vertex
passe `vs_INTERP0 = TEXCOORD0` et `vs_INTERP2 = COLOR0` ; les fragments ne
lisent que `vs_INTERP0.xy`. Tout est calculé en UV de carte, sans vue, sans
lumière, sans `dFdx`. Projet **Gamma**.

L'animation tient en un scalaire `s`. Variante au repos
(`_SCROLLMODE_TIME`, celle que les matériaux sérialisent) :
`s = _TimeFactor × _CosTime.w` (`CardFoilSilver___SCROLLMODE_TIME.frag:231`).
Variante inclinée : `s = _Tilt.x + _Tilt.y` (`CardFoilSilver.frag:217`).
`_TimeFactor` n'entre pas dans la variante inclinée. Les scripts
`Lorcana.CardFX.{DeviceTilt, FoilMaterial, DeviceRotation}` posent `_Tilt`,
`_DeviceRotationDegrees`, les masques et les couleurs de plaque.

La sortie est un alpha prémultiplié standard : l'alpha vaut
`CardMasks.g × alpha du Graphic`, il découpe les coins et le liseré de la
carte.

### 2.4 Fusion World

Détail : annexe Fusion World §2.

Un seul shader, `Frost/Card`, Unlit, 15 étapes dans l'ordre : Main,
distorsion d'UV, Front, Frame z=0, Middle, Frame z=2, Chara, EffectsLayers,
Holo, Frame2 (la plaque de texte), coût, foil estampé, hologramme, finition,
alpha. Les mots-clés `EFFECTS_LAYER_COUNT_*` choisissent la variante.

Le vertex passe `INTERP0` = UV brut, `INTERP1` = position monde, `INTERP2` =
normale monde. Le fragment normalise `INTERP2` et calcule la vue par
`_WorldSpaceCameraPos − INTERP1` (`FrostCard.frag:325-336`). Le holo ajoute
trois termes dans l'UV de l'arc-en-ciel : la carte de normales `_HoloMap`,
le temps (`atan2(_SinTime.y, _CosTime.y)`), et la vue réfléchie ramenée en
espace objet. Il n'y a aucun uniforme d'inclinaison : seule la rotation
réelle de la carte agit. Le temps lu est `_TimeParameters.x`, en secondes.

## 3. Écarts avec notre moteur

Gravité : **1** change visiblement le rendu de beaucoup de cartes ; **2**
change un finish ou un cas ; **3** fidélité fine ou dette.

### 3.1 Cas déclencheur : Pokémon `DoubleRainbow`

Ce que le shader calcule. L'UV du spectre
(`FX_T_Spectrum_DoubleRainbow`, un dégradé vertical de 32×256) est déformé
par deux lectures du canal rouge de `_DirectionTexture`
(`DoubleRainbow.frag:107-128`). La texture liée,
`T_Holofoil_Mask_RadiantHolo_RG_X_Grad_5`, porte des barres verticales dans
son rouge. Le dégradé est donc découpé en **bandes verticales**. Ce point
est fidèle : les bandes existent dans le client.

Ce qui ne l'est pas :

| Écart                    | Client                                              | Nous                                                                                                                              | Gravité |
| ------------------------ | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------- |
| Largeur des bandes       | `uv.x × 2` sur 0,716 de large : 1,43 période        | corrigé (`9009bea4`) ; était `uv.x × 2` sur 1 : 2 périodes, bandes 28 % plus étroites                                             | 1       |
| Réaction à l'inclinaison | décalage par `N.xy` de la normale monde (`:92-106`) | corrigé (`fba35139`) ; était une matrice identité : le vecteur valait la bitangente au repos, puis un mélange non linéaire        | 1       |
| Animation                | `_Time.y × _GlobalHolofoilAnimTime` (`:109`)        | corrigé (`7e601dbb`) ; était figé, global jamais posé                                                                             | 1       |
| Luminosité               | vue de face : `N·V ≈ 1`                             | corrigé (`98e13e0e`) : œil sur la normale de repos ; était à 37° de la normale, tout l'albédo multiplié par environ 0,79          | 2       |
| Ombre                    | aucune, de face (`_CardLighting_On = 0`)            | corrigé (`963fa23c`, repère en `fba35139`) ; était une lumière qui tournait avec le pointeur autour de `(0,1,0)` lu dans la fiche | 2       |

**Le foil sur le texte.** Le shader multiplie le foil par
`_CardWhitePlateMask²` (`:135-154`) : le client masque. Mais aucune carte
ne porte encore `DoubleRainbow`. Le playroom retombe sur la face par défaut
`https://assets.tcgdex.net/fr/swsh/swsh1/1` (`playroomArt.ts:232-244`),
sans plaque, et le rôle `foilMask` absent est remplacé par du blanc
(`renderer.ts:435-451`). Le foil couvre donc toute la carte par
construction de l'exemple. La vraie couverture sera celle de la plaque `_w`
de la première carte qui portera ce finish. La texture que Unity met dans
un slot non lié est non attestée (bundle purgé) ; rien ne dit que ce soit
du blanc.

Verdict : forme générale fidèle, largeur, mouvement et dosage infidèles,
couverture du texte indéterminée tant qu'aucune carte réelle n'existe.

### 3.2 Pokémon, tous finishes

| #   | Écart                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Preuve client                                                                                  | Preuve moteur                                                                                                             | Gravité |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------- |
| P1  | **Fait (`7e601dbb`, détail sous le tableau).** Global de temps du foil jamais posé : 26 fragments figés (28 matériaux sur 30). `_GlobalReducedMotionSetting`, que nous posions, n'est lu que par `SwSecret` ; `_FoilAnimation` n'est lu par aucun fragment                                                                                                                                                                                                                                                                                                                                                         | `grep _GlobalHolofoilAnimTime data/pokemon/foil/shaders/*.frag` ; `HolofoilAnimManager.Update` | `src/effects/pokemon/materials.ts:41-52`                                                                                  | 1       |
| P2  | **Fait (`9009bea4`, détail sous le tableau).** UV `0..1` au lieu des UV du mesh : motifs comprimés de 28 % en largeur et décalés                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `card-uv-rect.json` ; lectures sans `_ST` (§2.2)                                               | `renderer.ts:99-102` ; le commentaire `materials.ts:448-450` connaît le recadrage mais en conclut que tout est équivalent | 1       |
| P3  | **Fait avec P2 (`9009bea4`) : réécriture supprimée.** La compensation de P2 était une réécriture de source par nom d'échantillonneur (`_Tex_CC`, `_StarsTexture`, `_CrossTexture`…) : elle ne couvre ni spectres, ni reflets, ni cartes de direction, et elle nomme des textures d'un jeu dans le core                                                                                                                                                                                                                                                                                                             | —                                                                                              | `renderer.ts:243-316`                                                                                                     | 1       |
| P4  | **Fait (`fba35139`, détail sous le tableau).** `unity_WorldToObject` = identité alors que la base est inclinée : la « normale objet » varie, la réaction à l'inclinaison est fausse pour 26 fragments                                                                                                                                                                                                                                                                                                                                                                                                              | `DoubleRainbow.frag:92-104`                                                                    | `renderer.ts:1100-1108`, `:340-353`                                                                                       | 1       |
| P5  | **Fait (`fba35139`, détail sous le tableau).** La lumière tourne avec le pointeur ; dans le client elle est fixe et la carte tourne                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `CardLightDirectionSetting`, `DragRotator`                                                     | `lightDirection.ts:74-104`, `renderer.ts:1195-1202`                                                                       | 1       |
| P6  | **Fait (`963fa23c`, détail sous le tableau).** Axe de lumière et limite d'ombre lus dans la fiche, que le client écrase par bloc de propriétés. Les fiches disent `(0,1,0)`, `(0,0,1)`, `(0,0,−1)`, `(5,1,0)` et des limites de 0,3 à 1 ; le client pose `(0,0,−1)` et 0,7 pour toutes, puis coupe l'ombrage pour les cartes vues de face : nous assombrissons des cartes que le client n'assombrit pas                                                                                                                                                                                                            | `CardMaterialProperties.Default`                                                               | `lightDirection.ts:107-114` (`restLightFromSheet`), `materialSheets.json`                                                 | 1       |
| P7  | **Fait (`fba35139`, détail sous le tableau).** `FlatSilver` et `SvUltra` reçoivent les varyings de l'autre convention : leurs tangente, normale et bitangente sont des lignes de matrice mélangées                                                                                                                                                                                                                                                                                                                                                                                                                 | `FlatSilver.frag:162-173`                                                                      | `renderer.ts:123-126` ; le commentaire `lightDirection.ts:189-194` décrit le symptôme                                     | 1       |
| P8  | **Fait (`fba35139`, `98e13e0e`, puis `4bf8d2da` pour la distance et la taille, détail sous le tableau).** Caméra, taille de carte, repos penché : réglés à l'œil, justifiés par des noms de finishes                                                                                                                                                                                                                                                                                                                                                                                                               | caméra `CardCamera` : perspective 60°, dans l'axe de la carte                                  | `lightDirection.ts:44-68`, `:181-186` ; `renderer.ts:63-75`                                                               | 2       |
| P9  | **Tranché (`fba35139`) : l'amplitude sous le pointeur est un choix d'interaction de l'app, déclaré en un seul endroit (`leanPolicy.ts`), pas une valeur du client.** Amplitude d'inclinaison ±18° ; le client borne à 29,1° (valeurs sérialisées ; 39,8° avec celles du constructeur)                                                                                                                                                                                                                                                                                                                              | `DragRotator..ctor`                                                                            | `leanPolicy.ts:9`                                                                                                         | 2       |
| P10 | **Fait (`a3942696`, `31c603ac`, détail au §3.5).** Laminé choisi par une énumération et trois noms de textures en dur ; le client lit le nom de la plaque dans le manifeste de la carte                                                                                                                                                                                                                                                                                                                                                                                                                            | `ApplyCardMaterialProperties`, champ `_cc`                                                     | `materials.ts:355-382`                                                                                                    | 2       |
| P11 | **Fait (`31c603ac`, détail au §3.5) : 51 liaisons étaient redondantes, 25 sans effet, une fausse (`SwHolo`), 4 remplissaient un slot que le client laisse vide ; restent 5 échantillonneurs que le shader ne déclare pas, non attestés.** 101 liaisons de textures écrites à la main par finish, dont des échantillonneurs anonymes (`_Sampler5705`) attribués par ressemblance                                                                                                                                                                                                                                    | —                                                                                              | `materials.ts:126-314`                                                                                                    | 2       |
| P12 | **Fait (`f8ae243c`, `31c603ac`, détail au §3.5) : les six textures de la liste sont bilinéaires dans le client.** Réglages de texture : toutes en Repeat, bilinéaire, sans mips ; six textures forcées en plus proche voisin par une liste de noms                                                                                                                                                                                                                                                                                                                                                                 | bundle purgé : non attesté                                                                     | `materials.ts:93-119`                                                                                                     | 2       |
| P13 | **Fait (`f8ae243c`, `31c603ac`, détail au §3.5).** Repli d'un slot non lié choisi par rôle (blanc, noir, gris) ; le client garde la texture par défaut du shader                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `MaterialManager.TrySetTexture`                                                                | `renderer.ts:435-463`                                                                                                     | 2       |
| P14 | **Fait (2026-12-17) : forçage supprimé, la fiche est servie telle quelle ; aucun fragment ne lit `_FoilAnimation`.** `_FoilAnimation` forcé à 1 quand la fiche dit 0                                                                                                                                                                                                                                                                                                                                                                                                                                               | —                                                                                              | `materials.ts:332-348`                                                                                                    | 3       |
| P15 | **Fait (2026-12-17) : la justification était fausse, la valeur reste.** Le ×2 des cartes regardées ne tient pas à `SunLava`, dont la dérivée est normalisée. Mesuré contre ×4 (moyenne /255, carte de 280 px) : `SunLava` 1,6 à ×1 et 0,4 à ×2, autres foils Pokémon 1,0 à 1,5 puis 0,3 à 0,5, Lorcana 3,0 à 4,0 puis 0,9 à 1,5                                                                                                                                                                                                                                                                                    | —                                                                                              | `capabilities.ts` (`foilRenderScale`)                                                                                     | 3       |
| P16 | **Fait (2026-12-17).** Matrices objet en miroir : le moteur mettait la tangente de la face sur +X objet, l'export OBJ d'`unityfs-js` inversant X. Le client affiche le recto par le mesh `CardFront` (`resources.assets`), de mêmes taille et UV que la face +Z de `Card`, tangente `(−1 ; 0 ; 0)`, sous un demi-tour autour de Y (`CardModelAnchor`). L'extraction écrit `mesh.face`. Écart mesuré au même instant, avec et sans miroir (moyenne sur 255) : `SunBeam` 8,1, `AngledPillars` 3,7, `Thatch` 2,9, `Squares` 2,2, `RGBFoil` 1,1 ; presque nul pour `CrackedIce`, `Galaxy`, `SolidColor` ; nul ailleurs | 2                                                                                              |

**P1, état au 2026-12-16.** La scène du client porte le global et sa loi
(`FoilScene.globals`, `963fa23c` ; `timeFloats` en `7e601dbb`), et le
moteur lui donne l'horloge partagée, en secondes. Vérifié
dans le navigateur, moteur actuel, sans pointeur : deux images séparées de
2π s (une période de l'oscillation de repos, qui s'annule donc) diffèrent
pour 28 matériaux sur 30 au banc, et pour les 8 cartes actives du playroom.
Pas comparé à un client en marche. Restent :

- **`SwSecret` est immobile.** Son fragment lit `_Time.y ×
_GlobalReducedMotionSetting` (`SwSecret.frag:111`), un nom que rien n'écrit
  dans le client 1.45.1 : il vaut 0, comme un global Unity jamais posé. Le 1
  ajouté un temps est retiré. À voir dans la vérification ci-dessous.
- **8 fragments accélèrent : à vérifier dans le client en marche.**
  `AngledPillars`, `Celebrations`, `Cosmos`, `CrackedIce`, `DoubleRainbow`,
  `Stamped`, `SunBeam` et `SunLava` multiplient `_Time.y` par
  `_GlobalHolofoilAnimTime`, deux temps dans notre lecture : leur vitesse croît
  avec la durée d'affichage. **Décision du propriétaire (2026-12-17)** : servir
  la dernière version telle quelle, sans reprendre la 1.44.0 ni changer une
  valeur. Un tel bug visible chez l'éditeur est peu probable ; nous interprétons
  sans doute mal quelque chose. Le mécanisme de reprise de versions
  (`00ce2231`, `aca637cb`) est retiré.
  - **À faire** : lancer la dernière version de TCG Live, ouvrir en grand une
    carte `SunBeam` (3 898 faces) ou `Cosmos` (1 289 faces), la laisser plusieurs
    minutes, et regarder si le reflet accélère. Refaire après avoir fermé et
    rouvert la carte, puis après un retour au menu. Regarder aussi si une carte
    `SwSecret` est immobile.
  - **Si le client n'accélère pas**, chercher ce qu'on lit mal : l'origine de
    `_Time` (remise à zéro ?), la vitesse courante du
    `HolofoilAnimManager` (son instance porte `0 → 0`, `1 → 0,5`, `2 → 1`), ou un
    réglage du joueur.
  - **Historique** : la 1.44.0 calculait `_Time.y × _GlobalReducedMotionSetting`,
    un facteur ; la 1.45.1 met le temps cumulé à sa place et réduit les
    coefficients (`AngledPillars` 0,0075 → 0,0005 ; `SunBeam` 0,01 → 0,00025).
  - **Vérifié dans tout le client macOS 1.45.1** (2026-12-17) : ses shaders Metal
    (`shadersbundle` StandaloneOSX) portent le même produit dans les mêmes 8
    fragments. Seul `HolofoilAnimManager` appelle `SetGlobalFloat` ; aucun
    matériau ni bloc de propriétés ne redéfinit ce global ; `Time.timeScale`
    n'est changé que par des outils de debug et de capture. `_Time` repart de
    zéro au chargement du menu ou d'un match (chargements simples ; doc Unity),
    le menu entier étant une seule scène : l'accélération y est bornée par la
    durée de la scène, pas absente. L'instance
    (`level1`, objet `GameManager`, active, gardée entre les scènes) porte
    `0 → 0`, `1 → 0,5`, `2 → 1` et une vitesse de 1 au départ. Non vu : un client en marche.
  - **Revérifié le 2026-12-18, macOS et Android 1.45.1.** Aucun facteur caché :
    - **macOS** (`TPCI.RainierClient.dll`, IL relu) : `HolofoilAnimManager`
      n'a pas d'autre écriture du temps que `Awake` et `Update`.
      `SetCurrentSpeedForFoilSetting` ne fait que `Max(0, table[option])` et
      désactive le composant sur `OFF`.
    - **Shaders et matériaux** : aucun shader ne déclare
      `_GlobalHolofoilAnimTime` dans ses propriétés (`m_PropInfo`), aucun
      matériau ne le sauve (`m_SavedProperties`). `_CustomSpeedMultiplier`
      (`Cosmos`, `AceFoil`) et `_Test_Speed` (`Cosmos`) sont des restes
      qu'aucun fragment 1.45.1 ne lit.
    - **Moteur** : pipeline intégré (ni URP ni HDRP), donc `_Time` est posé
      par Unity seul.
    - **Android** : APK 1.45.1 (versionCode 1340455) tiré du téléphone par
      `adb` et rangé dans `data/pokemon/staging/apks/`. `libil2cpp.so`
      compile `Update` (`0x4a9d838`) en
      `fmodf(cumul + Time.deltaTime × vitesse, 800)` puis `SetGlobalFloat`.
      Les seuls appels à `Shader.SetGlobalFloatImpl` sont `Awake` et `Update`,
      et l'APK ne relie aucun `SetGlobalVector`. `global-metadata.dat` n'a pas
      de littéral `_Time` ni `_GlobalReducedMotionSetting`.
    - **Bilan** : le code client donne la même loi que notre moteur. Reste à
      voir un client en marche.
  - **Échantillonneurs numérotés** (`_Sampler5779`…) : leur nom change à chaque
    version du client, qui ne leur donne ni propriété, ni texture. Plus aucun
    n'est cité ni lié dans le pack : le fragment n'en lit qu'un point (une
    graine), le repli neutre du moteur suffit. Un test échoue si une version
    future les lit sur toute la face.
- **Noms de finishes sans table (2026-12-17).** `FlatSilver_CC`, `Rainbow02` et
  `SwSecreT02` (matériaux) et `25thConfetti` (fragment) ne sont dans aucun bundle,
  1.44.0 ou 1.45.1, ni sur aucune carte : correspondances, fiches de playroom et
  recettes CSS de ces noms supprimées. Les 37 noms portés par les cartes mènent à
  un matériau du client par la règle générale de `foilManifestToShader` ; un test
  le vérifie sur `cards.json`.
- ~~**Repli sur 800 s**~~ : repris (`963fa23c`), avec la vitesse du client
  (1), lus ensemble dans `HolofoilAnimManager::Update` et son constructeur.
  Vérifié par test seulement : rien ne change avant 13 minutes d'affichage.

**P2 et P3, état au 2026-12-16.** Première tranche du contrat de scène
(ADR-053). L'extraction écrit `data/pokemon/foil/scene.json` à côté
de `card-uv-rect.json`, du même mesh, avec sa preuve
(`sharedassets1.assets, mesh Card`) ; le pack attache la scène à ses
matériaux (`FoilMaterial.scene`) ; le vertex du moteur émet les UV du mesh et
les textures de carte (liées par rôle, recadrées sur disque) sont reposées
dans leur carré d'origine au chargement. La réécriture par nom
d'échantillonneur (`aspectCorrectSquareMotifUv`) est supprimée : un seul
chemin. Sans `scene.json`, le moteur garde les UV `0..1` (Lorcana, Fusion
World : inchangés).

- **Revérifié dans les sources** : le rectangle (`card-uv-rect.json`), et les
  quatre lectures d'une texture de carte à `vs_TEXCOORD0.xy` brut
  (`RGBFoil.frag:218`, `SunPillar.frag:127`, `:304`, `SvUltra.frag:91`).
- **Fichier écrit sur disque** : `scene.json` a été produit par le générateur
  (`syncFoilSceneFile`) depuis le `card-uv-rect.json` déjà présent, sans
  relancer l'extraction (elle aurait aussi réécrit le dos de carte). Une Sync
  l'écrit désormais d'elle-même, y compris quand le scan du mesh est sauté.
- **Vu dans le navigateur**, serveur de dev, avant puis après, au banc
  (moteur à gauche, scène du client à droite) : `DoubleRainbow`, bandes
  verticales plus étroites que la référence avant, de même largeur après ;
  `FlatSilver_CC`, Poké Balls de même taille mais grille décalée avant,
  alignée sur la référence après. Vus après seulement : `SunPillar`,
  `RGBFoil`, `Cosmos`, `RadiantHolo`, `SvUltraGoldRainbow` (faces et textes
  en place, dont les lectures sans `_ST`), le playroom Pokémon (les 8 tuiles
  WebGL rendent), et une carte Lorcana et une Fusion World au banc (rendu
  WebGL présent, pas de régression visible).
- **Non vu** : les 20 autres matériaux Pokémon un par un ; la carte sous le
  pointeur (inclinaison) ; Lorcana et Fusion World avant/après côte à côte
  (leur chemin ne change que par un uniforme à l'identité) ; un client en
  marche.
- **Ce que la tranche change pour les finishes que la réécriture couvrait**
  (plaques CC, étoiles, points, croix, grille Squares) : l'échelle reste la
  même à 0,4 % près (0,7158 lu du mesh contre 0,7188 de l'ancienne
  constante), mais le motif est décalé de `0,142 × s` en `u`, comme dans le
  client. Pour tout le reste (spectres, barres, reflets, cartes de
  direction), l'échelle en largeur change de 28 %.
- **Coût** : chaque texture de carte Pokémon est agrandie à son carré
  (environ 40 % de mémoire GPU en plus par texture de carte).
- ~~**Reste dans le core** : la constante `LIVE_CARD_ASPECT`~~ : partie avec
  la caméra (P8, `4bf8d2da`).

**P6, état au 2026-12-16** (`963fa23c`). L'extraction lit le code du client
et ses scènes sérialisées (`lib/unity/clientShaderState.ts`, sorti du banc) et
range le résultat dans `scene.json`. Le bloc de propriétés prime sur la fiche
du matériau, sans nom de jeu dans le core.

| Valeur                                     | Preuve                                                                                     | Ce qu'elle remplace                                                  |
| ------------------------------------------ | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| `_CardLighting_On = 0`                     | `Card3DGraphicLoader._useCardEdgeShading`, 15 instances sur 16 ; même valeur dans le bloc  | 1 dans toutes les fiches et dans les flottants de base du pack       |
| `_ShadowDarknessLimit = 0,7`               | `CardMaterialProperties::Default`                                                          | 0,3 à 1 selon la fiche, 0,75 de base                                 |
| `_LightDirection = (0, 0, −1, 0)`          | `CardMaterialProperties::Default` ; même valeur pour le préréglage « de face » (15 sur 16) | la lumière qui tournait avec le pointeur autour de l'axe de la fiche |
| `_OverallBrightness = 1`                   | `CardMaterialProperties::Default`                                                          | le repli du renderer et celui du pack (même valeur)                  |
| `_GlobalHolofoilAnimTime`, `(t × 1) % 800` | `HolofoilAnimManager::Update`                                                              | le temps sans repli, déclaré à la main par le pack                   |
| `_UseCCFoil` : `null`                      | calculé par carte (`_cc` du manifeste), non appliqué                                       | rien : le choix du laminé reste celui du pack (P10)                  |

- **`_GlobalReducedMotionSetting`** : recherché de nouveau, en ASCII et en
  UTF-16, dans tout `staging/desktop-client/Data` : absent. Les deux
  appels à `SetGlobalFloat` de `TPCI.RainierClient.dll` sont dans
  `HolofoilAnimManager`, pour `_GlobalHolofoilAnimTime`. `_ReducedMotion` existe dans
  `sharedassets1.assets`, mais c'est la propriété d'un autre shader. Le pack
  garde 1 pour `SwSecret`, choix du propriétaire (`c360938a`), **non attesté**.
- **Fragments qui échappent au bloc**, parce que le client ne pose pas leurs
  noms : `SwHolo` (`_CardLighting_On1`, `_ShadowDarknessLimit1`,
  `_LightDirection1`) garde l'ombrage de sa fiche, dans le client aussi ;
  `AngledPillars` lit `_LightDirectionWorld`, sans effet une fois l'ombrage
  coupé.
- **Repère.** `(0, 0, −1)` est dans le repère du client, où la face regarde
  −Z. Aligné en `fba35139` : la pose de la carte vient du même client, la face
  au repos regarde cette lumière.
- ~~**Le repos penché reste** (`meshLeanWithRestBias`)~~ : supprimé en
  `fba35139`, avec la lecture de l'axe de lumière de la fiche.
- **`scene.json` régénéré** par le générateur depuis le disque
  (`card-uv-rect.json`, client et fragments déjà posés), sans Sync ni Extract.
- **Vu au banc**, 30 matériaux, luminosité moyenne de la face (0 à 255)
  avant → après, et la référence : `SunPillar` 105 → 124 (124),
  `CrackedIce` 154 → 181 (181), `Cosmos` 169 → 199 (199), `Tinsel`
  152 → 178 (178), `RadiantHolo` 112 → 131 (134), `AceFoil` 113 → 134 (139),
  `SvUltra` 122 → 144 (154), `Stamped` 182 → 184 (184). Presque inchangés :
  `SwSecret`, `Galaxy`, `Thatch`, `SolidColor` (limite 1 dans la fiche, ombrage
  déjà nul), `SwHolo` (ci-dessus), `DoubleRainbow` (117 → 119 pour 123 : sa
  lumière de fiche était dans l'axe de la face).
  Les écarts qui restent viennent de la pose et de la caméra (`Celebrations` et
  `SunBeam` passent même au-dessus de la référence). L'inclinaison de repos fait
  varier ces moyennes de quelques points.
- **Vu au playroom** : 13 finishes en WebGL, dont `DoubleRainbow`, `SunPillar`
  et `SwSecret`. Fusion World (`card`) et Lorcana (`CardFoilCalendarWave`) au
  banc : rien de changé à l'œil, moyennes identiques à moins d'un point.
- **Non vu** : un client en marche ; le repli à 800 s à l'écran ; la page
  servie telle quelle après l'écriture du fichier (voir le point suivant).
- **Cache du serveur** (corrigé le 2026-12-17 : `/api/admin/foil-meta` relit un
  fichier réécrit, `refreshFoilMeta`). Le serveur Next gardait `scene.json` en mémoire
  (`foilMetaLoad.ts`) : tant qu'il n'a pas redémarré, il sert l'ancienne scène,
  sans global, et les foils Pokémon sont **figés**. La vérification a fait lire
  à la page le fichier du disque. Même effet pour une installation dont
  l'Extract n'a pas été relancé : `foil-status` le signale alors
  (`_GlobalHolofoilAnimTime`, « nothing sets it »).

**P4, P5, P7, P9, état au 2026-12-17** (`fba35139`, `98e13e0e`). Tranche 3
du §8 : la carte pivote dans la scène du client, la lumière et la caméra sont
des constantes du monde.

Ce qui a été relu dans les sources avant de coder :

| Fait                                                      | Preuve                                                                                                                                                                                                                |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 26 fragments ramènent la normale monde en espace objet    | `DoubleRainbow.frag:92-104` ; `grep -L WorldToObject` ne rend que `FlatSilver` et `SvUltra`                                                                                                                           |
| Deux conventions de varyings                              | `FlatSilver.frag:162-173` (`TEXCOORD1` tangente, `3` bitangente, `2` normale, multipliées par `vs_NORMAL0`), `:218` (`TEXCOORD4` position) ; seuls `FlatSilver` et `SvUltra` déclarent `vs_NORMAL0` et `vs_TEXCOORD4` |
| La carte fait face à la caméra de sa vue                  | 26 vues relues (`readClientScenes`) : 11 ont une caméra sans rotation (menus, fin de partie), 15 la caméra de combat `(0,5225 ; 0 ; 0 ; 0,8526)`, qui plonge de 63°                                                   |
| Le glisser est borné à 29,1°                              | `DragRotator` sérialisé, 23 instances sur 23 : `dragLimit = 1000`, `dragResolution = 1800`, `invertLookVector = true`                                                                                                 |
| La lumière « de face » `(0, 0, −1)` et l'ombrage coupé    | `Card3DGraphicLoader` sérialisé, 15 instances sur 16                                                                                                                                                                  |
| Le mesh porte sa largeur sur X, sa hauteur sur Y, face +Z | `cardQuadFromObjText` (`lib/unity/cardQuad.ts`), sur l'export du mesh `Card`                                                                                                                                          |

Non relu : le code IL de `DragRotator` et de `LookAtTargetProvider`. Les
symboles `LookRotation`, `get_up`, `set_rotation`, `set_localRotation` sont
dans `TPCI.RainierClient.dll`, mais quelle méthode les appelle, et si la
rotation est locale ou monde, n'a pas été redésassemblé dans cette tranche.

Ce qui est fait :

- **Pose** (`core/render/foil/cardPose.ts`, sorti du banc) : la base monde de
  la carte inclinée, ses matrices objet ↔ monde et la convention de varyings
  du fragment. L'inclinaison a la construction d'un
  `LookRotation(cible, haut)` : la tangente reste perpendiculaire au haut de
  repos.
- **`scene.json` porte `pose.rest`** : la base de la carte au repos, face à la
  caméra de sa vue. Le client a deux poses (menus et combat) ; le générateur
  écrit celle de la vue où la carte est la plus grande à l'écran
  (`OverlayCanvas_BigCard`, caméra sans rotation), et la preuve dit combien de
  vues la partagent (11 sur 26). **Laquelle est « la » vue du produit reste
  une décision du propriétaire** (prise le 2026-12-17, voir P8 plus bas) : en combat la normale monde
  vaut `(0 ; 0,89 ; −0,45)` et les fragments ne rendent pas le même foil.
- **Vertex générique** : il reçoit la base inclinée et émet `TEXCOORD1..3` en
  lignes de matrice ou en vecteurs entiers selon ce que le fragment déclare
  (P7), la position monde et la normale objet. `unity_WorldToObject` et
  `unity_ObjectToWorld` suivent l'inclinaison (P4).
- **Lumière** : celle du bloc de propriétés, dans le repère de la pose (P5).
  Lu dans la page, carte au repos : normale `(0 ; 0 ; −1)`, lumière
  `(0 ; 0 ; −1)`.
- **Œil** (`98e13e0e`) : une carte posée est vue de face, l'œil est sur sa
  normale de repos. Les 37° d'écart compensaient l'ancien repère. Sa distance
  (2,14 unités pour une demi-hauteur de carte de 0,12, soit 8,9 hauteurs)
  n'est attestée par rien : elle reste, jusqu'à la tranche caméra.
- **Retirés** : `lightDirection.ts` en entier (lumière mobile, repos penché
  selon l'axe de lumière de la fiche, caméra en dur, aides nommées d'après
  deux finishes), `u_CardLean`, `identityMatrixColumns`.
- **Sans pose déclarée** (Lorcana ; Fusion World a la sienne depuis F13), le moteur garde sa pose
  neutre : face vers +Y, matrices à l'identité, œil `(0 ; 1,7 ; 1,3)`. Ce n'est
  la pose d'aucun client ; elle part quand le pack déclare la sienne.

Ce qui reste un choix de l'app, déclaré comme tel :

- **Amplitude sous le pointeur** : 18° au bord, par axe (`FOIL_MAX_TILT_DEG`,
  `leanPolicy.ts`). C'est aussi la rotation CSS de la carte, que la pose du
  shader suit. Le client borne son glisser à 29,1° en norme : valeur attestée,
  non reprise, et non écrite dans `scene.json` tant que rien ne la lit.
- **Balancement au repos** (`idleLean.ts`) : le client n'en a pas.

**`scene.json` régénéré** par le générateur (`syncFoilSceneFile`) depuis le
disque, sans Sync ni Extract. Une Sync l'écrit désormais d'elle-même.

**Mesuré au banc**, serveur de dev, avant (`7199d35d`) et après (`98e13e0e`) :
écart moyen par canal (0 à 255) entre « Actuel » et « Proposé », images
réduites à 64×90. Au repos, moyenne sur une période du balancement et
minimum (l'instant où le balancement passe par zéro) ; sous le pointeur,
pointeur tenu à 85 % de la largeur et 25 % de la hauteur.

| Finish          | Repos, avant (min) | Repos, après (min) | Incliné, avant | Incliné, après |
| --------------- | ------------------ | ------------------ | -------------- | -------------- |
| `FlatSilver`    | 21,1 (10,8)        | 2,2 (1,2)          | 18,7           | 9,0            |
| `SwSecret`      | 5,4 (3,0)          | 2,4 (0,1)          | 15,7           | 5,5            |
| `SunPillar`     | 11,0 (6,9)         | 7,7 (2,8)          | 14,2           | 12,4           |
| `SvUltra`       | 10,5 (5,7)         | 6,6 (2,9)          | 14,9           | 12,4           |
| `AceFoil`       | 20,6 (13,5)        | 15,3 (9,2)         | 29,1           | 17,9           |
| `PikachuFoil`   | 33,6 (23,0)        | 24,6 (11,7)        | 40,2           | 30,3           |
| `RadiantHolo`   | 5,3 (3,7)          | 4,6 (1,4)          | 8,7            | 8,9            |
| `DoubleRainbow` | 9,6 (4,5)          | 9,9 (2,2)          | 37,9           | 21,3           |
| `Cosmos`        | 0,4 (0,1)          | 0,5 (0,1)          | 1,1            | 0,9            |
| `RGBFoil`       | 31,5 (12,8)        | 32,2 (12,0)        | 44,2           | 35,9           |
| `SolidColor`    | 28,9 (27,8)        | 31,7 (27,3)        | 43,9           | 33,7           |
| `SunLava`       | 14,2 (13,0)        | 15,7 (14,6)        | 16,5           | 21,2           |

Lecture : `FlatSilver` (P7) et les finishes à terme de vue se rapprochent
nettement ; `SunLava`, `SolidColor` et `RGBFoil` au repos ne bougent pas ou
reculent d'un à trois points. Ce qui sépare encore les deux colonnes n'est
plus la pose : le balancement au repos (le banc n'en a pas, d'où l'écart
entre moyenne et minimum), l'amplitude (18° contre 29,1°) et la distance de
caméra (8,9 hauteurs de carte contre 1,03). La mesure sous le pointeur est
bruitée : une seule pose, et deux passes d'avant ont donné 17,9 et 37,9 pour
`DoubleRainbow`.

Entre les deux commits, avec la pose mais l'œil encore à 37° : `SunLava` au
repos montait à 30,3, `DoubleRainbow` à 12,8, `SunPillar` à 13,2. C'est ce
qui a fait retirer l'écart de l'œil dans cette tranche.

- **Vu au banc** : les 12 finishes du tableau, repos et pointeur. Uniformes
  lus dans la page sur `RGBFoil` : mêmes valeurs des deux côtés, hors pose de
  l'instant et distance de caméra.
- **Vu au playroom** (grille Pokémon, WebGL) : 8 tuiles rendent
  (`SvUltraGoldRainbow`, `AngledPillars`, `DoubleRainbow`, `SvUltraScodix`,
  `Celebrations`, `ClassicFoil`, `PikachuFoil`, `RadiantHolo`). Pointeur à
  droite : normale `(0,28 ; 0 ; −0,96)` ; en bas : `(0 ; −0,28 ; −0,96)` ; la
  rotation CSS de la carte a le même angle et le même sens.
- **Lorcana et Fusion World, avant → après**, même mesure : `foil-holo`
  24,0 → 24,2, `para` 28,9 → 28,9, `CardFoilCalendarWave` et
  `CardFoilGlitter` 0,1 → 0,1 au repos ; sous le pointeur 21,3 → 21,5,
  27,5 → 27,5, 14,6 → 14,9, 6,8 → 6,9. Inchangés au bruit près.
- **Non vu** : les 18 autres matériaux Pokémon avec la mesure sur une
  période ; `SwHolo`, seul fragment à lire `unity_ObjectToWorld` ; la page
  servie telle quelle (le serveur garde l'ancien `scene.json` en mémoire, la
  vérification a fait lire à la page le fichier du disque) ; un client en
  marche.
- **Tant que le serveur n'a pas redémarré**, ou sur une installation dont
  l'Extract n'a pas été relancé, la scène n'a pas de pose : les foils Pokémon
  prennent la pose neutre, sans le repos penché d'avant, avec une lumière du
  client qui n'est pas dans leur repère (sans effet, ombrage coupé).
  `foil-status` ne signale pas une pose absente.

**P8, état au 2026-12-17** (`d5f7fec3` banc, `4bf8d2da` moteur). Tranche 4 du
§8 : la distance de l'œil et la taille de la carte viennent du client.

**Décision du propriétaire (2026-12-17)** : la pose de repos de l'app est la
vue de menu, carte de face et en grand comme dans l'écran de collection. La vue
de combat reste l'autre option attestée. Le choix est déclaré en un seul
endroit, `effects/pokemon/clientView.ts`, que lisent le générateur et le banc.

Ce qui a été relu dans les sources :

| Fait                                                                                                                                                  | Preuve                                                                                                                                              |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| La vue que prenait le générateur est une vue de menu, mais celle de **l'achat en boutique**, pas celle de la collection                               | `level4` : `OverlayCanvas_BigCard` porte `PurchaseableCardOverlayController` ; `BigCardOverlayController.cs` est sous `FrontEnd/Screens/ShopScreen` |
| La fiche de la collection est `OverlayCanvas_FullCard` : c'est la vue déclarée                                                                        | `level4` : `AddCardOverlayManager` (`UI/DeckEditor/Collection/AddCardOverlayManager.cs`)                                                            |
| Caméra `UI Overlays`, perspective, champ 60°, sans rotation ; carte à 61 % de la hauteur d'écran, 1,43 hauteur de carte                               | `level4`, deux ancres qui s'accordent. La troisième porte une échelle de 0,65 (animation) : écartée                                                 |
| La taille du mesh compte, pas seulement le rapport : `RGBFoil` et `AngledPillars` ajoutent un axe unitaire à la position de la caméra en espace objet | `RGBFoil.frag:115-131`, `AngledPillars.frag:71`                                                                                                     |
| Mesh `Card` : 6,397 × 8,900 unités d'objet                                                                                                            | `sharedassets1.assets` ; `Card3D.cardWidth` vaut 6,4                                                                                                |
| La position absolue de la caméra est sans effet                                                                                                       | les 12 fragments qui normalisent `_WorldSpaceCameraPos` n'en tirent qu'une constante, effacée par `dFdx` / `dFdy`                                   |

Les deux vues de menu ont la même pose : `pose.rest` ne change pas. La distance
passe de 8,9 hauteurs (réglée à l'œil) à 1,43, soit 12,58 unités d'objet. Avec
la vue boutique elle aurait été de 1,03.

Ce qui est fait :

- **`scene.json`** porte `camera.distance` (unités d'objet), `camera.fovDeg` et
  `mesh.size`. Régénéré depuis le disque, sans Sync ni Extract.
- **Le core** pose l'œil à cette distance et donne au vertex la taille de la
  face. Retirés : `POSED_EYE_DISTANCE`, `LIVE_CARD_HALF_HEIGHT`,
  `LIVE_CARD_ASPECT`. Distance et taille vont ensemble : si l'une manque, le
  moteur garde les deux valeurs neutres.
- **Le champ** est écrit avec sa preuve mais ne change rien de plus au rendu :
  il est déjà compris dans la distance, et la carte n'est pas projetée. La
  perspective CSS (900 px) reste un choix de l'app.
- **Vue absente ou ambiguë** : valeurs `null`, aucune autre vue ne la remplace.

Non attesté : la position de la carte à l'affichage (interface rangée hors
écran : carte centrée) ; l'effet de `CustomCanvasScaler` hors 16:9 ; l'échelle
du mesh dans le prefab de carte, supposée 1 parce que sa largeur est celle de
`Card3D.cardWidth` à 0,05 % près ; si c'est `UI Overlays` ou la `CardCamera` de
la même fiche qui dessine la carte (même champ, même axe, plans à 1247 et 1255
unités de canevas).

**Mesuré au banc**, vue `OverlayCanvas_FullCard`, écart moyen par canal (0 à 255) entre « Actuel » et « Proposé », images réduites à 64×90. L'horloge de la
page est pilotée : 24 instants sur une période du balancement, les mêmes avant
et après. Deux passages rendent les mêmes chiffres, sauf `SvUltra` (jusqu'à
5 points selon la phase de départ). « Neutre » est le minimum, quand le
balancement passe par zéro. Pointeur à 85 % / 25 %.

| Finish                              | Neutre, avant → après | Repos moyen, avant → après | Incliné, avant → après |
| ----------------------------------- | --------------------- | -------------------------- | ---------------------- |
| `SolidColor`                        | 16,5 → 0,0            | 18,8 → 9,0                 | 16,9 → 19,8            |
| `SunLava`                           | 9,1 → 0,0             | 9,8 → 6,8                  | 19,1 → 14,3            |
| `AngledPillars`                     | 7,0 → 0,0             | 7,8 → 3,9                  | 8,8 → 7,5              |
| `AceFoil`                           | 2,5 → 0,0             | 13,4 → 12,5                | 23,5 → 22,0            |
| `PikachuFoil`                       | 2,3 → 0,0             | 24,2 → 24,0                | 34,3 → 33,7            |
| `Celebrations`                      | 2,3 → 0,0             | 11,8 → 11,7                | 13,2 → 13,2            |
| `RGBFoil`                           | 1,4 → 0,0             | 44,9 → 44,7                | 75,0 → 74,9            |
| `SwHolo`                            | 1,3 → 0,0             | 2,3 → 1,7                  | 8,7 → 6,4              |
| `DoubleRainbow`                     | 1,1 → 0,0             | 10,3 → 9,9                 | 20,0 → 20,1            |
| `FlatSilver`                        | 1,0 → 0,0             | 9,4 → 9,1                  | 22,6 → 22,6            |
| `SunPillar`                         | 0,9 → 0,0             | 7,2 → 6,9                  | 14,8 → 14,3            |
| `SvUltra`                           | 0,6 → 0,0 à 0,5       | 10,2 → 7,9 à 10,0          | 14,8 → 10,2 à 14,7     |
| `CrackedIce`                        | 0,4 → 0,0             | 2,6 → 2,4                  | 12,0 → 11,8            |
| `RadiantHolo`                       | 0,2 → 0,0             | 5,2 → 5,2                  | 8,9 → 8,8              |
| `Stamped`                           | 0,1 → 0,0             | 0,2 → 0,1                  | 0,2 → 0,3              |
| `SwSecret`, `ClassicFoil`, `Cosmos` | 0,0 → 0,0             | inchangé                   | inchangé               |

Carte au repos sans balancement, le moteur rend la même image que le banc. Ce
qui reste vient de deux choix de l'app : le balancement au repos et l'amplitude
de 18° contre 29,1°. `SolidColor` recule de 3 points sous le pointeur pour cette
raison. Un écart nul dit que le moteur suit la scène lue, pas qu'il a été
comparé à un client en marche.

- **Lorcana et Fusion World** : `CardFoilCalendarWave`, `CardFoilGlitter`,
  `foil-holo` et `para`, six instants chacun, identiques au pixel près avant et
  après.
- **Vu au playroom** (grille Pokémon, WebGL) : une vingtaine de tuiles, dont
  `DoubleRainbow` sous le pointeur, `SunLava`, `SolidColor` et `RGBFoil`.
- **Non vu** : la page servie telle quelle. Le serveur garde l'ancien
  `scene.json` en mémoire ; la vérification a fait lire à la page le fichier du
  disque. Tant qu'il n'a pas redémarré, Pokémon garde la distance neutre.

### 3.3 Lorcana

Détail et références : annexe Lorcana §3.

| #   | Écart                                                                                                                                                                                       | Gravité |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| L1  | **Fait (`a1ce3476`, transcrit).** Couleur de plaque écrite sur `_VarnishLightColor` quand le matériau n'a pas `_HotFoilColor` ; le client n'écrit jamais cet uniforme                       | 1       |
| L2  | **Fait (2026-12-17, transcrit, détail sous le tableau).** Phase d'inclinaison tirée de `_TimeFactor`, que la variante inclinée du client ignore                                             | 1       |
| L3  | **Fait (`7e23f5d5`, `31c603ac`, détail au §3.5).** Mips coupés sur le chemin ASTC (`renderer.ts:655-661`) ; le client en a 10 ou 11 sur six textures de motif                               | 1       |
| L4  | **Fait (`90c5810a`, transcrit).** Alpha de carte supprimé : `restoreOpaqueFoilOutput` partait d'un « alpha = 1/255 » qui n'existe pas. Les coins devenaient opaques                         | 2       |
| L5  | **Fait (2026-12-17, transcrit, détail sous le tableau).** `_DeviceRotationDegrees` recevait un cap de boussole ; le client y met une orientation par paliers                                | 2       |
| L6  | **Fait (`0f99cc23` pour l'extraction, `4d8b2db6` pour le pack, transcrit).** Finish `SatinShatteredGlass` non extrait, puis lu comme un finish alors que c'est une couche du finish `Satin` | 2       |
| L7  | **Fait (`36f04c3e`, transcrit).** Second vernis : la liste manuelle avait 4 fragments, 5 lisent `_SecondTopLayerMask`. Le manifeste remplace la liste                                       | 2       |
| L8  | **Pas un écart (2026-12-17, lu dans le code natif, annexe §3 B5).** Textures de carte sans mips : le client les charge ainsi, mêmes fichiers et mêmes réglages que nous                     | —       |
| L9  | **Fait (`7e23f5d5`, `31c603ac`, détail au §3.5).** L'extraction lit `wrapU` et `aniso`, champs qui n'existent pas ; l'anisotropie (8 sur `GlitterPattern`) n'est jamais appliquée           | 3       |

**Pile CSS du site Lorcana, relue le 2026-12-17.** Les règles extraites de
`cards.disneylorcana.com` étaient justes ; l'intégration en perdait une partie.

- `SeaWave` était figé : sa couche mobile est une image écrite dans la feuille
  (`data:`), que l'extraction remplaçait par un nom de fichier jamais écrit. Elle
  reste maintenant telle quelle, et le Sync signale toute texture sans fichier.
- Le reflet satiné va à `Satin`, `FreeForm2`, `Glitter`, `CalendarWave` et
  `RainbowPillars`. La liste, écrite à la main, n'avait que `Satin` ; elle est
  lue dans le script du site.
- `ChromeRainbowHotFoil` hérite du filtre du vernis commun (cascade CSS).
- Le vernis passe au-dessus du halo de lumière, comme sur le site.
- **Écart gardé** : le site est immobile au repos et ses variables vont de −14 à
  114 % en X, −18 à 78 % en Y sous le pointeur ; l'app a un balancement et une
  course de 0 à 100 %, communs à tous les jeux.
- `CardSatinShatteredGlassFoil` n'a aucune carte au catalogue (7 017 lues) : le
  banc prête une carte `Satin` et le dit, au lieu d'un cadre vide.

**L2 et L5, état au 2026-12-17.** Le code natif (`libil2cpp.so`) a été
désassemblé : `global-metadata.dat` relie chaque méthode à son adresse. Détail
et adresses : annexe Lorcana §2.6.

- **Phase** : `_Tilt = (1, 0) + 0,75 × angle de l'appareil en radians`, par axe,
  lissée sur 0,1 s, sans borne. Sous le pointeur, l'angle est celui de la carte
  (18° au bord, choix de l'app), soit ±0,24 par axe. Téléphone en main, c'est
  la rotation réelle depuis la référence.
- **Orientation** : −90, 0 ou 90° selon la gravité latérale, avec hystérésis
  entre 0,4 et 0,6 g, lissée sur 0,5 s, figée quand l'appareil est à plat.
- **Extrait à chaque Sync** : les quatre constantes nommées. **Transcrit**, car
  sans nom dans le binaire : le repos (1, 0), les paliers et les 0,5 s ; à
  relire si le client change ces méthodes.
- **Choix de l'app conservé** : le client reste en mode incliné dès qu'il a un
  gyroscope ; ici la carte repasse en mode temps quand on la lâche.
- **Vu** : cinq effets dans une page isolée avec le vrai moteur (Silver,
  CalendarWave, Glitter, Lava, Satin). La phase part du repos, y revient au
  pixel près, et la carte cesse de redessiner une fois arrêtée. **Non vu** :
  l'application servie, et un vrai téléphone.

**L1, L4, L6 et L7, ce qui a été vérifié (2026-12-16).** Les quatre
corrections transcrivent le client, aucune valeur n'est choisie.

- **L1.** `global-metadata.dat` contient `_HotFoilColor` et
  `_SecondHotFoilColor`, pas `_VarnishLightColor`. Aucun effet visible
  aujourd'hui : les 18 cartes Snow et les cartes HighGloss du catalogue n'ont
  pas de couleur de plaque. Vu avec une couleur rouge simulée sur une Snow : la
  plaque garde sa teinte.
- **L4.** `CardMasks.g` vaut 253 à 255 à l'intérieur et 0 dans les coins ; le
  « liseré » se réduit au premier ou au second pixel de la texture (2048 de
  haut). Au pixel près, le moteur et le banc donnent maintenant le même alpha
  (coins 0, intérieur 253 au moins). Dans l'app l'arrondi CSS de la carte (7 %
  de la largeur sur la fiche) est plus large que celui du masque (environ
  4 %) : la différence ne se voit que là où rien ne redécoupe la carte.
- **L6.** Le client range `ShatteredGlass` dans ses couches (`FoilTopLayer`) et
  n'a que la paire `Satin_ShatteredGlass`. Le pack rend donc `finish: "Satin"`,
  `varnish: "ShatteredGlass"`. Aucune carte du catalogue ne la porte : le
  rendu n'a été vu que sur une Satin empruntée. Reste sans recette CSS (la
  carte prend le look Satin et le vernis par défaut).
- **L7.** Seules `13-244` et `13-245` (Magma) ont un second masque : aucune
  Tinsel. La variante a été vue avec le masque de `13-244` posé sur une Tinsel.

Conforme, vérifié : aucun uniforme actif sans valeur sur les 58 fragments,
varyings, espace Gamma, wrap et filtre des textures de pack, loi au repos.

### 3.4 Fusion World

Détail et références : annexe Fusion World §3.

| #   | Écart                                                                                                                                                                                                                                                                                   | Gravité |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| F1  | **Fait (`556cb933`, détail sous le tableau).** Position et normale permutées (`src/lib/unity/webglAdapt.ts:374-383` contre `FrostCard.frag:325-336`)                                                                                                                                    | 1       |
| F2  | **Fait (`556cb933`, détail sous le tableau).** Temps 20 fois trop lent : `_TimeParameters` renommé `_Time` (`webglAdapt.ts:342`), puis rempli par `t/20` (`renderer.ts:1222-1225`)                                                                                                      | 1       |
| F3  | **Fait (`47ffc3c0`, détail sous le tableau).** Le temps était décalé par l'inclinaison (`leanPolicy.ts`), ce que le client ne fait pas, et cela déplaçait aussi l'angle du holo                                                                                                         | 1       |
| F4  | **Fait (2026-12-17, détail sous le tableau).** Cubemap d'environnement remplacé par du blanc (`webglAdapt.ts:85-91`) : plus de reflet dans le holo ni dans le foil doré                                                                                                                 | 1       |
| F5  | **Fait (`be58564f`, détail au §3.5).** La plaque de texte est liée à `_CharaTex`, avant le holo ; le client la met dans `_Frame2Tex`, après (`effects/dbsfw/index.ts:289`, `:303-304`) : le holo passe sur le texte                                                                     | 1       |
| F6  | **Fait pour le cadre (`2a4ea276`, `be58564f`, détail au §3.5) ; le coût reste un encart du catalogue : le client le pose à l'exécution, il n'est dans aucun matériau.** Trois calques recollés sur cette plaque côté CPU (`renderer.ts:1002-1019`) au lieu d'être des entrées du shader | 1       |
| F7  | **Fait (`be58564f`, détail au §3.5).** Espace colorimétrique : `linearOutput` non posé, et l'encodage ne s'appliquerait pas à ce fragment (sortie sans `layout`)                                                                                                                        | 1       |
| F8  | **Fait (`ed727f39`, `be58564f`, détail au §3.5) ; `_UseFrame` et `_UseFrame2` restent ouverts, déclaration du pack.** Portes forcées pour tous les finishes (`_ShowMiddleTex`, `_UseFrame`, `_UseFrame2`, `_UseChara`, `_UseMainTex`)                                                   | 2       |
| F9  | **Fait (`ed727f39`, `be58564f`, détail au §3.5).** Une seule paire de textures holo pour tous ; le dump en lie d'autres pour deux matériaux                                                                                                                                             | 2       |
| F10 | **Fait (`ed727f39`, `be58564f`, détail au §3.5).** Masques : plaque inversée à l'extraction alors que le shader inverse déjà ; repli blanc quand Unity donne noir                                                                                                                       | 2       |
| F11 | **Fait (`2a4ea276`, `ed727f39`, `be58564f`, détail au §3.5).** Mips : nombre de niveaux remplacé par 1, biais de −1,5 niveau du client perdu                                                                                                                                            | 2       |
| F12 | **Fait au passage (`31c603ac`) : un calque `middle` absent reste transparent.** Un calque `middle` absent fait échouer tout le rendu WebGL, qui retombe en CSS (`renderer.ts:1362-1372` ne tolère que `front`, `frame`, `ink`). Vu sur le banc avec `ST01-020`                          | 2       |
| F13 | **Fait (2026-12-17, détail sous le tableau).** Scène (plan, caméra, matrices) reprise d'un autre jeu                                                                                                                                                                                    | 2       |
| F14 | **Fait (2026-12-17).** Le moteur ne nomme plus de shader de jeu : le repli sur `FrostCard.frag` et le regroupement des couches à la volée sont retirés, l'extraction écrit déjà les sept variantes au bon format. Gardé par `blindnessGuard.test.ts`                                    | 3       |

**F4, état au 2026-12-17.** Le shader `Frost/Card` impose un cubemap à tous ses
matériaux (`m_NonModifiableTextures` → `DogCubemap`). L'extraction des fragments
le garde (`samplerCube`), et celle des matériaux l'écrit dans le kit :
`textures/client-dogcubemap.cube`, à partir du niveau le plus fin que les
fragments lisent (4 sur 11, soit 131 Ko), et son lien dans `shaderProps.json`
(`cubemaps`). Aucun nom n'est écrit dans le code : échantillonneur, cubemap,
niveau et espace colorimétrique sont lus dans le client. Le moteur le lie sans
nom de jeu ; un kit plus ancien garde un reflet blanc, neutre.

- **Le reflet du client est presque blanc et uniforme** : les six faces du
  cubemap sont le même fichier à l'octet près (moyenne sRGB 236, 229, 228). Leur
  orientation n'a donc pas d'effet d'une face à l'autre ; le blanc d'avant
  rendait surtout le holo trop clair.
- **Seize unités de texture au plus**, reflet compris : aucun autre calque n'a
  été retiré pour lui faire place.
- La direction de vue vient de la scène du client depuis F13.

**F13, état au 2026-12-17.** Les bundles du client portent leurs typetrees : la
scène se lit sans code managé. Vue retenue : la visionneuse de carte du menu
(`packdata_assets_menu_deck`, prefab `CardViewer`), même choix que pour Pokémon.

| Valeur   | Lue dans le client                                                        |
| -------- | ------------------------------------------------------------------------- |
| Caméra   | perspective, champ 60°, sans rotation                                     |
| Œil      | dans l'axe de la carte, à 2,47 unités d'objet (1,41 hauteur)              |
| Maillage | `CardPaperMesh` : 1,2452 × 1,7538, UV de 0 à 1, face vers **−Z** objet    |
| Repos    | carte sans rotation : matrices à l'identité, normale monde `(0 ; 0 ; −1)` |
| Geste    | `CardFreeRotate` : rotation libre, 360° par axe, retour en 0,2 s          |

- **Extraction** : `extract/scene.ts` écrit `scene.json`, à l'étape matériaux.
  La vue se déclare dans `effects/dbsfw/clientView.ts` ; un maillon absent ou
  ambigu donne `null` et la pose neutre, jamais une autre vue.
- **Sens de la face** : `mesh.face` s'ajoute à la scène. Le moteur supposait
  toute face vers +Z objet ; l'annexe §1.3 le supposait aussi, à tort.
- **Normale** : le fragment attend la normale monde, l'adaptation lui donnait
  `vs_NORMAL0`, la normale objet. Les matrices à l'identité le cachaient. Elle
  passe par `vs_WORLD_NORMAL`.
- **Reste un choix de l'app** : 18° au bord sous le pointeur, le client n'ayant
  pas de borne.
- **Non lu** : le code natif du script `CardViewer`. Les valeurs sont celles du
  prefab ; s'il les change à l'exécution, rien ici ne le montre.

**F1 et F2, faits (`556cb933`).** L'adaptation lit dans le vertex du client ce que
porte chaque interpolateur, et déduit `_TimeParameters` de l'horloge du moteur
en secondes. Shaders ré-extraits sur
disque le 2026-12-16. Le Sync admin saute les étapes du kit foil d'une
version déjà extraite ; pour les rejouer après un changement de
l'adaptation, changer `FOIL_KIT_ID` (`dbsfw/extract/foil.ts`) : les
scripts `extractFusionWorld*` sont retirés (19 décembre). Les axes du holo
restent ceux de F13. Détail, rendu vu et non vu : annexe §3.1 et §3.2.

**F3, fait (`47ffc3c0`).** Le décalage est retiré du moteur : les fragments
reçoivent l'horloge, quelle que soit l'inclinaison. Aucune ré-extraction
nécessaire. Ce qui fait tourner la carte dans le client, et de combien, reste
non attesté. Détail et mesures : annexe §3.2.

### 3.5 Extractions faites le 2026-12-17

Tout a été lu sur disque, sans Sync ni Extract. **Le constat disait le
`shadersbundle` Pokémon purgé : il était là**, posé par un Sync du 2026-12-16
interrompu avant sa purge, avec 19 660 bundles de cartes. Un Sync Pokémon
tournait pendant la tranche ; sa purge n'efface plus rien d'utile, les valeurs
sont écrites par l'étape `extract`, qui passe avant.

#### Inventaire

| Extraction                    | Source, état au 2026-12-17                                                                             | Résultat                                                          |
| ----------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| Défauts des shaders           | `shadersbundle` (Pokémon), `data.unity3d` (Lorcana), `packdata_assets_shader.bundle` (FW) : sur disque | `shaderProps.json`, trois packs                                   |
| Réglages d'import             | mêmes fichiers                                                                                         | `textureFlags.json` (Pokémon, FW), `manifest.json` (Lorcana)      |
| Matériau entier par carte     | 2 922 bundles Fusion World sur disque                                                                  | `cardMaterials.json` : 707 matériaux distincts, 2 754 cartes      |
| Champ `_cc`                   | bundles de cartes Pokémon sur disque, **sauf la série `zsv10-5`**                                      | `laminates.json` : 822 entrées sur 32 186 manifestes relus        |
| Textures de carte Lorcana, L8 | `Lorcana.TextureLoader` et `LorcanaWebRequest.GetTexture` (code natif, lu le 2026-12-17)               | rien à extraire : bilinéaire, clamp, sans mips, déjà nos réglages |

#### Ce que les sources disent, contre ce que nous faisions

- **Défaut d'une plaque de gravure absente (P13).** Il dépend du shader : blanc
  pour 17 finishes, **noir** pour `Cosmos`, `CrackedIce`, `Galaxy`,
  `RadiantHolo`, `RGBFoil` et `Squares`, **gris** pour `FlatSilver`, `Rainbow` et
  `AceFoil`. Le moteur mettait du blanc partout. Les 5 342 cartes `FlatSilver`
  lues n'ont presque jamais de plaque (aucune sur 221 ouvertes).
- **Couleurs des textures intégrées** (`white`, `black`, `gray`…) : documentation
  ShaderLab d'Unity, pas un fichier du client.
- **Filtre (P12).** Les six textures forcées en plus proche voisin sont
  bilinéaires. D'autres, que nous lisions en bilinéaire, sont `point` :
  `T_Noise_Random`, `T_Direction_RG_Thatch`, `TEX_StitchedRings`,
  `FX_T_Tinsel_Bars`… Tout est en repeat, anisotropie 1 ; deux textures ont des
  mips (`T_Stamped_HighlightPan`, `FX_T_BlueHighlight`).
- **Laminé (P10).** L'état `CastAndCure` du catalogue Live n'est pas la plaque :
  28 cartes (`me5`, `sv8-5`) le portent sans que leur manifeste nomme une
  plaque. Elles n'ont plus de laminé. La série `zsv10-5`, non relue, garde l'état
  du catalogue avec la plaque que portent les autres cartes du même finish.
- **Matériaux Fusion World (F8, F9).** Les recettes étaient loin du client :
  `fs02/15-para-1an` est un foil type 3 sans holo, pas un « Tabac » ;
  `fb02/086-para-1anv` n'est pas « pakipaki ». Sur 2 754 cartes, 585 ont un foil
  ou un holo dans leur version sobre, 400 seulement dans leur version à effets,
  1 769 n'en ont pas.
- **sRGB Fusion World.** L'extraction lisait `m_ColorSpace` sur un objet qui
  nomme ce champ `colorSpace` : toutes les textures compressées étaient écrites
  linéaires.
- **Masques non résolus** : 11 matériaux Fusion World lient un masque rangé dans un
  bundle ni de la carte ni partagé. Ils prennent le défaut du shader, donc ni foil
  ni holo.
- **Textures de carte Fusion World** : sRGB et avec mips dans les 2 922 bundles,
  sans exception. Le pack le dit une fois, pas par carte.

#### Ce que le moteur applique

Dans l'ordre : bloc de propriétés, fiche, défaut du shader. Niveaux de mip des
fichiers compressés, anisotropie, wrap par axe et `<slot>_TexelSize` sont des
notions Unity, sans nom de jeu. Retirés du moteur : les replis par rôle ; du
pack Pokémon : la liste en plus proche voisin, les flottants de base, les trois
plaques de laminé ; du pack Fusion World : douze recettes, la fiche recopiée, le
finish déduit du nom de dossier, la plaque de holo inversée.

Restent déclarés par un pack, **non attestés** :

- cinq graines de bruit que le shader ne déclare pas (`CrackedIce`, `Stamped`) ;
- Fusion World : le cadre et le texte d'une carte de base, que le client pose à
  l'exécution (le calque rangé fait foi) ; **laquelle de ses deux versions d'une
  carte montrer**. Aujourd'hui la sobre si elle porte un foil, sinon celle à
  effets. Décision du propriétaire.

#### Mesures

Même méthode que §3.2 : écart moyen par canal (0 à 255) entre « Actuel » et
« Proposé », images de 64×90, 16 prises sur une période. La dernière colonne
compare le moteur à lui-même, avant et après.

| Pokémon       | Avant (min) | Après (min) | Moteur avant → après |
| ------------- | ----------- | ----------- | -------------------- |
| `FlatSilver`  | 1,9 (1,6)   | 11,8 (2,0)  | 20,4                 |
| `Rainbow`     | 8,8 (2,5)   | 14,9 (6,2)  | 16,0                 |
| `SolidColor`  | 35,4 (16,8) | 22,5 (20,7) | 31,0                 |
| `RGBFoil`     | 34,2 (21,8) | 45,4 (19,3) | 81,0                 |
| `AceFoil`     | 21,9 (4,8)  | 15,2 (6,1)  | 4,2                  |
| `PikachuFoil` | 25,0 (16,6) | 25,9 (15,5) | 5,0                  |
| `CrackedIce`  | 0,7 (0,5)   | 3,4 (0,8)   | 4,0                  |
| `ClassicFoil` | 11,4 (5,0)  | 11,3 (0,8)  | 3,2                  |
| `SunPillar`   | 11,8 (2,6)  | 7,8 (1,8)   | 1,4                  |
| `SunLava`     | 19,5 (15,2) | 15,7 (14,5) | 0,2                  |
| `Cosmos`      | 0,5 (0,1)   | 0,9 (0,1)   | 1,1                  |

L'écart au banc ne juge pas ces extractions : les deux colonnes lisent les mêmes
liaisons, seule la dernière colonne dit ce qui change. Les 17 autres finishes
mesurés bougent de 0 à 4 points ; les alias suivent leur parent.

| Fusion World  | Avant (min) | Après (min) |
| ------------- | ----------- | ----------- |
| `foil-holo`   | 22,8 (19,8) | 13,6 (5,6)  |
| `para`        | 30,8 (27,1) | 4,0 (4,0)   |
| `tabac-holo`  | 24,9 (23,0) | 13,0 (11,2) |
| `energy-holo` | 29,9 (28,3) | 1,0 (1,0)   |
| `pakipaki`    | 35,7 (34,3) | 15,8 (14,8) |

Les trois dernières lignes ont changé de carte d'exemple : elles ne se comparent
qu'en ordre de grandeur. Lorcana : `CardFoilGlitter` et `CardMagmaFoil` 0,1 → 0,1,
`CardFoilSatin` 1,0 → 0,8.

- **Vu** : au banc `RGBFoil`, `foil-holo`, `foil-1`, `effects-uv-rainbow`,
  `card-hologram`, `CardFoilSeaWave` ; au playroom les 12 rendus Fusion World et
  les 12 premières tuiles Pokémon. Le losange de championnat s'affiche.
- **`RGBFoil` au banc n'est pas une carte du client** : son exemple est une face
  TCGdex sans aucune plaque, alors que les six cartes du client les ont toutes.
  Son fort changement ne dit rien d'une vraie carte.
- **Deux limites du banc** : il compare `effects-uv-rainbow` au matériau du verso
  (écart 92,7 sans signification) et dépasse 16 textures pour `card-hologram`.
- **Non vu** : un client en marche ; une carte `_cc` au produit ; l'anisotropie à
  l'œil ; `SvUltraGoldRainbow`, vide au banc avant comme après ; la capture
  « avant » de `CardFoilSeaWave` (vide) ; la page servie telle quelle par le
  serveur, qui garde l'ancien `textureFlags.json` Pokémon en mémoire.

#### Ce qu'il reste à relancer

| Quoi                                | Comment                                                       | Ce que cela débloque                                                    |
| ----------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Plaques `_cc` de la série `zsv10-5` | Sync Pokémon, étapes `scrape` puis `extract`                  | 314 tirages attestés au lieu de déduits                                 |
| Une autre machine, Pokémon          | Sync Pokémon **si** le `shadersbundle` est encore téléchargé  | `shaderProps.json` et réglages ; sans eux, un slot vide est transparent |
| Une autre machine, Lorcana et FW    | Extract, étape `mobile` ou `foil`, depuis le client déjà posé | tout ; les étapes se savent périmées d'elles-mêmes                      |

Le cas Pokémon a un trou : le ledger tient un bundle purgé pour acquis et ne le
retélécharge pas tant que son empreinte ne change pas. Proposition, **non faite** :
ne marquer le `shadersbundle` vérifié que si `shaderProps.json` existe.

## 4. Piloté par les données ou codé en dur

### 4.1 État actuel

Lu du dump aujourd'hui : les fragments, les flottants et couleurs des
fiches, la plupart des liaisons de textures, le drapeau sRGB (Pokémon), les
réglages de texture (Lorcana), le rectangle d'UV du mesh (lu, mais utilisé
seulement pour recadrer les fichiers).

Codé en dur, avec le nombre de finishes concernés :

| Où                                                     | Quoi                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/render/foil/webgl/renderer.ts`                   | vertex unique pour trois clients ; ~~ratio et demi-hauteur de la carte Pokémon~~ (`4bf8d2da`) ; ~~réécriture d'UV par nom d'échantillonneur~~ (supprimée, P2) ; replis par rôle ; constante `0.00392156886` ; noms `_Tilt`, `_DeviceRotationDegrees`, ~~`_OverallBrightness`~~ (supprimé, P6), `_HotFoilColor` ; repli `FrostCard.frag` |
| ~~`core/render/foil/webgl/lightDirection.ts`~~         | supprimé (`fba35139`). Restent dans `core/render/foil/cardPose.ts` : la pose neutre et son œil `(0, 1.7, 1.3)` pour les packs sans pose, la taille et la distance neutres qui vont avec                                                                                                                                                 |
| `core/render/foil/leanPolicy.ts`                       | amplitudes 18° (choix de l'app, déclaré), 0,4, 1 ; pilotage du temps par l'inclinaison pour un shader                                                                                                                                                                                                                                   |
| `effects/pokemon/materials.ts`                         | ~~101 liaisons de textures, 6 textures en plus proche voisin, 3 plaques de laminé, flottants de base~~ (§3.5) ; restent 5 graines de bruit non attestées                                                                                                                                                                                |
| ~~`effects/dbsfw/materialRecipes.ts`, `cardSheet.ts`~~ | supprimés (§3.5)                                                                                                                                                                                                                                                                                                                        |

Aucun de ces réglages n'est faux par négligence : chacun remplace une
entrée que le dump ne donnait pas. Mais chacun est une dette par finish, et
un nouveau finish en demandera d'autres.

### 4.2 Contrat proposé

Le pack déclare **où lire**, la Sync **lit**, le moteur **interprète**. Le
core ne connaît que des notions Unity.

**Ce que la Sync écrit sous `data/<pack>/foil/`**, en plus de l'existant :

| Fichier                       | Contenu                                                                                                                                                               | Source                                                                                      |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `scene.json`                  | rectangle d'UV et ratio du mesh ; bloc de propriétés par défaut ; globaux de shader avec leur loi ; bornes d'inclinaison ; chaque valeur avec le symbole qui la porte | mesh du client ; code managé (lecteur du §5) ; scènes sérialisées quand elles sont lisibles |
| `shaders/*.vert`              | le vertex de chaque variante                                                                                                                                          | même blob que le fragment                                                                   |
| `shaderProps.json`            | par shader : propriétés, valeurs et textures par défaut, mélange, file de rendu                                                                                       | `m_ParsedForm.m_PropInfo`, état de la passe                                                 |
| `textures.json`               | par texture : sRGB, wrap U et V, filtre, mips, biais, anisotropie                                                                                                     | `Texture2D.m_TextureSettings`                                                               |
| matériau **entier** par print | mots-clés, flottants, couleurs, textures                                                                                                                              | le `Material` du bundle de la carte, sans sélection de champs                               |
| manifeste par carte complet   | dont la plaque de laminé                                                                                                                                              | `TPCICardMaterialManifest`                                                                  |

**Ce que le moteur interprète**, sans nom de jeu ni de finish :

1. **Scène.** UV du mesh, base de la carte au repos, caméra, rotation par
   le pointeur. Les matrices objet ↔ monde et les vecteurs monde en
   découlent. Module pur : `unityCardMath.ts` du spike.
2. **Vertex.** Soit le vertex extrait, soit un vertex générique qui remplit
   les varyings selon la convention lue dans le fragment.
3. **Uniformes, par priorité.** Globaux (avec leur loi), bloc de
   propriétés, matériau du print, défauts du shader. Un uniforme actif que
   rien ne fournit est une **erreur visible** (au playroom et dans
   `foil-status`), pas un zéro silencieux. C'est ce garde qui aurait signalé
   P1 le jour de la Sync.
4. **Textures.** Réglages du dump ; les textures de carte reprennent leur
   disposition d'origine ; un slot non lié prend la texture par défaut du
   shader.
5. **Sortie.** Opaque ou prémultipliée selon le mélange du matériau ;
   encodage sRGB selon l'espace du projet.

Un nouveau finish arrive alors avec son fragment, son vertex, sa fiche et
ses textures, et rien d'autre. Un nouveau client demande une recette de
lecture (quels champs bornent le glisser, quel fichier porte le mesh), pas
du code de rendu.

Ce contrat touche des règles transverses (contrat de pack, disposition de
`data/`) : il demande un ADR avant d'entrer dans le produit.

### 4.3 Ce qui restera une déclaration

Ce que ni bundle ni code managé ne donne doit être déclaré par le pack avec
la mention « non attesté », et rester réglable en un seul endroit par
client : distance de caméra, amplitude d'inclinaison d'un client natif,
espace colorimétrique quand le réglage du projet est illisible.

## 5. Page de comparaison

`/admin/foil-deltas`, vérifiée le 2026-12-16 sur le serveur de dev déjà
lancé, avec la session admin : les trois packs s'affichent, les 30
matériaux Pokémon compilent, aucun uniforme ne reste sans valeur côté
Pokémon et Lorcana.

À gauche le moteur actuel (`FoilCardImage`, WebGL forcé). À droite le même
fragment, la même carte, les mêmes textures, alimentés par la scène du
client. Sous les cartes : ce que la scène a fourni, ce qui reste sans
valeur, et un tableau valeur / preuve où ce qui n'est pas attesté est écrit
« non attesté ».

Fichiers, tous nouveaux (les trois lecteurs de `src/lib/unity/` sont sortis de
`_engine/` en `963fa23c`, partagés avec l'extraction) :

| Fichier                                                     | Rôle                                                                        |
| ----------------------------------------------------------- | --------------------------------------------------------------------------- |
| `src/app/admin/foil-deltas/page.tsx`, `FoilDeltasBench.tsx` | le banc                                                                     |
| `_engine/unityCardMath.ts`                                  | scène Unity en mathématiques pures (testé)                                  |
| `_engine/unityCardRenderer.ts`                              | renderer de comparaison ; importe l'existant sans le modifier               |
| `src/lib/unity/managedConstants.ts`                         | lecteur d'assemblage .NET (testé, y compris sur le client posé)             |
| `_engine/clientScenes.ts`                                   | recette de lecture par client, aucune valeur de scène                       |
| `src/lib/unity/serializedInstances.ts`                      | réglages des scripts, rectangles, canevas et caméras lus dans les scènes    |
| `src/lib/unity/sceneLayout.ts`                              | mise en page d'une carte : de son rectangle à la distance de caméra (testé) |
| `_engine/faithfulFragment.ts`                               | adaptation fidèle d'un fragment traduit de Metal (testé)                    |
| `src/app/api/admin/foil-deltas/fragment/route.ts`           | retraduit un fragment depuis le bundle du client                            |
| `src/app/api/admin/foil-deltas/cubemap/route.ts`            | faces d'un cubemap imposé par le shader                                     |
| `_engine/clientMaterials.ts`                                | matériaux d'une carte lus en entier dans son bundle                         |
| `src/app/api/admin/foil-deltas/materials/route.ts`          | les matériaux du client pour la carte d'une face                            |
| `src/app/api/admin/foil-deltas/texture/route.ts`            | une texture décodée depuis son bundle                                       |
| `src/app/api/admin/foil-deltas/scene/route.ts`              | relit la scène dans `data/` à chaque appel                                  |

**Aucune valeur de scène n'est écrite dans le code.** Pour Pokémon, la
route relit à chaque appel : le rectangle d'UV et le ratio dans
`card-uv-rect.json` ; le bloc de propriétés, le global de temps et les
bornes du glisser dans `TPCI.RainierClient.dll`. Le lecteur ne connaît
aucune classe du client : il part des noms d'uniformes que les fragments
déclarent, trouve les accesseurs qui chargent ces noms, puis la méthode qui
leur passe le plus de constantes. Seuls les deux noms de champs qui bornent
le glisser sont dans la recette du pack.

Le lecteur va ensuite chercher les **valeurs réellement sérialisées** :
il déduit de l'assemblage la forme d'un script (champs publics ou marqués
`SerializeField`, classes de base d'abord, classes sérialisables écrites
sur place), retrouve ses instances dans les scènes et prefabs, et rend les
réglages distincts avec leur décompte. C'est ce qui a corrigé deux valeurs
du premier jet : l'inclinaison (29,1° et non 39,8°) et l'ombrage de bord
(coupé pour 15 chargeurs sur 16). Quand un champ sérialisé remplace une
valeur du bloc par défaut (`ldfld champ ; call accesseur`), le lien est
trouvé seul. Pour un client natif (Lorcana,
Fusion World) ce lecteur ne trouve rien et le dit.

Ce que le rendu proposé corrige, et sur quoi :

| Client       | Corrigé                                                                                  | Non corrigé sur le banc                                                                                                    |
| ------------ | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Pokémon      | P1 à P9                                                                                  | rien d'autre : P10 à P13 sont dans le produit (§3.5)                                                                       |
| Fusion World | F1 à F12                                                                                 | rien d'autre ; F13 est dans le produit (§3.4) ; le coût reste un encart du catalogue                                       |
| Lorcana      | L1, L3, L4, L6 (sur carte empruntée), et L2 en bornant la phase à ce que balaie le repos | L5 (sens non attesté), L7 (aucune carte d'exemple à second masque), L8, L9 ; la plage réelle de `_Tilt` reste non attestée |

**Fusion World sur le banc.** L'extraction du produit simplifie le
fragment pour le faire tenir dans le renderer partagé. Le banc le retraduit
à la demande depuis le bundle du client, sans rien retirer :

- **Tableau du cadre.** La traduction de Metal perd la tranche et le niveau
  des lectures de tableau (`_FrameTex.sample(s, uv, round(z), level(l))`
  devient `texture(_FrameTex, uv)`). Le banc les remet depuis la source
  Metal : tranche 0 sous le Middle, tranche 2 au-dessus, dans le shader et
  non plus recollée côté CPU.
- **Plaque de texte après le holo**, dans `_Frame2Tex`, comme les cinq
  matériaux du client.
- **Reflet d'environnement.** Le lien échantillonneur → cubemap est lu dans
  le shader (`m_NonModifiableTextures`) ; le fragment lit les niveaux 4 et
  5, seuls livrés au navigateur (131 Ko).
- **Textures non liées.** Le fragment brut déclare 17 textures, plus que
  les 16 unités d'un GPU courant. Le produit en supprime par liste de noms ;
  le banc remplace par leur constante celles que le matériau ne lie pas,
  comme Unity. Les 11 matériaux tiennent alors (de 6 à 16 unités).
- **Niveaux de mip**, taille des textures, paramètres d'écran : fournis
  comme des entrées, plus figés à 1 ou à 0.
- **Espace linéaire**, attesté par les constantes du fragment : l'or du
  foil, `(1 ; 0,6038 ; 0,0999)`, est la conversion linéaire exacte du sRGB
  `(1 ; 0,8 ; 0,35)`. Le drapeau sRGB de chaque texture est lu dans les
  bundles.

**Le matériau de chaque carte, lu en entier.** Le bundle d'une carte ne
contient pas un matériau mais plusieurs, tous sur le même shader :

- `Card`, un par langue (plaque de texte et masque de foil `_En` ou `_Ja`) ;
- `CardField`, la vignette posée sur le terrain (`_FrontTex` = `…_Thumbnail`,
  sans cadre ni texte) ;
- pour certaines cartes, une seconde paire avec des couches d'effets
  (`EFFECTS_LAYER_COUNT_FOUR` ou `FIVE`) à côté de la paire sans effets
  (`ZERO`) : deux rendus de la même carte.

Chaque matériau porte ses mots-clés, 72 flottants, ses couleurs et ses
textures. Les textures hors du bundle de la carte (cartes de normales et
arcs-en-ciel du holo, textures d'effets, tableau du cadre, cubemap) sont des
références vers d'autres bundles, résolues par le nom d'archive. Le banc
rend le matériau choisi tel quel : plus aucune des 12 recettes du pack. Les
textures sont décodées à la demande depuis les bundles (DXT1, DXT5, RGBA32),
sans passer par les fichiers du pack ni par leurs transformations.

Ce que cette lecture apprend, par rapport aux recettes :

- `ST01-004 PARA` lie les textures holo du bundle `card_materials`, pas
  celles du bundle de shaders que le pack met partout ;
- le cadre d'une carte est un tableau nommé (par exemple
  `Card_SB_BattleSR_Yellow_Frame`), lié par le matériau : il n'a pas à être
  déduit de la couleur et du coût ;
- le coût, lui, n'est pas dans le matériau (`_ColorCost` nul,
  `_CostNumberTex` non lié) : le client le pose à l'exécution. Le banc garde
  l'encart du catalogue sur la plaque de texte.

Il ne reste qu'un uniforme sans valeur, `_AlphaToMaskAvailable`, un global
du pipeline. Restent non lus : la scène, et deux textures imposées par le
shader dans un format que le banc ne décode pas (BC7 : l'hologramme de
championnat et l'atlas de coût, inactifs sur ces cartes).

**Lorcana sur le banc.** Quatre corrections, toutes déclarées dans la
recette du pack :

- **Couleur de plaque** écrite sur `_HotFoilColor` et `_SecondHotFoilColor`
  seulement, et seulement quand le fragment les lit : ce sont les deux
  seuls noms de couleur que les scripts du client écrivent. Le produit fait
  de même depuis `a1ce3476` (L1).
- **Alpha de sortie gardé** : coins et liseré transparents.
- **Phase** : au repos la loi de la variante `_SCROLLMODE_TIME` ; sous le
  pointeur, bornée à ce que cette loi balaie.
- **Texture par défaut blanche** pour une propriété non liée ou un masque
  absent, comme les propriétés du shader le déclarent.

Les mips des motifs sont régénérés depuis le WebP (le banc ne prend pas le
chemin ASTC), ce qui n'est pas la chaîne du client. La face d'exemple est
maintenant une carte qui porte le finish **et** le vernis du matériau.

Un écart ne se montre pas sur une vraie carte : les deux seules cartes à
second masque de vernis (`13-244`, `13-245`) sont des Magma, pas des Tinsel
(L7).

**Finish manquant (L6).** La cause est un filtre par nom à l'extraction
(`lorcanaShader.ts:11` ne garde que les shaders dont le nom contient `Foil`,
`Varnish` ou `Holo`). Le banc lit le client autrement
(`_engine/scrollShaderClient.ts`, route `scroll-client`) : un shader de
carte est un shader compilé avec les deux mots-clés de défilement
(`_SCROLLMODE_TILT` et `_SCROLLMODE_TIME`), quel que soit son nom. Lu dans
`data/lorcana/staging/unity-data/data.unity3d` :

- 11 shaders répondent au critère, 62 fragments. Les 58 déjà extraits
  ressortent identiques octet pour octet ; les 4 nouveaux sont ceux de
  `Shader Graphs/SatinShatteredGlass`.
- 26 matériaux les utilisent, dont un seul absent du manifeste :
  `CardSatinShatteredGlassFoil` (mots-clés `_FOILOFFSETSRAINBOW`,
  `_SCROLLMODE_TIME`, `_VARNISHTYPE_NONE`).
- Ses textures : `ShatteredGlassPattern` (743×754, ASTC 6×6, filtrage
  point, sans mips), absente du pack et servie depuis le client ;
  `RainbowGradientLore`, `RainbowGradientSeaWave`, `SilverShine`,
  `SatinFoilNoise` et `CardMasks`, déjà dans le pack.
- Le matériau range une carte d'exemple dans ses propriétés par carte
  (`card_962`, `card_962_mask`, `card_962_varnish`, 128×256) : le banc la
  propose comme face, en plus de deux cartes empruntées au catalogue.

Vérifié dans le navigateur : le fragment compile, 9 textures liées sur 16
unités, aucun uniforme sans valeur, sur une carte empruntée et sur la
vignette du client. Non vérifié : le rendu sur une vraie carte de ce finish
(le catalogue n'en propose aucune), et quelles cartes le portent. La colonne
« Actuel » reste vide pour ce matériau, le moteur ne l'ayant pas.

Porté dans le produit : `isCardShader` (`src/lib/unity/lorcanaShader.ts`)
remplace le filtre de nom par ce critère, et `LORCANA_SHADER_FRAG_COUNT`
passe de 58 à 62. Le pack liste ses matériaux depuis le manifeste, mais il
fallait lui déclarer la couche : le client ne connaît pas de finish
`SatinShatteredGlass`, il connaît `Satin` + `ShatteredGlass` (L6, §3.3). L'étape mobile de l'Extract Lorcana a été relancée seule sur
`data/lorcana/staging/unity-data` : le résultat est purement additif (4
fragments, `shatteredglasspattern.webp` et `.astc`, 1 matériau ; les 58
fragments, les textures et les 25 matériaux d'avant sont inchangés) et les
tests de parité avec le disque repassent. Le serveur Next garde le manifeste
en mémoire (`foilMetaLoad.ts`, cache sur `globalThis`) : après un Extract
fait par un autre processus, le finish n'apparaît qu'au redémarrage du
serveur. Le rendu par le moteur actuel a été vu depuis, sur une Satin
empruntée. Côté CSS, la couche n'a pas de recette. Détail d'outillage :
le décodeur ASTC ne se charge pas quand le serveur de dev l'empaquette (son
binaire wasm n'est plus trouvé) ; le banc le fait charger par Node.

Aucune des cartes d'exemple
qui ont une couleur de plaque n'utilise un matériau sans `_HotFoilColor` :
l'écart L1 est corrigé mais ne se voit pas sur ces faces.

Limites du banc, à connaître avant de juger à l'œil :

- Le rendu proposé charge les textures en WebP ; le rendu actuel préfère
  ASTC ou DXT quand le GPU les a. Une différence de piqué peut venir de là.
- `_UseCCFoil` est recalculé par carte (manifeste) : le bloc par défaut ne
  l'écrase pas, la valeur du matériau reste.
- Le banc prend le réglage sérialisé le plus fréquent (15 chargeurs sur 16 :
  de face, sans ombrage). L'autre contexte (à plat, ombrage allumé) n'est
  pas proposé.
- 8 fragments Pokémon multiplient le temps du foil par `_Time.y` et
  accélèrent : servis tels quels, à vérifier dans le client (P1, §3.2).
- La vitesse du foil est lue par un script d'analyse, pas encore par la
  route : le premier champ du script est un dictionnaire dont le lecteur ne
  connaît pas la forme.
- ~~`RGBFoil` ne défile pas du côté proposé~~ : expliqué le 2026-12-17, le
  banc n'a pas tort. Pose tenue fixe sous le pointeur, deux images séparées
  de 1,5 s puis de 4,5 s sont identiques des deux côtés, alors que
  `_GlobalHolofoilAnimTime` avance des deux côtés. Ce qui « défilait » dans
  le moteur actuel est le balancement au repos, que le banc n'a pas. Sur la
  carte d'exemple le temps n'agit pas : la première couche animée est
  multipliée par `_CardColdFoilMask` (`RGBFoil.frag:216-220`), plaque absente
  de cette carte, remplacée par du noir des deux côtés. Vérifié pour cette
  couche seulement ; les onze autres lectures du global n'ont pas été suivies
  une à une, et aucune carte à plaque « cold foil » n'a été essayée.
- Chaque carte s'incline sous son propre pointeur, à l'amplitude de son
  moteur (18° à gauche, 29,1° à droite).
- La vue du client se choisit dans une liste (les 26 lues, de la carte la
  plus grande à l'écran à la plus petite) ; elle fixe la distance de la
  caméra, son décalage et la pose monde de la carte. Le banc s'ouvre sur la
  vue que le pack déclare.

## 6. Non attesté

Commun : rien n'a été comparé à un client en marche.

**Pokémon** : vertex shader ; espace colorimétrique du projet ; ce que lit un
échantillonneur que le shader ne déclare pas ;
position à l'affichage des interfaces rangées hors écran ; effet de
`CustomCanvasScaler` hors 16:9 ; quelle vue du client utilise le seul
chargeur « à plat » ;
signe de la tangente du mesh ; échelle du mesh `Card` dans le prefab
(supposée 1, voir P8) ; si `DragRotator` pose une rotation locale ou monde.

**Lorcana** : plage, signe, axes et lissage de `_Tilt` ; condition de
bascule entre repos et inclinaison ; sens de `_DeviceRotationDegrees` ; UV
et couleur de sommet du Graphic ; quelles cartes portent
`SatinShatteredGlass`.

**Fusion World** : orientation des faces du cubemap (sans effet, elles sont
identiques) ; lequel des
matériaux d'une carte le client affiche selon la vue (avec ou sans couches
d'effets) ; ce que le script du coût écrit à l'exécution.

## 7. Suite proposée

Dans l'ordre du rapport gain sur effort :

1. ~~**P1 seul**~~ : fait (`7e601dbb`, repli sur 800 s en `963fa23c`) (§3.2).
2. ~~**F1 et F2**~~ : faits (`556cb933`) (§3.4).
3. ~~**Garde « uniforme actif sans valeur »** dans `foil-status`~~ : faite
   pour tous les packs (`unsetFragmentUniforms`, `foilUniformGaps`), une
   ligne par uniforme. État au 2026-12-16 : rien pour Pokémon ni Lorcana,
   13 pour Fusion World, les mêmes que l'annexe Fusion World §3.12.
4. **ADR du contrat §4.2** : ADR-053, **acceptée** par le propriétaire le
   2026-12-16. Tranches faites : P2 et P3 (`9009bea4`), P6 et fin de P1
   (`963fa23c`), P4, P5, P7 et P9 (`fba35139`, `98e13e0e`), P8 (`4bf8d2da`). Suite,
   tranche par tranche : §8.
5. ~~**Extractions manquantes**~~ : faites le 2026-12-17 (§3.5). Reste à relire la série `zsv10-5`.
6. ~~**L1, L4, L6, L7** : corrections locales Lorcana~~ : faites
   (`a1ce3476`, `90c5810a`, `4d8b2db6`, `36f04c3e`) (§3.3).

## 8. Tranches suivantes du contrat de scène (2026-12-16)

Une tranche branche une notion de `scene.json` et supprime dans le même
commit le réglage du core qu'elle remplace (ADR-053). Ordre proposé, par gain
sur effort. « Attesté » renvoie au §2.2 et au §5 ; rien n'a été comparé à un
client en marche.

| #   | Tranche                                                              | Écarts         | Attesté                                                                                                              | Non attesté                                                                                                                                                                                   | Ce qu'elle demande                                    |
| --- | -------------------------------------------------------------------- | -------------- | -------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| 1   | ~~Mesh : rectangle d'UV~~                                            | P2, P3         | fait (`9009bea4`)                                                                                                    | —                                                                                                                                                                                             | —                                                     |
| 2   | ~~Globaux et bloc de propriétés par défaut~~                         | P6, fin P1     | fait (`963fa23c`)                                                                                                    | quelle vue utilise le chargeur « à plat » ; `_GlobalReducedMotionSetting` (gardé à 1 pour `SwSecret`, choix du propriétaire) ; la vitesse choisie par le joueur (1 est celle du constructeur) | —                                                     |
| 3   | ~~Pose, inclinaison, matrices, vertex générique à deux conventions~~ | P4, P5, P7, P9 | fait (`fba35139`, `98e13e0e`)                                                                                        | le vertex lui-même ; signe de la tangente du mesh ; rotation locale ou monde du glisser ; l'amplitude sous le pointeur et le balancement au repos sont des choix de l'app                     | —                                                     |
| 4   | ~~Caméra~~                                                           | P8             | fait (`4bf8d2da`) : vue de menu déclarée (décision du propriétaire, 2026-12-17), distance et champ dans `scene.json` | position de la carte à l'affichage (centrée) ; `CustomCanvasScaler` hors 16:9 ; échelle du mesh dans le prefab                                                                                | —                                                     |
| 5   | ~~Scène Fusion World~~                                               | F13            | fait (§3.4) : caméra, pose et maillage lus dans `CardViewer`                                                         | l'amplitude sous le pointeur, choix de l'app                                                                                                                                                  | —                                                     |
| 6   | ~~Phase d'inclinaison Lorcana~~                                      | L2, L5         | fait (§3.3) : loi lue dans le code natif                                                                             | rien                                                                                                                                                                                          | déclaration du pack `effects/lorcana/clientMotion.ts` |

Puis les extractions manquantes (étape 5 du §7), qui ne sont pas de la scène :

| #   | Extraction                                       | Écarts                  | Attesté                                                 | Non attesté |
| --- | ------------------------------------------------ | ----------------------- | ------------------------------------------------------- | ----------- |
| 7   | ~~Champ `_cc` du manifeste par carte (Pokémon)~~ | P10                     | fait (`a3942696`), sauf la série `zsv10-5`              | voir §3.5   |
| 8   | ~~Matériau entier par print (Fusion World)~~     | F5, F6, F8, F9          | fait (`ed727f39`)                                       | voir §3.5   |
| 9   | ~~`textures.json` (réglages par texture)~~       | L3, L8, L9, F11, P12    | fait (`f8ae243c`, `7e23f5d5`, `ed727f39`) ; L8 conforme | voir §3.5   |
| 10  | ~~`shaderProps.json` (défauts par shader)~~      | P13, F10, P11 en partie | fait (`f8ae243c`, `7e23f5d5`, `ed727f39`)               | voir §3.5   |

F4 (cubemap) est fait, hors contrat de scène (§3.4). F7 et F12 sont faits (§3.5).
