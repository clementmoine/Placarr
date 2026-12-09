# Moteur de présentation des objets : un seul objet, tous les types, tous les écrans

- **Date** : 2026-12-09
- **Statut** : plan accepté (ADR-048), en cours — étape 0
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
