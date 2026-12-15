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

## Backlog recoupé avec le code (15 décembre)

`docs/backlog.md` relu en entier et comparé au code. Les numéros de ligne
sont ceux du fichier ce jour-là.

### Fait dans le code, entrée périmée

- Boîtiers DVD / Blu-ray / CD (« ? » ou « ✗ », l. 193 et 206–208) :
  `core/enrich/media/keepCasePlastic.ts`.
- Console nue (« ✗ », l. 195) : `components/Console3D.tsx` et 22 modèles
  sous `public/models/consoles/`.
- PS Vita en repli CSS (l. 235) : `psvita.glb` est déclaré dans
  `core/render/cartridgeModels.ts`. Neo Geo manque toujours.
- Ligne `UnifiedScanCapture` ↔ `CardScanCapture` (l. 273) : le second
  fichier n'existe plus.
- Check-list de collection « à implémenter après » (l. 425) : la page, le
  calcul et `buyPlan/` existent.
- Module `pkmmarket` « option ultérieure » (l. 1344) : il existe et est au
  registre.
- « Allowlist vide » (l. 853, 957, 1115) : inexact,
  `ALLOWED_PROVIDER_KEYS` garde deux entrées (voir ci-dessous).
- Chiffres datés : instantané « 46 providers, 1 722 tests » (l. 871–881),
  couverture JA 55 % (l. 1043, 98,2 % ailleurs dans le même fichier).

### Ouvert, faisable sans le propriétaire (par gain)

1. ~~**Seaux `ebay` / `freakxy` de `GameLookupInputs`**~~ — fait le
   15 décembre, par décision du propriétaire : le titre de repli est celui
   que les annonces corroborent, plus la première annonce d'une source
   préférée. Détail et mesure dans `docs/backlog.md`. `ALLOWED_PROVIDER_KEYS`
   est vide.
2. ~~**Trois sortes de job nommées**~~ — fait le 15 décembre : le lanceur
   résout ces sortes par `catalogModuleForLegacyWorkKind`,
   `core/collect/jobs` n'importe plus aucun provider nommé. Les trois noms
   de sorte restent dans la file (priorités SQL, libellés du menu).
3. **Renommage `croppedImageUrl`** (l. 536) : 43 occurrences dans 6 fichiers
   de `core/enrich`, couche peu testée.
4. **`axios` nu** dans `lib/admin/apkStoreFetch.ts` (l. 317) : vérifier
   d'abord le téléchargement en flux de `lib/http`.
5. **Classement des faces d'un objet nu** (l. 237) : préférer `label-*` /
   `disc-*`, refuser une grille. Change le choix de couverture.
6. **Recadrage d'étiquette NES décentrée** (l. 234) : commencer par un test
   sur fixture, deux correctifs postérieurs existent.
7. **Étagère films** (l. 217) : préférer la jaquette de l'édition.
8. **`facts-ja.json` Naruto** (l. 1075) : écrit par le scrape, lu par
   personne.
9. **Vue admin des fichiers non référencés de `data/uploads`** (l. 291),
   liste seule.
10. **Petits** : ~~`<html lang="en">` en dur~~ (fait le 15 décembre) ; une
    seule route valide son corps par zod ; `CARD_FAMILY` défini deux fois
    (les deux tables diffèrent : celle d'`identity.ts` a trois clés
    japonaises de plus, à trancher avant de fusionner).
11. **Construction Docker jamais prouvée** (l. 768) : pas de
    `.github/workflows` ; un `docker build` complet est lançable (7 min).

### Bloqué sur le propriétaire

- **Regard** : foils Pokémon dans le comparateur (l. 410, 472–476).
- **Appareil ou compte** : scan iPhone (l. 312, 639–641), compte PTCS et
  stockage du jeton (l. 477–483), modèles Sketchfab (Neo Geo, consoles
  modernes, Vita).
- **Sync à lancer** : première moisson Leclerc réelle (l. 177), dépôt
  Masters (l. 1076), fusion des scrapers `dbzcollection` (l. 269).
- **Décisions** : ADR-049 ; objectif d'étagère (l. 299) ; catalogues de
  jeux (l. 313) ; droits des images GameTDB (l. 279) ; gabarits DBS
  (l. 426) ; publication Internet Archive (l. 1026) ;
  `/api/admin/foil-meta` public ou non.
- **Migrations de base** : suppression des anciennes colonnes d'images ;
  `Condition.loose` (l. 703).
- **Suppression à la main** : `scratch/` (208 fichiers, 15 Mo, dernier du
  23 novembre) et `.tmp-commit-split/` (14 fichiers). Ignorés par git, rien
  dans `src/`, `scripts/` ni `package.json` ne les référence.

### À rouvrir, pas obsolète

- **Apriloshop** (l. 889, 1024, 1284) : la boutique a quitté le code il y a
  longtemps, seules deux fixtures de test la citent. Le backlog demande de
  la revérifier par Byparr ; un challenge seul n'est pas une raison de la
  retirer (ADR-036). Demande une sonde réseau.

### État du dépôt

- Aucune branche, locale ou distante, ne porte de commit absent de `main`
  (97 branches locales, 3 distantes, toutes fusionnées).
- Aucun marqueur `TODO` / `FIXME` dans `src/` ni `scripts/` ; aucun test
  `.skip` ou `.todo`. 69 tests sont conditionnés à la présence de données
  locales (`skipIf`) : sur une machine sans `data/`, ils passent sans rien
  vérifier.
- Dernière sauvegarde de `backups/postgres/` : 10 décembre.

## Vu en passant

- **Foil Pokémon `DoubleRainbow` — nouveau finish à porter** (relevé du
  15 décembre au soir, Sync Pokémon Live en périmètre catalogue encore en
  cours) :
  - le dump compte 28 shaders au lieu de 27 ; le 28e est
    `DoubleRainbow.frag`, avec sa fiche matière et ses motifs partagés
    (`FX_T_Spectrum_DoubleRainbow`, `FX_T_Spectrum_SVHolo2`,
    `T_Holofoil_Mask_RadiantHolo_RG_X_Grad_5`,
    `T_Holofoil_Mask_Bar_Wide_Single`). Le client n'a pas changé
    (`df851aaab247`, 1.44.0) : c'est le périmètre catalogue, plus large que
    l'inventaire, qui l'a fait sortir. Aucune mention dans `src/effects/` ;
  - `cssGuard.test.ts` échoue donc à raison : il manque son rendu CSS (alias
    dans `cssRecipes.ts` ou recette `HoloShader`), à choisir à l'œil dans le
    playroom (skill `foil-finish`) ;
  - `materials.test.ts` (PikachuFoil, `_UseCCFoil` attendu à 1) : **ne pas
    conclure avant la fin de la Sync**. Les 28 fiches matière portent
    `_UseCCFoil: 0`, `cards.json` est vide et `extract-report.json` annonce
    0 bundle traité : le dump est en cours de réécriture.
- **Une Sync longue redémarre à chaque modification de `src/` ou
  `scripts/`** : le superviseur de dev demande au worker de se vider, mais
  après 10 minutes (`WORKER_DRAIN_TIMEOUT_MS`) il interrompt le job et le
  remet en file. La Sync Pokémon du 15 décembre a ainsi redémarré plusieurs
  fois pendant une session qui commitait dans `src/`. Tant qu'une Sync de
  plusieurs heures tourne, ne pas modifier le code, ou la lancer avec
  `pnpm worker:catalog` (sans superviseur).
- La Sync Lorcana annonce 23 documents en échec sur 85 : leurs fichiers sont
  attendus sous `data/lorcana/staging/ravensburger-cdn/` et
  `staging/drive-checklists/`, absents du disque.
- Le test `catalogContract` « mtg identity browse » (166 000 lignes réelles)
  dépasse parfois son délai de 15 s quand la machine est chargée.
- Le dépôt de travail était encore dans le dossier Synology Drive le
  15 décembre, contrairement à la règle de `CLAUDE.md`.
