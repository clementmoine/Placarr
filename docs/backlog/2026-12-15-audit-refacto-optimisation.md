# Audit refacto et optimisation — 15 décembre 2026

Relevé fait en lisant `src/core`, `src/providers`, `src/app`, `src/components`
et `src/lib`, avec jscpd et knip. Ce qui a été traité le jour même est dans la
PR `perf/gains-rapides` ; ce fichier garde **ce qui reste**, classé par gain.

## Fait le 15 décembre

- **Perf** : accueil limité aux 15 ajouts récents (`GET /api/items?limit=`,
  95 Mo en 14,9 s → 179 Ko en 54 ms mesurés en local), cote par `printKey`
  mise en cache, découverte des packs mise en cache, quota PriceCharting
  partagé, cache de comptage borné, purge des jobs finis depuis plus de
  7 jours (la table comptait 96 600 lignes pour 88 Mo).
- **Code mort** : ancien moteur de `buyAdvice.ts` (31 déclarations sans
  appelant depuis `buyPlan`), réexports morts, `tesseract.js`,
  `@radix-ui/react-toggle`, les 13 migrations ponctuelles et les 10 façades.
- **ADR-050** : le hub Catalogue et ses crochets se dérivent de ce que les
  providers annoncent ; `src/lib/admin` n'importe plus aucun provider nommé.

## Reste — lectures d'étagères (gain visible, risque faible à moyen)

- `GET /api/shelves` lance trois réconciliations à chaque lecture
  (`reconcileOrphanedMetadataRefreshesForUser`, `reconcileDuplicateShelfSlugs`,
  `reconcileDuplicateItemSlugsOnShelf`). Elles ne sont pas un simple
  rattrapage : celle des slugs d'objets normalise aussi les références des
  cartes, celle des rafraîchissements orphelins doit tourner pendant
  l'enrichissement. Les sortir de la lecture demande d'abord de garantir la
  normalisation à chaque écriture (routes et worker).
- Le détail d'une étagère charge tous ses objets avec `facts` et 18 colonnes
  par image, sans pagination ; `withBestItems` charge `metadata.facts` de tous
  les objets de toutes les étagères pour en choisir un par étagère. Piste :
  un `bestItemId` (ou une note) écrit à l'enrichissement, une tuile allégée,
  et la mise à jour du seul objet touché sur un événement.
- La recherche (`core/collect/searchFolded.ts`) parcourt toute la table
  (`placarr_fold(...) LIKE '%tok%'`) puis renvoie les ids dans un second
  filtre. Piste : colonne de texte de recherche et index `pg_trgm`.

## Reste — routes API (risque d'erreur, risque moyen)

- ~~Niveau d'accès implicite~~ — fait le 15 décembre (ADR-051) : chaque
  méthode déclare `readSession`, `requireOwner` ou `requireAdmin`, l'aide
  dépréciée est supprimée, un garde refuse une écriture sans contrôle. Reste
  le rapport d'erreur recopié (une quarantaine de `catch` et de réponses
  d'erreur écrits à la main) et la validation des corps de requête (une
  seule route utilise zod).
- `GET /api/admin/foil-meta` n'exige qu'une session, pas le rôle admin, et
  les pages publiques l'appellent : un visiteur reçoit 401 (vu dans la
  console). À trancher : route publique sous un autre chemin, ou foils
  réservés aux sessions. Elle nomme aussi `pokemon` et `lorcana` en dur.
- `prisma.item.create` existe à quatre endroits ; le POST et le PATCH de
  `api/items/route.ts` font environ 400 lignes chacun. Piste : services
  `createItem` / `updateItem` dans `core/collect`, appelés par les routes
  (reprend le point « API objets » du lot 5 de l'audit d'harmonisation).

## Reste — file de jobs (risque faible)

- Sept emplacements interrogent la file chaque seconde ; la requête de prise
  trie par un `CASE` avec sous-requêtes et nomme des sortes de job. Les
  reprises sont à 15 s fixes, trois essais. Piste : colonnes `priority` et
  clé de concurrence posées à l'enfilage, délai croissant, réveil par
  `LISTEN/NOTIFY`.
- `core/collect/jobs/workQueue.ts` et `workRunner.ts` importent encore
  `providers/icollect|launchbox|nointro/pipeline` pour trois sortes de job
  historiques, alors que l'admin les remappe déjà sur `catalogProviderSync`.

## Reste — providers (gain de lignes, risque faible à moyen)

- **Récolte des faces** : 96 fonctions `harvest*` reprennent le même squelette
  (registre, staging, téléchargement séquentiel, installation). AnimeCollection
  et Coleka sont écrits deux fois. Piste : une fabrique « source de faces en
  staging » dans `shared/cardCatalogue`.
- **Librairies et boutiques** : `furet/fetch.ts` et `decitre/fetch.ts` ne
  diffèrent que de 46 lignes (lot 5 de l'audit d'harmonisation).
- **`narutocarddass`** : `scrape/catalogues.ts` et `parse/catalogues.ts`
  concatènent une dizaine de sites, chacun avec son propre `fetch` ;
  `NARUTO_SEALED_SKUS` (766 lignes) est une table de données en TypeScript
  (ADR-006 : `curated/`) ; `CARD_FAMILY` est défini deux fois.
- **Packs historiques** : ADR-049, toujours « Proposé ».
- 33 fichiers `durableEvidence.ts` quasi identiques (déjà noté au lot D).

## Reste — core (risque moyen à élevé)

- `enrich/fetch.ts` : `fetchMetadata` est une fonction de 1 100 lignes en
  cinq passes, avec le même bloc « replier les ids puis construire le
  contexte » copié trois fois. Refactor le plus risqué de la liste.
- `identify/cardVisualIndex.ts` ↔ `productVisualIndex.ts` et
  `cardEmbeddingIndex.ts` ↔ `productEmbeddingIndex.ts` sont des quasi-copies
  (1 894 lignes à quatre).
- Le rendu propre à un jeu vit dans le core (`render/holoShadersPokemon.ts`,
  `holoShadersLorcana.ts`, `kayouLenticularArt.ts`, environ 4 100 lignes).
- `identify/titleUtils.ts` (1 443 lignes) mêle nettoyage de titre, version
  du cache et comparaison de produits.
- Listes de mots et identifiants de sources dans le core
  (`identify/listingTerms.ts`, `enrich/titles/identityNoise.ts`,
  `platforms/platformList.ts`, `leDenicheurQueries`) : à trancher par ADR.

## Non élucidé

- **`pnpm build` à 16 Go de tas** : le graphe source (environ 1 500 modules)
  ne l'explique pas. Piste : le traçage des 405 Mo d'images et de HTML sous
  `src/providers` (310 Mo pour Naruto). Demande un build profilé.
- **Registre chargé partout** : `core/catalog/registry.ts` (103 imports) est
  dans la fermeture d'imports de la majorité des routes. Depuis l'ADR-050 il
  est chargé au démarrage ; le séparer en manifeste de données et en modules à
  crochets reste une piste pour alléger la compilation de chaque route.

## Vu en passant

- La Sync Lorcana annonce 23 documents en échec sur 85 : leurs fichiers sont
  attendus sous `data/lorcana/staging/ravensburger-cdn/` et
  `staging/drive-checklists/`, absents du disque.
- Le test `catalogContract` « mtg identity browse » (166 000 lignes réelles)
  dépasse parfois son délai de 15 s quand la machine est chargée.
- Le dépôt de travail était encore dans le dossier Synology Drive le
  15 décembre, contrairement à la règle de `CLAUDE.md`.
