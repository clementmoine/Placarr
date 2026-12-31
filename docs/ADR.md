# ADR — Architecture Decision Records

Format : **Date / Statut / Contexte / Décision / Conséquences / Alternatives
écartées**. On consigne la décision et pourquoi, pas le résultat. Un ADR n'est
jamais réécrit ; s'il est renversé, on ajoute un nouvel ADR qui le supplante.

Inspiré de `docs/ADR.md` de tako-firehouse (analyse : `archive/structure_vs_tako.md`).

---

## ADR-001 : `printKey` plutôt que `barcode` pour les cartes

- **Date** : 2026-07 (rétro-documenté le 2026-08-23)
- **Statut** : Accepté, en production
- **Contexte** : une carte n'a pas de code-barres ; son identité est
  `jeu:set-numéro[-groupe]` (même set+numéro non unique : cinq Chiots
  dalmatiens numérotés 4 dans le set 3 Lorcana).
- **Décision** : colonne `Item.printKey` nullable dédiée ; `barcode` reste
  réservé aux vrais codes-barres.
- **Conséquences** : les providers TCG identifient par `searchPrints` /
  `lookupPrint` ; la recherche-d'abord remplace le scan pour les cartes.
- **Alternatives écartées** : détourner `barcode` — « une colonne qui ment
  coûte toujours plus cher que la colonne en trop » (`tcg_support.md` §1).

## ADR-002 : Consensus agnostique entre providers dans `core/enrich`

- **Date** : 2026-07 (rétro-documenté le 2026-08-23)
- **Statut** : Accepté, en production
- **Contexte** : 68 sources hétérogènes, aucune fiable seule ; les classements
  par source en dur biaisent vers le premier provider écrit.
- **Décision** : le core fusionne les candidats par scoring fondé sur les
  preuves (capabilities, evidence, canonical), pas par ordre de providers ;
  classement des visuels par paliers de qualité, préférence de région.
- **Conséquences** : `core/enrich` est gros (142 fichiers) mais agnostique ;
  ajouter un provider ne modifie pas le classement des autres.
- **Alternatives écartées** : normalisation minimale à la tako
  (`BaseNormalizer`, 450 lignes) — ne fait pas la même tâche.

## ADR-003 : Postgres `SKIP LOCKED` pour les jobs de fond, pas de Redis

- **Date** : 2026-08 (rétro-documenté le 2026-08-23)
- **Statut** : Accepté, en production
- **Contexte** : app perso mono-instance ; Postgres déjà présent.
- **Décision** : file maison sur `BackgroundWorkJob` (UPDATE … FOR UPDATE SKIP
  LOCKED), worker `tsx` séparé, heartbeat + stale sweep + release au shutdown.
- **Conséquences** : un seul état à sauvegarder, transactions atomiques
  job+données ; débit très suffisant. Pratique reconnue (Prisma, pg-boss).
- **Alternatives écartées** : BullMQ (exige Redis) ; pg-boss — réévalué
  seulement si cron/priorités/dead-letter viennent à manquer.
- **Addendum 2026-11-23 — annulation en cours de job, drain borné** :
  - Constat (2026-11-22) : « Annuler » une Sync catalogue la laissait finir
    (seul l'extract sondait la ligne, et son pipeline continuait en
    arrière-plan après le rejet), et le drain de rechargement dev (SIGUSR2)
    attendait sans limite la fin d'une Sync de plusieurs heures.
  - Contrat : tout job long tourne sous `runCancellableJob`
    (`core/collect/jobs/jobCancellation.ts`). La ligne `cancelled` est sondée,
    un `AbortController` est interrompu, et son signal est à la fois passé au
    travail (`ProviderCatalogRefreshOpts.signal`, `ensurePackClient`,
    `runCatalogueExtractCommand`) et posé dans l'ALS HTTP
    (`@/lib/http/jobAbort`) : la requête suivante du job échoue. Les étapes
    CPU appellent `throwIfJobAborted()` à leurs frontières (pipeline des
    lignes locales). Un job annulé n'est ni terminé ni propagé aux étagères.
  - Drain : SIGUSR2 → plus de nouveau job ; passé `WORKER_DRAIN_TIMEOUT_MS`
    (10 min par défaut, `scripts/workerDrain.ts`), le worker interrompt les
    jobs en vol (`BackgroundWorkInterruptedError` : ni réussi ni échoué), les
    rend à `pending` et sort. Un job sourd au signal a 30 s de grâce avant la
    sortie forcée. Une Sync interrompue reprend via `completedSteps`
    (ADR-017) ou depuis le début.
- **Addendum 2026-12-16 — réveil par `LISTEN/NOTIFY`, règles déclarées** :
  - Constat : sept slots interrogeaient la file chaque seconde (420 requêtes
    par minute au repos) et la requête de prise nommait ses sortes en dur.
  - Réveil : tout ce qui rend un job prenable (enfilage, reprise, libération à
    l'arrêt, verrou périmé) ou en débloque un autre (pause levée, annulation)
    appelle `notifyWorkAvailable` (`core/collect/jobs/workWakeup.ts`). La
    notification porte l'attente restante, calculée par Postgres : un job daté
    par Node peut être en avance sur l'horloge que la prise regarde. Chaque
    worker écoute sur une connexion dédiée (`lib/db/pgListener.ts`) et
    réveille ses slots ; une prise réussie réveille aussi les slots endormis,
    car elle peut en débloquer un autre.
  - Filet : une interrogation toutes les 30 s par slot couvre une notification
    perdue et les reports de plus de 30 s. Écoute tombée : `WORKER_POLL_MS`
    (1 s) jusqu'à la reconnexion, retentée de 1 à 30 s.
  - Limite acceptée : un job débloqué par une prise faite dans **un autre
    processus** (une Sync iCollect qui cédait à la dernière métadonnée en
    attente) peut patienter jusqu'à 30 s.
  - Règles : `CLAIM_RULES` (`workQueue.ts`) déclare par sorte `rank`,
    `maxRunning`, `yieldsTo` et `reservedSlots` ; `claimRules.ts` en génère le
    SQL. Pas de colonne `priority` : la prise coûte moins d'une milliseconde
    avec 500 jobs en attente, et une priorité figée à l'enfilage ne sait pas
    dire « premier tant qu'aucun prix ne tourne ».
  - Reprises après échec : 15 s, 1 min, puis 4 min au plus, avec 20 % d'aléa.
- **Addendum 2026-12-28 — une seule Sync de catalogue à la fois** : le pool
  interactif prend aussi `catalogProviderSync`, donc quatre Syncs demandées
  partaient ensemble (charge de 108 sur le poste). `maxRunning: 1` les met à la
  suite, y compris « Tout synchroniser ». Une petite Sync attend donc la longue
  qui tourne. Test : `workQueueClaim.db.test.ts`.
- **Addendum 2026-12-16 — sortes historiques déclarées par les providers** :
  - Constat : trois corpus locaux gardaient leur propre sorte de job, écrite
    dans la file, ses pools, ses règles, le menu et l'API admin, alors que
    plus rien ne les enfilait. Leur branche d'exécution n'avait ni battement de
    cœur, ni annulation, ni reprise, ni propagation aux étagères.
  - Contrat : `catalog.legacyWorkKind` (valeur stockée, jamais renommée) fait
    d'une ligne ancienne un alias de `catalogProviderSync` pour ce provider.
    `core/collect/jobs/legacyCatalogKinds.ts` est le seul lecteur : payload
    équivalent (`auto`, sauf `source: "admin"`), sortes à réclamer, à lister et
    à annuler. Un worker qui prend les Sync prend aussi leurs alias. La file
    (`workQueue.ts`) ne peut pas lire le registre, que des providers
    importent : ses appelants lui passent les sortes.
  - Pas de réécriture des lignes en base ni de migration : l'alias suffit et
    ne coûte qu'une déclaration. Un nouveau corpus n'en déclare pas.
  - Ordre de prise : un alias n'a pas de règle et prend le rang par défaut (1),
    celui de `catalogProviderSync`. La règle propre au crawl iCollect (rang 2,
    cède aux métadonnées) disparaît ; elle ne protégeait déjà plus rien, ses
    ticks étant enfilés en `catalogProviderSync`. La protection tient au rang
    0 des métadonnées, au pool `catalog` séparé, et au crawl lui-même, qui
    borne sa tranche et s'arrête quand une métadonnée attend. Aucune Sync
    longue ne cède à la prise : décision séparée si le besoin se mesure. La
    limite « débloqué dans un autre processus » ci-dessus ne vise plus que les
    prix.
  - Garde : `lib/guards/jobQueueBlindnessGuard.test.ts` (aucun import de
    provider nommé sous `jobs/`, aucune sorte déclarée écrite hors de son
    provider).

## ADR-004 : Extraction par comportement, pas de méga-fabrique `createCardPack`

- **Date** : 2026-08-21 (rétro-documenté le 2026-08-23)
- **Statut** : Accepté
- **Contexte** : les packs cartes réimplémentaient les mêmes concepts
  (pipeline, cli, indexStore) ; une fabrique unique a été envisagée
  (`archive/tcg_pack_architecture_audit.md`).
- **Décision** : factoriser par comportement dans
  `src/providers/shared/cardCatalogue/` (`createLocalTcgLine`,
  `localPrintsIndex`, `cardCatalogueHooks`…) ; la connaissance du jeu
  (scrape/parse/fetchFaces) reste dans le provider.
- **Conséquences** : narutoranks/narutoultra tiennent en ~60 lignes ; les
  autres packs migrent progressivement.
- **Alternatives écartées** : la fabrique unique — « mutualiser le bas du
  tableau » aurait couplé ce qui change pour des raisons différentes.

## ADR-005 : Duplication foil Lorcana/Pokémon assumée (fidélité source d'abord)

- **Date** : 2026-08-11 (rétro-documenté le 2026-08-23)
- **Statut** : Accepté
- **Contexte** : deux dumps différents (Unity Lorcana vs TCG Live Pokémon),
  deux fidélités à atteindre.
- **Décision** : les cœurs `effects/lorcana` et `effects/pokemon` restent
  séparés ; la surface commune passe par `EffectPackModule` et
  `core/render/foil/*`. « Unification runtime = plus tard ; fidélité =
  maintenant » (`foil_effects.md`).
- **Conséquences** : les packs « catalogue-only » (naruto, dbs) sont eux
  factorisés (factory) car sans cœur de fidélité.

## ADR-006 : `data/` non commité et re-dérivable ; `curated/` commité

- **Date** : 2026-08 (rétro-documenté le 2026-08-23 ; syncables précisés 2026-10)
- **Statut** : Accepté, en production
- **Contexte** : ~120 Go de données crawlées/dumpées ; certaines données
  n'existent plus en ligne (visuels Naruto, reconstructions).
- **Décision** : tout ce qu'un **Sync / harvest** peut reconstruire vit sous
  `data/<pack>/` (gitignored) — ledgers crawlés (`sources/`,
  `definePackSyncedSources` / `packSyncedSourcePath`), cotes marketplace, faces/backs/packshots
  récupérables par URL (`cards/`, `products/`, `staging/`). Ce qui est
  **assemblé à la main et non rejouable** vit dans
  `src/providers/<id>/curated/` (commité) : digs, reconstructions,
  maps d'ids attestés, Wayback durable. Un Sync normal ne dirty pas
  `src/providers/` sauf changement d'identifiants attestés.
- **Conséquences** : un clone frais démarre vide mais fonctionnel ; la
  valeur irremplaçable est versionnée ; `git status` après Sync ne montre
  pas de M sous `curated/sources` pour les ledgers migrés.
- **Alternatives écartées** : archive contributive en base (tako) — inutile
  en mono-instance ; le local curé couvre le même besoin.
- **Précision 2026-11-21** : « syncable » veut dire **qu'un code de la Sync
  écrit le fichier**. Le commit `ab86fb92` avait sorti de git 227 ledgers
  dont ceux de Naruto Carddass (123) et Shippuden (15), qu'aucun code
  n'écrit : après la perte Synology, ils n'existaient plus que sur le NAS, et
  leur lecture au chargement des modules faisait planter Next et les workers.
  Ils sont revenus dans `curated/sources/` ; les lecteurs prennent la copie
  `data/` si une Sync en a écrit une, sinon la copie versionnée. Garde-fou :
  `src/providers/naruto/syncedLedgersVersioned.test.ts` (tout ledger lu au
  démarrage existe dans `curated/sources/`). **Transitoire** : ce sont des
  données publiques ; cible = graine d'URL versionnée + scraper qui les
  reconstruit dans `data/` avec une URL par entrée, puis retrait de
  `curated/` (qui ne garde que le non récupérable publiquement :
  constructions manuelles, scans maison). Premier lot fait : checklists
  officielles EN / JP (graine `official-checklists-seed.json`, étape Sync
  `checklists`).
- **Précision 2026-12-27** : une liste de `data/<pack>/sources/` est refaite par
  la Sync, elle n'est pas copiée dans git. Le code déclare l'adresse de la page
  et sa lecture (`shared/syncedLists.ts`, `sources/lists.ts` de chaque pack) ;
  ce qui n'est que configuration est dans `sources/declared.ts`. Une relecture
  ajoute ou met à jour, elle n'efface jamais une ligne ; une source en panne
  garde la dernière liste, n'arrête qu'elle-même (`shared/sourceAttempts.ts`) et
  paraît dans le relevé de Sync. Les relevés longs partent de la même Sync, une
  fois par mois au plus (`shared/crawlCadence.ts`). Gardes :
  `lib/guards/syncedListsGuard.test.ts` (toute liste lue a une étape qui
  l'écrit) et `lib/guards/packExtractLoads.test.ts` (chaque `extract.ts` se
  charge sans `data/`).

## ADR-007 : Contrat provider déclaratif typé + hooks (capabilities)

- **Date** : 2026-07 (rétro-documenté le 2026-08-23)
- **Statut** : Accepté, en production
- **Contexte** : il faut décrire ce qu'une source sait faire (identify, price,
  cover, catalogue de tirages, corpus local…) sans obliger chaque provider à
  tout implémenter.
- **Décision** : `ProviderModule` = `info` (capabilities, supplyMode, auth,
  traits) + ~30 hooks optionnels, typés TypeScript, vérifiés par des tests de
  contrat (`catalogProviderContract.test.ts`).
- **Conséquences** : l'enforcement compile-time que la validation consultative
  de tako n'a pas ; mais la plomberie (HTTP, retry, softban) restait à
  réassembler à la main → voir ADR-008.

## ADR-008 : Couche réseau systématisée et verrouillée

- **Date** : 2026-08-23
- **Statut** : Accepté
- **Contexte** : retry/softban/FlareSolverr étaient opt-in : 18 `fetch()` nus
  dans des providers, softban consommé par 3 providers sur 65
  (`archive/autonomy_audit.md`).
- **Décision** : la politesse vit dans la couche transport (`src/lib/http/`),
  pas dans les providers : backoff avec full jitter + respect de `Retry-After`,
  limiter par host, softban en circuit breaker persisté
  (`data/http/circuits/` via `circuitPersistence`, hydraté au restart),
  FlareSolverr derrière une interface `ChallengeSolver` ; règle ESLint
  interdisant `fetch`/`axios` directs dans `src/providers/` (allowlist
  documentée : `pokemon/live/cdn/index.ts` uniquement).
- **Conséquences** : contourner la plomberie devient du travail supplémentaire
  au lieu d'un raccourci. Les ledgers softban **par pack**
  (`providers/shared/softban`) restent pour les CLI CDN (Pokémon / DBS faces).
- **Références** : AWS Architecture Blog (backoff & jitter), modèle RomM
  (contexte injecté), Backstage (factory + manifeste validé).

## ADR-009 : Factory `defineProvider` — manifeste validé, plomberie par défaut

- **Date** : 2026-08-24
- **Statut** : Accepté (pilote : `src/providers/bedetheque/`)
- **Contexte** : ADR-007 a rendu le contrat déclaratif et ADR-008 a systématisé
  le transport, mais chaque provider réassemble encore la même plomberie à la
  main — le healthCheck par ping est copié à l'identique dans ~45 modules, le
  testHandler « metadata » est réécrit partout, et rien ne valide `info` à
  l'exécution (une capability inconnue ou un `types` vide ne cassent rien avant
  loin).
- **Décision** : `defineProvider(spec)` (`src/providers/shared/defineProvider.ts`)
  assemble un `ProviderModule` depuis un manifeste + des hooks : validation Zod
  de `info` à la création (fail fast, message nommant le provider et le champ),
  healthCheck par défaut via `createMetadataHealthCheck` (ping de
  `healthCheckUrl` ou `info.websiteUrl`), testHandler `<id>-metadata` généré
  depuis `metadataSearch`, contexte injecté `ctx.http` (ré-export ciblé de
  `@/lib/http`). Tout hook fourni prime sur le défaut ; le contrat
  `ProviderModule` et le comportement du registry sont inchangés.
- **Conséquences** : le pilote bedetheque perd sa plomberie réassemblée sans
  changer de comportement (tests existants verts sans modification). La
  généralisation aux autres providers est une décision ultérieure, mesurée sur
  ce pilote.
- **Alternatives écartées** : modifier `ProviderModule` (casse les 68 modules
  d'un coup) ; méga-fabrique couvrant tous les hooks (rejetée en ADR-004 pour
  les packs cartes — même raison) ; validation dans le registry au lieu de la
  factory (trop tard : l'erreur pointerait le registry, pas le provider).

## ADR-010 : `createPrintKeyPriceModule` + mapping promo Lorcana unique

- **Date** : 2026-08-25
- **Statut** : Accepté
- **Contexte** : lorcanagg, lorcast et la partie prix de tcgdex répétaient le
  même squelette (`printKey` → fetch → `pricedOffers` new/foil) ; le mapping
  `pN` → `PN` existait en double (`dotggPromoSetFromGrouping` /
  `lorcastPromoSetFromGrouping`).
- **Décision** : factory `createPrintKeyPriceModule` /
  `createPrintKeyPriceRefresh` dans `src/providers/shared/` ; helper
  `lorcanaPromoSetFromGrouping` dans `lorcana/shared/`. TCGdex garde son module catalogue et
  n'emprunte que le refresh prix.
- **Conséquences** : ajouter un provider de prix printKey-only = un fichier
  court ; une seule source de vérité pour les promos Lorcana.
- **Alternatives écartées** : forcer tcgdex entier dans la factory (il porte
  aussi identify/cover/foil Live).

## ADR-011 : DBS Masters / Fusion World — factory catalogue, schémas distincts

- **Date** : 2026-08-25
- **Statut** : Accepté
- **Contexte** : `dbscg` et `dbsfw` avaient des `index.ts` quasi jumeaux et le
  même parseur Bandai `SET-NNN`, mais des schémas SQLite **différents**
  (Masters enrichit les titres ; FW range rareté/type dans `facts.json`).
  Forcer `LocalPrintsIndex` aurait exigé une migration de données.
- **Décision** : `createDbsCatalogModule` + `bandaiCollector` partagés
  (`src/providers/dragonball/shared/dbs/`) ; deux modules conservés ; schémas et
  `searchPrints` restent chez chaque provider.
- **Conséquences** : surface provider ~80 → ~80 lignes centrées sur le
  resolve metadata ; le parseur Bandai n'a plus qu'une source.
- **Alternatives écartées** : aplatir les schémas vers `LocalPrintsIndex`
  maintenant (churn data + perte de colonnes Masters) — à réévaluer si un
  3ᵉ pack Bandai arrive.

## ADR-012 : Densité — rôles narutocarddass, enrich par question, packPaths explicite

- **Date** : 2026-08-25
- **Statut** : Accepté
- **Contexte** : `narutocarddass` (~230 fichiers à plat) et `core/enrich` (racine
  dense) freinaient la navigation ; plusieurs helpers `packPaths` defaultaient
  silencieusement à `"pokemon"`.
- **Décision** : (1) sous-dossiers `parse/` / `scrape/` / `harvest/` / `install/`
  dans narutocarddass, racine = entrypoints + helpers non préfixés ; (2) galleries /
  bookSearch → `enrich/media/` et `enrich/search/` + README de flux, sans
  déplacer encore les orchestrateurs `fetch`/`merge`/`storage` ; (3) `pack`
  obligatoire sur les helpers foil/Live de `packPaths`.
- **Conséquences** : navigation par rôle ; pas de shim aux anciens paths ;
  un oubli de pack est une erreur de type, pas un path Pokémon silencieux.

## ADR-013 : Vague manga — Nautiljon (volume FR) + Jikan (série MAL)

- **Date** : 2026-08-25
- **Statut** : Accepté
- **Contexte** : le trou métier manga FR par tome (ISBN / prix / couverture VF)
  n'était pas couvert ; MAL apporte la fiche série (note, titres JP/EN) sans
  ISBN. Première vague phase 7 du plan de réorganisation, via `defineProvider`.
- **Décision** : `nautiljon` (scrape volumes, FlareSolverr, EAN + prix €) et
  `jikan` (API v4, série uniquement, pas d'ISBN). Les deux restent sur
  `types: ["books"]` ; pas d'anime dans cette vague.
- **Conséquences** : barcode manga FR → Nautiljon ; titre série / consensus
  MAL → Jikan. Live Nautiljon exige Flare ; live Jikan dépend de la dispo MAL.

## ADR-014 : Vague TCG — lignes locales vides (OPTCG / YGO / MTG)

- **Date** : 2026-08-25
- **Statut** : Accepté (Digimon retiré 2026-09-16 — pas de collection Digimon)
- **Contexte** : la standardisation TCG (`createLocalTcgLine` +
  `defineCatalogueOnlyPack` + `CATALOGUE_PACKS`) n'était testée que sur des
  lignes déjà peuplées (Naruto / DBS).
- **Décision** : brancher les franchises (`onepiece`, `yugioh`, `mtg`) comme
  catalogues locaux **vides mais câblés** — onglet Admin, CLI bootstrap, effet
  catalogue-only, sans inventer de foil. Factory `createEmptyLocalTcgProvider`
  pour le boilerplate. Moissons (apitcg, YGOPRODeck, Scryfall) = étapes
  suivantes, pas un prérequis pour ouvrir l'onglet.
- **Conséquences** : un nouveau TCG n'attend plus d'avoir des cartes pour
  exister dans l'UI ; `pnpm <id>:sync` pose l'index vide + verso curé s'il y
  en a.

## ADR-015 : Domaine jouets — Brickset + Rebrickable, rayon `toys` prêt

- **Date** : 2026-08-25
- **Statut** : Accepté
- **Contexte** : `MediaType.toys` / Prisma existaient déjà, mais le rayon
  restait `comingSoon` faute de provider d'identify. Smartoys ne couvre que
  jeux/hardware en prix.
- **Décision** : activer `toys` dès qu'un identify LEGO est branché —
  `brickset` (API v3, EAN/UPC + boîte, clé `BRICKSET_API_KEY`) et
  `rebrickable` (API v3, set_num + image, clé `REBRICKABLE_API_KEY`), tous
  deux via `defineProvider`. Pas de migration Prisma. MFC / Playmobil =
  vagues suivantes (scrape).
- **Conséquences** : scan EAN d'une boîte LEGO → Brickset ; recherche
  set_num / titre → les deux. Sans clé, les adapters no-op (health
  unconfigured).

## ADR-016 : Généralisation `defineProvider` aux providers cas commun

- **Date** : 2026-08-25
- **Statut** : Accepté
- **Contexte** : ADR-009 a introduit `defineProvider` avec un pilote
  (`bedetheque`). Les vagues suivantes (nautiljon, jikan, brickset,
  rebrickable) ont confirmé le pattern. Restait une cohorte de modules
  hand-rolled dont la plomberie (ping `websiteUrl` / URL dédiée +
  testHandler `<id>-metadata`) était identique au défaut de la factory.
- **Décision** : migrer les providers cas commun vers `defineProvider` dès
  que health + testHandlers se réduisent aux défauts (ou à un override
  minimal). Première cohorte post-pilote : `babelio`, `planetebd`,
  `bdphile` (label « Revue » conservé), `fullset`, `senscritique`
  (`healthCheckUrl` GraphQL). Deuxième vague : `howlongtobeat`,
  `coverproject`, `wikidata`, `omdb`, `openlibrary`. Troisième vague :
  `launchbox`, `myludo`, `steam`, `tmdb`, `rawg`, `freakxy`, `igdb`,
  `thegamesdb`, `boardgamegeek`, `deezer`, `googlebooks`, `steamgriddb`.
  Vague 4 : catalogues / cover / boardgame retailers (`musicbrainz`,
  `nointro`, `scandex`, `smartoys`, `geedie`, `hdjv`, `ledenicheur`,
  `chocobonplan`, `espritjeu`, `okkazeo`, `philibert`). Vague finale :
  tous les `*/index.ts` restants (retailers livres, Discogs, eBay,
  ScreenScraper, packs TCG locaux…) — hooks avancés conservés, manifeste
  validé Zod. Les hooks avancés (adapters, teardown, probes, pinned
  records, barcode deps) restent inchangés — la factory ne les bride pas.
- **Conséquences** : moins de boilerplate ; validation Zod du manifeste à
  la création ; checklist d'intégration oriente vers `defineProvider` par
  défaut. Tout module `src/providers/*/index.ts` passe par la factory ;
  les overrides (health clé, probes, barcode slots, catalog local) restent
  explicites.

## ADR-017 : Checkpoint d'extract catalogue dans le payload du job

- **Date** : 2026-08-25
- **Statut** : Accepté
- **Contexte** : après coupure, `recoverStaleRunningBackgroundWorkJobs`
  requeue le job foil, mais la reprise relançait le pipeline depuis le
  début (audit autonomie §4 — cas DBS Masters). Les étapes sont déjà
  idempotentes ; le coût est le temps perdu à les refaire.
- **Décision** : protocole `── checkpoint <step>` émis par les CLI à
  étapes (`dbscg`, `dbsfw`, `narutocarddass`). Le worker merge dans
  `payload.completedSteps`. À la reprise, le runner ajoute `--skip a,b,…`
  quand le pack déclare `extract.pipelineSteps`. Packs sans étapes
  déclarées (Pokémon, Lorcana…) inchangés.
- **Conséquences** : une reprise saute les étapes finies ; un crash
  _intra_-étape rejoue seulement cette étape (idempotente). Pas de
  migration Prisma — le JSON payload suffit.

## ADR-018 : Granularité de `ProviderCatalogHooks.refresh`

- **Date** : 2026-08-25
- **Statut** : Accepté
- **Contexte** : `refresh` ne recevait que `{ auto }` — admin et sync horaire
  ne savaient dire que « le pack en entier » (autonomy_audit §3). Les CLI
  acceptaient déjà `--only` / `--skip` / `--langs` / `--limit`.
- **Décision** : étendre `ProviderCatalogRefreshOpts` avec `only`, `skip`,
  `langs`, `limit`. `cardCatalogueHooks` les traduit en argv CLI. L'API
  `/api/admin/catalogue-corpora` et le job `catalogProviderSync` les
  transportent. L'UI admin expose les champs quand le pack déclare
  `extract.pipelineSteps`. `all: true` refuse la granularité (passe debug
  mono-pack).
- **Conséquences** : un admin peut rejouer `faces` / une langue / un `limit`
  sans relancer toute la moisson ; la CLI reste disponible mais n'est plus
  obligatoire pour le debug ciblé.

## ADR-019 : Densité `narutocarddass` — `sources/` par rôle

- **Date** : 2026-08-25
- **Statut** : Accepté
- **Contexte** : phase 6.1 du plan de réorganisation — `narutocarddass` mélangeait
  à la racine collecteurs externes, parse, scrape et contrat catalogue
  (~120 fichiers plats). `parse/`, `scrape/`, `harvest/`, `install/` et
  `curated/` existaient déjà ; les ledgers / packshots restaient à plat.
- **Décision** : dossier `sources/` pour les collecteurs externes (Coleka,
  eBay, Mercari, Manga-News, ledgers scellés…). Racine = contrat
  (`index`, `pipeline`, `cli`, `facts`, `packs`, `searchPrints`…). Voir
  `src/providers/naruto/narutocarddass/README.md`. Pas de découpage `domains/` global
  (hors périmètre plan).
- **Conséquences** : un nouvel arrivant trouve d'abord le contrat, puis les
  sources ; imports relatifs mis à jour ; `narutoranks` pointe vers
  `sources/colekaListingFetch`.

## ADR-020 : Schéma d'item logique — `core/schemas/content-types`

- **Date** : 2026-08-25
- **Statut** : Accepté (livraison partielle de structure_vs_tako §5)
- **Contexte** : tako répond « qu'est-ce qu'un item ? » en un fichier
  (`content-types.js`). Chez nous la réponse était dispersée (Prisma +
  `MetadataResult` + commentaires `Item.printKey`). Le plan Kimi écartait
  le churn `domains/<domaine>/providers/` ; il restait le besoin d'un
  **point d'entrée de lecture**.
- **Décision** : `src/core/schemas/content-types.ts` — `CONTENT_TYPES`
  (sync Prisma `Type` + `MediaType`), profils (identité / champs
  caractéristiques), `CONTENT_DOMAINS` (carte de lecture), Zod
  `coreItemIdentitySchema` + `coreMetadataSchema`. Prisma reste la
  persistance. **Pas** de déplacement des providers par domaine : les
  sources multi-domaines (marketplaces / agrégateurs prix) casseraient un
  découpage naïf.
- **Conséquences** : `ARCHITECTURE.md` commence par content-types ;
  garde de test d'alignement Prisma/MediaType ; le découpage physique
  domaine reste ouvert et volontairement différé.

## ADR-021 : Sortie UnityPy — Node only

- **Date** : 2026-08-25 (clôturé 2026-08-26)
- **Statut** : Accepté — **phases A–E livrées** (hot path 100 % Node)
- **Contexte** : l’extract Unity produit passait par UnityPy
  (`pokemontcglive/unity`, `lorcanatcg/unity`). Les libs npm UnityFS n’étaient
  pas drop-in sous Node ; un spike + patches `unityfs-js` (codecs JS, SerializedPass
  Unity 6000) ont permis la parité golden. Détail :
  [unity_without_python.md](archive/unity_without_python.md).
- **Décision** :
  1. **Une toolchain Node** pour l’extract Unity produit ; Frida QA peut rester
     Python.
  2. Wrapper `@/lib/unity` + `patches/unityfs-js@0.2.8.patch`.
  3. Pas d’escape hatch `PLACARR_UNITY_PYTHON` — scripts UnityPy retirés du repo
     produit.
- **Conséquences** : extract foil = Catalogue Sync / worker in-process uniquement
  (pas de CLI dans le container Docker) ; venv unity obsolète.

## ADR-022 — Soft-nest, lifecycle catalogue, dual living, multi-covers

- **Contexte** : densifier les micro-fichiers TCG, ranger par domaine sans
  `domains/`, formaliser living vs finished, et aligner les covers catalogue
  sur le modèle item classique (galerie d'attachments).
- **Décision** :
  1. **Soft-nest** optionnel : `providers/pokemon/{tcgdex,live}/`,
     `providers/commerce/…` — ids registry **inchangés** ; discovery via
     `PROVIDER_MODULES` + path, pas de rename d'id.
  2. **`catalogLifecycle: "living" | "finished"`** sur `ProviderInfo`.
     Auto-sync lit le trait (skip `finished`) — jamais une allowlist d'ids.
  3. **Dual living** : owner `local_catalog` (browse / foil) + provider
     `api_live` / scrape en parallèle → consensus. Deux modules, pas un hybride.
  4. **Multi-face covers** : chaque `art.<source>.*` sur disque → une
     `MetadataAttachment` (`coverProvenance: "catalog"`) ; défaut =
     re-rank Affiche / catalogue (stamps) ; ItemModal pin user comme pour
     ScreenScraper. Core reste aveugle aux hosts mcdn/coleka.
- **Conséquences** : voir `docs/provider_supply_modes.md` ; densification
  `faces.ts` / dossiers d'action live ; Nest commerce / Naruto en phases
  suivantes.
- **Addendum du 16 décembre 2026 — « terminé » n'est pas « figé »** (décision
  du propriétaire) : sur une ligne terminée on ne cherche plus de nouvelles
  données, mais l'existant peut changer chez ses sources et un changement
  détecté doit arriver. La Sync automatique ne saute donc plus ces lignes :
  elle les recontrôle quand leur dernière Sync a plus de 30 jours
  (`PLACARR_CATALOG_FINISHED_RECHECK_MS`), au lieu des 2 jours d'une ligne
  vivante (`catalogAutoSyncDue`, `lib/admin/catalogueAutoSync.ts`). Le
  recontrôle est la Sync automatique ordinaire de la ligne : le registre
  d'ingestion ne retélécharge que ce dont l'empreinte a changé. Limite
  connue : aucune étape n'est encore déclarée « recherche de nouveautés » ;
  une ligne terminée repasse donc aussi par ses étapes de découverte, sauf
  celles que son pack range dans `autoSkip`.

## ADR-023 — Croissance catalogue : ré-embed, pas retrain

- **Contexte** : les sets TCG arrivent régulièrement. CLIP est déjà dans le
  Sync (`embeddingIndexStep`). Question naïve : faut-il **fine-tuner** le
  modèle à chaque vague de cartes ?
- **Décision** :
  1. **Nouvelles cartes / faces** → encoder avec le **même** modèle et mettre
     à jour l’index (Catalogue **Sync** pack / **Sync tout**). C’est le
     chemin produit par défaut — **pas de CLI** `package.json`.
  2. **Fine-tune CLIP** = chantier **offline rare**, seulement si eval photo
     réelle plafonne _après_ index complet + OCR + gates, avec dataset
     versionné et rebuild total post-FT (`modelId`).
  3. Changer de checkpoint = invalider + re-encoder **tout** le corpus ; ne
     jamais mélanger des vecteurs de deux modèles dans un même index.
- **Conséquences** : voir [card_identify_learning.md](card_identify_learning.md).
  Priorité ops = fraîcheur embeddings multi-pack ; pas de pipeline auto-FT
  dans Sync.

## ADR-024 — Résilience par défaut des GET d'API (rejeu + circuit par host)

- **Date** : 2026-11-21
- **Statut** : Accepté, en place (non commité au 2026-11-22)
- **Contexte** : l'audit du 2026-11-21
  ([backlog/2026-11-21-audit-catalogues-reseau-data.md](backlog/2026-11-21-audit-catalogues-reseau-data.md))
  a montré que l'ADR-008 n'était tenu que sur le chemin scrape :
  `httpGet` / `httpHead` (toutes les API : TMDB, IGDB, Discogs…) n'avaient ni
  rejeu ni circuit breaker ; `retry()` était opt-in dans 9 fichiers ; la doc
  de `providerHttp` affirmait le contraire.
- **Décision** :
  1. `httpGet` / `httpHead` rejouent **une fois** (`retries`, défaut 2 essais)
     sur erreur transitoire — réseau, délai, 5xx — avec backoff à jitter
     complet ; jamais sur 4xx ni 429 (signal de quota). Le rejeu vit dans la
     promesse partagée : les appels joints ne le multiplient pas. `httpPost`
     n'est jamais rejoué.
  2. Circuit breaker par host d'API (clé `api:<host>`, module
     `circuitBreaker` existant) : ouvert après **5 échecs transitoires
     consécutifs**, puis reset exponentiel 2 → 5 → 15 → 60 min avec sonde
     half-open. Toute réponse (même 404) prouve que le host vit et remet le
     compteur à zéro. Pas d'I/O tant que le host répond : le disque n'est
     touché qu'à l'ouverture / fermeture. Circuit ouvert → erreur immédiate
     `ECIRCUITOPEN`, non rejouée.
  3. Le profil `scrape` garde son propre circuit soft-ban (`scrapeFetch`,
     qui appelle `httpGet` avec `validateStatus: () => true`).
- **Conséquences** : un hoquet réseau ne fait plus échouer un enrichissement ;
  une API en panne cesse d'être martelée item après item. Coût : un GET en
  échec transitoire prend jusqu'à un délai + un backoff de plus ; les
  appelants qui ont déjà leur propre `retry()` peuvent passer `retries: 1`.
- **Hors périmètre** : le `fetch()` du script navigateur de
  `dbsfw/extract/bakeClientFaceS3tc.ts` — résolu par ADR-025 (module
  supprimé, `sharedClientGuard` au vert).

- **Complément 2026-11-22** : `PLACARR_HTTP_RESILIENCE=off` coupe rejeu et
  circuit d'API — **uniquement** pour le rejeu déterministe des fixtures
  code-barres (`tests/helpers/httpReplay`, qui le pose) : enregistrées sans ces
  mécanismes, une requête non couverte y rend un 504 qu'un rejeu ou un circuit
  ouvert transformaient en chemin différent. Le harnais distingue aussi les
  POST par leur corps (Byparr) et ne tronque plus un corps JSON.

## ADR-025 — Décodage BCn maison et faces Fusion World composées sur CPU

- **Date** : 2026-11-21
- **Statut** : Accepté, en place (non commité au 2026-11-22)
- **Contexte** : les faces Fusion World passaient par un bake WebGL dans
  Chrome headless (`bakeClientFaceS3tc.ts`) parce que le chemin CPU
  « tramait ». Mesure : le tramage venait de `@arkntools/unity-js-tools`,
  dont l'alpha BC3 est faux aux pixels 10 à 15 de chaque bloc 4×4 (indices
  au-delà du 32e bit, défaut wasm-bindgen signalé par le paquet). Le même
  décodeur sert `src/lib/unity/texture2d.ts` (Lorcana, Pokémon Live, masques
  foil). Un GPU n'est pas une référence stable (interpolation BC1 propre à
  chaque fabricant) et WebGL en conteneur sans GPU exige SwiftShader +
  `--enable-unsafe-swiftshader`.
- **Décision** :
  1. `src/lib/unity/bcn.ts` : décodeur BC1 / BC3 TypeScript conforme D3D10
     (BC3 toujours en 4 couleurs ; DXT1 Unity = RGB, index 3 noir opaque ;
     alpha 48 bits lu sans décalage > 32 bits). Branché dans
     `texture2d.ts` (DXT1 / DXT5) et le décodage des cadres FW.
  2. `dbsfw/extract/composeClientFace.ts` : face produit composée sur CPU —
     calques mip0 pleine résolution, réduction **Lanczos3** (sharp, alpha
     prémultiplié), fusion `over` du shader Frost sur fond blanc. Choix du
     propriétaire : « corrigé + Lanczos » plutôt que l'identique bilinéaire.
  3. `bake: "cpu-lanczos-v1"` (`CLIENT_FACE_BAKE_ID`) dans
     `layers.compose.json` et `facesRecipe` dans le tampon CDN : tout autre
     bake est périmé et rebaké, même sans nouvelle version du client.
  4. Suppression de `bakeClientFaceS3tc.ts` (Chrome, DevTools, serveur
     HTTP temporaire).
- **Conséquences** : décodeur validé à 59,8 dB moyen (min 57,7, écart max
  3/255) contre 60 vrais bakes GPU ; ~50 ms de composition par face ;
  sortie identique sur toute machine ; plus de Chrome dans l'image.
- **Complément 2026-11-22 — une seule chaîne de décodage** :
  - Référence indépendante : le décodeur matériel du GPU (Metal, Apple M1),
    sur textures réelles et sur blocs aléatoires (outil de dev dans
    `scratch/metaldec`, non versionné). BC7 : identique bit à bit (157
    badges FW) ; ASTC 4×4…8×8 : ±1 (Pokémon Live) ; BC1 / BC3 maison : ±2
    (arrondi d'interpolation propre à chaque GPU) ; ETC2 : identique.
  - **ETC1 corrigé** : le paquet rend du BGRA, lu comme du RGBA — les
    plaques foil Pokémon Live en ETC1 (`TEX_CompositeMask`,
    `TEX_StitchedRings`, `FX_T_BlueHighlight`, `T_Stamped_HighlightPan`)
    avaient R et B inversés. Régénérées.
  - `decodeTextureFormat` couvre aussi Alpha8, RGBAHalf et ETC2 (RGB,
    RGBA1 avec texel transparent = 0, RGBA8) ; le second décodeur caché
    (`decodeRgba` d'unityfs-js) est supprimé : un format non couvert rend
    `null`. Les cadres FW passent par la même entrée.
  - Les calques `layer.*.webp` du foil FW sont réduits par le même Lanczos3
    que la face (`resizeClientFaceLayer`) → `cpu-lanczos-v2`. Les filtres
    de « soin » et les rééchantillonneurs bilinéaire / boîte de
    `clientFaces.ts` sont retirés.
  - Les plaques `.dxt5` restent : le rendu foil WebGL du navigateur les
    lit compressées, ce n'est pas un second décodeur.
- **Références** : [backlog/2026-11-21-fw-faces-sans-gpu.md](backlog/2026-11-21-fw-faces-sans-gpu.md).

---

_Les ADR suivants documentent les décisions au fil de l'exécution (réorga
2026-08, sortie UnityPy, …)._

## ADR-026 — Source du client du jeu : un crochet déclaratif, une seule étape

- **Date** : 2026-11-22
- **Statut** : Accepté
- **Contexte** : trois packs extraient leurs rendus d'un client de jeu
  téléchargé — Lorcana et Pokémon Live depuis un APK du store
  (`androidPackageId`, `apkStoreFetch`), Fusion World depuis le CDN GUS/Xsolla
  (`ensureFusionWorldClientFromCdn`). Deux chemins faisaient la même chose :
  la sonde store vivait dans le runner d'Extract (et, depuis le matin, devant
  la Sync), la sonde CDN dans l'étape `foil` du pipeline FW. Conséquence
  mesurée le 2026-11-22 : une Sync manuelle Lorcana relançait l'extract sans
  APK (« skip Unity ») et perdait les rendus.
- **Décision** :
  1. `ProviderCatalogHooks.ensureClient?` : le provider déclare comment
     obtenir son client ; il rend `ProviderClientOutcome`
     (`skipped` / `up-to-date` / `updated` / `unavailable`, version en
     chaîne). Fabrique partagée `apkStoreClient(packId)` pour les APK ;
     Fusion World branche sa sonde GUS.
  2. Une seule étape commune `ensurePackClient(dataPack)`
     (`src/lib/admin/catalogueClient.ts`) appelle le crochet du module ;
     la Sync catalogue (`catalogProviderSync`) et l'Extract
     (`runCatalogueExtractCommand`) passent par elle, avant tout le reste.
  3. Les pipelines ne téléchargent plus leur client eux-mêmes : l'étape
     `foil` FW lit le client déjà posé (`version.json` + bundles) ; un client
     absent = étape sautée avec sa raison, jamais une seconde sonde.
- **Conséquences** : ajouter un jeu à client téléchargé = déclarer
  `ensureClient`, rien dans le core. Une Sync manuelle ou auto fournit
  toujours le binaire à l'extract. Garde : `catalogueClient.test.ts`
  (tout pack `androidPackageId` déclare `ensureClient` ; Fusion World aussi ;
  les autres packs ne sondent rien).
- **Alternatives écartées** : une liste `clientSource` dans
  `cataloguePacks` interprétée par le core (le core nommerait GUS/Xsolla —
  contraire à la cécité providers) ; garder la sonde FW dans `foil` (deux
  façons de faire la même chose).

## ADR-027 — Fallback Byparr automatique pour les GET qui rencontrent un challenge

- **Date** : 2026-11-25
- **Statut** : Remplacé par ADR-034
- **Contexte** : le fallback Byparr était appelé explicitement par
  `scrapeFetch`, mais pas par les GET API du client partagé ; les pages
  Turnstile renvoyées en HTTP 200 n'étaient pas reconnues.
- **Décision** :
  1. `httpGet` détecte les marqueurs connus de challenge dans les réponses et,
     si Byparr est configuré, retente le GET par `ChallengeSolver`.
     Les réponses texte/JSON passent par `fetchHtml` ; les `arraybuffer`
     d'images par le téléchargement navigateur. Un GET ordinaire et ses
     erreurs réseau/HTTP gardent leur comportement.
  2. Les chemins qui possèdent déjà une stratégie ordonnée de résolution
     désactivent le fallback automatique : `scrapeFetch` garde son circuit
     soft-ban et `remoteFetch` / Booknode gardent leurs séquences spécifiques.
  3. Le rejeu HTTP déterministe (`PLACARR_HTTP_RESILIENCE=off`) désactive aussi
     ce fallback, afin de ne pas faire diverger les fixtures.
- **Conséquences** : les providers et le core qui utilisent `httpGet` couvrent
  automatiquement les challenges reconnus ; une requête doit toujours passer
  par le client partagé. Gardes : `httpClient.test.ts` (HTTP 200 Turnstile,
  image, 403 ordinaire), `scrapeFetch.test.ts` (détection Turnstile) et
  `sharedClientGuard.test.ts` (pas de fetch brut dans le core serveur).
  `httpPost`, `httpHead`, les réponses `stream` et les `fetch()` navigateur ne
  sont pas rejoués : Byparr n'offre qu'un GET navigateur et ces chemins ne
  peuvent pas préserver leur sémantique ou leur format.
- **Alternatives écartées** : convertir tous les appels providers en appels
  explicites à `scrapeFetch` (duplication et oublis futurs) ; rejouer tout 403
  sans signature de challenge (risque d'envoyer des refus d'authentification
  aux URLs/API au sidecar).

## ADR-028 — Une Sync coupée par un hôte se reprend d'elle-même, depuis la couche réseau

- **Date** : 2026-11-29
- **Statut** : Accepté
- **Contexte** : rejeu, limiteur, circuit par hôte (ADR-024) et fallback
  Byparr (ADR-027) sont automatiques dans `@/lib/http`. La suite ne l'était
  pas : une étape de Sync qui s'arrêtait sur un circuit ouvert (miroir TCGdex,
  `e8f212d6`) annonçait « reprise à la prochaine Sync », et rien ne relançait
  cette Sync sans clic admin. Une page anti-bot servie en 503 comptait en plus
  comme une panne : rejouée, elle poussait le circuit d'un hôte que Byparr
  savait passer.
- **Décision** :
  1. La couche réseau note l'hôte coupé pendant une Sync
     (`src/lib/http/syncResume.ts`, AsyncLocalStorage comme `jobAbort`). C'est
     fait quand le circuit d'API s'ouvre ou refuse une requête (`httpClient`)
     et quand ni le direct ni le solver ne passent un hôte bloqué
     (`scrapeFetch`). La note garde le délai de réouverture. Hors d'une Sync,
     rien n'est noté.
  2. Le worker exécute `catalog.refresh` dans cette portée. À la fin, s'il y a
     une note, il remet la même Sync dans la file
     (`core/collect/jobs/syncResume.ts`) : `runAfter` = réouverture + 30 s,
     `auto`, `resumeAttempt` (6 au plus), et rien si une Sync de ce provider
     attend déjà.
  3. Une étape de pack peut se déclarer (`withSyncStep("paper-faces", …)`) :
     la reprise passe alors `only` sur les étapes coupées. Une étape non
     déclarée fait reprendre la Sync entière.
  4. `isTransientHttpError` exclut les pages anti-bot reconnues : pas de rejeu,
     pas de point de circuit. Le fallback challenge s'en charge.
- **Conséquences** : un provider n'appelle rien. Tout ce qui passe par
  `@/lib/http` profite de la reprise. Les exemptions assumées restent hors de
  ce filet : le CDN UnityFS de TCG Live (`pokemon/live/cdn`, exemption ESLint)
  et les téléchargements d'APK (`lib/admin/apkStoreFetch`, axios direct).
  Gardes : `syncResume.test.ts` (lib et core), `httpClient.test.ts`,
  `scrapeFetch.test.ts`, `workRunner.cancel.test.ts`.
- **Alternatives écartées** : la reprise demandée par chaque étape (c'était le
  premier jet, sur le seul miroir TCGdex : tous les autres providers l'auraient
  oubliée) ; ouvrir la reprise dès qu'un circuit `scrape` s'ouvre (Byparr passe
  souvent : on aurait relancé des Syncs complètes pour rien).
- **Addendum 2026-12-31, Sync en échec** : la reprise ne valait que pour une
  Sync allée au bout. Le 30 décembre, une coupure réseau en a fait échouer sept,
  leurs trois essais tenant en cinq minutes. Désormais, après le dernier essai,
  si un hôte a été noté coupé ou si l'erreur (ou sa cause) est celle d'un hôte
  injoignable, le worker programme la même reprise (`resumeAfterFailedSync`) :
  Sync entière, car les étapes après l'échec n'ont pas tourné, dans quinze
  minutes au moins, avec le même plafond de six. Le job échoué reste « échec »
  dans l'admin. Une autre erreur (page illisible, bug) ne se reprend pas.

## ADR-029 — Crosswalk de sets appris par le contenu, plus par alias écrit à la main

- **Date** : 2026-11-28
- **Statut** : Accepté
- **Contexte** : pour poser une face, chaque source de faces / métadonnées
  doit savoir quel set et quelle carte du pack correspondent à son propre
  code. Pokémon le faisait par alias curés
  (`tcgdex/curated/sources/pokecardex-series.json`) et par abréviation
  (`officialAbbr` du logo index TCGdex, `buildPkmcardsAbbrToLiveStem`). Mesuré
  le 2026-11-28 : il a fallu ajouter à la main `dpp`→`PRDP`, `hgssp`→`PRHS`,
  `np`→`PRNI` pour combler des faces FR ; le rattachement par nom FR
  normalisé ne couvre que 129 séries PokéCardex sur 251 ; l'abréviation
  `sv` de pkmcards couvre Vainqueurs Suprêmes **et** les promos Écarlate et
  Violet (27 promos rangées dans `pl3`) ; chez PokéCardex le fichier scan
  suit le rang dans la liste, pas le numéro (Aquapolis 144/147 =
  `AQ/FR/148.jpg`) ; et l'alias curé `basep`→`WBP` était faux (WBP = « WOTC
  Best Promos », 9 cartes ; les promos Wizards sont `PRWC`).
- **Décision** :
  1. Chaque source publie, à sa Sync, un **index** : sets (code, nom, lien
     profond) et cartes (numéro imprimé, titre, clé propre à la source —
     fichier scan, slug de tuile — et lien). Le provider le construit et le
     persiste sous `data/<pack>/sources/` (re-dérivable, ADR-006).
  2. Un module partagé, aveugle aux sources,
     `src/providers/shared/setCrosswalk/learnSetCrosswalk.ts`, rattache par
     **recouvrement de contenu attesté** : même numéro (`crosswalkNumberKey`,
     préfixe gardé : `H1` ≠ `1`) et même titre (égal normalisé, ou prolongé
     par mots entiers : `Arcanin` / `Arcanin Niv. 53`, jamais `Mew` /
     `Mewtwo`). Un lien set ↔ set exige au moins 3 cartes et la moitié du
     plus petit des deux. Si deux sets source réclament le même set
     catalogue, celui qui en est fait l'emporte sur un pack de réimpressions.
  3. Une carte n'est posée que si l'association est **univoque**. Dans un set
     déjà prouvé par le contenu, le numéro fait foi et un premier mot commun
     suffit (`Malvalame Téracristal EX` / `Malvalame-ex`) ; jamais pour
     prouver un set. Doublon chez la source : le titre exact gagne sur la
     variante entre parenthèses (`(Reverse Holo)`), sinon rien.
  4. Alias curés et abréviations ne sont que des **indices** : ils départagent
     des candidats à égalité et repêchent un set où au moins une carte
     concorde ; un indice sans carte concordante ne rattache rien. Le contenu
     attesté prime sur un alias curé qui le contredit ; la contradiction est
     enregistrée (`reconcileCuratedCodes`, champ `curated` du fichier
     persisté) et affichée dans le journal de Sync.
  5. Persistance : `data/<pack>/sources/<source>-set-crosswalk.<lang>.json`
     (`store.ts`), chaque lien avec source, date d'observation, score, base
     (`content` / `hint`) et lien profond. Sans crosswalk (cold start), les
     fills gardent leur repli historique (alias / abréviation).
- **Conséquences** : un nouveau set chez une source se rattache à la Sync
  suivante sans edit de code ni de `curated/`. Brancher une autre source ou
  un autre jeu (Lorcana, One Piece, Dragon Ball…) = construire son index et
  appeler `learnSetCrosswalk` ; rien à ajouter dans le core. Pokémon branche
  PokéCardex (`scrape/pokecardex/seriesIndex.ts`, bloc SEO de `/series` et
  `/series/<CODE>` ; `/api/series` reste interdit) et pkmcards
  (`scrape/pkmcards/crosswalk.ts`, groupes abréviation + série du slug) via
  `scrape/setCrosswalks.ts`. Une face PokéCardex garde le fichier scan d'où
  elle vient (`sources/pokecardex-faces.<lang>.json`) : une face prise à une
  autre URL est re-téléchargée, jamais supprimée. Gardes :
  `learnSetCrosswalk.test.ts` (collisions, seuils, indices, réimpressions),
  `seriesIndex.test.ts` (AQ 144/147 → fichier 148, `basep` ≠ `WBP` sur
  fixtures réelles), `pkmcards/crosswalk.test.ts` et `fillPkmcards.test.ts`
  (`sv` scindé, aucune promo EV dans `pl3`), `fillSets.test.ts`.
- **Alternatives écartées** : rattacher par abréviation (faux positifs
  `sv`, `WBP`) ; par nom de set normalisé (129/251, promos aux noms
  différents) ; un score par source ou une liste d'équivalences de mots
  (contraire à la cécité et au « pas de liste globale ») ; garder les alias
  curés comme vérité (ils se périment et l'un d'eux était faux) ; lire
  `/api/series` de PokéCardex (403, on ne force pas).
- **Addendum du 24 décembre 2026 — sets renumérotés** : une Classic
  Collection porte `CC001`… au catalogue et son numéro d'origine (`4/102`)
  chez les sources, souvent à la suite du set principal : numéro et titre ne
  concordent jamais. Après le rattachement ordinaire, les cartes d'une série
  que rien n'explique peuvent donc former un set catalogue **encore orphelin**
  d'au moins 10 cartes, si 80 % des titres se désignent un pour un, rapportés
  au plus grand des deux (lien `basis: "titles"`). Deux sets ou deux séries
  possibles : aucun lien. Deux cartes au même titre : vides. Mesuré sur les
  trois sources Pokémon : 10 liens, tous justes (les deux Classic
  Collection en FR et en EN, six galeries françaises), aucun faux.

## ADR-030 — Un correctif d'enrichissement s'applique à toutes les fiches

- **Date** : 2026-11-30
- **Statut** : Accepté
- **Contexte** : une fiche garde ce que son dernier enrichissement a
  enregistré. Corriger une règle (cartouche LaunchBox rangée en support, titre
  collé « MySims », tranche ScreenScraper de 3 Ko, images servies par
  `mediaJeu.php` prises pour un autre produit) ne changeait que les fiches
  rafraîchies à la main ensuite : Pet Hospitals ou Les Sims 2 : Animaux
  restaient sans cartouche alors que le code savait la trouver. Rafraîchir
  ou corriger en base au cas par cas est éphémère et ne passe pas à l'échelle.
- **Décision** :
  1. `ENRICHMENT_REVISION` (`src/core/enrich/enrichmentRevision.ts`) numérote
     les règles d'enrichissement ; on l'incrémente, avec une ligne de
     journal, dès qu'un changement modifie ce qu'un enrichissement enregistre.
  2. Chaque enregistrement de fiche écrit sa révision
     (`Metadata.enrichmentRevision`).
  3. Le worker qui traite `metadataRefresh` balaie les fiches d'une révision
     plus ancienne (ou nulle) et les rafraîchit comme le bouton
     « Rafraîchir » : choix de l'utilisateur gardés, rien de réinitialisé,
     image affichée conservée jusqu'au nouvel enregistrement. Lots de 5 toutes
     les 5 min, seulement quand aucun rafraîchissement n'attend
     (`PLACARR_ENRICHMENT_SWEEP`, `PLACARR_ENRICHMENT_SWEEP_MS`).
- **Conséquences** : un correctif de règle + une incrémentation suffisent ;
  toute la collection suit, sans script ni retouche en base. Les caches de
  provider gardent leur propre version (ScreenScraper `v5`, codes-barres
  `BARCODE_CACHE_VERSION`) : les incrémenter avec la révision quand leur
  sortie change, sinon le balayage relirait l'ancien résultat. Coût : environ
  60 fiches à l'heure, la collection entière en une à deux journées après une
  incrémentation.
- **Alternatives écartées** : réinitialiser les fiches (perd les choix et
  l'historique des sources) ; corriger les lignes en base (éphémère, à refaire
  à chaque règle) ; rafraîchir toute la collection d'un coup (sature la file
  et les quotas des sources).

## ADR-031 — Le code produit, identifiant partagé des jeux

- **Date** : 2026-12-01
- **Statut** : Accepté
- **Contexte** : un même jeu porte un nom différent par pays (« Alexandra
  Ledermann 2 », « Pippa Funnell 2 », « Petz: Horsez 2 ») ; chaque catalogue
  n'en connaît qu'un. Il a fallu quatre correctifs de rapprochement de titres
  pour que LaunchBox retrouve ce jeu. Or la sortie a un identifiant imprimé
  sur la boîte et la cartouche, le code produit (`NTR-YHZP-EUR` → `YHZP`),
  que plusieurs sources ouvertes connaissent : GameTDB (titres de chaque
  langue), No-Intro via libretro-database, OGDB (code-barres → numéro de
  série), Redump (code-barres → disque).
- **Décision** :
  1. `externalIds.productCode` est un espace d'identifiants partagé, comme
     `imdb`. Format canonique et lecture du contexte :
     `providers/shared/productCode.ts` ; le core ne l'interprète pas.
  2. Une source qui connaît le code l'écrit ; une source qui sait chercher
     par code le lit en premier (sortie exacte), avant tout titre.
  3. Même identifiant = même objet (`core/enrich/sharedExternalIdentity.ts`) :
     un résultat qui partage une valeur d'`externalIds` avec un résultat
     aligné est retenu même si son titre diffère.
  4. Les catalogues locaux s'enseignent entre eux dans la passe locale (deux
     tours au plus, sans réseau) avant les sources en ligne ; un identifiant
     partagé appris relance les catalogues locaux muets, un titre appris
     relance aussi les sources en ligne.
- **Conséquences** : le rapprochement d'un jeu passe par un identifiant
  attesté au lieu de déductions de titres ; les catalogues locaux répondent en
  quelques millisecondes. Clés propres à une source (id d'enregistrement)
  exclues des relances : elles ne servent à aucune autre source.
- **Alternatives écartées** : une table d'équivalences de titres écrite à la
  main (liste globale, interdite) ; faire appeler un provider par un autre
  (silos et couplage) ; relancer les sources en ligne sur tout identifiant
  appris (un IMDb appris à chaque film coûterait une passe réseau de plus).

## ADR-032 — Un code-barres manquant n'est posé que confirmé et vendu sur le marché

- **Date** : 2026-12-01
- **Statut** : Accepté
- **Contexte** : beaucoup d'objets sont ajoutés sans code-barres (36 jeux DS
  sur 61). Un même jeu a plusieurs codes (pays, rééditions) et les bases
  communautaires contiennent des codes mal saisis. Un premier essai qui
  retenait le seul code « même jeu, même plateforme, deux sources » a posé
  4 codes faux sur 10 : un autre jeu sur PC, l'édition américaine de My Sims
  pour une boîte française, deux codes fantaisistes d'iCollect (pourtant
  valides au chiffre de contrôle).
- **Décision** :
  1. Les sources proposent des **candidats**, comme faits `barcode-candidate`
     avec leur source : chaque code qu'une source retenue donne pour le jeu
     pendant l'enrichissement, et les codes trouvés par titre dans l'index
     local iCollect. Les codes contradictoires restent tous candidats : c'est
     ce qui bloque un mauvais choix (WarioWare : `045496462048` européen
     contre `0045496735180` américain, vendu aussi sur des sites français).
  2. Après l'enrichissement (`core/collect/barcodeFill.ts`), chaque candidat
     au chiffre de contrôle valide passe par l'identification par
     code-barres, **sans indice de plateforme** (sinon la confirmation tourne
     en rond), et doit identifier le même jeu, sur la même plateforme
     attestée, avec au moins deux sources.
  3. Il doit en plus être **vendu sur le marché de l'utilisateur** : une
     source qui cote des produits (`price`) dans sa langue l'a trouvé. Une
     base mondiale (titres régionaux d'un jeu) n'atteste pas l'édition d'une
     boîte.
  4. Posé seulement s'il est le seul dans ce cas ; sinon rien. Jamais
     par-dessus une saisie (écriture conditionnelle).
- **Conséquences** : essai sur 10 jeux DS, 3 codes posés, aucun faux connu ;
  les autres restent vides (plusieurs éditions françaises, ou aucune vue
  par une source française). Une identification non encore en cache coûte
  une à deux minutes par candidat : étape en arrière-plan, après la mise en
  file des prix, qui sont relancés si un code est posé.
- **Alternatives écartées** : départager par préfixe GS1 (les boîtes
  Nintendo Europe portent un préfixe américain) ; poser le code le mieux
  noté (faux positifs confiants) ; demander une confirmation manuelle pour
  tout (reste possible pour les cas ambigus, en complément).
- **Suivi (2026-12-03)** : un second chemin écrivait encore le code de la
  fiche fusionnée dans l'objet dès que le titre s'alignait
  (`syncItemAfterMetadataStore`) : Naruto 37 a reçu l'ISBN allemand trouvé
  par Google Books au titre seul. Supprimé : `core/collect/barcodeFill.ts`
  est le seul à poser un code découvert, pour tous les types d'étagère.

## ADR-033 — Une même présentation d'objet pour toutes les étagères

- **Date** : 2026-12-02
- **Statut** : Accepté
- **Contexte** : chaque type d'étagère s'affichait à sa façon. Sur l'étagère,
  un exemplaire loose montrait selon les cas son disque, l'image brute de sa
  cartouche (étiquette seule ou photo, cadrées différemment selon la source)
  ou sa boîte ; sur la fiche, les jeux ont un boîtier, un disque ou une
  cartouche 3D qu'on tourne, les cartes une carte qu'on retourne, les autres
  types une image plate. La cartouche DS dessinée (coque + étiquette, même
  géométrie sur l'étagère et en 3D, `core/render/cartridgeGeometry.ts`) a
  fixé le modèle à suivre partout.
- **Décision** : pour **tous** les types (jeux, films, musique, livres, jeux
  de société, matériel, jouets, cartes), trois règles :
  1. **Tuile d'étagère** : un exemplaire **loose** montre la **maquette de
     son support** — disque, cartouche, carte de jeu, console nue… dessinée
     par l'app (forme du support + art de l'objet posé dessus), jamais une
     photo brute ni la boîte ; sinon l'**affiche** (la jaquette choisie).
  2. **Fiche** : à l'ouverture, l'objet est en **vue 3D au repos** (léger
     balancement, `idleSway`) — boîtier, disque, cartouche, carte… selon ce
     qu'est l'exemplaire (loose : son support ; complet : sa boîte).
  3. **Clic sur la vue au repos** : **zoom plein écran**, où l'on fait
     tourner l'objet (même composant, mode visionneuse).
     La maquette d'étagère et la vue 3D de la fiche partagent **une seule**
     géométrie par support (forme, zone d'art, cadrage) : la tuile est la face
     2D de l'objet 3D, pas un rendu à part. Le choix du support suit les
     règles communes (`isLooseDiscShelfPresentation`,
     `isLooseCartridgeShelfPresentation`, `platformRetailMedia`), jamais un
     test par type écrit dans un écran.
- **Conséquences** :
  - Un nouveau type, support ou plateforme n'est « fait » que s'il a ses
    trois états : maquette loose, vue 3D au repos, plein écran. Les écarts
    connus sont suivis au backlog (§ « Présentation d'objet »).
  - Pas de WebGL par tuile (limite d'une quinzaine de contextes par page) :
    la tuile dessine la face en 2D avec la géométrie partagée ; le modèle 3D
    vit sur la fiche.
  - Une image source n'est jamais affichée brute sur un support : étiquette
    seule ou photo entière sont recadrées sur la zone d'art du support
    (`cartridgeLabelCrop`, `cropPlacement`), comme les marges d'une affiche
    (`imageMargins`).
  - Un type qui a son propre objet le déclare dans son profil
    (`CONTENT_TYPE_PROFILES[type].objectForm`, `contentObjectForm`) : `book`
    pour les livres (`Book3D`, géométrie `core/render/bookGeometry.ts`) ;
    aucun écran ne teste le type.
  - L'étiquette de tranche d'une cartouche (genre `cartEnd`, rôle
    `cart-end-<région>`) n'est jamais une face ni la tranche d'une boîte ;
    un modèle qui a un dessus étiqueté le déclare (`endLabel`) et la photo
    du dessus y est recadrée sur son étiquette (`endLabelCrop`, sans
    déformation : `cartridgeEndLabelSize`). Elle suit la variante de
    la face affichée (`resolveCartridgeEnd`).
  - Tests qui encodent les règles : `opticalDisc.test.ts` (quel support pour
    quel exemplaire), `cartridgeGeometry.test.ts`, `media.test.ts`
    (`coverFaceFit`, affiche d'un loose).
- **Alternatives écartées** : afficher la meilleure photo du support telle
  quelle (cadrages incohérents d'une source à l'autre, c'était l'état
  d'avant) ; un modèle 3D WebGL dans chaque tuile (trop de contextes, trop
  lourd sur une grille de milliers d'objets) ; une présentation propre à
  chaque type (c'est la divergence qu'on corrige).

## ADR-034 — Fallback Byparr opt-in pour les POST de recherche en lecture seule

- **Date** : 2026-12-03
- **Statut** : Accepté
- **Contexte** : certaines recherches de catalogue légitimes utilisent un POST
  en lecture seule (Blu-ray.com, `/search/quicksearch.php`). Le fallback Byparr
  existant ne rejouait que les GET, même après un 403 ou une page de challenge.
- **Décision** : ajouter un helper distinct qui retente par Byparr uniquement
  les POST dont l'appelant déclare explicitement le caractère lecture seule.
  Les en-têtes et le corps encodé sont transmis sans transformation. Aucun
  rejeu POST générique ou implicite n'est ajouté au client HTTP partagé. Le
  fallback GET d'ADR-027 reste inchangé.
- **Conséquences** : seuls les providers utilisant ce helper acceptent le
  rejeu ; les POST mutateurs et les autres méthodes restent exclus. Les tests
  `scrapeFetch.test.ts` et `flareSolverr.test.ts` vérifient le déclenchement
  sur blocage et la conservation du corps et des en-têtes.
- **Alternatives écartées** : rejouer tout POST bloqué (risque d'effet de bord
  sur une mutation) ; convertir la recherche du site en GET (le formulaire
  public observé utilise un POST).

## ADR-035 — Un disque sous coque se montre comme sa coque, un disque nu reste en CSS

- **Date** : 2026-12-03
- **Statut** : Accepté
- **Contexte** : depuis le 2026-12-03, chaque plateforme à cartouche a un
  modèle 3D GLB (`core/render/cartridgeModels.ts`) dont la tuile d'étagère
  reprend la géométrie (ADR-033). La PSP restait montrée en disque nu : son
  UMD est pourtant un disque enfermé dans une coque avec une étiquette ronde
  à l'avant. Deux modèles libres ont été évalués : un CD (cylindre plat, la
  forme qu'a déjà `Disc3D`) et un UMD (matériaux « unlit », étiquette posée
  sur un disque interne caché par la coque).
- **Décision** :
  1. Une plateforme déclare `discInShell` (aujourd'hui la PSP) : ses images
     et formats restent ceux d'un disque optique (`opticalDiscMedia`,
     `resolveDiscFace`), mais sa copie loose se montre en **coque** —
     `isLooseShellShelfPresentation` (cartouches, cartes de jeu, disques sous
     coque ; nouveau nom de l'`isLooseCartridgeShelfPresentation` de
     l'ADR-033) au lieu de `isLooseDiscShelfPresentation`, tuile `CartridgeFace`
     et vue `Cartridge3D` avec la face du disque comme étiquette.
  2. Le modèle d'un support déclare la forme de son autocollant
     (`labelShape` : `rect`, `notched`, `round`), peut porter son étiquette
     sur un matériau sans texture (l'atlas est créé), et peut être éclairé
     (`shade`) quand le fichier ne livre que des aplats.
  3. Les disques nus (CD, DVD, Blu-ray, disques de jeux) restent dessinés en
     CSS par `Disc3D` : un disque est une forme simple que le modèle ne rend
     pas plus fidèle, et le CSS garde l'irisation qui suit le pointeur et la
     teinte par type (`opticalDiscBackRecipe`).
- **Conséquences** :
  - Ajouter un disque sous coque = poser `discInShell` sur la plateforme et
    une entrée dans `cartridgeModels` (avec ses crédits dans
    `public/models/cartridges/ATTRIBUTION.md`) ; aucun écran ne teste une
    plateforme.
  - `labelFrame` choisit la face de l'étiquette par le plus grand groupe de
    triangles coplanaires, la plus extérieure à aire égale (les deux faces
    d'une pastille partagent souvent l'UV).
  - Gardes : `opticalDisc.test.ts` (la PSP n'a jamais de tuile disque),
    `cartridgeModels.test.ts` (fichier crédité, tuile mesurée sur le
    modèle), `labelFrame.test.ts`.
- **Alternatives écartées** : remplacer `Disc3D` par le modèle GLB du CD
  (même forme, irisation perdue ou à refaire en shader) ; dessiner la coque
  UMD en CSS (contraire au choix des modèles réels pour les supports
  complexes) ; classer la PSP en `cartridgeMedia` (ses images et formats de
  disque seraient mal lus partout ailleurs).

## ADR-036 — Un challenge anti-bot n'exclut pas un provider

- **Date** : 2026-12-03
- **Statut** : Accepté
- **Contexte** : des notes de recherche et de backlog classaient des sources
  `skip` à cause d'un challenge Cloudflare/Turnstile ou d'une directive
  `robots.txt`, alors que l'application prend en charge Byparr/FlareSolverr.
  Les chemins réseau partagés couvrent les GET et téléchargements d'images ;
  les POST en lecture seule peuvent explicitement utiliser
  `fetchPostTextWithFlareFallback` (ADR-034).
- **Décision** :
  1. Un challenge ou `robots.txt` seul n'est jamais un motif d'exclusion ni
     de classement `skip`. Utiliser le fallback Byparr partagé lorsqu'il est
     configuré ; si l'accès échoue encore, consigner `recheck` et réexaminer
     la source après cooldown ou via un chemin pris en charge.
  2. Les recherches POST en lecture seule doivent opter explicitement pour le
     helper dédié. Ne jamais rejouer aveuglément une requête mutatrice.
  3. Évaluer séparément les droits, licences/conditions d'utilisation, la
     qualité des données, les faux positifs et l'indisponibilité réelle. Cette
     décision n'autorise pas à ignorer ces contraintes.
- **Conséquences** :
  - Les instructions d'intégration et de recherche de providers imposent le
    fallback partagé avant de conclure à un échec et distinguent `recheck`
    d'une exclusion définitive.
  - La limitation de débit et le circuit breaker restent en vigueur ; Byparr
    n'autorise pas à marteler une source.
  - Gardes de plomberie : `scrapeFetch.test.ts`, `challengeSolver.test.ts` et
    tests du helper POST en lecture seule.
- **Alternatives écartées** : conserver `skip` pour les sources protégées
  (rendrait le fallback inutilisable) ; rejouer automatiquement tous les POST
  (risque d'effets de bord).

## ADR-037 — L'intervalle d'une source s'applique requête par requête, pas recherche par recherche

- **Date** : 2026-12-04
- **Statut** : Accepté
- **Contexte** : une source qui scrape ou déclare `minRequestIntervalMs`
  n'avait qu'une place dans sa file d'enrichissement : une recherche entière
  (recherche, fiche, images, souvent via Byparr à ~5 s la page) bloquait
  toutes les autres. Mesuré le 2026-12-04 sur l'import des jeux
  (`[ProviderStats]`) : PriceCharting 22,5 s par recherche, RAWG 15 s,
  geedie 17 s, toutes à une place ; avec 6 jobs, le débit plafonnait à
  ~4 objets/min et la moitié des jobs touchaient leur budget de 90 s.
  L'intervalle documenté par une source est pourtant une contrainte **par
  requête**, et la politesse par host existe déjà (`hostLimiter`, profil
  `scrape` à 1 s).
- **Décision** :
  1. `minRequestIntervalMs` espace chaque requête vers les hosts de la
     source : la file exécute chaque recherche dans `runWithRequestPacing`,
     et `waitForHostSlot` applique le plus grand de l'intervalle déclaré et
     du profil du host.
  2. Une page demandée à Byparr sans essai direct (circuit ouvert,
     `skipDirect`) prend elle aussi son créneau vers le host visé.
  3. Une source qui scrape ou déclare un intervalle peut mener
     `PACED_PROVIDER_CONCURRENCY` (2) recherches à la fois ; seule une source
     `rateLimited` (quota serré, limite de threads) reste à une place.
     `maxConcurrentRequests` fixe toujours une valeur explicite.
- **Conséquences** :
  - La cadence reçue par chaque host ne monte pas : au plus une requête par
    intervalle, comme avant. Seules les attentes (navigateur, réseau) se
    chevauchent.
  - Une source dont la limite porte sur les recherches simultanées (et non
    sur la cadence) doit se déclarer `rateLimited` ou fixer
    `maxConcurrentRequests`.
  - Gardes : `providerQueue.test.ts` (forme de file, recherche sous
    l'intervalle de sa source), `hostLimiter.test.ts` (intervalle porté par
    le contexte), `scrapeFetch.test.ts` (créneau avant le solver).
- **Alternatives écartées** : relever `API_PROVIDER_CONCURRENCY` pour tout le
  monde (les sources scrape resteraient le goulot) ; plus de jobs worker
  (attendent tous la même file à une place) ; un intervalle par source plutôt
  que par host (une même source appelle plusieurs hosts, et deux sources
  peuvent partager un host — le host est ce que le site voit).

## ADR-038 — Un compte utilisateur se lie depuis l'admin, par un crochet du provider

- **Date** : 2026-12-04
- **Statut** : Accepté
- **Contexte** : eBay n'accorde `commerce.catalog.readonly` (recherche
  produit par EAN) qu'aux jetons utilisateur : le propriétaire du compte doit
  accepter une page de consentement, puis le jeton de renouvellement dure
  ~18 mois. Une commande `pnpm` a d'abord servi à lier le compte, mais
  `scripts/` reste réservé au dev : l'admin web et le worker sont la seule
  surface produit. Placarr n'a pas de domaine https, donc eBay ne peut pas
  rappeler l'application directement.
- **Décision** :
  1. `ProviderModule.accountLink` (`status`, `complete`) : un provider qui
     réserve une partie de son API à un compte lié le déclare ; le cœur ne
     nomme aucune source.
  2. L'admin (Providers, carte de la source) affiche l'état et la date
     d'expiration ; tant que le compte n'est pas lié, ou à moins de 60 jours
     de l'expiration, il propose la page de consentement et un champ où
     coller l'adresse d'arrivée, qui porte le code.
  3. Routes génériques `/api/admin/providers/[providerId]/account-link`
     (GET état, POST adresse d'arrivée), réservées à l'admin.
  4. Le jeton de renouvellement vit dans `Setting`, avec sa date et le
     paramètre de retour de la source ; le worker en tire ses jetons d'accès
     sans intervention, et un refus (`invalid_grant`) ne se redemande qu'une
     fois par jour.
- **Conséquences** : relier un compte se fait dans l'admin, pas au
  terminal. Tests : `src/app/api/admin/providers/[providerId]/account-link/route.test.ts`,
  `src/app/api/admin/providers/route.test.ts` (indicateur `accountLink`),
  `src/providers/commerce/ebay/accountLink.test.ts`.
- **Alternatives écartées** : la commande `pnpm ebay:link` (surface dev,
  refusée) ; un rappel direct d'eBay vers Placarr (exige un domaine https) ;
  un écran propre à eBay dans l'admin (le cœur nommerait une source).

## ADR-039 — Un host injoignable échoue vite et ne va pas au solver

- **Date** : 2026-12-04
- **Statut** : Accepté
- **Contexte** : trace d'un livre seul (« Trésors de Donald 3 ») : 40 s sur
  90 à attendre deux hosts qu'on ne joint pas depuis ce réseau, l'un dont le
  DNS ne répond pas (api.jikan.moe), l'autre qui ignore la connexion TCP
  (babelio.com). Le délai d'axios couvre toute la requête, donc chaque appel
  pendait jusqu'au garde-fou de la file (20 s), annulé en `ERR_CANCELED`,
  qui ne compte pas comme panne : aucun circuit ne s'ouvrait jamais. En
  profil `scrape`, le silence réseau renvoyait en plus la page à Byparr, qui
  passe par le même réseau. Le job dépassait ses 90 s et ne gardait rien.
- **Décision** :
  1. La couche HTTP borne l'établissement de la connexion (DNS + TCP + TLS)
     à 5 s par ses propres agents (`connectTimeout.ts`) ; au-delà, l'erreur
     porte le code `ECONNECTTIMEOUT`.
  2. « Host injoignable » = aucune réponse possible : `ENOTFOUND`,
     `EAI_AGAIN`, `ECONNREFUSED`, `EHOSTUNREACH`, `ENETUNREACH`,
     `ETIMEDOUT`, `ECONNECTTIMEOUT`. Une connexion coupée en route
     (`ECONNRESET`) ou un host lent (délai global) n'en sont pas.
  3. Un host injoignable n'est pas rejoué, et compte pour son circuit après
     5 échecs, profil `scrape` compris. Dans ce profil, rien d'autre ne
     compte ici : les blocages restent au circuit de `scrapeFetch`.
  4. `scrapeFetch` ne confie pas au solver la page d'un host injoignable.
- **Conséquences** : un host mort coûte 5 s, puis plus rien tant que son
  circuit est ouvert (paliers de `circuitBreaker`). Tests :
  `src/lib/http/connectTimeout.test.ts`, `httpClient.test.ts` (pas de
  rejeu, circuit en profil `scrape`), `scrapeFetch.test.ts` (pas de solver).
  Complète ADR-008 : la règle vit dans le transport, pas dans les providers.
- **Alternatives écartées** : baisser le délai global d'axios (couperait les
  sources lentes qui répondent) ; un délai par provider (le cœur et chaque
  source devraient connaître le réseau) ; compter les `ERR_CANCELED` du
  garde-fou (un job annulé n'est pas un host en panne).

## ADR-040 — Seuls les codes-barres de l'édition demandée circulent entre sources

- **Date** : 2026-12-04
- **Statut** : Accepté
- **Contexte** : trace de « Naruto 37 » (livre sans code-barres) : 95 s, dont
  l'essentiel à faire chercher par Byparr l'ISBN 978-3… de l'édition
  allemande. Google Books l'avait renvoyée (fait `language` = DE) ; son ISBN
  passait au bootstrap des boutiques et, via le MatchContext, devenait le
  `ctx.barcode` de toutes les sources suivantes. Bedetheque trouvait bien le
  tome 37 français puis le rejetait à juste titre (ISBN différent). Une fois
  fusionné dans la fiche, cet ISBN revenait à chaque rafraîchissement par la
  fiche en cache : l'erreur se reconduisait d'elle-même.
- **Décision** :
  1. Un résultat qui déclare son édition dans une langue (code ISO à deux
     lettres) autre que la langue préférée et que celle du titre demandé ne
     prête ni son ISBN au bootstrap ni ses entrées au MatchContext
     (`isOtherLanguageEdition`). Sans langue déclarée, rien n'est écarté.
  2. Le code-barres de la fiche en cache n'est jamais partagé : seul un
     résultat de la passe en cours découvre un code. Un code confirmé est
     déjà celui de l'objet.
- **Conséquences** : la règle vit dans le cœur (`fetch.ts`,
  `metadataFetchGating.ts`), aucune source n'est nommée ; une source qui
  connaît la langue de ses éditions gagne à la déclarer en fait `language`.
  Tests : `fetch.test.ts` (fiche en cache, édition DE),
  `metadataFetchGating.isbnBootstrap.test.ts`.
- **Alternatives écartées** : déduire la langue du préfixe d'ISBN (978-2…)
  — un groupe d'enregistrement n'est pas une langue (Belgique, Suisse,
  Canada) ; filtrer la langue dans chaque provider (logique d'app dans une
  source) ; ne jamais partager les codes découverts (perd le cas utile où une
  source francophone donne l'ISBN que les boutiques attendent).

## ADR-041 — Les sources suggèrent des visuels pour toute étagère

- **Date** : 2026-12-06
- **Statut** : Accepté
- **Contexte** : le sélecteur d'images des étagères était limité aux logos de
  plateformes de jeux (`platformArt`). Le contrat doit permettre à différentes
  sources de proposer des visuels adaptés à différents types d'étagères.
- **Décision** :
  1. Le contrat devient `shelfArt` / `suggestShelfArt` et reçoit le nom et le
     type de l'étagère, ainsi que la clé de plateforme canonique si le cœur en
     reconnaît une.
  2. Le cœur interroge toutes les sources déclarant ce hook, fusionne sans
     doublon d'URL et ne contient aucune règle propre à une source.
  3. Chaque provider possède sa règle de rattachement et ne propose que des
     visuels adaptés au contexte de l'étagère.
  4. Le choix reste explicite : aucune image n'est importée automatiquement ;
     le clic crée la copie locale et affiche le lien de provenance pendant le
     choix.
- **Conséquences** : le sélecteur et son endpoint servent toutes les catégories
  d'étagères ; un nouveau catalogue d'images peut s'ajouter sans branche dans
  le cœur. iiDB fournit actuellement les logos et icônes de plateformes.
  Tests : `core/catalog/shelfArt.test.ts`,
  `core/enrich/storage.test.ts` (URL d'origine).
- **Alternatives écartées** : garder un contrat plateforme puis ajouter des
  exceptions propres aux sources dans l'agrégateur (mélange la logique source
  et cœur). Les sources dont les visuels ne conviennent pas au rendu restent
  hors de `shelfArt`.

## ADR-042 — Couverture choisie par l'accord visuel des sources, image partagée écartée

- **Date** : 2026-12-06
- **Statut** : Accepté
- **Contexte** : des sources rangent sous un objet une image qui n'est pas sa
  couverture. Sur « Super Picsou Géant 10 », booknode donnait une planche
  intérieure et la couverture d'un autre livre (« Noces de sang », rangée sous
  8 objets ou plus) ; un même lien babelio était attaché aux n°101, 102, 104,
  107 et 110. Un détecteur de planche (gouttières, cases) a été mesuré : rappel
  de 51 sur 135, et il manque la planche réelle. Les distances dHash entre
  sources forment un continuum (0 à 42 ; Naruto 02 Kana / édition
  indonésienne à 20, les intrus de SPG 10 à 29 et 33) : aucun seuil fixe ne
  sépare « autre édition » et « autre image ».
- **Décision** :
  1. Chaque pièce jointe image locale porte son empreinte perceptuelle
     (`Attachment.perceptualHash`, dHash 64 bits). Deux images sont la même à
     une distance de Hamming ≤ 8 (`PERCEPTUAL_DUPLICATE_MAX_DISTANCE`).
  2. **Image partagée** : une couverture (hors choix de l'utilisateur) dont la
     même image — empreinte proche, ou URL identique pour une image distante
     jamais téléchargée — est la couverture d'un autre objet de même type
     d'étagère au titre incompatible (autre numéro, autre série) est marquée
     (`Attachment.sharedWith` = nom de l'autre objet). Elle reste en galerie,
     classée en dernier, et n'est jamais couverture, fond ni Affiche : la
     ligne marquée est la preuve que les autres objets retrouvent à leur
     relance, quel que soit l'ordre des relances. Une couverture sur laquelle
     deux sources de l'objet s'accordent n'est pas marquée (c'est l'autre
     objet qui porte une image étrangère). Les cartes (`printKey`) en sont
     exclues : leurs réimpressions partagent légitimement l'illustration.
  3. **Accord des sources** : quand deux sources distinctes donnent la même
     couverture, une couverture d'une autre source qui ne ressemble à aucune
     image de l'accord passe après elles dans `rankCoversForDisplay`. Rien
     n'est retiré, sans accord personne n'est jugé, le choix de l'utilisateur
     n'est jamais déclassé ; seules les images de type `cover` votent.
  4. Une Affiche en `coverMode = auto` suit le nouveau choix du moteur après
     une relance, sans recherche de jumeau visuel dans la galerie ; quand le
     moteur n'a plus aucune couverture, elle se vide.
  5. Le marquage s'applique à la galerie finale (après la préservation des
     sources absentes de la relance) ; l'image principale de la fiche
     (`imageUrl` de la source) ne reprend pas une image marquée.
- **Conséquences** : décision fondée sur les données des sources, sans liste de
  sources ni seuil propre à un objet. Une première version retirait l'image
  partagée : la preuve disparaissait avec elle et le dernier objet à la porter
  la gardait ; la marque la rend durable. Les images distantes sans empreinte
  ne votent pas. Tests : `coverConsensus.test.ts`,
  `sharedImageGuard.test.ts` (empreintes réelles), `syncItemAfterMetadataStore.test.ts`.
- **Alternatives écartées** : détecteur de planche par gouttières (rappel
  insuffisant, heuristique) ; seuil de distance fixe entre sources (le
  continuum mélange éditions et intrus) ; liste de sources peu fiables
  (privilège interdit par le cœur).

## ADR-043 — Logos d'étagère Wikidata vérifiés par fichier

- **Date** : 2026-12-06
- **Statut** : Accepté
- **Contexte** : le contrat `shelfArt` permet à plusieurs sources de proposer
  un visuel, mais P154 référence des images Commons dont les licences et la
  transparence varient fichier par fichier. Un logo opaque ne répond pas au
  besoin de composition des étagères ; la licence CC0 de Wikidata ne couvre
  pas automatiquement les fichiers Commons.
- **Décision** :
  1. Wikidata peut proposer P154 uniquement pour une entité dont le libellé
     correspond exactement (accents et ponctuation normalisés) au nom de
     l'étagère.
  2. Commons doit déclarer une licence explicite de domaine public, CC0,
     CC BY ou CC BY-SA. Les licences inconnues, non commerciales (NC) et sans
     œuvres dérivées (ND) sont refusées.
  3. La vignette réellement servie est décodée et n'est proposée que si elle
     possède une transparence visible. L'extension du fichier ne suffit pas.
  4. Le choix reste manuel ; la fiche Commons, l'auteur et la licence déclarée
     accompagnent la suggestion. Logopedia reste une piste de recherche
     manuelle tant que les droits et un mode d'accès adaptés ne sont pas
     établis.
- **Conséquences** : le filtre vit dans le provider Wikidata, pas dans
  l'agrégateur `shelfArt`. Les champs licence sont facultatifs dans le contrat
  générique. Tests : `providers/wikidata/shelfArt.test.ts`,
  `remoteImageProxyHosts.test.ts`.
- **Alternatives écartées** : importer tout fichier P154 (aucune garantie
  d'alpha ou de droits) ; déduire la licence de l'image de celle de Wikidata ;
  automatiser l'ingestion Logopedia sans licence ni contrat de réutilisation
  vérifiés.

## ADR-044 — Catalogue d’images admin organisé par familles

- **Date** : 2026-12-06
- **Statut** : Accepté
- **Remplacé en partie** : le point 4 l'est par l'ADR-054 (2026-12-17).
- **Contexte** : le Catalogue admin doit rendre visibles les images de cartes,
  de jeux et les logos sans mélanger leurs modèles ni télécharger des corpus
  volumineux. L’index LaunchBox local contient 1 366 670 images, dont 145 799
  « Clear Logo ».
- **Décision** :
  1. Le Catalogue expose des vues distinctes « TCG » (nommée
     « Cartes et SKU » jusqu’au 16 décembre 2026), « Jeux » et
     « Logos » (« Logos d’étagère » jusqu’au 16 décembre 2026). D’autres familles seront ajoutées quand elles ont
     une source et un catalogue d’images adaptés.
  2. La vue Jeux lit l’index SQLite LaunchBox existant, filtre par type d’image
     et recherche les titres et alias via FTS ; elle est paginée et les images
     distantes ne sont chargées que pour les tuiles affichées. Aucun lot
     d’images n’est copié dans `data/`.
  3. No-Intro reste exclu des vues d’images : son DAT fournit des identifiants
     et des métadonnées, pas des assets.
  4. Les « Clear Logo » LaunchBox sont visibles dans la vue Jeux, mais ne
     deviennent pas automatiquement des suggestions `shelfArt` : la licence
     de réutilisation et la transparence doivent être vérifiées avant ce
     branchement.
- **Conséquences** : la vue LaunchBox réutilise le corpus local et n’a besoin
  ni d’un téléchargement additionnel ni d’un cache d’images ; la navigation
  admin sépare les images par usage. Tests :
  `providers/launchbox/catalogue.test.ts`.
- **Alternatives écartées** : télécharger les 1,3 M d’images pour le
  catalogue ; traiter le DAT No-Intro comme une source d’images ; proposer
  tous les logos LaunchBox à une étagère sans vérification fichier par fichier.

## ADR-045 — Classer les index du Catalogue par types déclarés

- **Date** : 2026-12-06
- **Statut** : Accepté
- **Contexte** : le panneau « Cartes et SKU » regroupait tous les corpus sans
  pack TCG reconnu, y compris les index LaunchBox et No-Intro. Le type du
  contenu est déjà déclaré par chaque provider, contrairement à un classement
  déduit de son identifiant ou de son nom.
- **Décision** : les vues Cartes et Jeux filtrent les corpus sur les types
  déclarés `tcg` et `games`. La capacité `shelfArt` ne retire pas un corpus de
  la vue Jeux lorsque son type déclaré inclut `games` : un même provider peut
  alimenter l’index de jeux et proposer des logos d’étagère. Les autres types
  pourront recevoir leur propre vue ultérieurement.
- **Conséquences** : la route des corpus admin expose les types et capacités
  déclarés ; le client les utilise pour séparer les vues sans branche par
  provider. Le test `lib/client/catalogueCorpora.test.ts` verrouille les
  groupes Cartes/Jeux, y compris les corpus `games` qui déclarent `shelfArt`.
- **Alternatives écartées** : listes codées en dur de providers par vue ;
  déduire le type depuis `dataPack`, qui ne décrit pas le contrat de contenu.

## ADR-046 — L’aperçu d’images suit le catalogue sélectionné

- **Date** : 2026-12-06
- **Statut** : Remplacé par ADR-047
- **Contexte** : dans la vue Jeux, l’aperçu LaunchBox restait affiché même après
  la sélection d’un autre index, ce qui associait les images à la mauvaise
  source.
- **Décision** : un catalogue local peut déclarer un hook optionnel
  `imageGallery`. L’admin affiche et interroge uniquement la galerie du corpus
  sélectionné ; un corpus sans galerie déclare son absence, sans retomber sur
  les images d’une autre source.
- **Conséquences** : la route admin commune appelle le hook du provider
  sélectionné et renvoie un format d’images partagé. LaunchBox adapte son
  index local à ce format. Les tests `providers/launchbox/catalogue.test.ts`
  verrouillent l’adaptateur.
- **Alternatives écartées** : toujours afficher la galerie LaunchBox ;
  sélectionner une galerie par `providerId` dans l’interface.

## ADR-047 — Un aperçu adapté à chaque corpus de jeux

- **Date** : 2026-12-06
- **Statut** : Accepté
- **Contexte** : les catalogues de jeux n’exposent pas tous des images : certains
  indexent des jaquettes, d’autres des entrées DAT ou des codes-barres. Une
  galerie réservée à LaunchBox ne permet ni d’inspecter le corpus sélectionné,
  ni de comprendre ce que contiennent les autres sources.
- **Décision** : chaque corpus présenté dans la vue Jeux déclare le hook
  `catalog.preview`. Celui-ci renvoie une page commune d’entrées recherchables,
  paginées, filtrables si la source le permet, et dont l’image est facultative.
  La vue appelle exclusivement l’aperçu du corpus sélectionné ; les index sans
  visuels affichent leurs données textuelles sans emprunter les images d’une
  autre source.
- **Conséquences** : la garde
  `core/catalog/catalogProviderContract.test.ts` exige un aperçu pour chaque
  provider catalogue de type `games`. Les adaptateurs restent dans leur
  provider, tandis que le composant admin consomme le contrat partagé.
- **Alternatives écartées** : une galerie LaunchBox globale ; cacher les
  catalogues sans jaquettes ; coder les identifiants de providers dans
  l’interface.

## ADR-048 — Un moteur de présentation unique pour tous les objets

- **Date** : 2026-12-09
- **Statut** : Accepté
- **Contexte** : l'ADR-033 a fixé les trois états d'un objet (tuile, vue au
  repos, plein écran), mais chaque écran et chaque support les implémentent à
  leur façon. Trois arbres de décision séparés disent ce qu'est un objet : la
  miniature (`ItemCard`), la fiche (`useItemObjectPresentation`) et le zoom
  (page de la fiche). Ils divergent : un disque loose peut montrer une image
  sur l'étagère et une autre sur la fiche ; un jeu loose sans image a une
  cartouche dessinée sur la fiche et rien sur l'étagère. Cinq composants
  (`CaseBox3D`, `Book3D`, `Cartridge3D`, `Disc3D`, `FlippableCard`) ont chacun
  leurs props, leurs faces (le livre n'a pas de tranche haute) et leurs gestes.
  Le choix CSS / WebGL, le pool de contextes WebGL, le brillant maison
  (`flare`) et le sachet scellé n'existent que pour les cartes ; le dessous
  irisé des disques est à part. Plan détaillé et relevé :
  `docs/backlog/2026-12-09-moteur-presentation-objets.md`.
- **Décision** : tous les types d'objets passent par un même moteur en cinq
  couches, et sont traités de la même manière.
  1. **Description** : une fonction pure, `describeObject`, dit ce qu'est
     l'objet — son support (choisi par les règles de l'ADR-033), ses faces
     déclarées par le support (avant, dos, tranche côté, tranche haute,
     étiquette, dessous…), chacune avec son image (choix de l'utilisateur >
     meilleure source > repli dessiné du support), son recadrage et sa
     finition, son emballage, son orientation. C'est la seule source de vérité
     de tous les écrans.
  2. **Géométrie** : une par support, partagée par tous les rendus et modes.
  3. **Rendus** : aplati statique, CSS 3D, WebGL ; chaque support déclare ceux
     qu'il sait faire (l'ADR-035 reste la règle pour les disques). Les
     **finitions** (foil avec masques, vernis, optique, brillant maison) sont
     des couches posées par le rendu, les packs de fidélité de chaque jeu
     restant derrière `EffectPackModule` (ADR-005). L'**emballage** (sachet
     scellé) est une enveloppe d'objet, pas une finition.
  4. **Modes et budget** : un seul composant, `PhysicalObject`, avec ses modes
     (miniature, liste, repos, zoom, aperçu), sert partout. Un ordonnanceur
     choisit le rendu selon le plafond du mode, les capacités de l'appareil, la
     place dans le pool WebGL, la mémoire, la préférence de l'utilisateur et la
     visibilité ; aucun écran ne choisit lui-même un rendu.
  5. **Mouvements** : une couche commune (balancement, inclinaison, rotation,
     retournement, ouverture) sur une seule horloge.
  6. **Édition** : la fenêtre d'édition génère un onglet par face déclarée.
  7. **Données** : les choix de l'utilisateur sont stockés par face dans
     `Item.faces` (JSON `{ back, spine, top, end, front }`, chaque entrée
     `{ url?, fingerprint? }`), lu et écrit par `core/collect/itemFaces.ts`
     seulement. Introduit avec la tranche haute du livre (migration
     `20261210100000_item_faces`, qui y copie `backImageUrl`,
     `spineImageUrl` et `cartTopImageUrl` ; ces colonnes restent figées, plus
     lues ni écrites, jusqu'à leur suppression par une migration à part). L'empreinte
     lue sur la face avant affichée y est enregistrée quand sa pièce jointe
     n'en a pas (E7).
- **Conséquences** :
  - La miniature est l'aplati de la même description que la fiche : étagère,
    repos et zoom montrent le même objet.
  - Comportements, capacités et budget de rendu sont les mêmes pour tous les
    types ; une amélioration du moteur profite à tous ; un nouveau type est une
    déclaration (support, faces, replis, rendus), « fait » avec ses trois états
    (ADR-033 étendue).
  - Gardes prévues : test du registre (face avant présente, repli pour chaque
    face, onglets d'édition = faces éditables) ; règle de lint interdisant les
    composants de rendu hors du moteur.
  - Migration par étapes livrables seules, chacune vérifiée dans
    l'application (plan § 5).
- **Alternatives écartées** : garder un composant et des règles par support
  (la divergence que l'ADR-033 voulait corriger, reproduite à chaque support) ;
  tout en WebGL (la miniature ne peut pas porter un contexte par tuile, et
  l'ADR-035 garde le CSS là où un modèle n'apporte rien) ; faire du sachet une
  finition (il change la forme et les marges de l'objet, pas l'aspect d'une
  face).

## ADR-049 — Les packs de cartes historiques convergent vers l'index partagé, un pack à la fois

- **Date** : 2026-12-11
- **Statut** : Proposé (à valider par le propriétaire avant le pilote)
- **Contexte** : l'ADR-004 a choisi de factoriser par comportement et de
  faire migrer les packs peu à peu. Relevé du 11 décembre :
  - Les cinq packs historiques reprennent déjà l'essentiel des briques
    communes : pipeline et étapes du catalogue, sets, faces disque,
    produits scellés, recherche SQL du catalogue.
    - `narutocarddass` : 39 000 lignes ;
    - `pokemon/live` : 12 400 ;
    - `lorcanatcg` : 8 900 ;
    - `dbsfw` : 7 400 ;
    - `dbscg` : 4 600.
  - Ce qu'ils gardent en propre :
    - leur magasin d'index SQLite, avec son schéma maison
      (`DBS_CG_SCHEMA_VERSION`, tables de tirages, titres et assets), en
      double de `LocalPrintsIndex` : `indexStore.ts` de `narutocarddass`
      (1 320 lignes), `lorcanatcg` (1 173), `dbscg` (527) et `dbsfw` (459),
      soit 3 479 lignes. `pokemon/live` écrit le sien depuis sa chaîne
      (`printSearch.ts`, `pipeline/rebuildCardsIndex.ts`) ;
    - leur câblage de module, au lieu de `createLocalTcgLine`.
  - Seules trois lignes Naruto récentes passent par la fabrique. Chaque
    correction de l'index ou de la recherche se fait donc une fois dans
    `localPrintsIndex`, puis à la main dans cinq copies, ou pas du tout.
- **Décision** :
  1. **Ce qui converge** : l'index de tirages (`LocalPrintsIndex` :
     schéma, écriture par `printInstallBatch`, recherche, navigation) et le
     câblage du module (`createLocalTcgLine`). Un pack converti n'a plus
     d'`indexStore.ts`.
  2. **Ce qui reste au pack** (ADR-004) :
     - le savoir du jeu : scrape, parse, `fetchFaces`, documents curatés ;
     - les ledgers Naruto ;
     - la chaîne Unity de Pokémon Live ;
     - les effets foil (ADR-005).
  3. **La fabrique n'apprend un comportement que s'il sert à deux packs au
     moins.** Les candidats déjà vus sont les variantes de tirage, les
     langues de face par set et les dos par set ; ils sont ajoutés au
     contrat, pas recopiés.
  4. **Un pack à la fois, sous garde d'équivalence.** Avant la conversion,
     on enregistre l'export `cards-index` et la liste des sets du pack
     depuis `data/`, en lecture seule. Après une Sync du pack converti, les
     deux sorties doivent être identiques, à l'ordre près. Tout écart est
     expliqué dans le commit ou corrigé.
  5. **Pilote : `dbscg`**, le plus petit, qui partage déjà ses briques
     avec `dbsfw`. Puis `dbsfw`, `lorcanatcg`, `pokemon/live`, et
     `narutocarddass` en dernier.
- **Conséquences** :
  - Une correction d'index ou de recherche profite à toutes les lignes.
  - Il reste environ 3 500 lignes d'index en double à retirer, plus
    l'index de `pokemon/live`.
  - Chaque conversion demande une Sync du pack depuis l'admin, qui
    reconstruit son index dans `data/` (re-dérivable, ADR-006). Cette Sync
    est lancée par le propriétaire, pas par une session.
  - Gardes à poser avec le pilote :
    - un test d'équivalence de l'export par pack converti ;
    - une règle qui refuse un nouvel `indexStore.ts` sous `src/providers/`
      hors des packs encore listés comme historiques.
- **Alternatives écartées** :
  - **La méga-fabrique `createCardPack`** : déjà écartée par l'ADR-004, la
    connaissance du jeu ne se factorise pas.
  - **Tout convertir d'un coup** : cinq index à reconstruire et à comparer
    en même temps ; un écart ne dirait plus d'où il vient.
  - **Garder les copies et reporter les corrections à la main** : c'est
    l'état actuel, et les corrections ne sont pas reportées.

## ADR-050 — Le hub Catalogue se dérive de ce que les providers annoncent

- **Date** : 2026-12-15
- **Statut** : Accepté (principe posé par le propriétaire ; étape 1 livrée,
  étapes suivantes listées plus bas)
- **Contexte** : la règle du dépôt est que rien n'est nommé hors de son
  module : un provider s'annonce au core, le core ne connaît ni source ni
  jeu. Le hub Catalogue de l'admin y dérogeait. `lib/admin/cataloguePacks.ts`
  portait une table écrite à la main de 31 packs, trois unions
  d'identifiants (`CataloguePackId`, `CatalogueExtractTarget`,
  `CatalogueFranchiseId`) et une carte d'alias de 70 entrées. 33 fichiers en
  dépendaient, dont le core et 8 composants client. Ajouter une ligne TCG
  demandait d'éditer ce fichier central.
- **Décision** :
  1. **Le provider annonce son pack.** Le descripteur
     (`CataloguePackInfo`, contrat dans `src/types/cataloguePack.ts`) vit
     dans le dossier du provider (`cataloguePack.ts`) et se branche sur son
     module par `ProviderCatalogHooks.hubPacks`. Il porte aussi son rang
     (`hubOrder`) et ses alias (`aliases`). Données seules, sérialisables.
  2. **Le core dérive le hub du registre.** `core/catalog/registry.ts`
     déclare sa source à `core/catalog/cataloguePackStore.ts`, lue au premier
     appel. Aucune seconde liste de packs n'existe.
  3. **Les identifiants sont des chaînes.** Plus d'union à tenir à jour.
  4. **Le navigateur reçoit le hub du serveur**, il n'embarque pas les
     providers : le layout `app/admin` le fournit aux écrans d'admin, et
     `GET /api/catalogue/packs` au reste (scan).
  5. **Deux entrées pour lire le hub.**
     `lib/admin/cataloguePackQueries.ts` est sans dépendance serveur : c'est
     celle du code navigateur, des providers et des modules admin qu'un
     provider peut atteindre. `lib/admin/cataloguePacks.ts` charge d'abord le
     registre : c'est celle des routes, des scripts et des jobs. Un provider
     ne doit jamais atteindre le registre par ses imports (cycle).
  6. **Le serveur Next charge le registre au démarrage**
     (`src/instrumentation.ts`), pour qu'aucune route ne lise un hub vide.
- **Conséquences** :
  - Un nouveau pack de cartes = son dossier provider (avec son
    `cataloguePack.ts`), son entrée au registre, son import dans `effects`.
    Plus rien à éditer sous `lib/admin`.
  - Lire le hub avant toute annonce renvoie une liste vide et journalise un
    avertissement (`CatalogueHub`), une seule fois.
  - `src/instrumentation.ts` lit `process.env.NEXT_RUNTIME` en clair, seule
    forme que Next remplace à la compilation ; d'où une exception dans la
    règle de lint sur `process.env` et `NEXT_RUNTIME` dans les variables
    fournies par le runtime du garde `envExampleGuard`.
  - Le garde de cécité du core perd ses exceptions pour
    `lib/admin/cataloguePacks.ts`.
  - Garde de migration : `cataloguePacks.equivalence.json` figeait la table
    d'avant, et un test exigeait que le hub annoncé lui soit identique.
    Retiré le 15 décembre, les six étapes closes, pour qu'un nouveau pack
    n'ait pas à s'y inscrire ; restent trois invariants du hub (ids, rangs,
    alias et cibles d'extraction uniques).
- **Étape 2 (même jour)** : les crochets serveur d'un pack (page de
  navigation servie par son index, complétion d'une ligne, repli de l'index,
  face par tirage, regroupement d'identités, axe de langue) se déclarent sur
  le module par `ProviderCatalogHooks.hubHooks`
  (`src/types/cataloguePackHooks.ts`). Le registre les fournit à
  `core/catalog/cataloguePackHooksStore.ts`, que le moteur lit par pack.
  `lib/admin/catalogueBrowseRegistry.ts` et `cataloguePackHooks.ts`, qui
  importaient neuf providers par leur nom, sont supprimés.
- **Étape 3 (même jour)** : `lib/admin/catalogueCards.ts` n'importe plus
  aucun provider nommé. `buildCatalogueCardRows` et ses règles (canaux promo
  et prerelease, familles de sets, emprunt d'art entre tirages de même
  numéro, volumes japonais, numéros imprimés) n'étaient appelées en
  production que par Carddass : elles sont déplacées telles quelles dans
  `providers/naruto/narutocarddass/catalogueRows.ts`, sans crochet nouveau.
  Le seul besoin du moteur commun, rapprocher une recherche d'une référence
  de collection, passe par le crochet `collectorKey`. Équivalence vérifiée
  sur les données réelles : 80 combinaisons de pack, langue et filtre,
  sorties identiques avant et après. Garde posé :
  `lib/guards/adminProviderBlindnessGuard.test.ts`, liste qui rétrécit.
- **Étape 4 (même jour)** : `lib/admin/catalogueIdentityBrowse.ts`
  branchait sur sept packs pour lire leurs lignes d'identité et vider leurs
  caches (14 imports). Chaque pack qui tient son propre index déclare
  maintenant `identityRows` et `clearBrowseCache` dans ses crochets ; les
  autres passent par l'index partagé, comme avant. Équivalence vérifiée sur
  les données réelles : lignes d'identité identiques pour les 31 packs.
  Conséquence apprise en route : sans ses imports de providers, le moteur
  n'atteint plus le registre par ricochet. Lire les crochets avant le
  chargement du registre **lève une erreur** au lieu de rendre des résultats
  faux en silence, et le worker charge le registre à son démarrage comme le
  serveur Next (`scripts/backgroundWorker.ts`).
- **Étape 5 (même jour)** : prix, récits, anciens ids et extraction.
  - `priceLookupKey` (clé de prix d'un bundle Pokémon Live) et `listStories`
    (récits Carddass) sont des crochets du pack.
  - Les alias `naruto/ccg` / `naruto/en-ccg` deviennent le champ `legacyIds`
    du descripteur.
  - Le lanceur d'extraction n'a plus de `case` par cible : chaque pack
    déclare `runExtract`, et au besoin `extractPlan` (Lorcana, Pokémon) et
    `afterExtract` (Pokémon, à la place de l'union `postExtract`). Un test
    exige que tout pack du hub déclare `runExtract`.
- **Étape 6 (même jour)** : l'audit des écarts de foil. `foilGaps.ts`
  lisait lui-même les dumps Pokémon et Lorcana ; chaque pack qui a un rendu
  foil déclare maintenant `foilGapAudit` (ses entrées sur disque et ses
  écarts), et l'admin réunit les audits dans l'ordre du hub. Les mesures par
  jeu du rapport (`pokemonWebgl`, `pokemonCss`, `lorcanaCss`), que l'écran
  n'utilisait pas, deviennent `details[<pack>]`. Rapport identique avant et
  après, sur les données réelles et sur un dossier de données vide.
- **État** : `src/lib/admin` n'importe plus aucun provider nommé ; la liste
  du garde `adminProviderBlindnessGuard` est vide.
- **Alternatives écartées** :
  - **Une liste centrale qui importe le descripteur de chaque provider** :
    c'est encore nommer les providers hors du registre.
  - **Garder la table et n'en dériver que les unions** (état du 23 octobre) :
    le fichier central reste à éditer pour chaque pack.
  - **Importer le registre depuis le code navigateur** : il embarquerait
    tous les providers et leur code Node.

## ADR-051 — Chaque méthode de route déclare son niveau d'accès

- **Date** : 2026-12-15
- **Statut** : Accepté
- **Contexte** : la lecture est publique, l'écriture demande le propriétaire
  déverrouillé. 33 fichiers de routes passaient par `requireGuestOrHigher`,
  marquée dépréciée, qui devinait le niveau d'après la méthode HTTP : `GET`
  rendait un invité anonyme, le reste exigeait le propriétaire. Rien ne
  disait, à la lecture d'une route, qui avait le droit de l'appeler ; onze
  `GET` lisaient une session dont ils ne faisaient rien ; cinq tests
  affirmaient qu'un `GET` pouvait répondre 401, ce que l'aide ne produisait
  jamais.
- **Décision** : trois niveaux, déclarés en tête de chaque méthode
  (`lib/auth/session.ts`) :
  - `readSession()` — lecture publique, `GET` / `HEAD` seulement ; rend la
    session ou un invité anonyme, ne refuse jamais ;
  - `requireOwner()` — écriture ;
  - `requireAdmin()` — administration.
    Une route purement publique, qui n'a pas besoin de savoir qui lit, ne
    lit pas la session. `requireGuestOrHigher` est supprimée.
- **Conséquences** :
  - Garde `lib/guards/routeAccessGuard.test.ts` : toute méthode `POST`,
    `PUT`, `PATCH` ou `DELETE` appelle `requireOwner` ou `requireAdmin` ;
    aucune ne se contente de `readSession`. Deux exceptions déclarées avec
    leur raison : l'inscription, et le changement de mot de passe qui vérifie
    session et jeton sur place.
  - `GET /api/shelves/art`, réservé à qui peut modifier une étagère, passe
    par `requireOwner` : un visiteur sans session reçoit 401 au lieu de 403.
  - Les refus d'invité écrits à la main dans les méthodes d'écriture restent,
    en seconde barrière ; ils ne sont plus la seule.
  - Vérifié sans session sur le serveur de dev : lectures 200, écritures 401.
- **Alternatives écartées** :
  - **Une enveloppe `route({ access }, handler)`** : elle changerait la forme
    de 70 fichiers et de leurs tests pour le même verrou ; le garde suffit.
  - **Garder l'aide dépréciée** : le niveau d'accès reste implicite, et une
    route `GET` qui écrit passe pour une lecture.

## ADR-052 — Le corps JSON d'une route est validé par zod à la lecture

- **Date** : 2026-12-16
- **Statut** : Accepté
- **Contexte** : 26 fichiers de routes lisaient un corps JSON, un seul le
  validait par zod. Les autres triaient les champs à la main ou pas du tout :
  un corps illisible donnait une erreur 500 (ou passait pour un corps vide),
  un champ du mauvais type était ignoré en silence.
- **Décision** : une seule lecture, `readJsonBody(req, schema)`
  (`lib/http/requestBody.ts`), qui rend le corps validé ou la réponse 400 à
  renvoyer, sur le modèle de `requireOwner()`.
  - Le message est celui que le schéma déclare pour le champ fautif, sinon
    `Invalid request body` ; jamais le texte interne de zod. Réponse
    `{ error, field? }`, ou la forme que le client de la route lit déjà
    (`message`, `reason`) par l'option `errorBody`.
  - Un corps vide n'est accepté que si la route le déclare (`allowEmpty`).
  - Le schéma décrit ce que les clients envoient. Les valeurs de vocabulaire
    d'un objet (état, présence, motif) restent du texte : leurs lecteurs en
    connaissent les anciennes formes.
  - Les champs d'écriture d'un objet sont décrits une fois, dans
    `core/collect/itemWriteBody.ts`.
- **Conséquences** :
  - Garde `lib/guards/routeBodyGuard.test.ts`, sans exception déclarée :
    aucune route ne lit `json()`, `text()` ni `body` sur sa requête.
  - Un champ connu du mauvais type est refusé en 400 ; un champ inconnu
    reste ignoré.
  - Les envois de fichiers (`formData()`) gardent leur contrôle propre : type,
    taille, octets.
- **Alternatives écartées** :
  - **Refuser les champs inconnus** : la fenêtre d'objet envoie à la création
    des champs qui ne servent qu'à la modification.

## ADR-053 — La scène d'un client foil est une donnée extraite, déclarée par le pack

- **Date** : 2026-12-16
- **Statut** : Accepté (validée par le propriétaire le 2026-12-16)
- **Contexte** : le moteur WebGL exécute tels quels les fragments extraits des
  clients Unity (28 Pokémon TCG Live, 62 Lorcana, 9 Fusion World). Le constat
  `docs/backlog/2026-12-16-foil-ecarts-clients-unity.md` montre que les écarts
  ne sont pas dans les shaders mais dans ce qu'on leur fournit : UV du mesh,
  pose de la carte, caméra, lumière, globaux posés par script. Faute de
  données, `core/render/foil/webgl/` les remplace par des réglages à l'œil :
  un vertex unique pour trois clients, une caméra `(0, 1.7, 1.3)`, une lumière
  qui tourne avec le pointeur, et une réécriture de source par nom
  d'échantillonneur (`_Tex_CC`, `_StarsTexture`, `_CrossTexture`…) qui
  compense, pour une partie des finishes seulement, des UV `0..1` donnés à des
  fragments écrits pour un mesh qui couvre `u ∈ [0,142 ; 0,858]`. Chaque
  réglage est une dette par finish et met un nom de jeu dans le core. Le banc
  `/admin/foil-deltas` a prouvé que ces entrées se lisent dans le client
  (mesh, code managé, scènes sérialisées).
- **Décision** : la scène est une donnée du pack, sur le modèle des fiches de
  matériaux. Le pack déclare, l'extraction lit, le core applique. Le core ne
  connaît que des notions Unity.
  - **Un fichier par client** : `data/<pack>/foil/scene.json`, écrit par
    l'extraction du pack dans son dossier foil, servi comme le reste du kit
    (`/assets/<pack>/scene.json`, `lib/packPaths.ts`) et lu à l'exécution par
    le canal existant des métadonnées foil (`loadFoilScene`,
    `lib/foilMetaLoad.ts`, serveur et navigateur). Gitignoré et re-dérivable (ADR-006).
  - **Ce qu'il porte**, par notion : `mesh` (rectangle d'UV, ratio), `pose`
    (base de la carte au repos), `camera`, `light`, `globals` (globaux de
    shader et leur loi), `tilt` (bornes de l'inclinaison). Seul le format de
    `mesh.uvRect` est fixé ici ; chaque autre notion fixe le sien dans la
    tranche qui la branche, à partir de ce que le client donne réellement.
  - **Chaque valeur porte sa preuve** : `{ "value": …, "source": "<fichier et
symbole du client>" }`. L'extraction n'écrit jamais une valeur sans
    source. Ce qu'elle ne trouve pas vaut `{ "value": null, "source": null }`.
  - **Le pack attache la scène à ses matériaux** (`FoilMaterial.scene`), comme
    il attache déjà fiches et textures. Le renderer ne reçoit que le
    matériau : il n'apprend pas de quel jeu il s'agit.
  - **Le core applique chaque notion de façon générique**, sans nom de jeu,
    de finish ni d'échantillonneur. Une notion `null` laisse le comportement
    neutre du moteur (UV `0..1` pour le mesh). Pour `mesh.uvRect` : le vertex
    émet les UV du mesh, et les textures de carte (celles liées par rôle),
    recadrées sur disque, sont reposées dans leur disposition d'origine.
  - **Un seul chemin par notion** : la tranche qui branche une notion sur le
    contrat supprime dans le même commit le réglage du core qu'elle remplace.
    Tant qu'une notion n'est pas branchée, son réglage actuel reste.
  - **Déclaration manuelle** : ce que ni bundle, ni code managé, ni scène
    sérialisée ne donne (distance de caméra d'un client natif, amplitude
    d'inclinaison, espace colorimétrique illisible) se déclare dans le code du
    pack (`src/effects/<pack>/`), en un seul endroit par client, avec
    `source: null`. Jamais dans `scene.json`, jamais dans le core. Une valeur
    sans source est « non attestée » partout où elle s'affiche.
  - **Hors de ce fichier** : ce qui dépend d'une texture, d'un shader ou d'une
    carte a son fichier, à côté, avec la même règle de preuve.
    `textureFlags.json` (ou `manifest.json`) : sRGB, wrap, filtre, mips,
    anisotropie. `shaderProps.json` : défauts des propriétés par shader, que le
    moteur applique après le bloc et la fiche (`FoilMaterial.shaderDefaults`).
    `laminates.json`, `cardMaterials.json` : ce qu'une carte porte (§3.5 du
    constat). `card-uv-rect.json` reste l'entrée de recadrage de
    l'extraction ; `scene.json` est ce que le rendu lit, écrit du même mesh
    par la même étape.
  - **Addendum (2026-12-17), la vue du client** : un client pose la carte dans
    plusieurs vues. Le pack déclare celle que l'app reprend, par le nom de son
    canevas et de son rectangle, en un seul endroit
    (`src/effects/<pack>/clientView.ts`) ; l'extraction y lit `pose.rest` et
    `camera` ensemble. Le choix est une décision de produit, les valeurs restent
    attestées. Vue absente ou ambiguë : `null`, jamais une autre vue.
    `camera.distance` et `mesh.size` sont en unités d'objet du mesh et ne
    s'appliquent qu'ensemble. Pokémon : la fiche de carte de la collection
    (décision du propriétaire) ; l'autre option attestée est la vue de combat.
    Fusion World : la visionneuse `CardViewer`, déclarée par les noms du prefab.
    `mesh.face` dit le sens de la face en espace objet ; absent, le moteur la
    suppose tournée vers +Z.
- **Conséquences** :
  - Un nouveau finish arrive sans code de scène ; un nouveau client demande
    une recette de lecture dans son provider, pas du code de rendu.
  - Le rendu d'un pack change quand sa scène arrive : chaque tranche se
    vérifie à l'œil (playroom, `/admin/foil-deltas`) et dit ce qui n'a pas été
    comparé à un client en marche.
  - Les textures de carte d'un pack à rectangle d'UV sont agrandies à leur
    carré d'origine au chargement (environ 40 % de mémoire GPU en plus par
    texture de carte pour Pokémon).
  - Pas de méga-shader, pas de bijection CSS ↔ WebGL, duplication entre packs
    acceptée (ADR-005) : deux clients qui ont la même scène écrivent deux
    fichiers.
  - Gardes : `src/effects/blindnessGuard.test.ts` (aucun identifiant de pack
    dans le core) ; `core/render/foil/webgl/renderer.test.ts` (le renderer ne
    réécrit aucun UV dans la source d'un fragment) ;
    `core/render/foil/scene.test.ts` (une valeur absente reste `null`).
- **Alternatives écartées** :
  - **Garder les réglages par finish dans le core** : chaque nouveau finish
    en demande d'autres, et la réécriture par nom ne couvre ni spectres, ni
    reflets, ni cartes de direction.
  - **Mettre la scène dans le code du pack** : ce sont des valeurs lues du
    client, elles changent avec lui ; les recopier à la main est ce que le
    constat reproche aux 101 liaisons de textures.
  - **Exécuter le vertex extrait partout, tout de suite** : il n'est pas
    extrait pour Pokémon (bundle purgé). Le vertex générique reste, alimenté
    par la scène ; le vertex extrait pourra le remplacer pack par pack.
  - **Corriger les UV par `_ST` des textures de carte** plutôt que de les
    reposer dans leur carré : quatre lectures du client se font sans `_ST`
    (`RGBFoil.frag:218`, `SunPillar.frag:127` et `:304`, `SvUltra.frag:91`).
- **Complément (2026-12-17, mouvement)** : `motion` porte ce que le client tire
  du mouvement de l'appareil (phase, orientation par paliers). Pour un client
  natif, les constantes nommées se lisent dans `global-metadata.dat`
  (`lib/unity/il2cppMetadata.ts`) à chaque Sync ; un nombre écrit au fil du
  code compilé est transcrit dans la déclaration du pack, avec sa méthode et la
  version lue.

## ADR-054 — Visuels d'étagère distants, téléchargés depuis les seules adresses déclarées

- **Date** : 2026-12-17
- **Statut** : Accepté (point 4 validé par le propriétaire le 2026-12-17 ; il
  remplace le point 4 de l'ADR-044)
- **Contexte** : LaunchBox, TMDB, Wikimedia Commons et Albedo proposent des
  logos d'étagère. Le téléchargement était filtré par une liste d'hôtes écrite
  dans le cœur, et la route d'import avait un paramètre par source.
- **Décision** :
  1. Une source déclare d'où ses visuels se téléchargent
     (`info.shelfArtOrigins` : préfixe https et délai entre deux requêtes). Le
     cœur refuse toute autre adresse et ne nomme aucune source
     (`core/catalog/shelfArtOrigins.ts`). `/api/shelves/art/file?url=` est la
     seule route d'import.
  2. Un corpus trop grand pour être copié, ou une recherche en ligne, se
     parcourt par `openRemoteShelfArtCatalogue` ; rien n'est téléchargé avant
     le choix.
  3. Une source qui copie ses logos partage `localLogoCatalogue`
     (`providers/shared/shelfArtCatalogue.ts`) : Sync, aperçu admin,
     suggestions au nom exact, sonde de mapping.
  4. Les « Clear Logo » LaunchBox deviennent des suggestions, alors que
     l'ADR-044 (point 4) l'excluait tant que licence et transparence n'étaient
     pas vérifiées. Elles ne le sont toujours pas, ni pour TMDB. Le choix reste
     manuel et la source est affichée.
- **Conséquences** : une nouvelle source n'ajoute ni hôte, ni branche dans le
  cœur. Un logo importé peut avoir un fond opaque. Pour revenir sur le point 4,
  retirer `suggestShelfArt` de `providers/launchbox/shelfArt.ts` : la vue
  « Logos » reste. Tests :
  `shelfArtOrigins.test.ts`, `shelfArtFiles.test.ts`,
  `localShelfArt.test.ts`, `shelfArtCatalogue.test.ts`.
- **Alternatives écartées** : liste d'hôtes dans le cœur ; un paramètre de route
  par source.

## ADR-055 — Le CSS foil d'une source est servi en feuille, pas recopié en styles

- **Date** : 2026-12-17
- **Statut** : Accepté (demandé par le propriétaire le 2026-12-17)
- **Contexte** : les styles Pokémon de Simey étaient recopiés à la main en
  `HoloShader` (2 670 lignes). 39 % des cartes suivaient leur rareté, 36 styles
  ne servaient plus, et rien ne suivait l'amont. Ses styles dépendent de la
  cascade, des variables et des pseudo-éléments, qu'un style à plat perd.
- **Décision** :
  1. Le Sync assemble les feuilles amont en une feuille isolée sous une classe,
     servie en `.css`. Seuls changent les adresses d'images et le placement de
     la carte, qui reste à l'app.
  2. Le contrat est `FoilSheetStyle` (`core/render/foil/types.ts`) : adresse,
     classe, couches, attributs, lecture des masques. Le cœur ne nomme ni
     source, ni jeu.
  3. Le catalogue joint le style à chaque finition
     (`PrintCandidate.finishSheets`), parce que lui seul connaît la rareté.
  4. Une rareté absente de la source prend le style le plus proche, marqué
     `nearest`.
  5. Là où la source n'a qu'un dessin générique, le pack ajoute les images
     officielles de l'effet (`accent`) : arc-en-ciel, motif, rayons.
  6. Les réglages de cet ajout sont mesurés face au shader du client
     (`scripts/measureFoilAccent.ts`), jamais choisis à l'œil. Sans mesure, pas
     d'ajout.
- **Conséquences** : une mise à jour amont arrive au Sync suivant, sans code.
  Une rareté nouvelle chez TCG Live apparaît dans `foil-status`. Lorcana garde
  `recipes.json` : ses styles sont des règles simples, sans cascade.
- **Alternatives écartées** : convertir les feuilles en styles en ligne (perd
  les pseudo-éléments et les variables) ; choisir le style par effet Unity (un
  effet couvre plusieurs raretés).

## ADR-056 — Les prix Coleka sont déclarés par le provider et récoltés par la Sync commune

- **Date** : 2026-12-19
- **Statut** : Accepté
- **Contexte** : sept packs tirent des prix des rubriques « deals » de
  Coleka (Bleach SCB, Naruto Carddass, Ninja Ranks, Ultra Challenge,
  Lamincards, Pokémon McDo, E.Leclerc). Relevé du 19 décembre :
  - sept fonctions `harvestColeka…Prices` presque identiques ; seules les
    cibles changent (rubriques, offre → numéro de carte) ;
  - cinq Extract les appelaient à la main, chacun à sa façon ; Lamincards
    et Leclerc nulle part, sauf par le script
    `scripts/harvest-coleka-tcg-deals.ts` lancé à la main (registre
    Lamincards figé au 21 septembre, registre Leclerc jamais écrit) ;
  - la lecture passait par un `switch` de packs en dur dans
    `shared/coleka/priceIndex.ts` : du code commun qui nomme les packs.
- **Décision** :
  1. Un provider qui a des prix Coleka le **déclare** sur son module
     (`ProviderModule.colekaPrices`) : le pack du registre, son chemin
     (`data/<pack>/coleka-prices.json` en général) et ses cibles.
  2. La **Sync commune** (`catalogProviderSync`) récolte, après
     `catalog.refresh`, les prix déclarés par les modules du pack
     synchronisé (`shared/coleka/priceSync.ts`) : un registre récolté une
     seule fois par Sync, même déclaré par plusieurs modules. Une Sync
     partielle (`only`) ne récolte pas. Un échec est journalisé et
     n'arrête pas la Sync.
  3. La **lecture** des prix du catalogue passe par les mêmes
     déclarations (`providerModulesForPack`), sans liste de packs.
  4. Aucun Extract n'appelle plus la récolte lui-même.
- **Conséquences** :
  - Un nouveau pack Coleka déclare ses cibles et rien d'autre ; le code
    commun ne change pas.
  - Lamincards et Leclerc sont récoltés à leur prochaine Sync. Chaque
    opération Leclerc déclare le même registre familial : une Sync d'une
    opération rafraîchit les prix de toutes.
  - Les cotes premium (`scripts/harvest-coleka-quotations.ts`, POST
    `action=update` avec la session du propriétaire) restent hors de cette
    étape : on ne rejoue pas à l'aveugle une requête qui peut modifier.
  - Tests : `shared/coleka/priceSync.test.ts` (une récolte par registre,
    rien en Sync partielle), `shared/coleka/priceIndex.test.ts` (lecture
    par déclaration), et un test de registre qui vérifie que les sept
    packs déclarent leurs prix.
- **Alternatives écartées** :
  - **Brancher Lamincards et Leclerc dans leur Extract** : deux copies de
    plus d'un appel déjà copié cinq fois.
  - **Un job de prix à part** : la récolte dépend des registres que la Sync
    vient d'écrire (cibles Bleach et Pokémon lues dans les faces Coleka
    récoltées juste avant) ; la séparer obligerait à ordonner deux jobs.
- **Addendum du 20 décembre — prix des objets, essayé puis retiré** : le
  même jour, un crochet a donné aux objets la cote Coleka de leur carte, en
  estimation (`ab060f99`). Retiré sur décision du propriétaire, avec les 115
  prix qu'il avait enregistrés : la cote n'est lisible carte par carte
  qu'avec un compte premium (fiche masquée à 88,88 € sinon), et celle que
  donne le deals ajax, même vérifiée à l'échelle de la rubrique, ne
  s'appuie pour plusieurs lignes que sur des annonces mal rattachées. Le
  relevé reste récolté et lu par le navigateur du catalogue, comme avant.
  Mesures : `catalogue_sources_underexploited.md`, session du 20 décembre.
- **Addendum du 21 décembre — autres registres au même format** : un module
  déclare `catalogPriceLedgers` (`ProviderModule`) pour les registres de
  prix que sa Sync écrit au format commun (printKey, cote, date, lien
  profond) hors Coleka. Le catalogue les lit après ceux de `colekaPrices`
  (`catalogPriceLedgerPathsForPack`) ; le premier qui cote un tirage
  l'emporte. Premier usage : la cote Cardmarket des McDo via TCGdex,
  récoltée à chaque Sync depuis novembre et lue par personne — 30 cartes
  McDo cotées sur 258 avant, 234 après. Test :
  `shared/coleka/priceIndex.test.ts`.

## ADR-057 — Le bilan d'une Sync relève les sources qui ont échoué, par la couche réseau

- **Date** : 2026-12-20
- **Statut** : Accepté
- **Contexte** : le bilan d'une Sync de catalogue (`data/<pack>/logs/last-run.json`,
  écrit par `shared/cardCatalogue/pipeline.ts` et
  `lib/admin/catalogueExtractRunner.ts`) ne garde que des compteurs (cartes,
  produits, sets et leurs écarts). Chaque pack lance ses étapes à sa façon
  (`selectCatalogueSteps`, une vingtaine d'`extract.ts`), et une source en
  échec y est le plus souvent absorbée : `null`, `rawLog.warn`, on passe à la
  suivante (51 dossiers de providers écrivent des `rawLog.warn`). Une Sync
  peut donc réussir avec une source muette depuis des semaines sans que
  l'admin le montre ; seul le journal texte le dit, s'il est relu. Constat de
  l'audit du 16 décembre (« Sync automatique des catalogues »).
- **Décision** (acceptée le 20 décembre par le propriétaire) :
  1. Pendant une Sync, la **couche réseau** (`lib/http/`) relève chaque
     requête par hôte dans un contexte de job (`AsyncLocalStorage`, comme
     `jobAbort.ts`) : nombre de requêtes, réussies, en échec (statut ou
     erreur), bloquées (`scrapeAccessBlocked`, défi non résolu), et le
     dernier motif. Rien à écrire dans les packs : tout passe déjà par
     `httpGet` / `fetchHtmlPage` / `downloadCardFaceBytes` (ADR-008).
  2. `last-run.json` gagne un champ `sources` : un hôte par ligne avec ces
     compteurs, et un statut `ok` / `partiel` / `muet` (aucune réponse
     utile). Un hôte requis à chaque Sync et devenu muet est signalé dans
     l'onglet Catalogue de l'admin, à côté de la date de dernier passage.
  3. Pour un échec qui n'est pas réseau (fichier de staging absent, format
     changé, parseur qui rend 0 ligne sur une page lue), un pack peut le
     **déclarer** par un appel commun (`reportSyncGap(source, motif)`), relevé
     dans le même champ. Facultatif : le relevé réseau suffit à la plupart
     des cas.
  4. Le relevé n'arrête jamais une Sync et ne change pas son issue ; c'est
     un diagnostic, pas une règle d'acceptation.
- **Conséquences** :
  - Une source muette se voit dans l'admin au lieu de rester dans un
    journal ; la Sync Lorcana du 16 décembre (23 documents en échec sur 85)
    se serait vue.
  - Aucun pack à modifier pour le relevé réseau ; le core ne nomme aucune
    source (les hôtes viennent des requêtes elles-mêmes).
  - Le contexte de job doit être posé par les deux écrivains de
    `last-run.json` (Sync commune et Extract) ; une requête hors contexte
    (serveur Next, scan) n'est pas relevée.
  - Code : `lib/http/syncReport.ts` (`runWithSyncReport`,
    `recordSyncRequest`, `reportSyncGap`), compté aux trois portes de
    `httpClient.ts` et au solveur de `scrapeFetch.ts` (page rattrapée) ;
    écrit par `cardCatalogue/pipeline.ts` et `catalogueExtractRunner.ts`,
    puis complété par le job de Sync (`workRunner.ts`,
    `replaceLastRunSources`) pour les étapes qui suivent `catalog.refresh`
    (prix Coleka, ADR-056) ;
    relu par `catalogCorpus.ts` (`lastSourceIssues` du statut) et montré
    par `CatalogueCorporaPanel`.
  - Tests : `lib/http/syncReport.test.ts` (comptes, statuts, relevés
    imbriqués, rien hors Sync, `httpGet` sur serveur local, annulation non
    comptée), `scrapeFetch.test.ts` (page rattrapée, site muet),
    `cardCatalogue/pipeline.test.ts` (champ écrit et relu),
    `CatalogueCorporaPanel.test.ts` (affichage).
- **Alternatives écartées** :
  - Faire déclarer à chaque pack ses étapes et leur issue : une vingtaine
    d'`extract.ts` à reprendre, et un oubli rend une source invisible ; c'est
    le chantier de l'ADR-049, pas un préalable.
  - Lire le journal texte de la Sync pour y chercher les avertissements :
    fragile (le texte change) et muet sur les échecs non journalisés.
  - Le disjoncteur persistant par hôte : il dit qu'un hôte est fermé, pas
    qu'une Sync donnée n'en a rien tiré, et il est partagé avec le serveur.
- **Addendum du 21 décembre — sondes** : la première Sync Pokémon relevée
  montrait `limitlesstcg.nyc3.cdn.digitaloceanspaces.com` « muet » (10 328
  requêtes, toutes « bloquées » en 403) et `assets.tcgdex.net` « muet »
  (2 718 requêtes en 404). Ni l'un ni l'autre n'était en panne : les faces
  déjà présentes ne sont pas redemandées, il ne restait que des adresses
  candidates pour des cartes que ces sites n'ont pas, et un stockage objet
  sans droit de liste répond `403 AccessDenied` (XML) pour une clé absente
  (vérifié : 200 pour une face présente). Une requête peut désormais se
  déclarer **sonde** (`probe: true` de `httpGet` / `httpHead`) : un 404, un
  410 ou la clé absente d'un stockage objet (`isObjectStoreMissingKey`)
  compte alors `absent`, ni échec ni blocage, et un site qui a répondu
  « absente » n'est pas muet. Sans `probe`, rien ne change : un 403 reste
  un blocage. Les téléchargements de faces candidates de TCGdex (CDN TCGdex,
  pokemontcg.io, Limitless, Pokellector, Pokécardex) sont des sondes.
  Tests : `syncReport.test.ts` (sonde 404, clé absente, 403 ordinaire
  toujours bloqué, sans sonde inchangé).
  **Mémoire des absences** (même jour) : la Sync redemandait ces ~13 000
  adresses à chaque passage. Une sonde répondue absente est retenue avec sa
  date dans `data/<pack>/logs/probe-absences.json`
  (`lib/http/probeAbsences.ts`, `runWithProbeAbsences`, posé par le job de
  Sync et par l'Extract autour du relevé) ; tant qu'elle a moins de 30 jours
  (`PROBE_ABSENCE_TTL_MS`), la sonde suivante rend un 404 sans requête, non
  compté au relevé. Une sonde présente sort de la mémoire, une absence
  périmée est revérifiée, la mémoire est enregistrée même si la Sync échoue.
  Hors Sync, rien n'est retenu ni sauté. Tests : `probeAbsences.test.ts`.
- **Addendum du 24 décembre — absence qui peut cesser** : `probe: "fresh"`
  compte l'absence sans jamais la mémoriser. Il sert aux dossiers datés du CDN
  de Pokémon Live, sondés jour par jour : la plupart n'existent pas, mais
  celui d'un nouveau set peut paraître le lendemain, et 30 jours de mémoire
  l'auraient caché.
- **Addendum du 28 décembre — visuels d'étagère** : la Sync `wikimedia`
  échouait à chaque passage pour les deux mêmes logos sur 687. Commons les
  servait (200) ; notre limite de 32 Mpx les refusait (« Mario » : SVG de 7 ko
  déclarant 10 883 × 5 096 ; « Metal Slug » : PNG de 9 011 × 4 089). La limite
  passe à 100 Mpx, au même endroit pour la Sync et pour la route qui sert le
  fichier (`openShelfArt`). Les téléchargements de `syncShelfArtFiles` sont
  désormais des sondes, et une réponse `image/*` illisible est retenue comme
  une absence : ces logos n'occupent plus le lot, ne laissent plus la Sync
  « en attente » et ne la font plus échouer. Restent des échecs : refus, erreur
  réseau, page HTML à la place de l'image, et plus de logos introuvables que
  de logos en place (CDN déplacé). Tests : `shelfArtCatalogue.test.ts`,
  `shelfArtFiles.test.ts`.

## ADR-058 — Trawl natif comme premier transport du fallback challenge partagé

- **Date** : 2026-12-21
- **Statut** : Accepté
- **Contexte** : le client partagé détecte déjà les challenges sur les GET
  (`httpGet`, ADR-027), mais son `ChallengeSolver` n'utilisait que l'API
  compatible FlareSolverr `/v1`. Trawl expose aussi `/scrape`, qui rend les
  résultats là où une session `/v1` ne suffit pas. Câbler ce chemin provider
  par provider duplique la plomberie et laisse les prochains GET vulnérables.
- **Décision** :
  1. Le `ChallengeSolver` partagé tente `/scrape` de Trawl pour une page
     challenge et n'accepte qu'une réponse HTTP réussie, non vide et sans
     marqueur de challenge.
  2. Si `/scrape` échoue, reste protégé ou n'est pas disponible, il conserve
     `/v1` comme compatibilité.
  3. Ce fallback ne s'applique qu'aux GET déjà identifiés comme challenge
     (ou aux chemins scrape qui l'appellent explicitement). Il ne rejoue pas
     les POST, les erreurs réseau ordinaires ni les refus 403 sans signature.
- **Conséquences** :
  - Les appels passant par `httpGet` ou `scrapeFetch` bénéficient du transport
    natif Trawl sans changement dans les providers.
  - Une source dont le workflow retourne une réponse sémantiquement vide mais
    techniquement valide (par exemple un JSON `c: 0`) reste responsable de son
    interprétation ; le transport générique ne peut pas la deviner.
  - Gardes : `challengeSolver.test.ts` vérifie la priorité `/scrape` et le
    repli `/v1` ; `httpClient.test.ts` et `scrapeFetch.test.ts` verrouillent
    les méthodes et détections couvertes.
- **Alternatives écartées** :
  - Ajouter un fallback séparé dans chaque provider : duplication et oubli
    des prochains providers.
  - Rejouer tout 403 ou toute réponse vide par Trawl : confondrait défi,
    refus d'accès et résultat légitimement vide.

## ADR-059 — Une série absente de la source principale entre au catalogue sur deux témoins

- **Date** : 2026-12-25
- **Statut** : Accepté
- **Contexte** : chaque pack a une source principale (TCGdex, YGOPRODeck,
  les sites des éditeurs…) et elle seule créait des séries. Les autres
  sources ne faisaient que remplir ce qu'elle connaît : une série qu'elle
  ignore était laissée de côté sans un mot. Mesuré le 2026-12-25 :
  McDonald's 2026 (15 cartes) était dans notre index PokéCardex depuis le 6
  décembre, invisible ; Yu-Gi-Oh! n'avait ni `SGX4`, ni `STP7`, ni `SBC2`.
  Lorcana, Dragon Ball et Naruto ne manquent d'aucune série connue de
  TCGplayer ; Magic écarte exprès les séries d'illustrations. Le
  propriétaire demande que les nouvelles séries arrivent seules, pour tous
  les TCG.
- **Décision** :
  1. Une série entre **automatiquement** quand deux sources indépendantes
     l'attestent, jamais sur une seule. La règle est partagée et aveugle aux
     sources : `providers/shared/setCrosswalk/discoverSets.ts`.
  2. Deux preuves admises : deux **listes de cartes** qui concordent
     (numéro + titre) sur au moins 90 % de la plus grande, avec des numéros
     tous distincts ; ou un **code imprimé** sur les cartes d'une source,
     qu'une autre enregistre avec son nom et sa date. Toujours au moins 10
     cartes, et une date de sortie passée.
  3. Une série dont la moitié des cartes est déjà dans un même set du
     catalogue, dans n'importe quelle langue, y est déjà. Deux candidates
     pour une même jumelle : aucune n'entre.
  4. L'identifiant est le **code imprimé** (`m26`, `sgx4`). Il est gardé dans
     `data/<pack>/sources/discovered-sets.json` avec ses deux preuves datées
     et leurs liens. Si la source principale publie la série plus tard, son
     contenu la fait reconnaître (`primaryId`) : elle remplit la même série,
     au même numéro, et les cartes déjà rangées ne changent pas de clé.
  5. TCGplayer est le témoin commun (`shared/tcgplayerCatalogue/`, export
     public de tcgcsv.com) ; une série lue et sortie depuis plus de 120 jours
     n'est plus redemandée. Pokémon le croise avec PokéCardex, Yu-Gi-Oh! avec
     Fullset.fr.
- **Conséquences** : sur les 70 séries PokéCardex non reliées, une seule
  entre, McDonald's 2026 ; jumbos, Championnats du monde, calendriers et
  Lamincards restent dehors. Yu-Gi-Oh! gagne 4 séries et 378 cartes. Les
  réimpressions qui gardent leur numéro d'origine (Trick or Trade, Académies
  de Combat) ne passent pas : leurs numéros se répètent. Brancher un autre jeu
  = fournir ses deux listes. One Piece, Dragon Ball, Lorcana et Magic lisent
  la liste de l'éditeur ou de Scryfall à chaque Sync et n'en ont pas besoin
  aujourd'hui. Gardes : `discoverSets.test.ts`, `discoveredSetStore.test.ts`,
  `groupIndex.test.ts`, `tcgdex/discoveredSets.test.ts`,
  `yugioh/install/missingSets.test.ts`.
- **Alternatives écartées** : ajouter toute série vue par une source (ferait
  entrer 70 séries, dont les jumbos) ; signaler et attendre un accord (le
  propriétaire veut que ce soit automatique) ; une liste curée de séries
  (à tenir à la main) ; deviner le futur identifiant TCGdex (rien ne
  l'atteste).

## ADR-060 — Les liens entre cartes sont des groupes déclarés par le provider

- **Date** : 2026-12-26
- **Statut** : Accepté
- **Contexte** : depuis la fiche d'une carte, le propriétaire veut voir ses
  rééditions, les autres cartes du même personnage, les cartes liées, et de
  quoi monter un deck, pour tous les TCG. Chaque jeu a ses mots (encre,
  attribut, archétype) et ses sources. Rien ne gardait ces liens.
- **Décision** :
  1. Le provider qui possède le corpus déclare `cardRelations.build`. Il rend
     des **groupes** de tirages (même carte, même personnage, même facette),
     des **liens** entre groupes et des **decks**. Contrat :
     `src/types/cardRelations.ts`.
  2. Le core ne connaît que deux sortes de groupe, `card` et `character`.
     Toute autre sorte est une facette, et toute sorte de lien est nommée par
     le provider, avec ses libellés. Le core ne cite aucun jeu.
  3. Chaque appartenance, lien et deck porte sa preuve : provider, date,
     confiance, URL ouvrable, et `source` (écrit par la source) ou `deduced`
     (rapproché par nous). Entre deux tirages, la preuve **la plus faible** des
     deux appartenances compte. Une page d'accueil est refusée à l'écriture.
  4. Variante (même set) ou réédition (autre set) se lit dans le `printKey`,
     le provider ne le dit pas.
  5. Stockage : `data/<pack>/relations.sqlite`, réécrit en entier par la Sync
     commune après `catalog.refresh`. Pas de table Prisma : tout se
     reconstruit. Un échec, ou un résultat vide, laisse l'index précédent.
  6. Les rangées comptent des **cartes**, pas des tirages, et montrent d'abord
     la version possédée. Les cartes visées par une même sorte de lien tiennent
     dans une seule rangée ; un personnage visé a la sienne, à son nom.
  7. Une source peut relier deux cartes sans dire laquelle nomme l'autre (lien
     sans `reverseLabel`), ou lister un deck sans ses quantités (`null`) : on
     garde ce silence, on ne le remplit pas.
- **Conséquences** : brancher un jeu = un fichier chez son provider
  (`docs/card_relations.md`). Lorcana, premier branché : 3 589 tirages, 2 783
  cartes, 698 personnages, 132 liens « cite », 36 decks officiels. Un tirage
  absent de la source rejoint sa carte par le nom exact, marqué « déduit ».
  Le stockage tient Magic (108 063 tirages) : construit en 5 s, 56 Mo, moins
  de 0,1 s pour lire un terrain de base réédité 833 fois. Les tirages y sont
  des entiers rangés dans l'ordre du catalogue, donc jamais triés à la lecture.
  Une Sync partielle ne reconstruit pas les liens. Gardes :
  `relationsStore.test.ts`, `core/catalog/cardRelations.test.ts`,
  `blindnessGuard.test.ts`.
- **Alternatives écartées** : stocker chaque paire de cartes (un personnage à
  100 cartes ferait 4 950 paires) ; des colonnes par jeu (le core connaîtrait
  les jeux) ; une table Prisma (migration et sauvegarde pour des données
  re-dérivables) ; tout déduire du nom (deux cartes homonymes seraient
  confondues, et rien ne distinguerait l'attesté du deviné).

## ADR-061 — Une source retire son propre prix quand il venait d'une autre carte

- **Date** : 2026-12-26
- **Statut** : Accepté
- **Contexte** : un rafraîchissement n'efface jamais un prix relevé, pour qu'une
  panne ne coûte rien (`mergePriceOffers`). Mais une source corrigée, qui se
  tait désormais sur une carte, laissait aussi son ancien prix faux : 219 offres
  sur 110 promos Lorcana, et 2 sur `lorcana:1-20`. Seul « Réinitialiser » les
  retirait, un objet à la fois.
- **Décision** :
  1. Un provider peut déclarer `disownsStoredPriceOffer(offre, { printKey })`.
     Il répond `true` quand ce que l'offre a relevé (extension, nom de page,
     numéro) prouve qu'elle vient d'une autre carte.
  2. Le core ne montre une offre qu'à la source qui l'a écrite, et retire
     celles qu'elle désavoue au moment d'enregistrer un rafraîchissement, même
     si celui-ci ne rapporte rien. Il ne nomme aucune source.
  3. Le reste de la règle tient : source muette, bloquée, en panne, recherche
     vide, contrôle en erreur ou preuve incomplète n'effacent rien.
- **Conséquences** : corriger un rapprochement de prix demande aussi de dire à
  quoi se reconnaît l'ancienne erreur. Vaut pour les objets à `printKey` sans
  code-barres ; les prix rangés par code-barres ne sont pas concernés. Chaque
  retrait est écrit au journal. Gardes : `disownedOffers.test.ts`, et les tests
  des deux providers qui le déclarent.
- **Alternatives écartées** : effacer les offres d'une source qui ne rend rien
  (une panne viderait les prix) ; corriger la base à la main (à refaire à
  chaque erreur) ; laisser « Réinitialiser » (112 fiches à ouvrir).

## ADR-062 — Une langue à numérotation propre ne partage ni face ni foil

- **Date** : 2026-12-26
- **Statut** : Accepté
- **Contexte** : au Japon, les séries Pokémon suivent un autre ordre. TCGdex donne
  pourtant le même identifiant aux deux : `sv10-001` est Pomdepik en japonais et
  Scarabrute de Luth en français. 252 clés désignent ainsi deux cartes (`sv10`
  132, `sm6` à `sm12` 106, `neo4` 14), et d'autres séries (`neo1` à `neo3`, `sv3`,
  `sv6` à `sv9`) se croisent par le dossier ou le rapprochement TCG Live. L'API rendait
  l'image et le foil français pour la carte japonaise, la fiche Catalogue montrait les faces de
  l'autre carte, et 5 039 lignes de `print_assets` étaient croisées. Les images
  japonaises elles-mêmes sont justes.
- **Décision** :
  1. Le pack déclare `ownNumberingLocales` (Pokémon : `ja`).
  2. `sharesCardNumbers` (`core/identify/localeNumbering.ts`) est la seule règle ;
     l'appliquent : l'index des faces, la galerie du catalogue, l'emprunt d'une face
     entre langues et le rapprochement avec TCG Live.
  3. Une carte japonaise ne prend jamais une carte TCG Live.
- **Conséquences** : une carte japonaise sans face propre reste sans image, ce qui est
  honnête. La Sync retire elle-même les lignes croisées. `printKey` reste commun : depuis le
  30 décembre 2026, les prix (ADR-067) et les liens entre cartes (`numberedPrintRef`, effectif à la
  prochaine Sync Pokémon complète) tiennent compte de la langue. Gardes : `localeNumbering.test.ts`,
  `resolveEffect.test.ts`, `catalogueCardFaces.test.ts`, `resolvePrintFace.test.ts`,
  `indexStore.printAssets.test.ts`.
- **Alternatives écartées** : retirer les images japonaises (elles sont justes) ;
  une liste de séries (la prochaine série commune manquerait). **Non tranché** : une clé distincte
  pour le tirage japonais, qui réglerait le reste ; aucun exemplaire possédé n'est
  concerné à cette date.

## ADR-063 — Le sujet d'une carte se détoure en le demandant par un mot

- **Date** : 2026-12-27
- **Statut** : Accepté
- **Contexte** : sans masque officiel, la Sync détoure le sujet pour ne faire briller que
  le décor. Le premier modèle, BiRefNet general, sépare un avant-plan d'un fond : sur un
  décor chargé il garde la moitié de l'image. Mesure sur 42 cartes Pokémon à masque
  officiel (part commune entre les deux masques) : médiane 87,2 %, 17 cartes sous 80 %.
- **Décision** :
  1. Le modèle est SAM 3 Compact, à qui on demande `character` puis `weapon` (l'objet
     tenu). Un seul modèle, décrit par `cardFoilMask/subjectModel.json`, pour tous les jeux.
  2. `subjectShape` nettoie la réponse : coutures fermées, miettes retirées, bord adouci.
  3. Sous 0,5 de confiance, pas de masque : la carte garde son scan sans ce foil.
  4. Un masque officiel passe toujours avant un masque calculé.
  5. Les vecteurs des deux mots sont dans le dépôt : l'encodeur de texte (411 Mo) n'est
     pas téléchargé.
  6. Changer le modèle, un mot ou le nettoyage = changer `version` : les détourages sont
     rangés par version, la Sync refait les siens.
- **Conséquences** : 531 Mo téléchargés une fois dans `data/models/`, au lieu de 973.
  Licence SAM de Meta et non MIT : les poids ne sont jamais dans le dépôt. Même mesure :
  médiane 88,8 % ; sur les masques que la Sync accepte (37 sur 42 dans les deux cas),
  86,8 % de moyenne contre 78,8, et un seul sous 60 % contre six. Défauts connus :
  flammes et queues parfois coupées, second personnage pris avec le premier. Gardes :
  `subjectShape.test.ts`, `cardSubjects.test.ts`.
- **Alternatives écartées** : BiRefNet massive (médiane 81,5 %) ; BiRefNet guidé par SAM 3
  (il détoure la tache posée, pas le personnage) ; soustraire le décor commun à
  plusieurs cartes (le centre n'est vu par aucune voisine) ; entraîner un modèle, à
  reprendre seulement si les défauts restants le justifient.
- **Complément 2026-12-27, objets** : une illustration qui montre un objet se demande avec
  `isolated object`, sans second mot, avec un seuil de confiance de 0,2. La mise en page le déclare (`depicts: "object"`) et
  le détourage est rangé à part (`<carte>.object.png`) : `version` ne change pas, aucun
  détourage de personnage n'est refait.
- **Complément 2026-12-27, modèle réentraîné** : un second modèle, `card-silhouettes-1`
  (BiRefNet_lite, MIT, 95 Mo), a appris les silhouettes officielles d'environ 4 200 cartes de trois jeux.
  Il lit la carte et son miroir ; SAM 3 ne pèse plus que 0,25 et tranche les points
  hésitants (`cardReader.ts`). Accord avec le masque officiel sur des cartes exclues de
  l'entraînement, SAM 3 seul puis les deux : Pokémon 81,6 → 87,7 % (40 cartes), Fusion
  World 86,8 → 91,8 % (24 cartes). Les objets restent à SAM 3 seul : le modèle n'en a pas
  appris. Le fichier est une Release du dépôt, relue à son empreinte. Les détourages sont
  rangés sous les deux versions (`CUT_VERSION`) : changer l'un des modèles les refait.
- **Plafond mesuré** : deux masques officiels d'une même illustration Pokémon, quand ils ont
  été refaits, s'accordent à 95,1 % en moyenne (104 paires, une à 42 %). Viser au-delà
  apprendrait leurs erreurs.
- **Écarté** : des réglages propres à chaque jeu à l'usage. Ils ont servi à l'entraînement ;
  un seul est livré, car celui de Fusion World n'apporte rien aux cartes Pokémon et le code
  commun ne connaît aucun jeu.

## ADR-064 — L'éditeur peut créer une promo que LorcanaJSON ignore

- **Date** : 2026-12-28
- **Statut** : Accepté par le propriétaire le 2026-12-28
- **Contexte** : le catalogue officiel Ravensburger (`/v3/catalog/{lang}`) ne servait
  qu'à compléter les titres de tirages déjà connus, pour ne jamais inventer de clé. Il
  publie pourtant 19 promos absentes de LorcanaJSON et de Lorcast : `C2` 11 à 14, 19 et
  20, `CC2` 1 à 6, `DIS` 5 et 9 à 13, `P4` 1 (relevé du 28 décembre).
- **Décision** :
  1. Une promo dont l'éditeur donne la référence imprimée (`11/C2 EN 9`) est créée si
     LorcanaJSON ne tient pas cette référence. Une carte de set reste à LorcanaJSON.
  2. Sa clé est celle que LorcanaJSON lui donnerait, sous l'extension réimprimée
     (`lorcana:9-11-c2`).
  3. Ordre des sources : LorcanaJSON, éditeur, Lorcast. L'éditeur passe avant Lorcast
     car il donne finition, masque et une clé qui ne changera pas ; Lorcast range les
     promos sous leur code (`p2-36`, devenu `1-36-p2`).
  4. Les `coconut_cards` ne créent rien : l'API n'en donne pas la référence, seulement un
     nom de fichier dont le numéro contredit celui de Lorcast.
- **Conséquences** : `C2` 15 à 18, tenues par Lorcast, passent de `lorcana:c2-15` à la
  forme commune, avec finition et masque ; aucun exemplaire n'était possédé.
  Six cartes Coconut restent absentes tant que Lorcast ne les publie pas. Tests :
  `officialCatalogFill.test.ts`, `scrapeLayout.test.ts`.
- **Alternatives écartées** : garder Lorcast en second, qui ferait changer les clés plus
  tard ; numéroter les Coconut d'après les fichiers.

## ADR-065 : Une Sync Lorcana ne dépend plus d'une seule source

- **Date** : 2026-12-29
- **Statut** : Accepté
- **Contexte** : LorcanaJSON donne la liste des cartes ; les images et les masques, eux, sont servis par
  Ravensburger, y compris quand l'adresse vient de LorcanaJSON (21 595 adresses sur 21 595). LorcanaJSON avait
  une copie de secours sur disque, pas le catalogue de l'éditeur ni Lorcast : muets un soir de Sync, ils
  faisaient disparaître les promos et les masques qu'eux seuls apportent.
- **Décision** :
  1. LorcanaJSON d'abord, le catalogue de l'éditeur ensuite, Lorcast pour ce qui reste.
  2. Chaque source garde sa dernière bonne réponse dans `data/lorcana/sources/` (`readOrLastGood`). Une panne
     ou une réponse vide rend cette copie, et la panne paraît dans le relevé de Sync.
  3. LorcanaJSON muet et sans copie : l'éditeur donne aussi les cartes de set (complète ADR-064).
  4. Si aucune des deux n'a une langue, la Sync échoue et le catalogue en place est gardé.
  5. Une fiche que LorcanaJSON publie sans masque prend celui de l'éditeur, par identifiant de carte.
  6. L'adresse d'une image de l'éditeur finit par le SHA-1 du fichier. Une image du disque qui n'a pas cette
     empreinte est reprise. Relevé du 29 décembre : 21 601 images conformes, 3 fausses (Vaiana 26/P2 anglaise
     gardait la face de Moana, au même numéro).
- **Conséquences** : le CDN de l'éditeur ne reçoit que les fichiers absents ou faux, et une requête par langue
  pour le catalogue. Tests : `scrapeLayout.test.ts`, `lastGoodRead.test.ts`, `cards.test.ts`.
- **Alternatives écartées** : lire l'éditeur en premier (il n'a pas les finitions de vernis ni les liens de
  prix) ; fusionner les copies avec la dernière lecture (une carte retirée ne partirait jamais).

## ADR-066 : Les séries japonaises entrent sur deux témoins, et leur foil est emprunté

- **Date** : 2026-12-29
- **Statut** : Accepté
- **Contexte** : TCGdex laisse vides 61 séries japonaises et n'en connaît pas d'autres. TCG Live n'a pas de
  japonais, mais il a presque toutes les illustrations. Le Japon et l'Occident ont utilisé les mêmes codes
  (`XY2`, `BW4`) pour d'autres cartes.
- **Décision** :
  1. Une série japonaise entre quand Limitless la liste et que TCGplayer Japon la connaît (même règle que
     l'ADR-059). Les séries se rapprochent par leurs numéros, leur date et leurs titres ; le code seul ne
     suffit que si la date est la même.
  2. Son identifiant est le code imprimé suivi de `-ja`. Une série déjà au catalogue reçoit seulement ses
     numéros manquants, sans rien réécrire.
  3. La finition vient de la vente. Le foil et le masque sont repris du tirage international de même
     illustration, avec le mécanisme des rééditions, et la fiche nomme la carte d'origine.
  4. Ce relevé est rangé à part (`reprint-foils.ja.json`) : 252 clés japonaises désignent aussi une autre
     carte ailleurs (ADR-062).
  5. Sans vente, pas de finition ; sans illustration identique, pas de foil.
- **Conséquences** : 169 séries et environ 9 500 cartes de plus. Les séries d'avant 2011 restent absentes,
  faute de source de noms japonais. Tests : `japaneseSets.test.ts`, `japaneseGroups.test.ts`,
  `syncJapaneseFoils.test.ts`, `reprintFoils.test.ts`.
- **Alternatives écartées** : croire le code de TCGplayer (interverti sur certains decks) ; prendre le masque
  anglais tel quel (ses réserves suivent le texte anglais).

## ADR-067 : Un prix ne passe pas d'une langue à l'autre quand le numéro n'est pas partagé

- **Date** : 2026-12-30
- **Statut** : Accepté
- **Contexte** : les prix se cherchaient par `printKey`, sans la langue de l'exemplaire. Or `pokemon:sv10-001`
  nomme une carte en japonais et une autre en français (ADR-062) : la première prenait le prix de la seconde.
- **Décision** :
  1. Une source de prix peut déclarer ses langues (`ProviderInfo.pricedPrintLanguages`). Elle ne répond alors
     que pour elles.
  2. Une langue à numérotation propre (`ownNumberingLocales`) n'est cotée que par une source qui la déclare.
     Les autres langues gardent leurs prix communs, comme avant.
  3. La règle tient en une fonction (`core/catalog/printLanguagePricing.ts`), appliquée à la fiche, à
     l'étagère (médiane comprise), à la check-list et au catalogue. Une offre déjà enregistrée qui ne la
     respecte plus est retirée au rafraîchissement suivant.
  4. Le prix japonais est le prix de marché TCGplayer, relevé par la Sync avec sa date et son lien. Un cas
     ambigu ou sans vente reste vide.
- **Conséquences** : `Item.language` suit l'objet jusqu'aux sources de prix (`MatchContext.language`). Tests :
  `printLanguagePricing.test.ts`, `japanesePrices.test.ts`, `japaneseFinishes.test.ts`,
  `catalogueCardPrices.test.ts`, `disownedOffers.test.ts`.
- **Alternatives écartées** : renommer les clés japonaises déjà en place (cartes possédées et faces à
  migrer) ; prendre le prix demandé quand il n'y a pas de vente (ce n'est pas un prix constaté).

## ADR-068 : Les sources du catalogue sont archivées sur la Wayback Machine, et relues quand elles meurent

- **Date** : 2026-12-30
- **Statut** : Accepté
- **Contexte** : une annonce disparaît en quelques semaines, un petit site en quelques années. Sur 25 adresses
  du catalogue tirées au sort, une seule avait déjà une copie. L'archivage anonyme est refusé (429) ; un compte
  gratuit permet 7 captures par minute et 5 Go par jour.
- **Décision** :
  1. Une sorte de job, `webArchive`, avance par tranches de cinq minutes et se remet en file. Elle passe après
     tout le reste (rang 4, une à la fois). L'admin la lance et l'arrête (onglet Sources). Le menu d'activité la
     montre sans la compter, et « Tout annuler » n'y touche pas : elle dure des semaines. Avant chaque envoi elle
     demande au compte ses places libres : trois par minute relevées, pas les sept de la documentation, et les
     dépasser vaut un 429. Une fois tout envoyé, elle dort et relit les catalogues chaque jour : une source
     ajoutée part sans relance, jusqu'à l'arrêt par l'admin.
  2. Les adresses viennent des listes de la Sync, des `catalog.sqlite` et de `curated/`. La base de la collection
     n'est jamais lue. Une adresse locale, avec compte, port ou paramètre qui ressemble à une clé ne part pas.
  3. L'ordre et les exclusions sont déclarés par les providers (`ProviderInfo.archiveSites`) : annonces, puis
     petits sites (tout site non déclaré), puis boutiques ; dans chaque famille, images, PDF, pages, autres
     fichiers. Les éditeurs et grandes bases stables attendent. ScanFlip, le Repaire du Dragon, Kayou et Konami
     sont exclus : leur accord ne parle pas d'une copie publique.
  4. Le registre `data/wayback/archive.sqlite` garde pour chaque adresse la date et le lien de la copie, ou le
     motif du refus. Une copie n'y est notée qu'après relecture : une image doit être une image, une page ne doit
     pas être une page de blocage ni l'accueil du site. Archive.org publie parfois la copie des heures après
     l'avoir annoncée : la relecture insiste quatre jours avant de refuser.
  5. Après cinq refus d'un site sans aucune copie, ses autres adresses attendent trente jours.
  6. Quand l'origine ne répond plus, la Sync lit la copie du registre : faces (`downloadCardFaceBytes`), pages
     gardées (`stagedPage`, option `sourceUrl`) et documents (`harvestPackDocuments`). Jamais pour un prix : une
     vieille cote passerait pour celle du jour.
- **Conséquences** : pas de migration ; le registre perdu se refait, Archive.org rendant la copie existante au
  lieu d'en faire une autre. eBay refuse les pages d'annonces au robot (403) mais laisse passer ses images.
  Tests : `archivePolicy.test.ts`, `archiveHarvest.test.ts`, `archiveRun.test.ts`, `archivedCopy.test.ts`,
  `savePageNow.test.ts`, `archiveSites.test.ts`, `workQueueClaim.db.test.ts`.
- **Alternatives écartées** : une table Postgres (une migration pour des données qui se refont) ; un secours
  posé dans le client HTTP commun (il servirait aussi les prix et cacherait les vraies absences) ; suivre les
  liens sortants des pages (volume sans rapport avec nos sources).
