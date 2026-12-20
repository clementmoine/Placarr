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

## État au 16 décembre au soir

Résumé de ce qui reste après les sessions du 15 et du 16 décembre. Le détail
de chaque point est dans les sections plus bas.

### Fait le 16 décembre

- File de jobs : réveil par notification, règles de prise déclarées, délais
  de reprise croissants, trois sortes historiques devenues des alias.
- Routes API : tout corps JSON validé par zod (ADR-052).
- Providers : `readOrSearch` pour 26 sources, `defineSearchHitsEvidence` pour
  31, librairies Furet et Decitre réunies, table des scellés Naruto en
  `curated/`.
- Index visuels : mécanique commune aux cartes et aux produits.
- Scan : Google Books branché avec la règle de tome ; les slots de
  métadonnées ne sont plus nommés dans le core ; une recherche de film par
  titre qui échoue ne fait plus tomber le scan, et ce scan incomplet n'entre
  pas dans le cache (`resolver.incomplete.test.ts`).
- Leclerc `disney26` : rubrique Coleka, planche des 24 Fixeez, filigrane des
  photos eBay signalé. Intégré dans `main` **sans relecture du contenu**.

### Reste à faire, délégable

1. **Récolte des faces** : fabrique pour les 96 fonctions `harvest*`.
   AnimeCollection et Coleka écrits deux fois : faits le 19 décembre
   (`shared/animecollection/site.ts`, 8461afb1 ; `readColekaListingPages`
   et `downloadCardFaceBytes`, 33dd8515). Fabrique commencée le 20
   décembre : `stageFaceFiles` (`shared/cardCatalogue/faceStaging.ts`,
   testé) porte la mise en staging (fichier par ligne, saut s'il existe,
   pause après chaque téléchargement tenté, jamais après un saut) ; cinq
   récoltes y passent, AnimeCollection et Coleka d'Ultra, Inkworks, Blogger
   et Imadoki de Ninja Ranks (téléchargements par `downloadCardFaceBytes`).
   Changement voulu : Inkworks et Blogger marquent aussi la pause après un
   échec, Imadoki après une image trop petite. Relu en vrai dans un dossier
   temporaire : AnimeCollection 100/100, Inkworks, Blogger, Imadoki 2/2 ;
   Coleka Ultra non relue (liste derrière le CAPTCHA Turnstile de Coleka).
   Suite le même jour : AnimeCollection de Ninja Ranks (rectos puis versos,
   deux passages), versos seuls de Coleka Ninja Ranks, et les packshots
   Comicplanet, Suruga-ya (rachat) et TV Tokyo de Carddass ; relus en vrai
   dans un dossier temporaire (10, 3 et 15 fichiers, aucun échec).
   Gardent leur boucle, pour une raison de fond : la boucle principale de
   Coleka Ninja Ranks et Arcade (le verso se compare aux octets du recto,
   et Coleka reconnaît un fichier déjà là sous plusieurs extensions). Faces
   officielles de Mythos migrées aussi (3 faces relues en vrai). Gardent leur
   boucle après lecture : Kayou (redresse et encode chaque image en WebP,
   progression en cours de boucle), Punk Records (JSON comparé à l'existant),
   et les récoltes qui écrivent directement dans `cards/` au lieu du staging
   (Pokémon : TCGdex, pkmcards, Coleka, Limitless ; Shippuden Carddas JP),
   à reprendre seulement si on sépare récolte et installation.
2. ~~**Copies navigateur des index visuels**~~ — fait le 19 décembre
   (91062b89) : `searchEmbeddingShards` (`lib/client/scan/`) porte la
   recherche des deux index du navigateur, `embeddingEntryCodec`
   (`core/identify/`) la forme compacte des entrées ; format disque figé
   par test. Les cartes gardent leur budget mémoire et leur repli par
   numéro de collection.
3. **Naruto Carddass** : ~~`scrape/catalogues.ts` et `parse/catalogues.ts`~~
   — découpés le 19 décembre en un module par site (7297195c,
   `parse/<site>.ts` + `scrape/<site>.ts`, `scrape/common.ts`).
   ~~Lectures HTML écrites à la main~~ — faites le 20 décembre : neuf
   lectures (Nikita ×3, cardgame-club, Vintage Naruto, narutocards.ca, Goat,
   Fril, Primegame) passent par `fetchHtmlPage` avec repli anti-robot ;
   relues en vrai, chacune rend une page que son parseur lit (Nikita 4 + 2
   pages, cardgame-club s1 4 cartes, Vintage 4 362, narutocards.ca s1 127,
   Goat s1 5, Fril 28, Primegame). Piège : `tcg-db.nikita.jp` répond **406**
   à `Accept: text/html,application/xhtml+xml` (l'en-tête par défaut de
   `htmlPage`) ; ses lectures gardent `*/*` ou `text/html,*/*`. Goat garde
   ses trois essais autour de `fetchHtmlPage`. ~~POST de Primegame et
   téléchargements d'images~~ — faits le 20 décembre : le POST passe par
   `fetchPostTextWithFlareFallback` (relu en vrai : toujours « 0 result(s) »,
   comme le 19 décembre) ; onze téléchargeurs d'images (Nikita, Vintage,
   Goat, Zabuza, Fril, Suruga-ya, Avalon, Ultrajeux, Coleka,
   narutocardgame.gg, Chitoro) passent par `downloadCardFaceBytes`, qui
   prend maintenant `accept`, `headers` (ex. `Origin`) et `requireImage`
   (rejette des octets qui ne sont pas une image), testés sur serveur local
   (`faceDownload.test.ts`). Gain : les nouvelles tentatives de
   `softRetryNull`. Relus en vrai : Nikita 71 Ko, Goat 36 Ko, Fril 648 Ko,
   Vintage 404 Ko (image `api2.ccgtrader.co.uk/assets/…` ; les anciens ids
   du registre de staging répondent 404 depuis la migration de CCG Trader,
   et l'Extract relie déjà chaque carte à sa nouvelle image : voir l'audit
   du 9 décembre, CCG Trader).
   Restent à part, pour une raison de fond : le sitemap XML de
   narutocards.net, le JSON de Collectors Comet et de Chitoro, l'index
   CDX de la Wayback, et les pages SHIFT_JIS de Hinokunian et d'Avalon
   (`fetchHtmlPage` décode en UTF-8).
   ~~Environ 580 cartes dont la recherche affiche le préfixe de famille
   brut~~ — fait le 19 décembre (008fa56f) : la famille vient de
   `PREFIX_FAMILY`, que le pack déclare d'après le numéro imprimé
   (`N-US097` est une carte Ninja), 0 carte au préfixe brut sur 582.
4. **Sources hors de `readOrSearch`** (8) et preuves de `shopify` /
   `prestashop` : gardées à part pour une raison de fond, à ne reprendre que
   si le contrat s'étend à la réponse vide certifiée.
5. **Rapport d'erreur des routes** : ~~une quarantaine de `catch` écrits à
   la main~~ — `internalServerError` (`lib/http/routeError.ts`) remplace
   26 blocs identiques dans 16 routes le 19 décembre (5fdf79b6) ; les
   erreurs métier (400 / 404), les abandons et l'inscription gardent leur
   réponse. ~~Services `createItem` / `updateItem`~~ — faits le
   19 décembre (537e1170) : `createItemFromBody` et `updateItemFromBody`
   (`lib/collect/`), déplacés sans changement de logique, `route.ts`
   1 099 → 362 lignes ; `presenceEventRow` pour cinq écritures
   d'événement (99212e25). Vérifiés par les tests seulement (choix du
   propriétaire) : à voir dans l'app à la prochaine création et
   modification d'objet.
6. **Lectures d'étagères** : ~~image de tuile de la liste~~ — fait le
   19 décembre (73fc1885) : `withBestItems` lisait 22,7 Mo de faits
   (4 526 objets) à chaque affichage de la liste ; son choix est gardé
   sous une signature (nombre d'objets, dernières modifications des
   objets et des fiches), 0,3 s → 0,02 s. ~~Détail d'une étagère~~ —
   fait le 19 décembre (2517d549) : mesuré, les réconciliations ne
   coûtent que 3 à 6 ms (les sortir de la lecture ne rapporte rien, on
   les laisse) ; la présentation des objets dominait (455 ms pour les
   69 jeux DS), et dans elle la détection de plateforme sur le texte de
   chaque image, désormais gardée : route DS 0,64 → 0,37 s. ~~Prix du
   détail~~ — `cleanSearchQuery` gardé (e609d956) : prix DS ~150 →
   ~100 ms, réponse identique, gain de bout en bout dans le bruit du
   serveur de dev. **Mise en forme des fiches : on s'arrête là** —
   profilée le 19 décembre après ces deux caches : 85 ms pour les
   69 jeux DS (1,2 ms par jeu), sans poste dominant ; le plus lourd,
   les liens de fournisseurs (`enrichMetadataProviderLinks`, ~27 ms),
   applique des règles d'enrichissement (contradiction de titre) qu'on
   ne garde pas en cache sans preuve qu'elles ne dépendent que de leurs
   entrées. **Recherche par `pg_trgm` : prête, non appliquée** — correctif
   [2026-12-19-recherche-pg-trgm.patch](2026-12-19-recherche-pg-trgm.patch)
   (migration `20261219120000_item_search_trgm` : extension, un index
   trigramme sur le texte replié de `Item` et un sur celui de `Metadata` ;
   requête de `searchFolded.ts` réécrite en deux sous-requêtes par jeton,
   seule forme qui prend les index). Vérifié le 19 décembre : sur une base
   jetable (47 migrations appliquées, 30 000 objets synthétiques),
   résultats identiques et recherche 3 à 8 fois plus rapide (sauf jeton de
   deux caractères, un peu plus lent) ; sur la vraie base, en lecture
   seule, résultats identiques pour sept recherches. **Pas commité** :
   sans les index, la nouvelle forme est deux fois plus lente (42 → 90 ms
   sur les 4 500 objets), et les conteneurs appliquent les migrations au
   démarrage. À la taille actuelle, le gain attendu se compte en dizaines
   de millisecondes. Pour l'appliquer : `git apply` du correctif, puis
   `pnpm prisma migrate deploy` après un `pnpm db:backup`. Prisma ne
   décrit pas ces index d'expression : retirer tout `DROP INDEX` de ces
   deux index d'une future `prisma migrate dev`.
7. ~~**Sync Lorcana** : 23 documents en échec sur 85~~ — fait le
   20 décembre : leurs fichiers locaux (`staging/ravensburger-cdn/`,
   `staging/drive-checklists/`) avaient disparu, et l'étape abandonnait au
   lieu d'aller les chercher. `harvestPackDocuments` télécharge maintenant à
   l'adresse quand le `localPath` déclaré manque (et reste en échec si
   l'adresse ne rend pas le PDF attendu) ; un lien de partage Google Drive
   passe par son lien direct (`uc?export=download`). Relu en vrai : 22 PDF
   du CDN Ravensburger puis la check-list Drive récupérés, 85/85 sans
   échec.
8. **Build Docker** : ~~`pnpm build` à profiler~~ — passé le 19 décembre
   sur le Mac (serveur de dev arrêté) : 4 min 27 s (compilation 2,2 min,
   TypeScript 62 s, 72 pages), **pic de mémoire 8,1 Go** (`/usr/bin/time
-l`). Deux avertissements sans effet : `next.config.js` sans type de
   module (`"type": "module"` dans `package.json` touche tout le dépôt,
   non fait) et un `createRequire` illisible pour webpack dans
   `admin/foil-deltas/_engine/scrollShaderClient.ts` (foil, non touché).
   Reste le `docker build` complet : il tourne dans la machine virtuelle
   de Docker Desktop (15,6 Go), celle de la vraie base Postgres. À lancer
   après un redémarrage de Docker Desktop (`docker exec` ne répondait plus
   le 19 décembre) et de préférence avec plus de mémoire, avec l'accord du
   propriétaire.

### Sync automatique des catalogues (constat du 16 décembre)

- **Elle est coupée par `.env`** : le worker lit « désactivé » pour
  `PLACARR_CATALOGUE_AUTO_SYNC` (ou son ancien nom `PLACARR_FOIL_AUTO_SYNC`).
  Aucune Sync automatique depuis le 18 novembre, dernier contrôle automatique
  de l'application Pokémon le 22 novembre. Le code de la boucle est sain :
  rejouée à la main, elle désigne 25 catalogues à relancer. À réactiver par le
  propriétaire (retirer la ligne) ; les Sync réécrivent `data/`, qui est dans
  Synology Drive.
- ~~« Terminé » exclu de la Sync automatique~~ — fait le 16 décembre (ADR-022,
  addendum) : une ligne terminée est recontrôlée tous les 30 jours. Les
  albums Leclerc de 2015 à 2025 sont déclarés terminés, `disney26` reste
  vivant.
- **Reste** : ~~`dbh` ne déclare aucun cycle de vie~~ (déclaré terminé le
  20 décembre : MM6 dernier set, la série continue sous Dragon Ball Super
  Divers, d'après les nouvelles du site officiel) ; aucune étape de Sync n'est déclarée « recherche de nouveautés », donc le
  recontrôle d'une ligne terminée repasse par ses étapes de découverte ; le
  bilan d'une Sync (`last-run.json`) ne garde que des compteurs, une source en
  échec dans une Sync réussie ne s'y voit pas (fait le 20 décembre, ADR-057 : relevé par hôte dans la couche réseau, champ `sources` de `last-run.json`, sites muets ou partiels dans l'admin, au-dessus du navigateur de cartes du pack. Sync Naruto Ultra du 20 décembre : champ écrit, vide à juste titre (tout était déjà sur disque). La récolte des prix Coleka, lancée après `catalog.refresh`, est comptée depuis le même jour : bilan complété par le job de Sync, vu sur une seconde Sync de Naruto Ultra, `www.coleka.com` ok) ; pas vérifié ligne par ligne
  que chaque source est relue et qu'un nouveau set serait détecté.

### Reste à faire, à garder pour une session de fond

- Découpage de `fetchMetadata` (1 100 lignes, cinq passes). Premier pas le
  20 décembre : le repli des identifiants externes (« la première valeur
  connue gagne »), copié trois fois ici et une fois dans `matchContext.ts`,
  passe par `foldExternalIds` (`enrich/sharedExternalIdentity.ts`, testé) ;
  les six contextes de correspondance prennent leurs quatre champs communs
  d'une seule fonction locale.
  ~~Découpage en passes~~ — fait le 20 décembre, sans changement de logique
  (vérifié : chaque instruction d'origine se retrouve à l'identique, hors
  points de coupe) : `fetch.ts` (83 lignes) enchaîne les passes ;
  `fetchRun.ts` prépare l'état partagé du passage (`prepareMetadataFetchRun`,
  noms d'alignement dans `run.shared`, recalculés après la passe API) ;
  `fetchPasses.ts` porte les passes d'ouverture (catalogues locaux et API,
  scrape, secondaires) ; `fetchClosingPasses.ts` celles de clôture (repli,
  recontrôle, fusion finale) ; `fetchMerge.ts` la fusion et l'écriture
  progressive.
- ~~`identify/titleUtils.ts` (1 443 lignes)~~ — découpé le 20 décembre :
  la comparaison d'annonces (prix, code-barres, même produit, dérivé)
  part dans `identify/productTitleMatch.ts` (780 lignes, neuf fonctions,
  onze appelants) ; `titleUtils.ts` (723 lignes) garde le nettoyage des
  titres affichés et `BARCODE_CACHE_VERSION`. Déplacement sans changement
  de logique, donc pas de nouvelle version du cache.
- Rendu propre à un jeu dans le core (environ 4 100 lignes).
- Listes de mots et identifiants de sources dans le core : ADR d'abord.

### Non vérifié après les intégrations du 16 décembre

Typage, lint, format et suite complète passent (11 319 tests). Pas vu en
vrai :

- une Sync réelle d'iCollect, de LaunchBox ou de No-Intro, et une ancienne
  ligne de job de ces sortes exécutée de bout en bout ;
- le menu des tâches dans le navigateur ;
- les écritures dans l'app : créer ou modifier un objet, modifier une
  étagère, recadrer une image ;
- le scan par la caméra, et le scan d'un jeu de société ou d'un film ;
- un scan réel pendant que la source de films est en panne ;
- `pnpm build` et le build Docker.

### Décisions prises le 16 décembre

- **Table `BackgroundWorkJob`** : on laisse les 61 Mo libres, pas de
  `VACUUM FULL`.
- **Les Sync ne cèdent pas la place aux métadonnées** : rien à coder.
  Mesuré en base depuis le 15 décembre, 15 h 58 : 1 106 métadonnées prises
  pendant une Sync (attente médiane 0 s, 90 % sous 1,1 s) contre 552 sans
  Sync (6,4 s, 90 % sous 10,6 s). Limite : les 8 Sync terminées encore en
  base ont duré moins d'une minute ; à remesurer le jour d'une très longue
  Sync si les fiches se remplissent lentement.
- **Le dépôt reste dans Synology Drive** (voir « Vu en passant ») :
  `CLAUDE.md`, `docs/database.md` et le skill `catalogue-sync` le disent
  depuis le 16 décembre.

### En attente du propriétaire

- `/api/admin/foil-meta` : route publique sous un autre chemin, ou foils
  réservés aux sessions.
- `pingUrl` : passer ou non par le client HTTP partagé.
- ADR-049 (convergence des packs de cartes), toujours « Proposé ».
- Suppression de `scratch/` et de `.tmp-commit-split/`.
- Branche locale `fix/scan-google-books` : son contenu est dans `main` sous
  d'autres commits, git ne la supprime qu'en forçant (`git branch -D`).

## Reste — lectures d'étagères (gain visible, risque faible à moyen)

**Mesuré le 15 décembre au soir**, sur le serveur de dev : la liste des
étagères répond en 0,3 s et le détail d'une étagère en 0,2 à 1,3 s (1 045
cartes pour la plus grosse). Les trois points ci-dessous restent vrais mais
ne se voient pas à cette taille de collection. Le vrai point lent était la
**check-list** :

- ~~Check-list Naruto Carddass en 6,3 s~~ — 1,2 s depuis le 15 décembre,
  sortie identique octet pour octet sur cinq cas réels (trois langues, master
  set, Lorcana, Leclerc). Quatre causes, toutes chez Carddass ou dans une
  aide partagée : l'arborescence des faces relue pour chaque tirage
  (instantané de disque partagé entre lectures, 5 s) ; une clause SQL par
  numéro pour trouver les donneurs d'art (une requête, filtre en mémoire) ;
  l'index des scellés rechargé pour chaque set (garanties de decks gardées
  5 s) ; un pack sans index de cartes rouvrait sa base à chaque tirage
  (absence mémorisée 30 s). Suite le même jour : le chiffrage d'une carte
  ne cherche plus sa face sur disque, et le fichier de cotes n'est relu que
  quand il change. **Correction** : les 6 à 7 s du master set étaient un
  artefact du script de mesure (import dynamique passant par le chargeur
  tsx à chaque carte) ; sur le serveur, toutes les variantes répondent en
  0,8 à 1,2 s. Plus rien de dominant au profileur : on s'arrête là.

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
  dépréciée est supprimée, un garde refuse une écriture sans contrôle.
  ~~Rapport d'erreur recopié~~ — examiné le 20 décembre, écarté : sur 42
  `catch` de routes, 9 rendent une 500 et aucun n'a la même forme
  (`message` ou `error`, `jobs: []`, `success: false`, `candidates: []`…
  que les clients lisent). Une aide commune changerait ces contrats pour
  un gain de quelques lignes.
- ~~Validation des corps de requête~~ — fait le 16 décembre (ADR-052) :
  tout corps JSON passe par `readJsonBody` et un schéma zod, un garde refuse
  une lecture directe. Les deux routes `formData` (`upload`,
  `identify/card-image`) gardent leur contrôle propre.
- `GET /api/admin/foil-meta` n'exige qu'une session, pas le rôle admin, et
  les pages publiques l'appellent : un visiteur reçoit 401 (vu dans la
  console). À trancher : route publique sous un autre chemin, ou foils
  réservés aux sessions. Elle nomme aussi `pokemon` et `lorcana` en dur.
- ~~`prisma.item.create` à quatre endroits~~ — entrée périmée, vérifié le
  20 décembre : le POST passe par `lib/collect/createItem.ts`
  (`createItemFromBody`), `api/items/route.ts` fait 362 lignes. Les trois
  autres créations font autre chose (lot découpé en tranches, coquille d'un
  scellé ouvert, cycle de vie d'un scellé) et partagent déjà l'allocation
  du slug (`allocateUniqueItemSlug`).

## Reste — file de jobs (risque faible)

- ~~Interrogation chaque seconde, règles de prise en dur dans le SQL, reprises
  à 15 s fixes~~ — fait le 16 décembre 2026 (ADR-003, addendum du même jour) :
  - réveil par `LISTEN/NOTIFY` (`jobs/workWakeup.ts`), interrogation de
    secours toutes les 30 s. Mesuré sur une base jetable, sept slots : 420 → 14
    requêtes de prise par minute au repos, délai médian entre enfilage et prise
    510 → 8 ms (p95 953 → 23 ms) ;
  - ordre de prise déclaré dans `CLAIM_RULES` (`jobs/workQueue.ts`), SQL généré
    par `jobs/claimRules.ts`, comportement figé par `workQueueClaim.db.test.ts` ;
  - reprises à 15 s, 1 min puis 4 min au plus, avec 20 % d'aléa
    (`jobs/retryDelay.ts`). À trois essais, seuls les deux premiers délais
    servent.
  - Colonnes `priority` et clé de concurrence **non ajoutées** : la prise
    coûte 0,06 ms file vide, 0,45 ms avec 500 jobs en attente, 8 ms avec
    10 000, et le slot réservé aux prix dépend de ce qui tourne à l'instant.
- **Table gonflée** : 88 Mo pour 2 744 lignes (2,5 Mo de `payload`). Ce ne sont
  pas des lignes mortes (17) mais la place laissée par les 95 500 lignes
  purgées : 61 des 63 Mo du tas sont libres et réutilisables, plus 18 Mo
  d'index. La table ne grossira plus ; la ramener à quelques Mo demande un
  `VACUUM FULL "BackgroundWorkJob"` (verrou exclusif bref, workers arrêtés,
  après `pnpm db:backup`). Sans effet sensible sur la prise : à faire
  seulement pour la place. **Décision du propriétaire le 16 décembre : on
  laisse.**
- ~~Trois sortes de job historiques nommées dans la file~~ — fait le
  16 décembre 2026 (ADR-003, addendum « sortes historiques »). Les imports de
  pipelines étaient déjà partis la veille ; restaient les trois valeurs dans la
  file, ses règles, le menu et l'API admin. Ce sont maintenant des alias de
  `catalogProviderSync`, déclarés par `catalog.legacyWorkKind`. Les trois
  déclarations pourront partir quand plus aucune base (ni dump à restaurer) ne
  porte de ligne ouverte de ces sortes.

## Reste — providers (gain de lignes, risque faible à moyen)

- **Récolte des faces** : 96 fonctions `harvest*` reprennent le même squelette
  (registre, staging, téléchargement séquentiel, installation). ~~AnimeCollection
  et Coleka sont écrits deux fois~~ (fait le 19 décembre : lecture du site
  AnimeCollection dans `shared/animecollection/site.ts`, pages de listing
  Coleka par `readColekaListingPages`, images par `downloadCardFaceBytes`).
  Piste : une fabrique « source de faces en staging » dans
  `shared/cardCatalogue`.
- ~~**Librairies** : `furet/fetch.ts` et `decitre/fetch.ts`~~ — fait le
  16 décembre : `shared/bookshopStorefront.ts` porte la lecture commune,
  chaque source ne déclare que son hôte, ses chemins et ses champs en plus.
  Vivlio, Gibert, BD Fugue et Canal BD restent à part : leurs fiches et leur
  façon de retenir un résultat diffèrent.
- ~~**Relire la preuve, sinon chercher puis la promouvoir**~~ — fait le
  16 décembre 2026 : `readOrSearch` (`shared/searchEvidence.ts`) porte
  l'enchaînement pour 26 sources (24 `fetch.ts`, plus Furet et Decitre par
  `bookshopStorefront.ts`) ; `durableEvidence.ts` y exporte un seul objet.
  Comportement figé avant migration par `shared/searchEvidenceFlow.test.ts`.
  Gardent leur propre enchaînement, pour une raison de fond :
  - `howlongtobeat`, `ebay`, `pricecharting`, `shopify` et `chasseauxlivres`
    certifient une réponse vide (`answeredEmpty`), que `readOrSearch` ne garde
    jamais ; eBay ajoute un cache mémoire et un échec à retenter,
    PriceCharting promeut sous l'URL finale, Shopify retrie ce qu'il relit,
    Chasse aux livres promeut au fil des pages ;
  - `achatmoinscher` : cache mémoire par requête devant la preuve ;
  - la recherche de **cartes** de `playin` : elle rend le titre mais ne garde
    que l'URL et l'id, donc promeut autre chose que ce qu'elle rend ;
  - `chocobonplan` : déjà porté par `shared/algolia.ts`.
- **`narutocarddass`** : ~~`scrape/catalogues.ts` et `parse/catalogues.ts`
  concatènent une dizaine de sites~~ (un module par site depuis le
  19 décembre), chacun avec son propre `fetch` ;
  ~~`NARUTO_SEALED_SKUS` (766 lignes) est une table de données en TypeScript
  (ADR-006 : `curated/`)~~ (fait le 16 décembre 2026 : 59 SKU dans
  `curated/sources/sealed-skus.json`, 21 displays EN toujours déduits) ; ~~`CARD_FAMILY` est défini deux fois~~ (une seule table depuis le 15 décembre, `narutoCardFamily`).
- **Packs historiques** : ADR-049, toujours « Proposé ».
- ~~33 fichiers `durableEvidence.ts` quasi identiques~~ — fait le
  16 décembre : 31 déclarent leur URL et leurs champs à
  `defineSearchHitsEvidence` (`shared/searchEvidence.ts`). Gardent une
  fonction pour ce qui ne se déclare pas : l'URL chez `achatmoinscher`,
  `backmarket`, `bdovore`, `espritjeu`, `hdjv`, `myludo`, `playin`,
  `pricecharting` et `smartoys` ; la forme des lignes chez `ebay` et
  `ledenicheur` (champs imbriqués ou alternatifs). `shopify` et `prestashop`
  ne bougent pas : un même connecteur y sert plusieurs boutiques.

## Reste — core (risque moyen à élevé)

- `enrich/fetch.ts` : `fetchMetadata` est une fonction de 1 100 lignes en
  cinq passes, avec le même bloc « replier les ids puis construire le
  contexte » copié trois fois. Refactor le plus risqué de la liste.
- ~~`identify/cardVisualIndex.ts` ↔ `productVisualIndex.ts` et
  `cardEmbeddingIndex.ts` ↔ `productEmbeddingIndex.ts`~~ — fait le
  16 décembre : `visualIndexStore.ts` (fichier, cache, réemploi, recherche
  dHash) et `embeddingIndexStore.ts` (shard, recherche, réemploi,
  construction) portent la mécanique ; chaque module ne déclare que son champ
  clé, ses fichiers, ses versions, son cadrage et la forme d'une entrée.
  Format disque inchangé, figé par `visualIndexes.characterization.test.ts`.
  Restent propres à chaque type, parce qu'ils diffèrent sur le fond : le
  parcours des dossiers (deux arborescences et recto / verso côté cartes,
  `products/{slug}/{lang}` classé par critères côté produits), la recherche
  dHash entre packs et celle par numéro de collection (cartes seulement).
  Pas traité : les formes compactes `cardEmbeddingEntry.ts` ↔
  `productEmbeddingEntry.ts` et la paire navigateur
  `lib/client/scan/{card,product}EmbeddingIndex.client.ts`, où la
  version cartes ajoute un budget mémoire avec éviction, une marge de
  présélection différente (200 contre 140) et un repli par numéro de
  collection.
- Le rendu propre à un jeu vit dans le core (`render/holoShadersPokemon.ts`,
  `holoShadersLorcana.ts`, `kayouLenticularArt.ts`, environ 4 100 lignes).
- ~~`identify/titleUtils.ts` (1 443 lignes) mêle nettoyage de titre, version
  du cache et comparaison de produits~~ — découpé le 20 décembre
  (`productTitleMatch.ts`).
- Listes de mots et identifiants de sources dans le core
  (`identify/listingTerms.ts`, `enrich/titles/identityNoise.ts`,
  `platforms/platformList.ts`, `leDenicheurQueries`) : à trancher par ADR.

## Non élucidé

- **`pnpm build` à 16 Go de tas** : mesuré le 19 décembre, le build monte à
  8,1 Go au plus (tous processus confondus). Les 16 Go de
  `--max-old-space-size` sont un plafond, pas une consommation ; reste à
  voir si le plafond par défaut (~4 Go) casse encore, comme l'écrit le
  Dockerfile, et où passe la mémoire (traçage des images de
  `src/providers` ?).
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
   de sorte, restés dans la file (priorités SQL, libellés du menu), en sont
   sortis le 16 décembre.
3. ~~**Renommage `croppedImageUrl`**~~ — fait le 19 décembre (37822e8f) :
   `localCoverUrl`, 43 occurrences dans 6 fichiers de `core/enrich`.
4. ~~**`axios` nu** dans `lib/admin/apkStoreFetch.ts`~~ — fait le 15
   décembre : le téléchargement d'APK passe par `httpGet` en flux (un seul
   essai, pas de solveur de défi), et le garde `sharedClientGuard` couvre
   maintenant `src/lib/admin`. Six tests sur serveur local (archive,
   redirection, 404, page de défi, plafond de taille, annulation). **Non
   vérifié sur un vrai téléchargement d'APK** : à surveiller à la prochaine
   Sync qui en récupère un. Reste `pingUrl` (`core/catalog/healthUtils.ts`),
   qui appelle `axios({…})` sous une forme que le garde ne voit pas : à
   décider, une sonde de santé ne doit pas être faussée par le disjoncteur.
5. **Classement des faces d'un objet nu** (l. 237) : préférer `label-*` /
   `disc-*`, refuser une grille. Change le choix de couverture.
6. **Recadrage d'étiquette NES décentrée** (l. 234) : commencer par un test
   sur fixture, deux correctifs postérieurs existent.
7. **Étagère films** (l. 217) : préférer la jaquette de l'édition.
8. ~~**`facts-ja.json` Naruto** (l. 1075) : écrit par le scrape, lu par
   personne~~ — entrée périmée, vérifié le 19 décembre : le document vit
   dans `pack_documents.facts-ja`, et il est lu par `loadNarutoJaFacts`
   pour les noms japonais du scrape (`scrapeCards.ts`) et par le rapport
   de complétude (`pipeline/coverage.ts`). Reste une fonction, pas du code
   mort : montrer les données de jeu japonaises sur les fiches.
9. ~~**Vue admin des fichiers non référencés de `data/uploads`**~~ — fait
   le 20 décembre (9a48a8be), liste seule : voir `docs/backlog.md`, P3
   « Voir les données inutilisées dans data/ ».
10. **Petits** : ~~`<html lang="en">` en dur~~ (fait le 15 décembre) ; ~~une
    seule route valide son corps par zod~~ (fait le 16 décembre, ADR-052) ; ~~`CARD_FAMILY` défini deux fois~~ (fait le 15 décembre ; les quelque 580 cartes Carddass au préfixe brut — `mus`, `jus`, `nus`, `coin`, `prus`, `nc`… — prennent depuis le 19 décembre la famille que le pack déclare pour leur numéro)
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

- Aucune branche, locale ou distante, ne porte de contenu absent de `main`.
  Le 16 décembre il reste une branche locale, `fix/scan-google-books`, dont
  le contenu est dans `main` sous d'autres commits.
- Aucun marqueur `TODO` / `FIXME` dans `src/` ni `scripts/` ; aucun test
  `.skip` ou `.todo`. 69 tests sont conditionnés à la présence de données
  locales (`skipIf`) : sur une machine sans `data/`, ils passent sans rien
  vérifier.
- Dernière sauvegarde de `backups/postgres/` : 16 décembre, 7 h 57.

## Vu en passant

- ~~**Foil Pokémon `DoubleRainbow`**~~ — porté le 15 décembre, la Sync
  finie. Le client du jeu avait été mis à jour pendant la Sync
  (`cf40df27e3ae`) : un 28e shader, rendu CSS `rainbowHolo` par parenté avec
  `Rainbow`, et la fiche `PikachuFoil` qui livre désormais `_UseCCFoil = 0`
  (la plaque reste allumée par le masque `CastAndCure` des 60 cartes).
  Détail dans `docs/foil_effects.md`. **Vu au playroom le 16 décembre** : la tuile
  `DoubleRainbow` s'affiche dans les deux moteurs. En WebGL, le shader et sa
  texture de spectre se chargent et donnent des bandes arc-en-ciel verticales
  sur toute la carte ; en CSS, le rendu est discret au repos, comme `RGBFoil`
  qui partage la même recette. Rien de cassé. La fidélité au jeu reste
  invérifiable tant qu'aucune carte ne porte ce finish (la tuile emprunte une
  carte d'exemple).
- **Écrans du hub Catalogue (ADR-050) vus le 16 décembre** dans l'admin :
  les neuf franchises du sélecteur, le second sélecteur de pack (Naruto),
  et les cinq sous-onglets Cartes, Scellés, Documents, Le saviez-vous ?,
  Rendu sur Pokémon et Naruto Carddass. Seules erreurs en console : des 404
  sur `layers.s3tc.json`, fichier optionnel sondé par le rendu.
- **Une Sync longue redémarre à chaque modification de `src/` ou
  `scripts/`** : le superviseur de dev demande au worker de se vider, mais
  après 10 minutes (`WORKER_DRAIN_TIMEOUT_MS`) il interrompt le job et le
  remet en file. La Sync Pokémon du 15 décembre a ainsi redémarré plusieurs
  fois pendant une session qui commitait dans `src/`. Tant qu'une Sync de
  plusieurs heures tourne, ne pas modifier le code, ou la lancer avec
  `pnpm worker:catalog` (sans superviseur).
- ~~La Sync Lorcana annonce 23 documents en échec sur 85~~ : corrigé le
  20 décembre (point 7).
- Le test `catalogContract` « mtg identity browse » (166 000 lignes réelles)
  dépasse parfois son délai de 15 s quand la machine est chargée.
- Le dépôt de travail est dans le dossier Synology Drive. **Décision du
  propriétaire le 16 décembre : il y reste**, ne plus proposer de le
  déplacer. Le risque connu demeure (synchronisation de novembre 2026) :
  GitHub est la sauvegarde du code, les dumps celle de la base, et le volume
  Postgres vivant reste hors de tout dossier synchronisé.
