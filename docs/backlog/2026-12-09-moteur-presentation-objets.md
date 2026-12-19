# Moteur de présentation des objets : un seul objet, tous les types, tous les écrans

- **Date** : 2026-12-09
- **Statut** : plan accepté (ADR-048), en cours — étapes 0 à 5 faites, étape 6
  faite sans migration, étape 7 commencée (boîtiers de films et
  d'albums) ; le reste attend le propriétaire (dernière section)
- **Décision d'architecture** : ADR-048 (complète ADR-033 ; respecte ADR-005 et
  ADR-035)
- **Remplace** : la ligne « Ordre proposé » de
  `docs/backlog.md` § « Présentation d'objet » (matériel loose, boîtes 3D
  génériques), qui devient l'étape 7 ci-dessous.

## 1. Pourquoi

Aujourd'hui chaque type d'objet et chaque écran a sa propre façon d'afficher un
objet. Le résultat : des comportements qui diffèrent d'un type à l'autre, des
capacités présentes ici et absentes là, et une miniature d'étagère qui ne
correspond ni à la fiche ni au zoom.

Le but n'est pas seulement de factoriser du code : c'est de **traiter tous les
types d'objets de la même manière**. Un livre, un boîtier de jeu, une
cartouche, un disque, une carte, une boîte de jeu de société passent par le
même moteur, ont les mêmes états (miniature, repos, zoom), les mêmes gestes,
les mêmes finitions possibles et la même gestion de la mémoire. Chaque
amélioration du moteur profite à tous les types d'un coup ; un nouveau type
n'est plus un nouvel écran, c'est une déclaration.

## 2. État relevé dans le code (9 décembre)

### Trois arbres de décision séparés

| Écran         | Où                                                                    | Ce qu'il regarde                                                                                                        |
| ------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Miniature     | `components/ItemCard.tsx`                                             | `coverIsDisc`, `coverFaceFit` (jeux), `isLooseDiscShelfPresentation` (autres), image principale seulement               |
| Fiche (repos) | `app/shelves/[shelfId]/[itemId]/_parts/useItemObjectPresentation.tsx` | `isLooseGame`, faces résolues (`resolveBoxFaces`, `resolveDiscFace`, cartouche, dos de carte), repli dessiné sans image |
| Zoom          | page de la fiche (fenêtres `caseViewerOpen`, `zoomImageUrl`)          | ses propres branches par support                                                                                        |

Écarts concrets :

- **Disque loose (films, musique)** : la miniature dessine le disque avec
  l'image principale ; la fiche cherche une face de disque dans la galerie
  (`resolveDiscFace`) : deux images possibles pour le même objet.
- **Jeu loose sans image** : la fiche dessine une cartouche ou un disque
  générique selon la plateforme ; la miniature ne sait pas le faire.
- **Livres** : faces lues par le chemin des boîtiers de jeux
  (`resolveBoxFaces`) ; pas de tranche haute ; la fenêtre d'édition ne montre
  Dos / Tranche que si une source en propose déjà une image, l'onglet Dessus
  n'existe que pour les cartouches loose.
- **Miniature** : ne connaît ni dos, ni tranche, ni étiquette ; foil CSS forcé
  et coupé sur mobile, quel que soit le budget réel.

### Cinq composants, cinq conventions

| Composant       | Faces reçues                        | Rendu               | Gestes                                                            |
| --------------- | ----------------------------------- | ------------------- | ----------------------------------------------------------------- |
| `CaseBox3D`     | avant, dos, tranche                 | CSS 3D              | balancement, rotation (exporte `idleSway`, `usePhysicalRotation`) |
| `Book3D`        | avant, dos, tranche (pas de dessus) | CSS 3D              | emprunte ceux de `CaseBox3D`, ouverture                           |
| `Cartridge3D`   | étiquette, dessus                   | modèle GLB (WebGL)  | les siens                                                         |
| `Disc3D`        | face, dessous optique               | CSS (ADR-035)       | les siens                                                         |
| `FlippableCard` | face, dos ; sachet ; foil           | CSS ou WebGL (foil) | `IdleCardLean`, retournement                                      |

### Rendu et mémoire

- Choix CSS / WebGL (`core/render/foil/backend.ts`, `selectFoilBackend`) et pool
  de contextes WebGL (`core/render/foil/pool.ts`) : **cartes seulement**.
- Brillant maison quand une finition n'a pas de rendu dédié (`flare`,
  `applyHouseFoilFallback`) : cartes seulement.
- Dessous irisé des disques (`DiscOpticalBack`) : à part.
- Sachet scellé (`core/render/sealedBag.ts`) : cartes seulement.

## 3. Architecture cible : cinq couches

1. **Description** (logique pure, sans React, testable, serveur ou client).
   `describeObject(objet, étagère)` → `ObjectDescription` :
   - le **support** (livre, boîtier, cartouche, disque nu, disque sous coque,
     carte, boîte de jeu…), choisi par les règles communes de l'ADR-033 ;
   - les **faces** déclarées par le support (avant, dos, tranche côté,
     tranche haute, étiquette, dessous…) ; pour chacune : image (choix de
     l'utilisateur > meilleure source > repli dessiné du support), recadrage,
     **finition** ;
   - l'**emballage** (sachet scellé…), l'orientation, les proportions.

   C'est la seule source de vérité : miniature, liste, fiche, zoom, scan,
   catalogue de l'admin la lisent tous.

2. **Géométrie** : une par support, partagée par tous les rendus et tous les
   modes (existe en partie : `core/render/bookGeometry.ts`,
   `cartridgeGeometry.ts`, proportions du sachet).

3. **Rendus** : chaque support déclare ceux qu'il sait faire parmi
   - **aplati statique** (la face composée en 2D, très léger),
   - **CSS 3D**,
   - **WebGL** (modèle, matériaux).

   Les **finitions** sont des couches posées par le rendu (aucune en aplati ;
   recettes CSS ou brillant maison en CSS ; matériaux en WebGL), avec les
   packs d'effets de chaque jeu derrière `EffectPackModule` (ADR-005).
   L'**emballage** est une enveloppe autour de l'objet, pas une finition.

4. **Modes et budget** : un seul composant,
   `<PhysicalObject description mode="miniature | liste | repos | zoom | aperçu">`.
   Un ordonnanceur choisit le rendu : plafond du mode (une miniature ne
   dépasse pas le CSS ; sur mobile l'aplati), capacités de l'appareil, place
   dans le pool de contextes WebGL, mémoire, préférence de l'utilisateur,
   `prefers-reduced-motion`, visibilité à l'écran (un objet sorti de l'écran
   rend sa place). Aucun écran ne choisit lui-même un rendu.

5. **Mouvements** : une couche partagée (balancement, inclinaison au pointeur,
   rotation, retournement, ouverture), un réglage par mode, une seule horloge
   (`core/render/foil/clock.ts`).

**Garantie** : la miniature est l'aplati de la même description que la fiche ;
ce qu'on voit sur l'étagère est la face de l'objet au repos et le point de
départ du zoom.

## 4. Ce que l'harmonisation apporte

- **Mêmes comportements** : tout objet se balance au repos, s'incline sous le
  pointeur, se zoome et se tourne de la même façon.
- **Mêmes capacités** : dos, tranches, finitions, emballage, repli dessiné et
  édition des faces existent pour tous les supports qui les ont physiquement,
  pas seulement pour celui où on les a codés en premier.
- **Même qualité, même budget** : le choix aplati / CSS / WebGL et la gestion
  de la mémoire valent pour tous ; une grille de milliers d'objets reste fluide
  et la qualité monte quand la place se libère.
- **Moins de code, moins de divergences** : une description, une géométrie
  par support, une couche de gestes, un ordonnanceur ; plus de chaîne de
  conditions dans les écrans.
- **Un nouveau type = une déclaration** : support, faces, replis, rendus
  possibles.

## 5. Étapes

Chaque étape se livre seule, avec `pnpm check`, `pnpm test` et une
vérification dans le navigateur ; aucune ne change l'affichage, sauf les
écarts listés à l'étape 0 et tranchés avec le propriétaire.

| #   | Étape                  | Contenu                                                                                                                                                                                                       | Fini quand                                                                                         |
| --- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| 0   | Relevé                 | Table de tests qui fige ce que décident aujourd'hui miniature et fiche pour des objets réels de la collection ; liste des écarts ; mesure des contextes WebGL d'une grille                                    | Écarts listés et tranchés un par un                                                                |
| 1   | `describeObject`       | Fonction pure + tests ; registre des supports et de leurs faces ; la miniature et la fiche la lisent                                                                                                          | Plus aucune décision de support dans `ItemCard` ni `useItemObjectPresentation`                     |
| 2   | `<PhysicalObject>`     | Composant à modes, d'abord en enveloppe des composants existants ; remplace la chaîne de la fiche, les branches de la miniature et le zoom ; règle de lint qui interdit `Book3D`, `CaseBox3D`… hors du moteur | La fiche, la miniature et le zoom n'importent plus que `PhysicalObject`                            |
| 3   | Mouvements             | Couche commune (balancement, inclinaison, rotation, retournement, ouverture) sur une horloge                                                                                                                  | Les cinq composants n'ont plus leurs propres boucles d'animation                                   |
| 4   | Ordonnanceur de rendu  | Généralisation de `selectFoilBackend` et du pool à tous les supports ; aplati / CSS / WebGL par mode, capacités, budget, visibilité                                                                           | Nombre de contextes WebGL borné sur toute page ; mesure avant / après                              |
| 5   | Finitions et emballage | Moteur de finitions (foil des cartes, dessous optique des disques, brillant maison) ; sachet comme enveloppe d'objet                                                                                          | Foil et dessous optique passent par le même moteur ; brillant maison disponible pour tout support  |
| 6   | Faces dans l'édition   | Onglets de la fenêtre d'édition générés depuis les faces du support ; tranche haute du livre, avec la migration de stockage par face                                                                          | Un livre propose Avant / Dos / Tranche / Tranche haute ; les colonnes actuelles migrées sans perte |
| 7   | Supports manquants     | Boîte de jeu de société, console nue, boîtiers DVD / Blu-ray / CD, livre sans jaquette… comme de simples déclarations                                                                                         | Chaque type a ses trois états (règle de l'ADR-033)                                                 |

## 6. Méthode et garde-fous

- Vérifier dans le navigateur à chaque étape, sur des objets réels : livre
  (Super Picsou Géant), cartouche (Pokémon Jaune), boîtier (Arc the Lad, PS1),
  carte (Lorcana, Pokémon), disque loose, objet sans image.
- Ne pas écrire dans la base pour vérifier sans l'accord du propriétaire
  (l'étape 6 touche à l'enregistrement : objet de test ou base de test à
  convenir).
- La caméra (scan) n'est pas disponible dans le navigateur intégré : vérifier
  le mode « aperçu » du scan sur téléphone.
- Garde : test du registre (chaque support a une face avant, chaque face sans
  image a un repli, les onglets d'édition sont exactement ses faces
  éditables) ; règle de lint sur les imports des composants de rendu.
- Référence de départ : le 9 décembre, la sortie de
  `useItemObjectPresentation` a regroupé la décision de support de la fiche en
  un seul endroit ; c'est le point d'entrée de l'étape 1.

## 7. Relevé de l'étape 0 (9 décembre)

Décisions de l'époque sorties telles quelles en fonctions pures
(`decideTileObject`, `decideFicheObject`, remplacées à l'étape 1 par
`describeObject`), appelées par `ItemCard` et `useItemObjectPresentation`.
Table de tests (aujourd'hui `describeObject.test.ts`) sur 49 objets réels
(`__fixtures__/collectionObjects.json`, réécrit par
`pnpm tsx scripts/surveyObjectPresentation.ts --fixtures`, lecture seule ;
`--report <fichier>` donne le relevé complet).

Sur les 4 524 objets de la collection, miniature et fiche lues avec les
données que chacune reçoit (grille : requête par étagère, pièces jointes de
couverture ; fiche : l'objet seul) :

| Type            | Miniature → fiche                                                                                  |
| --------------- | -------------------------------------------------------------------------------------------------- |
| Cartes          | à plat → à plat (2 394)                                                                            |
| Livres          | à plat → livre 3D (363) ; sans image → icône (51)                                                  |
| Jeux complets   | à plat → boîtier 3D (961) ou à plat faute de dos (285) ; sans image → icône (21)                   |
| Jeux loose      | cartouche → cartouche (64), disque → disque (74), à plat → à plat (6), icône → support dessiné (2) |
| Films           | à plat → boîtier 3D (6) ou à plat (151) ; sans image → icône (42)                                  |
| Musique         | à plat → boîtier 3D (2) ou à plat (24)                                                             |
| Jeux de société | à plat → à plat (69)                                                                               |

Hors règle de l'ADR-033 (tuile à plat, fiche en 3D, même face avant), écarts
relevés, un test chacun :

- **E1 — jeu loose sans image** (Micro Machines 96, Démo 11) : icône sur
  l'étagère, cartouche ou disque dessiné sur la fiche.
- **E2 — disque loose de film ou de musique** (aucun dans la collection ;
  Blu-ray réel passé en loose) : la miniature peint l'affiche sur un disque, la
  fiche cherche une face de disque et, faute d'en trouver, montre le boîtier
  ou l'affiche à plat.
- **E3 — image dépendant de l'ordre des pièces jointes** : les requêtes ne
  trient pas les pièces jointes et le classement ne départage pas les égalités.
  840 objets changent de face (avant, dos ou tranche) si l'ordre s'inverse ;
  constaté pour de vrai sur 52 cartes Lorcana, où la requête par étagère et la
  requête seule ont rendu deux ordres et deux faces avant.
- **E4 — jeu loose dont l'image n'est pas une face du support** (6 objets :
  Smurf, Titi et Grominet, Shadow Ops, FIFA 17…) : jaquette à plat des deux
  côtés, alors que l'objet possédé est le support.
- **E5 — la miniature ne connaît que la face avant** (attendu par l'ADR-033,
  à confirmer pour l'aplati de l'étape 2).
- **E6 — 3D de la fiche suspendue aux sources** : un même type est boîtier 3D
  ou à plat selon qu'une source fournit un dos (jeux 961 / 285, films 6 / 151,
  musique 2 / 24).
- **E7 — tranche haute de cartouche lue dans le navigateur** : l'appariement
  de la tranche se fait sur l'empreinte de la face affichée quand
  l'attachement n'en a pas (Pokémon Jaune), donc hors d'une description pure.
- **E8 — foil de la miniature** : CSS forcé, coupé sur écran tactile quel que
  soit le budget.

Contextes WebGL (navigateur intégré, compteur sur `getContext`) : grille
Lorcana de 944 tuiles dont 254 foil → **0** ; fiche d'une carte foil → 1 ;
plein écran ouvert → 2 (le héros garde le sien) ; fiche cartouche → 1 ; fiche
boîtier (CSS) → 0 ; plus 1 contexte de sonde des capacités par chargement de
page. Le plafond du pool (10) n'est atteint nulle part aujourd'hui.

### Écarts tranchés par le propriétaire (9 décembre)

- **E1 + E4 → rendu léger CSS partout.** Un jeu loose montre son support
  (cartouche, disque) ou sa jaquette à plat en CSS sur l'étagère comme sur la
  fiche, comme les cartes. Règle générale : **tout rendu « avancé » (WebGL,
  modèle) a sa version légère en CSS** (déjà le cas pour la cartouche PS Vita),
  choisie par l'ordonnanceur (étape 4). Nouvelle tâche : un onglet **Rendus**
  par catalogue dans la partie jeux vidéo de l'admin, comme celui des cartes,
  qui montre les rendus de chaque support (léger / avancé, miniature / repos /
  zoom) ; première pierre des catalogues de jeux vidéo par type de plateforme.
- **Loose sans image → le modèle avec un visuel « indisponible »** (précision
  du propriétaire, vaut pour E1, E2 et E4) : un jeu, un film ou un album loose
  sans image de son support montre quand même le modèle du support
  (cartouche, disque…), sur l'étagère comme sur la fiche ; la zone où l'image
  est attendue (étiquette, face du disque) reçoit un visuel de remplacement
  lisible, du type « Visuel indisponible » (clé de traduction dans
  `messages/{en,fr}.json`), au lieu d'une icône ou d'une étiquette vide. C'est
  le repli dessiné de la face dans `describeObject`.
- **E2 → comme les jeux disque loose.** Un film ou un album loose dont une
  source fournit l'image du disque se montre en disque (miniature et fiche),
  exactement comme un jeu disque loose ; sans image de disque, pas d'affiche
  peinte sur un disque.
- **E3 → ordre stable et départage explicite** (laissé au choix de la
  session), **fait le 9 décembre** :
  - les pièces jointes lues en base sont triées par identifiant (ordre
    d'insertion) dans `mapAttachments` (`core/enrich/dbMapping.ts`) ;
  - le remplacement d'une couverture distante par son jumeau local
    (`preferLocalDisplayCoverUrl`) prend le plus net, puis l'URL, au lieu du
    premier lu ;
  - les faces de boîtier de même plateforme et région (`resolveBoxFaces`) se
    départagent par netteté.

  Effet mesuré sur les 4 524 objets : plus aucune face ne dépend de l'ordre de
  lecture (840 avant) ; 143 objets changent d'image, dont 52 fronts plus
  nets, 5 moins nets (tous passés d'une affiche à plat à un boîtier 3D dont la
  face vient du même jeu de scans que le dos), 16 boîtiers 3D gagnés, 2 perdus
  (La Fée Clochette, Phantom Hourglass) et un objet sans image qui en reçoit
  une (Toukon Retsuden).

- **E6 → la 3D reste, la rotation se contraint.** Quand une face manque, on ne
  l'invente pas : le modèle garde sa 3D mais ne tourne pas vers ce qu'on ne sait
  pas montrer (carte sans dos : pas de retournement ; boîtier sans dos : pas de
  demi-tour ; sans tranche : rotation bornée avant la tranche). La description
  dit quelles faces existent, la couche de mouvements (étape 3) en déduit les
  angles permis.
- **E5, E7, E8** (proposition de la session, **confirmée par le propriétaire
  le 9 décembre**) : la miniature reste la face avant, aplati de la même
  description ; l'empreinte de la face de cartouche est persistée (ADR-042)
  pour que `describeObject` reste pure ; le foil de la miniature passe par
  l'ordonnanceur (étape 4).

## 8. Étape 1 faite (9 décembre) : `describeObject`

- **Registre des supports** (`core/render/objectPresentation/supports.ts`) :
  cartouche, disque, boîtier, livre, à plat, icône ; pour chacun ses faces
  physiques et le repli de chaque face sans image (`unavailable` : modèle et
  visuel « indisponible » ; `drawn` : surface propre du support ; `absent` :
  face non montrée, rotation à contraindre à l'étape 3 ; `icon`). Garde :
  `supports.test.ts`.
- **`describeObject`** (`describeObject.ts`, pure) : support, faces, image de
  l'aplati, plateforme, réglages de cartouche et de disque. `tileView` en tire
  la miniature (face avant seule, E5) ; `presentedSupport` retire les rendus
  tombés en erreur sur la fiche (boîtier ou livre → à plat ; disque → face
  indisponible). `ItemCard` et `useItemObjectPresentation` ne décident plus
  aucun support.
- **Écarts tranchés appliqués** :
  - E1 et E4 : une copie loose sur cartouche ou disque montre toujours son
    support ; sans image de ce support, le visuel « indisponible »
    (`UnavailableVisual`, clé `items.visualUnavailable`) prend la place de
    l'étiquette ou de la face imprimée, en CSS sur l'étagère et sur la fiche,
    et en texture (`core/render/unavailableVisual.ts`) sur le modèle WebGL de
    la cartouche ;
  - E2 : un film ou un album loose suit la règle des jeux disque — le
    classement des couvertures préfère la face du disque
    (`preferDiscCover`), `presentItem` pose `coverIsDisc` quand l'image
    affichée en est une, sinon disque au visuel indisponible ; plus jamais
    l'affiche peinte sur un disque.
- **Effet mesuré** sur les 4 524 objets (relevé avant / après) : 8 objets
  changent, exactement ceux des écarts tranchés — Micro Machines 96 et
  Démo 11 (icône → modèle sur l'étagère), Smurf, Titi et Grominet, Alexandra
  Ledermann 2, My Pet Dolphin (jaquette → cartouche), Shadow Ops Red Mercury,
  FIFA 17 (jaquette → disque). Aucun autre support ni aucune autre face ne
  bouge ; plus aucun écart miniature / fiche sur les témoins.
- **Reste pour l'étape 2** : `<PhysicalObject>` lit la description ; la
  page de fiche garde encore sa chaîne de rendus (`showCartridge3d`…), déduite
  du support décrit.

## 9. Étape 2 faite (9 décembre) : `<PhysicalObject>`

- **Composant** `src/components/PhysicalObject.tsx`, modes `miniature`,
  `repos`, `zoom` : reçoit la description (`describeObject`) et dessine le
  support qu'elle donne, en enveloppe des rendus existants (`Cartridge3D`,
  `Disc3D`, `Book3D`, `CaseBox3D`, `CartridgeFace`, `DiscFaceArt`, carte à
  plat par `CardFace`, plein écran de carte par `FlippableCard` +
  `FoilCardImage`). Les libellés des rendus (ouvrir, retourner, onglets Face /
  Dos…) sont posés par le moteur.
- **Écrans** : `ItemCard` (miniature), la fiche au repos et le plein écran de
  la fiche ne passent plus que par `PhysicalObject`. Le hook
  `useItemObjectPresentation` rend la description, le support dessiné
  (`presentedSupport`) et les rendus tombés en erreur ; la page n'a plus de
  chaîne `showCartridge3d` / `showDisc3d`… ni de faces à passer à la main.
- **Garde** : règle de lint (`SUPPORT_RENDER_IMPORTS` dans
  `eslint.config.mjs`) — les rendus de support ne s'importent que dans le
  moteur (`PhysicalObject`, les rendus eux-mêmes et leurs tests).
- **Restent hors du moteur, à reprendre** :
  - la face à plat (`CardFace`) et le plein écran de carte sont encore réglés
    par l'écran (props `flat` / `flatZoom` : cadrage, masques foil, dos) ;
    leurs finitions rejoignent le moteur à l'étape 5 ;
  - le sélecteur d'impression (`PrintPickerModal`) garde `CardFace` en
    direct : il montre des tirages de catalogue, pas un objet de la
    collection (mode « aperçu » à l'étape 4 ou 5) ;
  - le cadre de la fiche (largeur, rapport) suit encore le support dans la
    page ; il passera à la géométrie du support (couche 2).
- **E7 confirmé** : l'empreinte de la face de cartouche est à persister
  (ADR-042) pour retirer `cartridgeFaceFingerprint` de l'entrée de
  `describeObject` ; à faire avec l'étape 6 (enregistrement des faces).

## 10. Étape 3 faite (9 décembre) : mouvements

- **Couche commune** `core/render/physicalMotion.ts` : balancement au repos
  (`idleSway`, `swayAmplitudeStep`, reprise après manipulation), pose de
  repos, et rotation permise selon les faces connues. Sortie de
  `CaseBox3D.tsx`, où elle vivait pour tous.
- **Une horloge** : boîtier, livre et cartouche ne tiennent plus leur propre
  boucle `requestAnimationFrame` ; ils s'abonnent à l'horloge partagée
  (`core/render/foil/clock.ts`, `subscribeFoilFrame`), comme la carte. Le
  disque n'a que des transitions CSS. Plus aucune boucle d'animation dans les
  cinq rendus.
- **E6 appliqué** (rotation contrainte) : `describedTurnLimits(description)`
  lit les faces du support ; `usePhysicalRotation` borne tout angle (glissé,
  élan, flèches, appui, onglets) :
  - sans dos : pas de retournement, pas d'onglet « Dos », rotation bornée à
    ±60° ;
  - sans tranche : le demi-tour passe par le bord ouvrant, jamais par la
    tranche ; au repos, le quart de tour montre le bord ouvrant ;
  - registre : le dos et la tranche du livre, la tranche du boîtier passent
    de « dessinés » à « absents » (le livre reprenait l'avant comme dos).
    Effet visible : les 363 livres (aucun n'a de dos connu) n'ont plus d'onglet
    « Dos » et reposent tournés vers la tranche des pages ; 49 boîtiers sans
    tranche se retournent par le bord ouvrant.
- **Reste** : la carte (`FlippableCard`) et le disque gardent leurs propres
  gestes (retournement, inclinaison) ; les réunir sous `usePhysicalRotation`
  va avec le moteur de finitions (étape 5), qui touche aux mêmes composants.

## 11. Étape 4 faite (9 décembre) : ordonnanceur de rendu

- **`core/render/renderScheduler.ts`** (pur, testé) : `chooseRender` donne
  aplati, CSS ou WebGL selon le plafond du mode (miniature : CSS, aplati au
  tactile ; repos et zoom : WebGL), le meilleur rendu du support, la capacité
  de l'appareil, la place dans le pool et la visibilité ; `needsWebglSlot`
  dit si l'objet doit demander une place. Faute de place ou hors de l'écran,
  l'objet descend au rendu léger CSS.
- **Pool commun** : `useWebglSlot` (`lib/client/hooks`), sorti de
  `FoilCardImage`, gère place et visibilité pour tout support. La carte foil
  et la cartouche WebGL y passent : le plafond du pool (10) borne désormais
  tous les contextes de la page.
- **Contextes vraiment rendus** : la cartouche perd son contexte
  (`WEBGL_lose_context`) quand elle quitte le WebGL ou se démonte (avant, il
  restait vivant jusqu'au ramasse-miettes), et la sonde des capacités rend
  le sien aussitôt la sonde faite.
- **E8 appliqué** : le foil des miniatures est décidé par l'ordonnanceur
  (CSS, aplati au tactile) dans `PhysicalObject`, plus dans `ItemCard`.
- **Mesure** (navigateur intégré, contextes vivants) :

  | Page                          | Avant (étape 0)         | Après |
  | ----------------------------- | ----------------------- | ----- |
  | Grille Lorcana (944 tuiles)   | 0 + 1 sonde             | 0     |
  | Fiche cartouche               | 1 (hors pool) + 1 sonde | 1     |
  | Fiche cartouche + plein écran | 2 (hors pool)           | 2     |
  | Plein écran refermé           | 2 (le contexte reste)   | 1     |
  | Fiche carte foil (survol)     | 1 + 1 sonde             | 1     |

- **Reste** : le boîtier, le livre et le disque n'ont que des rendus CSS
  (pas de WebGL à ordonnancer) ; un rendu WebGL pour eux passera par le même
  pool. Préférence de l'utilisateur (forcer le léger) : à brancher sur
  `chooseRender` quand le réglage existera.

## 12. Étape 5 faite (10 décembre) : finitions et emballage

- **Description** : chaque face porte sa finition (`faces.*.finish`) et
  l'objet son emballage (`wrapping`), décidés par
  `core/render/objectPresentation/finishes.ts` (`faceFinish`,
  `objectWrapping`) à partir de la finition déclarée (tirage de carte,
  `variant` de l'objet) :
  - `foil` : face à plat d'une carte brillante, rendue par le moteur foil
    (recettes CSS / matériaux WebGL des packs, ADR-005 ; repli maison
    `flare` dans le pack) ;
  - `optical` : dessous de tout disque ;
  - `house` : brillant maison sur la face avant de tout autre support
    (boîtier, livre, cartouche, disque) déclaré brillant ;
  - `sealed-bag` : le sachet est une enveloppe, jamais une finition.
- **Moteur** : `FaceFinishLayer` dessine le dessous optique et le brillant
  maison (reflet `.holo-flare-shimmer` mené par l'horloge commune) ; le
  disque, le boîtier, le livre et la cartouche (rendu CSS) le posent sur
  leurs faces. Le foil des cartes garde son moteur (`CardFace`), alimenté
  par la même finition. Règle de lint : `DiscOpticalBack` et
  `FaceFinishLayer` réservés au moteur.
- **Effet visible aujourd'hui** : aucun — aucun objet hors cartes n'a de
  finition déclarée (relevé en lecture seule : 0 `variant` hors étagères de
  cartes). Le brillant maison est une capacité, vérifiée par test de rendu.
- **Reste** :
  - le sachet scellé reste dessiné par `CardFace` (cartes seulement) ;
    l'envelopper autour de tout support demande un objet scellé hors
    cartes pour le vérifier ;
  - ~~le modèle WebGL de la cartouche ne reçoit pas encore le brillant
    maison~~ — fait le 11 décembre : la boîte générique et les modèles par
    console dessinent le même lobe que la version CSS (`HOUSE_SHINE_GLSL`,
    `houseShineBandCenter`), borné à l'étiquette sur un modèle
    (`labelVerticalInAtlas`) et mené par l'horloge commune, éteint si
    « réduire les animations ». Tests sur la bande et l'axe de l'étiquette ;
    vérifié le 11 décembre sur la base de test (Cats Academy, DS loose,
    modèle WebGL) : sur 7 s, la luminosité maximale de chaque bande de
    l'étiquette monte de 14 à 22 niveaux avec « Brillante », minimums
    identiques au témoin « Standard » ; reflet discret, comme en CSS ;
  - aucune saisie de finition pour un objet hors cartes dans la fenêtre
    d'édition : à décider avec l'étape 6 (voir « En attente du
    propriétaire »).

## 13. Étape 6, partie sans migration (10 décembre) : faces dans l'édition

- **Registre** : chaque support déclare ses faces éditables
  (`SUPPORTS.*.editable` : boîtier et livre Dos + Tranche, cartouche Dessus).
- **`editableFaces.ts`** (pur, testé) : `editingSupport` donne le support que
  l'édition prépare (celui que la description donnerait avec les faces
  connues — un dos posé fait d'un objet à plat un boîtier ; un tirage de
  carte reste à plat) et `editableFaceTabs` ses onglets. Garde : aucun
  onglet n'est une face que le support n'a pas.
- **Fenêtre d'édition** : les onglets Dos / Tranche / Dessus viennent de là ;
  plus de conditions propres. Changement visible : un livre propose
  toujours Dos et Tranche (avant : seulement si une source en avait),
  vérifié dans le navigateur sans enregistrer (Super Picsou Géant 1).

## 14. Étape 7, premier support (10 décembre) : boîtiers DVD, Blu-ray, CD

- **Coque selon le format** : `mediaCaseShell` (`keepCasePlastic.ts`) lit le
  format — nommé par l'étagère (ce que l'utilisateur possède), sinon donné
  par une source — et donne la coque : DVD noire, Blu-ray bleue, boîtier
  cristal de CD, avec l'épaisseur du commerce quand la tranche n'est pas
  scannée (`caseShellDepthRatio`). Un autre format (vinyle, VHS, steelbook)
  n'a pas de coque devinée. La description porte `caseShell` (plateforme
  d'un jeu, format d'un film ou d'un album), que le boîtier lit.
- **Effet** : les 5 DVD et 2 CD montrés en boîtier passent de la boîte en
  carton des jeux rétro à leur coque plastique (vérifié : Aladdin, DVD).
  Akira (Blu-ray 4K) reste en carton : sa source le décrit en steelbook.
  Le format de l'étagère l'emporte sur une source qui décrit une autre
  édition (Aladdin : LaserDisc chez LDDb, étagère DVD).

## 15. Étape 6 finie (10 décembre) : stockage par face, tranche haute, E7

- **Stockage** : `Item.faces` (JSON, une entrée par face `{ url?,
fingerprint? }`), lu et écrit seulement par `core/collect/itemFaces.ts`.
  Migration `20261210100000_item_faces` : ajout de la colonne et copie des
  trois anciennes colonnes, sans suppression (accord du propriétaire,
  appliquée sur la base vivante après sauvegarde). Vérifiée d'abord sur
  `placarr_restore_test` (4 524 objets avant et après, copie exacte, écriture
  d'essai relue et décrite), puis sur la base vivante en lecture : un seul
  choix existant (tranche de Ryse Son of Rome), copié et affiché.
- **Tranche haute du livre** : face `top` du support livre (repli `drawn`, le
  papier), onglet « Tranche haute » dans l'édition, image posée sur la tête du
  bloc de pages de `Book3D`. L'onglet « Dessus » de la cartouche devient la
  face `end`. Champs du formulaire et de l'API : `FACE_IMAGE_FIELDS`.
- **E7** : l'empreinte lue sur la face avant affichée est enregistrée dans
  `faces.front.fingerprint` (`PUT /api/items/:id/faces`, utilisateur qui peut
  modifier l'objet) ; `describeObject` ne prend plus d'empreinte en entrée,
  il la lit sur l'objet.
- **Sauvegarde** : `pnpm db:backup` bloquait (partage de fichiers de Docker
  Desktop) ; remplacé par `scripts/db/` (exec + flux, délais), voir
  `docs/database.md`.

## 16. Édition brillante (10 décembre)

Choix du propriétaire : saisie dans l'édition. Champ « Finition : Standard /
Brillante » de l'onglet Général, offert à un objet dessiné en modèle
(boîtier, livre, cartouche, disque) dont la source ne propose pas déjà ses
finitions. Stocké par face (`faces.front.finish = "shiny"`, pas de
migration) ; `faceFinish` pose alors le brillant maison sur la face avant.
`Item.variant` reste le vocabulaire des sources.

## En attente du propriétaire

- **Suppression des anciennes colonnes** (`backImageUrl`, `spineImageUrl`,
  `cartTopImageUrl`) : copiées dans `Item.faces` le 10 décembre, figées et
  plus lues ni écrites. Les supprimer est une migration à part, à faire avec
  ton accord une fois le stockage par face éprouvé.
- **Étape 7, reste — nouveaux supports** (réponses du 10 décembre) :
  - boîte de jeu de société : **reste à plat** (choix du propriétaire, avec
    le relevé : avant pour 74 objets sur 75, aucun dos ni tranche rangés,
    quelques dos de boîte noyés dans des galeries sans titre).
  - console nue : **modèles 3D**, rangée seulement sur une étagère Matériel
    (`hardware`), pas sur une étagère de jeux pour le moment (choix du
    propriétaire). Cadrage : [2026-12-10-consoles-3d.md](2026-12-10-consoles-3d.md).
  - livre sans jaquette : **comme aujourd'hui** (choix du propriétaire),
    rien à faire.
  - onglet **Rendus** par catalogue de jeux vidéo dans l'admin (tâche
    nouvelle décidée avec E1 + E4) : à cadrer (contenu, place dans l'admin).

## À faire — sens de lecture du livre (remonté le 19 décembre)

Le propriétaire signale que les mangas se lisent dans l'autre sens que
les livres traditionnels : le modèle 3D d'un manga doit s'ouvrir du côté
opposé (dos à droite, plat avant qui pivote vers la droite).

Aujourd'hui rien ne porte le sens de lecture : `Book3D` et
`core/render/bookGeometry.ts` (`bookCoverOpenAngle`, `bookOpenShift`)
ouvrent toujours le livre du même côté. À cadrer avant d'écrire :

- où vit le sens (une propriété de l'objet décrite par `describeObject`,
  déduite d'un fait attesté par une source, sans liste de mots ni règle
  par source) et sa valeur par défaut quand rien ne l'atteste ;
- ce qui change avec lui : côté du dos, sens de l'ouverture et du
  décalage, tranche montrée au repos, et la rotation contrainte (E6) ;
- la miniature, la fiche et le zoom, qui suivent la même description
  (ADR-033 / ADR-048).
