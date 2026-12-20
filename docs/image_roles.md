# Nature des images d'une fiche

> Vivant — 2026-11-29. Code : `src/core/enrich/media/attachmentDisplayLabels.ts`
> (`resolveAttachmentDisplayKind`, `resolveCoverView`), `coverPerspective.ts`,
> `resolveBoxFaces.ts`.

Chaque image dit **ce qu'elle est** d'après les données de sa source — rôle,
titre, URL, trait du provider, plateforme. Rien n'est deviné des pixels : la
détection de perspective a été retirée (trop de faux positifs sur des photos
vendeur prises de face). **Si la source ne le dit pas, on ne le dit pas.**

## Libellés

| Libellé              | Quand                                                                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| **Jaquette**         | Face de boîte **à plat** : indice `box-2D` ou provider `flatCoverScans` (ScreenScraper, LaunchBox, TheGamesDB, IGDB, Cover Project, HDJV). |
| **Packshot**         | Rendu **3D** déclaré : rôle `3d-*`, titre « Box - 3D » / « Cart - 3D ».                                                                    |
| **Visuel**           | Face de boîte dont la vue n'est **pas** déclarée (boutiques, eBay, RAWG…). Ni jaquette ni packshot.                                        |
| **Photo**            | Provenance déclarée `listing_photo` / `user_photo` (`coverProvenanceRules` du provider).                                                   |
| **Dos**, **Tranche** | Rôles `back-*` / `spine-*`, titres « Box - Back » / « Box - Spine », « Verso »…                                                            |
| **Cartouche**        | Titre « Cart - Front/Back », ou « support » sur une plateforme `cartridgeMedia`.                                                           |
| **Disque**           | Rôle `disc-*`, ou « support » sur une plateforme `opticalDiscMedia`.                                                                       |
| **Support**          | « Support » (ScreenScraper `-support`, HDJV « Média du jeu ») sur une plateforme dont le média n'est pas déclaré.                          |

| **Notice** | Rôle `manual-*` (MobyGames « Manual Front/Back », PriceCharting « Manual »). |
| **Planche** | Rôle `page-*` : page intérieure (Bédéthèque « Planches »). |
| **Affiche de l'œuvre** | Rôle `poster-*` : affiche d'un film ou d'une série (TMDB, OMDb, SensCritique films), pas la jaquette d'une édition. Toujours classée après les faces de l'édition (jaquette, photo d'annonce, packshot), même françaises (20 décembre 2026, révision d'enrichissement 12). |

Grille, Bannière, Logo, Capture, Fond, Flyer, Face (cartes) : inchangés.

## Écrire le rôle d'une image (sources)

Une source traduit **dans son module** ses propres libellés vers une face du
vocabulaire commun `IMAGE_FACES` (`src/core/enrich/media/imageRoles.ts`), puis
écrit le rôle avec `imageRole(face, région)` — jamais une chaîne montée à la
main :

| Face       | Rôle écrit       | Nature relue                     |
| ---------- | ---------------- | -------------------------------- |
| `front`    | région seule     | Jaquette / Visuel (type `cover`) |
| `back`     | `back-<région>`  | Dos                              |
| `spine`    | `spine-<région>` | Tranche                          |
| `disc`     | `disc-<région>`  | Disque                           |
| `label`    | `label-<région>` | Disque (étiquette à plat)        |
| `cart`     | `cart-<région>`  | Cartouche                        |
| `cart-end` | `cart-end-…`     | Tranche de cartouche             |
| `support`  | `support-…`      | Disque ou cartouche (plateforme) |
| `manual`   | `manual-…`       | Notice                           |
| `page`     | `page-…`         | Planche                          |
| `poster`   | `poster-…`       | Affiche de l'œuvre               |

Une image dont la source ne dit pas la face garde la région seule et le type
`image` : nature inconnue, honnêtement (galeries des boutiques).

Verrous : un rôle monté à la main dans `src/providers/` (`` `back-${région}` ``,
`` `${région}-support` ``, `role: "back"` dans une image) est une erreur ESLint
(`IMAGE_ROLE_SELECTORS`, `eslint.config.mjs`). Après la première Sync d'une
source, `pnpm images:audit <id>` (lecture seule) liste ses images de nature
inconnue et leurs libellés : un libellé qui nomme une face est une traduction
manquante dans le module de la source (étape du skill `add-provider`).

Relevé du 10 décembre (base, lecture seule) : 3 047 images de couverture ou
de galerie sur 60 953 sans nature connue. Une part venait de libellés que la
source donnait sans qu'on les lise — Bédéthèque (268 versos, 231 planches),
MobyGames (notices), PriceCharting (« Rear », « Disk », « Cartridge »,
« Manual ») — corrigés ; les images déjà stockées prennent leur rôle au
prochain rafraîchissement de la fiche. Le reste est surtout des galeries de
boutiques sans libellé (Philibert, Myludo, Ludocortex, NetGamesRetro…).

## Conséquences

- **Boîtier 3D (`CaseBox3D`)** : monté seulement avec des faces `2d` connues ;
  une face « Visuel » peut être un packshot, la replier sur une boîte donnerait
  une perspective dans la perspective. Le retournement de pochette à plat
  (vinyle, LaserDisc) garde toutes les faces.
- **Face d'un objet sans boîte** : disque, cartouche et support sont « le
  média du jeu » (`isGameMediumKind`) ; le Disc3D ne prend que de vrais
  disques.
- **Faces personnalisées** : onglets **Dos**, **Tranche**, **Tranche haute**
  (livre) et **Dessus** (cartouche) de l'édition, générés depuis les faces
  éditables du support (`editableFaceTabs`, ADR-048). Stockés par face dans
  `Item.faces` (`core/collect/itemFaces.ts`) ; face absente = automatique.

## Onglets d'image de l'édition

Ordre : **Général, Face, Dos, Tranche, Fond d'écran**. Les quatre onglets
d'image partagent la même tuile (`MediaPickerTile` : sélection, zoom,
recadrage, suppression, source + preuve) et la même tuile « Meilleure source »
(choix automatique).

Par défaut, un onglet ne montre que les images de **son rôle**
(`kindFitsImageRole`) ; la case **Tout afficher (+N)** lève le filtre.

| Onglet       | Natures affichées par défaut                                                |
| ------------ | --------------------------------------------------------------------------- |
| Face         | Jaquette, Visuel, Photo, Packshot, Face (carte), Disque, Cartouche, Support |
| Dos          | Dos                                                                         |
| Tranche      | Tranche                                                                     |
| Fond d'écran | Fond, Artwork, Capture, Bannière, Grille                                    |

L'image sélectionnée, le choix automatique et une image sans provenance
(fichier envoyé, URL saisie) restent toujours visibles.

## Étendre

- Un provider dont les jaquettes non-3D sont des scans à plat déclare
  `flatCoverScans: true` dans son `info` — seulement si la source distingue
  vraiment ses vues.
- Une plateforme déclare `opticalDiscMedia` ou `cartridgeMedia` dans
  `src/core/identify/platforms/platformList.ts`. Absent = inconnu, jamais
  « l'autre ».
