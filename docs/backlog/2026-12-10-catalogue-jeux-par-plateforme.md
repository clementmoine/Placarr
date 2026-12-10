# Catalogue des jeux vidéo par plateforme (10 décembre 2026)

Demande du propriétaire (appel vocal du 10 décembre), qui cadre aussi
l'onglet **Rendus** laissé « à cadrer » par le moteur de présentation
([2026-12-09-moteur-presentation-objets.md](2026-12-09-moteur-presentation-objets.md),
E1 + E4).

## Ce qui est demandé

Faire pour les jeux vidéo ce qui existe pour les cartes : un catalogue
rangé **par plateforme**, où tout ce qui concerne une plateforme est au même
endroit. Exemple : Catalogue → PlayStation 4.

- **Jeux** : tous les jeux connus pour la plateforme, **les sources
  regroupées en un seul objet par jeu** (pas un onglet par source) ; un
  clic ouvre le jeu avec toutes ses images, rangées par face (avant, dos,
  tranche, support…).
- **Rendus** : chaque mode d'affichage du jeu (comme pour les cartes) —
  miniature, 3D au repos, plein écran, en complet et en loose (boîtier,
  disque, cartouche, visuel indisponible…). La console, elle, n'a qu'un
  rendu.
- **Matériel** : la console et ses éditions / modèles (PS2 fat et slim…),
  les manettes, les accessoires.

## Principe : les corpus sont des sources, pas des catalogues

LaunchBox, No-Intro, GameTDB, Redump, iCollect Everything, IGDB… ne sont
pas des catalogues à montrer chacun dans son onglet : ce sont des
**sources de données** qui alimentent le catalogue d'une plateforme. Le
catalogue est la plateforme ; chaque jeu y est un seul objet, et chaque
fait ou image de ce jeu garde sa source (provenance, comme partout dans
l'app). L'onglet par source actuel peut rester comme outil d'admin (Sync,
état du corpus), mais ce n'est plus le catalogue.

## Même structure que le catalogue des cartes (décision du propriétaire)

Les onglets suivent **la structure du catalogue des cartes**, avec les
mêmes composants, pour qu'une amélioration d'un côté profite à l'autre :

| Cartes                               | Jeux vidéo                                                  |
| ------------------------------------ | ----------------------------------------------------------- |
| Franchise (Pokémon, Naruto…)         | Constructeur ou famille (Sony, Nintendo…)                   |
| Ligne (une édition du jeu de cartes) | Plateforme (PlayStation 4…)                                 |
| Cartes                               | Jeux                                                        |
| Scellés                              | Matériel (consoles et leurs modèles, manettes, accessoires) |
| Documents, Le saviez-vous ?          | les mêmes, par plateforme                                   |
| Rendu                                | Rendu (déjà prévu pour boîtiers et disques)                 |

Composants à rendre communs plutôt que dupliquer : `CatalogueNav` (deux
sélecteurs), les scopes de `FoilPlayroom` (`SegmentedControl`,
`CatalogueBrowseScope`), la grille et la fenêtre de détail (faces d'une
carte ↔ images d'un jeu par face).

## Plateformes autogérées (nouvelle console = nouveau catalogue)

Question du propriétaire : le jour où une PS6 sort, son catalogue doit
apparaître seul, avec les données qu'on sait y rattacher. Contrairement aux
TCG (déclarés un par un, on ne les gérera pas tous), la liste des consoles
est connue des sources.

- **Aujourd'hui** : liste fixe de 35 plateformes écrite à la main
  (`core/identify/platforms/platformList.ts`), chacune avec ses identifiants
  par source (noms LaunchBox, id ScreenScraper, id TheGamesDB) et ses
  traits (disque, cartouche, coque UMD). Une plateforme absente n'existe
  pas pour l'app.
- **Cible** : chaque source déclare dans son module la liste de plateformes
  qu'elle connaît (LaunchBox `Platforms.xml`, ScreenScraper
  `systemesListe`, IGDB `platforms`, TheGamesDB, dats No-Intro / Redump), avec
  ses identifiants et les faits qu'elle porte (support disque ou cartouche,
  constructeur, date de sortie, génération). À chaque Sync, le cœur réunit
  ces listes par consensus (même nom ou alias, même constructeur, dates
  voisines) en un **registre de plateformes en données** : une plateforme
  vue par assez de sources apparaît seule, avec sa provenance. Le code
  n'écrit plus d'identifiants de source dans le cœur (règle « data first »).
- **Ce qui reste déclaré à la main** : seulement ce qu'aucune source ne
  donne — les modèles 3D (cartouche, console) et leurs géométries. Une
  nouvelle plateforme sans modèle s'affiche avec les rendus génériques
  (boîtier, disque, visuel indisponible) jusqu'à ce qu'un modèle arrive.
- **À trancher** : le seuil de consensus (combien de sources), la reprise
  des 35 plateformes actuelles (clés stables, migration sans perte des
  étagères et objets qui les utilisent), et une ADR avant le code.

## Existant

- Admin → Catalogue → vue « jeux » (`GamesCataloguePanel`) : **un onglet par
  corpus** (LaunchBox, No-Intro…), aperçu brut de chaque source
  (`/api/admin/catalogue-corpora/preview`). Ni rangement par plateforme, ni
  regroupement des sources d'un même jeu.
- Cartes : catalogue par jeu de cartes, avec onglets et rendus
  (`CatalogueBrowser`, `CatalogueCardFacesDialog`).
- Présentation des objets : une seule description (`describeObject`) et un
  seul composant (`PhysicalObject`, modes miniature / repos / zoom) — l'onglet
  Rendus n'a qu'à les appeler pour chaque état.
- Consoles : 22 modèles 3D (`public/models/consoles/`, support `console`),
  plusieurs modèles par plateforme possibles (PS2 fat / slim, GBA / SP,
  Mega Drive 1 / 2).
- Rôles d'images : la qualité du rangement par face dépend de chaque source
  (`docs/image_roles.md`) ; c'est aussi la condition d'un bon onglet Jeux.

## Découpage proposé

0. **Registre de plateformes en données** (ci-dessus), préalable à un
   catalogue qui suit les sorties de consoles ; la navigation peut démarrer
   sur la liste actuelle et basculer ensuite.
1. **Navigation par plateforme** : la liste des plateformes (clés de
   `platformList`) comme onglets de premier niveau de la vue jeux ; les
   sources qui couvrent la plateforme n'apparaissent qu'en provenance et
   dans l'état des corpus.
2. **Onglet Matériel** : la console (modèle 3D, ses variantes), puis les
   manettes et accessoires quand une source ou un modèle existe.
3. **Onglet Rendus** : pour un jeu choisi, ses états via `describeObject` +
   `PhysicalObject` (complet / loose × miniature / repos / plein écran), sans
   écriture en base ; c'est la tâche E1 + E4.
4. **Onglet Jeux agrégé** : un objet par jeu, toutes sources réunies — la
   partie la plus lourde (rapprochement des fiches entre corpus : titre,
   région, identifiants partagés, consensus d'images), à cadrer à part
   avant d'écrire du code.

## Questions au propriétaire

- Ordre : commencer par la navigation + Matériel + Rendus (rapides, sur
  l'existant), l'agrégation des jeux ensuite ?
- Le catalogue reste-t-il dans l'admin, ou devient-il une page publique ?
- Matériel : les manettes sont-elles des objets de la collection (étagère
  Matériel) ou seulement une vitrine du catalogue ?
