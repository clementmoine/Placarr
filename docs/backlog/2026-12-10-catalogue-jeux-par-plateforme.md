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
