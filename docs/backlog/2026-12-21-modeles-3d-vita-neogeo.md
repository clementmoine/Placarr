# Modèles 3D des supports loose PS Vita et Neo Geo

Recherche de nuit du 2026-12-20 au 21, sans le propriétaire. Point de départ :
la ligne « Vita, Neo Geo — modèle 3D » du tableau « Ouvert, avec exemple dans
la collection » de [`docs/backlog.md`](../backlog.md). Rien n'a été téléchargé,
aucun compte créé, aucun code modifié.

## Suite du 2026-12-23

Fait :

- **`neogeocd` séparé de `neogeo`** (`platformList.ts`) : disque optique, nom
  LaunchBox `SNK Neo Geo CD`, système ScreenScraper 70
  (`screenScraperPlatforms.json`), prix PriceCharting `neo-geo-cd`.
  `BARCODE_CACHE_VERSION` v110. Pas d'id TheGamesDB ni de code HDJV : non
  attestés, donc non déclarés (le Neo Geo CD n'interroge plus ces deux sources
  avec l'identifiant du Neo Geo).
- **`neogeo` déclaré `cartridgeMedia`**.
- **Forme AES** : les scans « Cart - Front » de LaunchBox sont des maquettes
  (même gabarit « NEO GEO » pour tous les jeux), pas des photos ; ils ne
  servent qu'au cadre type d'une image de cartouche entière, car
  `detectCartridgeLabelCrop` ne lit pas l'étiquette AES (7 scans sur 8). La
  référence est la
  [photo d'Evan-Amos](https://commons.wikimedia.org/wiki/File:Neo-Geo-AES-Cartridge-Front.jpg) :
  redressée, sa fenêtre d'étiquette tombe à 1,5 mm de celle du modèle.
- **Un seul autocollant, replié sur le dessus** (même photo) : pas d'étiquette
  de tranche à part, donc pas d'`endLabel`. Les étiquettes à plat de
  ScreenScraper (`support-texture`, 600 × 441) s'arrêtent juste après l'arête.
  Le maillage `Label` s'enroule jusque-là et `labelFold` (0,081) déclare la
  part invisible de face, que la tuile coupe.

- **Modèle 3D branché** : `neogeo.glb`, depuis `negeo_cartridge.stl` de ryosama
  (Thingiverse, CC BY 4.0, sans compte par « Download as a guest » ; un appel
  hors navigateur reçoit un 403). Construit par
  `scripts/build-neogeo-cartridge.mjs`, qui vérifie le SHA-256 du STL. Le
  modèle est à l'échelle réelle (197,2 × 146,8 × 34 mm). La
  tuile suit sa face (ADR-033) : `aspect` vaut 1,344.
- Rendu contrôlé dans le navigateur (tuile, 3D au repos et vue agrandie ;
  étiquettes ScreenScraper de Garou et Magician Lord, scan LaunchBox, visuel
  indisponible) sur une page temporaire, supprimée depuis.

- Vu dans l'app le 2026-12-24 (étagère, fiche, plein écran), sur la base de test
  avec trois jeux passés en loose : Magician Lord prend l'étiquette à plat de
  ScreenScraper ; Garou et Metal Slug, qui n'en ont pas dans cette copie, la
  maquette LaunchBox.

Limite : sur le dessus, les 15 mm du fond du renfoncement restent nus, aucune
source trouvée ne montre cette fin d'autocollant. Les sections ci-dessous décrivent l'état du 21 décembre.

## En bref

| Support                                     | Statut                                           | Conclusion                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------- | ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PS Vita (carte)                             | **done**                                         | Le modèle existe déjà : `public/models/cartridges/psvita.glb` (banxian, donné par son auteur au propriétaire), branché dans `cartridgeModels.ts` et mesuré dans `cartridgeGeometry.ts` (commit `5a82d3c4c`, 2026-12-09). La ligne du backlog (« repli CSS ») est périmée pour Vita. Un modèle de rechange CC BY existe (voir plus bas, **watch**). |
| Neo Geo AES (cartouche)                     | **harvest** (téléchargement par le propriétaire) | Un seul candidat sous licence compatible et fidèle à la coque AES : « Neogeo cartridge » de ryosama sur Thingiverse, **CC BY**, STL + Fusion 360. Aucun modèle AES téléchargeable sur Sketchfab.                                                                                                                                                   |
| Neo Geo MVS (cartouche)                     | **skip** pour l'instant                          | Candidats GPL-2.0 (Printables) ou CC BY-NC-* (Thingiverse). Aucun objet MVS dans la collection.                                                                                                                                                                                                                                                    |
| Neo Geo, `cartridgeMedia: true` sans modèle | **non, pas en l'état**                           | La clé `neogeo` couvre aussi le Neo Geo CD : le déclarer cartouche ferait passer des disques CD pour des cartouches. Preuve plus bas.                                                                                                                                                                                                              |

## Comment un modèle de cartouche est branché aujourd'hui

1. **Fichier** : `public/models/cartridges/<fichier>.glb`, servi sous
   `/models/cartridges/`.
2. **Déclaration** : une entrée dans `MODELS` de
   `src/core/render/cartridgeModels.ts` (`CartridgeModelSpec`) : `file`,
   `labelMaterial`, fenêtre `label` dans l'atlas, `labelTop`, `fill` (teinte de
   coque), et au besoin `labelShape`, `blank`, `hide`, `tints`, `shade`,
   `flattenInsert`, `endLabel` (étiquette de tranche), `revision`.
3. **Forme partagée (ADR-033)** : une entrée dans `SHAPES` de
   `src/core/render/cartridgeGeometry.ts` (`aspect`, `depth`, rayons,
   `labelWindow`) : la tuile 2D, le repli CSS et la vue 3D lisent la même
   géométrie. `cartridgeModels.test.ts` vérifie que la forme suit le modèle
   (liste des clés en tête de fichier ; chargement des GLB) ; `cartridgeGeometry.test.ts`
   fixe les formes.
4. **Crédits** : une ligne dans `public/models/cartridges/ATTRIBUTION.md`
   (fichier, plateforme, lien profond vers le modèle, auteur, licence et
   transformations faites, comme pour l'Atari 2600 adapté par RetroXR).
5. **Média de la plateforme** : `cartridgeMedia: true` dans
   `src/core/identify/platforms/platformList.ts`. C'est ce drapeau
   (`platformRetailMedia`) qui fait d'une copie loose une coque dessinée
   (`isLooseShellShelfPresentation`, `opticalDisc.ts`), et qui reclasse les
   images « support » / « disc » en « cart » (`attachmentDisplayLabels.ts`,
   `resolveBoxFaces.ts`). Sans lui, aucun modèle n'est jamais affiché.

## PS Vita : déjà fait

- `psvita.glb` : « PS Vita Cart with PCBA Cut » de banxian,
  <https://sketchfab.com/3d-models/ps-vita-cart-with-pcba-cut-1414a76eff9343ceb292420601624a15>
  (non téléchargeable sur Sketchfab, 2 090 faces ; mesuré par l'auteur sur une
  vraie carte : 21,93 × 30,91 × 1,96 mm). GLB fourni par l'auteur au
  propriétaire, « utilisé avec sa permission, sans attribution requise »
  (`ATTRIBUTION.md`). Reconstruit par `scripts/build-psvita-cartridge.mjs`.
- Déclaré : `cartridgeModels.ts` (`psvita`, matériau `Label`, coque
  `#242427`), `cartridgeGeometry.ts` (`aspect 0.71`, fenêtre mesurée dans le
  renfoncement), `cartridgeMedia: true` dans `platformList.ts`, tests dans
  `cartridgeModels.test.ts` (« place les contacts Vita près du bas ») et
  `cartridgeGeometry.test.ts`.
- Cohérence : 0,71 = 21,93 / 30,91 (rapport de la vraie carte).

**À corriger dans `docs/backlog.md`** (par la session principale) : la ligne
« Vita, Neo Geo — modèle 3D » ne vaut plus que pour Neo Geo ; la ligne 286
(« repli dessiné à la forme mesurée (Vita) ») aussi. À vérifier dans l'app sur
les 5 Vita loose avant de passer la ligne en « fait ».

### Rechange possible (watch)

| Statut | Modèle                                                                                                            | Auteur                                           | Licence   | Format / accès                                                                       |
| ------ | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | --------- | ------------------------------------------------------------------------------------ |
| watch  | [PS Vita Cart](https://sketchfab.com/3d-models/ps-vita-cart-942427f924ed437eb8d667a504eb0fac) (2015, 2 616 faces) | [true-chainz](https://sketchfab.com/true-chainz) | CC BY 4.0 | Téléchargeable sur Sketchfab, **avec un compte** (glTF / GLB proposés par Sketchfab) |

Seulement si le modèle de banxian pose un jour problème (permission, rendu).
Les autres résultats « Vita » sont des consoles, pas des cartes.

## Neo Geo AES : candidats

La collection a 10 Neo Geo, tous sur l'étagère « NeoGeo AES+ », état `used`
(complets), aucun loose (lecture de la base locale le 2026-12-20). La
cartouche AES+ (réédition 2023) reprend la coque AES : c'est la coque à viser.

| Statut      | Modèle                                                                                                                                   | Auteur                                                     | Licence                             | Format / accès                                                                      | Remarques                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ----------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **harvest** | [Neogeo cartridge](https://www.thingiverse.com/thing:3505166) (2019-03-20), fichiers : <https://www.thingiverse.com/thing:3505166/files> | [ryosama](https://www.thingiverse.com/ryosama/designs)     | CC BY (affichée sur la page)        | `negeo_cartridge.stl` (581,9 ko) et `NeoGeo_Cartridge_v11.f3d` (5,1 Mo, Fusion 360) | Coque AES reconnaissable sur le rendu (coque noire, bandes bleues, étiquette en haut, stries en bas). Fait « pour des porte-clés » mais dessiné sur un plan (« blueprint ») : l'échelle ne compte pas, `cartridgeModel.ts` normalise. La page n'affiche pas de connexion requise, mais le téléchargement n'a pas été tenté (accord du propriétaire requis) : **recheck** de l'accès anonyme au moment du téléchargement. STL sans UV ni matériaux : il faudra créer l'étiquette comme pour l'Atari 2600 (maillage d'étiquette nu, atlas créé). |
| recheck     | [Neo Geo AES Mini Cartridge](https://www.printables.com/model/1283387-neo-geo-aes-mini-cartridge) (2025-05-02)                           | [Tim Piatek](https://www.printables.com/@TimPiatek_306767) | CC BY-SA 4.0                        | STEP, 3MF, STL (v1 en coque deux pièces fidèle, v2 simplifiée)                      | Réplique AES à 50,25 % pour un boîtier Raspberry Pi ; la v2 est simplifiée pour l'impression. Printables refuse le lien de téléchargement anonyme (`turnstile_verification_failed`, un CAPTCHA) : téléchargement par le propriétaire uniquement, sans contournement. BY-SA : le GLB dérivé serait aussi BY-SA (à noter dans `ATTRIBUTION.md`).                                                                                                                                                                                                 |
| skip        | [90's Neo Geo](https://sketchfab.com/3d-models/90s-neo-geo-56f59535a1b845c4811b028d36dbd6a8)                                             | vch.victor                                                 | CC BY-NC-ND 4.0                     | Sketchfab, avec compte                                                              | ND : pas de version modifiée diffusable (or Placarr remplace l'étiquette). Console, pas cartouche seule.                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| skip        | [Neo Geo AES](https://sketchfab.com/3d-models/neo-geo-aes-e2b303532785471fbad04af56c205b5f)                                              | Fzero11                                                    | aucune licence (non téléchargeable) | —                                                                                   | Console.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| skip        | [Mini Neo Geo AES Cartridge Case](https://www.printables.com/model/1283427-mini-neo-geo-aes-cartridge-case)                              | Tim Piatek                                                 | CC BY-SA 4.0                        | STEP, 3MF                                                                           | Une boîte de rangement pour les mini cartouches, pas la cartouche.                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| skip        | [NEO GEO AES - Cartridge Door](https://www.printables.com/model/427038)                                                                  | RetroGameRevival                                           | CC BY-NC                            | —                                                                                   | Trappe de la console.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

## Neo Geo MVS : candidats (aucun objet MVS dans la collection)

| Statut | Modèle                                                                                                                                                                                                               | Auteur        | Licence                     | Remarques                                                                                                                                                                                                                                                                  |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| watch  | [Neo Geo MVS Cartridge Shell](https://www.printables.com/model/1131804-neo-geo-mvs-cartridge-shell)                                                                                                                  | nnap          | GPL-2.0                     | STL (dessus, dessous, séparateur). Coque de remplacement fidèle. GPL déjà acceptée pour Famicom / SNES US (Cartouche, GPL-3.0), mais la page ne dit pas « v2 ou ultérieure » : à vérifier avant tout mélange. Téléchargement Printables : CAPTCHA, propriétaire seulement. |
| watch  | [Neo Geo MVS Cartridge Shell (3D Printable Label)](https://www.printables.com/model/1190896-neo-geo-mvs-cartridge-shell-3d-printable-label-mmu) et [variante sans support](https://www.printables.com/model/1190918) | GermanDarknes | GPL-2.0                     | Remix du précédent avec étiquette imprimable (STL).                                                                                                                                                                                                                        |
| skip   | [Mvs cartridge](https://www.thingiverse.com/thing:3646347)                                                                                                                                                           | Lord_Kerrigan | CC BY-NC-ND                 | ND.                                                                                                                                                                                                                                                                        |
| skip   | [MVS modify cartridge](https://www.thingiverse.com/thing:3646356)                                                                                                                                                    | Lord_Kerrigan | CC BY-NC-SA                 | NC, hors des licences retenues.                                                                                                                                                                                                                                            |
| skip   | [NEO GEO MVS](https://sketchfab.com/3d-models/neo-geo-mvs-219ad3f112e546e4a17075cb28050382)                                                                                                                          | gregorymora   | aucune (non téléchargeable) | Borne d'arcade.                                                                                                                                                                                                                                                            |
| skip   | [mvs mv1b Cartridge case beta](https://sketchfab.com/3d-models/mvs-mv1b-cartridge-case-beta-ad9a16198fc34021b248110a4f09d82a)                                                                                        | fumako        | aucune (non téléchargeable) | Généré par IA (Meshy), pas une cartouche MVS.                                                                                                                                                                                                                              |

## Où on a cherché (pour ne pas refaire)

- **Sketchfab**, API publique de recherche (`api.sketchfab.com/v3/search`,
  avec et sans `downloadable=true`) : « neo geo cartridge », « neogeo
  cartridge », « neo geo aes », « mvs cartridge », « aes cartridge »,
  « neogeo », « neo geo », « neo-geo », « snk cartridge », « metal slug
  cartridge », « king of fighters cartridge », « arcade cartridge », « ps vita
  cartridge », « vita game card », « playstation vita ». Aucune cartouche Neo
  Geo téléchargeable. Rappel : tout téléchargement Sketchfab demande un
  compte.
- **Printables**, API GraphQL publique (`searchPrints2`, fiche `print`) :
  « neo geo aes cartridge », « aes cartridge », « neogeo cartridge », « neo
  geo cartridge », « ps vita cartridge », « vita game card ». Le lien de
  téléchargement est refusé sans navigateur vérifié (Turnstile).
- **Thingiverse**, recherche « neogeo cartridge » dans le navigateur intégré :
  ryosama (CC BY), Lord_Kerrigan (NC), cache-poussière MVS
  (thing:1740027, non retenu), présentoirs. `thing:1847983` (cité par un
  agrégateur comme « SNK NeoGeo AES ») est un présentoir à cartouches de
  Sigismond0, pas un modèle de cartouche.
- **Cults3D, MyMiniFactory, MakerWorld** (moteur de recherche) : coques de
  cartouches flash MVS (BackBit, Flash Masta), rien d'AES sous licence
  compatible.
- **GitHub** (`gh search code` `.glb` / `.gltf`, `gh search repos`) : aucun
  modèle ; seulement des projets matériels (`uniplexed/neomillie`,
  `neoforge`). Pas refait : ZNeko, RetroXR (6 décembre), Cartouche (10
  décembre).
- Non trouvés ailleurs : CGTrader, TurboSquid, RenderHub, Free3D ne proposent
  que des licences « editorial » ou payantes (consoles Vita, Neo Geo Pocket).

## Neo Geo peut-il être déclaré `cartridgeMedia` sans modèle ? Non, pas en l'état

Preuve :

1. `platformList.ts` : la clé `neogeo` a pour alias « neo geo cd » / « neogeo
   cd » et pour noms LaunchBox `SNK Neo Geo AES`, `SNK Neo Geo MVS` **et**
   `SNK Neo Geo CD`.
2. Corpus LaunchBox local (`data/launchbox/launchbox.sqlite`) : `SNK Neo Geo
CD` a **192 images `Disc`**, contre 222 `Cart - Front` pour AES et 41 pour
   MVS. Les jeux CD tombent donc dans la même clé.
3. `attachmentDisplayLabels.ts` (`resolveAttachmentDisplayKind`) : quand
   `platformRetailMedia(...) === "cartridge"`, une image de type `disc` devient
   `cart`, et une image « support » devient `cart`
   (`refineMediaKind`). `opticalDisc.ts` (`isLooseShellShelfPresentation`)
   montrerait aussi un Neo Geo CD loose comme une coque de cartouche.

Déclarer `cartridgeMedia: true` sur `neogeo` changerait donc l'affichage des
jeux Neo Geo CD (disque montré comme cartouche) : faux positif. Il n'y a
aujourd'hui aucun Neo Geo CD dans la collection, mais la règle est générale.

Deux voies propres (à décider, sans doute avec un test dans
`src/core/identify/platforms/platforms.test.ts`) :

- **séparer `neogeocd`** en plateforme à part (`opticalDiscMedia: true`,
  alias « neo geo cd », nom LaunchBox `SNK Neo Geo CD`), puis déclarer
  `neogeo` `cartridgeMedia: true`. Toucher aussi les correspondances
  TheGamesDB / ScreenScraper si elles existent pour le CD, et l'ordre des alias
  (« neo geo cd » plus long que « neo geo », déjà trié par longueur). Impact
  identification : bump de `BARCODE_CACHE_VERSION` si la plateforme d'un code
  scanné peut changer ;
- ou garder une seule clé et ne rien déclarer (statu quo : forme générique 5/4
  pour un éventuel AES loose).

Une fois `cartridgeMedia` posé, la tuile et le repli CSS marcheraient sans
modèle, à condition d'ajouter la forme dans `SHAPES` (sinon forme générique
5/4, fausse pour l'AES).

## Étapes de branchement proposées pour l'AES

1. Propriétaire : télécharger `NeoGeo_Cartridge_v11.f3d` et
   `negeo_cartridge.stl` depuis <https://www.thingiverse.com/thing:3505166/files>
   (sans compte si la page le permet ; sinon, statut **recheck**). Garder le
   SHA-256 du fichier source, comme pour l'Atari et la Vita.
2. Conversion en GLB (Blender ou un script `scripts/build-neogeo-cartridge.mjs`
   sur le modèle de `build-psvita-cartridge.mjs`) : orienter face avant vers
   +Z, matériau de coque noir, ajouter un maillage d'étiquette nu
   (`CartLabelBlank` comme `atari2600.glb`) avec UV propres dans le
   renfoncement de l'étiquette, décimer si besoin (cible quelques milliers de
   triangles). Fichier : `public/models/cartridges/neogeo.glb`.
3. `src/core/render/cartridgeModels.ts` : entrée `neogeo` (`labelMaterial`,
   `label`, `labelTop: "up"`, `fill` proche du noir de la coque). Ajouter
   `neogeo` à la liste des clés de `cartridgeModels.test.ts`.
4. `src/core/render/cartridgeGeometry.ts` : entrée `neogeo` dans `SHAPES`,
   mesurée sur le GLB (méthode des autres modèles) puis **contrôlée sur les
   scans LaunchBox** « Cart - Front » d'AES. Mesure de contrôle déjà faite : 8
   scans (Metal Slug, Garou, Magician Lord, Twinkle Star Sprites, Pulstar) ont
   un rapport largeur / hauteur de **1,29 à 1,32** (paysage), face entière
   presque bord à bord, par exemple
   <https://images.launchbox-app.com/22617688-f98a-4daf-9af8-15377b698e08.png>
   (Magician Lord, 464 × 351) et
   <https://images.launchbox-app.com/47be588d-3a91-403e-9d6a-d03fc2e177f8.png>
   (Metal Slug, 498 × 378). L'étiquette occupe le haut, centrée, à peu près
   la moitié de la largeur et un peu moins de la moitié de la hauteur ; à
   **mesurer** au pixel (ne pas reprendre ces ordres de grandeur comme
   valeurs). Les stries du bas sont dans la coque, pas dans l'étiquette.
   Épaisseur (`depth`) : à lire sur le modèle.
5. Étiquette de tranche : la cartouche AES a une étiquette sur le dessus ;
   voir s'il existe des photos du dessus (comme `cartTopImageUrl` pour
   l'Atari) avant de déclarer `endLabel`. Sinon, ne rien déclarer.
6. `platformList.ts` : `cartridgeMedia: true` sur `neogeo` **seulement après**
   la séparation du Neo Geo CD (section précédente).
7. `public/models/cartridges/ATTRIBUTION.md` : ligne « `neogeo.glb` — Neo Geo
   AES — "Neogeo cartridge" by ryosama
   (https://www.thingiverse.com/thing:3505166), CC BY 4.0 », plus les
   changements (conversion STL / F3D → GLB, étiquette remplaçable ajoutée,
   réorientation). Licence CC BY affichée par Thingiverse sans numéro de
   version : vérifier la version sur la page de licence au moment du
   téléchargement.
8. Tests : `pnpm vitest run src/core/render/cartridgeModels.test.ts
src/core/render/cartridgeGeometry.test.ts`, puis `pnpm test`. Vérification
   dans l'app impossible tant qu'aucun AES n'est loose : créer un objet de
   test loose ou passer temporairement un des 10 AES+ en loose (accord du
   propriétaire).

## Suites pour `docs/backlog.md`

- Ligne « Vita, Neo Geo — modèle 3D » : retirer Vita (fait le 2026-12-09) ;
  pour Neo Geo, pointer vers ce fichier.
- Ligne 286 : « repli dessiné à la forme mesurée (Vita) » est périmé ; Vita a
  son GLB.
- Ligne « Sans exemple loose » : Neo Geo reste en attente du premier objet
  loose, et `cartridgeMedia` attend la séparation du Neo Geo CD.
