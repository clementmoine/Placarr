# Audit global : fiabilité, factorisation, bibliothèques, outillage Claude

Note du 9 décembre 2026. Elle reprend
[l'audit du 7 décembre](2026-12-07-audit-factorisation-bibliotheques.md) et
l'élargit. Ce premier audit mesurait surtout les répétitions textuelles
(jscpd, ramenées à 0,45 % des lignes) et les a réduites bloc par bloc. Ici, on
cherche les **familles de code qui font la même chose sans se ressembler
mot pour mot**, les règles qui ne tiennent que par la mémoire de celui qui
code, et ce qu'une bibliothèque maintenue ferait mieux que nous.

Toutes les mesures portent sur `main` à `ec7cb927`, hors tests, fixtures,
`curated/` et code généré, sauf mention contraire.

## 1. En bref

- Le code de production fait **435 000 lignes** (209 000 de tests en plus).
  `src/providers` en porte **236 000**, dont **72 000 dans les cinq pipelines
  TCG historiques** que CLAUDE.md interdit déjà de copier.
- Les doublons textuels sont bas. Le vrai coût est ailleurs : la même
  séquence réécrite dans 29 sources, 1 724 `console.*` sans niveau ni
  contexte, 111 variables d'environnement lues à la main dans 70 fichiers, et
  quatre écrans de 2 400 à 4 150 lignes.
- Beaucoup de règles de CLAUDE.md (« un seul chemin pour… ») ne sont
  vérifiées par rien : 21 fichiers importent encore `html-entities` en direct,
  16 calculent leur propre distance de Levenshtein, 51 définissent leur
  `sleep`. **Une règle non outillée finit contournée**, par un humain ou par
  un agent.
- Le projet n'a **aucun hook Claude**. Les régressions de format (le
  `s3tcSidecars.generated.ts` du 8 décembre) et les modifications de fichiers
  générés ne sont rattrapées qu'en fin de parcours.

## 2. Mesures

| Mesure                                                  | Valeur                                                   |
| ------------------------------------------------------- | -------------------------------------------------------- |
| Lignes de production / de tests                         | 435 006 / 209 552                                        |
| `src/providers` / dont pipelines TCG historiques        | 236 035 / ~72 000                                        |
| `naruto/` · `pokemon/` · `dragonball/` · `lorcana/`     | 66 738 · 25 179 · 25 083 · 11 745                        |
| Fichiers de plus de 1 500 lignes                        | 23 (le plus gros : 4 154)                                |
| Code mort (knip, lot A)                                 | 42 fichiers, 1 188 exports, 128 types, 4 dépendances     |
| `console.*`                                             | 1 724 appels → 0 dans `src/` (lot B)                     |
| `process.env` lus directement                           | 638 lectures, 77 fichiers → **0** hors `lib/env` (lot C) |
| Séquence « cache de preuve → GET → promotion » réécrite | 29 fichiers                                              |
| `durableEvidence.ts` déclaratifs                        | 33 fichiers (1 826 lignes)                               |
| Objets `HEADERS` locaux                                 | 39 → 6 (lot D)                                           |
| `sleep` / `delay` locaux                                | 94 attentes → 0 (lot D)                                  |
| HTML lu par regex / par Cheerio                         | 53 fichiers / 4 fichiers                                 |
| `html-entities` importé hors `lib/text/html`            | 20 fichiers → **0** (lot A)                              |
| `fast-levenshtein` importé hors du calcul commun        | 16 fichiers → **0** (lot A)                              |
| `Map` de module dans le code long-vivant                | 70, dont 9 caches sans borne → 0 (lot H)                 |
| E/S disque synchrones dans `app/` et `core/`            | 19 fichiers                                              |
| `eslint-disable` · `as unknown as`                      | 101 · 85                                                 |
| Scripts dans `scripts/` / référencés par `package.json` | 49 / 6                                                   |
| Durée de `pnpm test`                                    | ~7 min 30 → 6 min 27 (lot H)                             |

Depuis le lot A, ces chiffres se reproduisent avec `pnpm health` : jscpd
(104 blocs, 0,45 %) puis knip. knip ignore les exports utilisés dans leur
propre fichier ; sans cette option, il en compte 2 577.

## 3. Chantiers, par lot

Chaque lot se termine par `pnpm exec tsc --noEmit`, `pnpm lint`,
`pnpm format:check` et `pnpm test` au vert, comme d'habitude. L'ordre suit le
rapport gain / risque : d'abord ce qui empêche la dette de revenir, ensuite ce
qui la résorbe.

### Lot A — Faire respecter les règles par l'outillage — fait le 9 décembre

- **Hooks Claude** (`.claude/hooks/`, branchés dans `.claude/settings.json`).
  Après chaque `Edit` / `Write`, Prettier formate le fichier (code, Markdown,
  JSON, CSS) et ESLint vérifie le code ; une erreur revient aussitôt à
  l'agent. Avant chaque écriture, `src/generated/**`, `*.generated.ts`,
  `data/**` et `.env*` (sauf `.env.example`) sont refusés avec la marche à
  suivre. Ils prennent effet dans toute session ouverte dans le projet.
- **Imports verrouillés** (`SHARED_CHANNEL_IMPORTS` dans `eslint.config.mjs`) :
  `html-entities` seulement dans `lib/text/html.ts`, `fast-levenshtein`
  seulement dans le nouveau `lib/text/editDistance.ts`, `p-queue` seulement
  dans `lib/async.ts`. Les 20 et 16 fichiers concernés sont migrés. Les
  distances restent identiques ; seul changement, l'espace insécable devient
  une espace ordinaire au décodage, comme le veut le module commun.
- **Scripts** : `pnpm check` (typecheck, lint, format) et `pnpm health`
  (`health:dupes` avec jscpd, `health:deadcode` avec knip, configurés par
  `.jscpd.json` et `knip.json`).
- **Reste** : rendre `pnpm check` et `pnpm health` autorisés sans confirmation
  dans `.claude/settings.json`, à faire par l'utilisateur. Les dépendances
  mortes repérées par knip (`@tanstack/react-virtual`, `@arkntools/unity-js`,
  `@radix-ui/react-avatar`, `embla-carousel-react`) partent avec le lot G.

### Lot B — Journal commun — fait le 9 décembre

1 724 `console.*` sans niveau ni contexte : impossible de filtrer une
récupération, de taire une source bavarde ou de compter les échecs par source.

- `src/lib/log.ts` : `createLog("Scope")` → `debug` / `info` / `warn` /
  `error` / `child("sous-scope")`, niveau minimal `LOG_LEVEL` (défaut `info`),
  relu à chaque appel. Aucune dépendance.
- **Pas pino** : pino écrit directement sur `stdout`, or
  `lib/admin/catalogueExtractRunner.ts` remplace `console.*` pendant un Extract
  pour recopier chaque ligne dans le journal du job affiché dans l'admin, et 14
  fichiers de tests espionnent `console`. Le journal commun écrit donc par
  `console` : ces lignes restent visibles, et il marche aussi côté navigateur.
- Fait : `src/core`, `src/lib` et `src/app` migrés (173 appels),
  `logHttpFailure` passe par le journal, ESLint `no-console` en erreur sur ces
  trois dossiers (sauf `lib/log.ts` et le tee des Extract, qui remplace
  `console` lui-même).
  Changement visible : les `console.debug` du résolveur de prix sont tus par
  défaut (`LOG_LEVEL=debug` pour les revoir).
- Fait aussi le 9 décembre : `src/providers`, `src/components` et
  `src/effects` (1 348 appels). Les lignes de progression des outils d'Extract
  passent par un journal sans contexte (`createLog()`), texte inchangé.
  `no-console` est en erreur sur tout `src/` ; `scripts/` garde `console`.

### Lot C — Variables d'environnement — fait le 9 décembre

111 variables lues à la main dans 77 fichiers, avec au moins six lecteurs
locaux recopiés (`envMs`, `readPositiveInt`, `resolveConcurrency`,
`isTruthyEnv`…) et une quarantaine de variables absentes de `.env.example`.

- `src/lib/env.ts` : `readEnv`, `hasEnv`, `readEnvFlag`, `readEnvNumber`,
  `readEnvNumberOrNull`. Lecture paresseuse à chaque appel (un jeton absent
  bloque la source sans faire planter l'app), alias historiques passés en
  liste (`["TRAWL_URL", "BYPARR_URL", "FLARESOLVERR_URL"]`), source
  injectable pour les tests.
- Pas de schéma zod central : il nommerait chaque source dans `lib/`, contre
  la règle « le cœur ne nomme pas de source ». Les jetons restent déclarés
  par chaque source dans `info.auth.env`.
- `src/lib/guards/envExampleGuard.test.ts` retrouve chaque nom lu (lecteurs,
  `auth.env`, `packCacheDir`, constantes `…_ENV`, `process.env` des scripts)
  et le compare à `.env.example`, dans les deux sens. `.env.example` documente
  désormais 40 variables de plus (alias Trawl, chemins `PLACARR_*`, réglages
  iCollect, outils APK, variables de développement).
- ESLint `no-restricted-properties` : `process.env` est interdit dans `src/`
  hors de `lib/env.ts` et des tests. `scripts/` et `prisma/` le gardent.
- Petites corrections au passage : `PLACARR_HTTP_RESILIENCE=0` coupe aussi la
  résilience (seul `off` comptait), `ALLOW_REGISTRATION=on` est reconnu, une
  valeur vide n'annule plus le plafond `BARCODE_LOOKUP_TASK_DEADLINE_MS`.

### Lot D — Une seule façon d'écrire une source (1 à 2 semaines, risque moyen)

C'est le plus gros gain de lignes hors TCG. Chaque point se fait source par
source, sous les tests existants.

1. **Recherche avec preuve durable — réorientée le 9 décembre.** Les 30
   séquences « lire la preuve → requête → enregistrer » sont trop
   hétérogènes (POST, GraphQL, recherches en deux temps, résultats
   transformés) pour un helper unique ; 63 tests simulent leurs fonctions
   `read` / `promote`. Le vrai défaut était ailleurs : presque toutes les
   sources enregistraient une liste **vide** comme preuve, alors qu'une page de
   challenge, une analyse qui échoue ou une requête en erreur (GraphQL
   SensCritique, Izneo…) en donnent aussi une, et le worker croyait ensuite,
   pendant toute la durée de la preuve, qu'il n'y avait rien.
   Corrigé à un seul endroit : `createSearchEvidenceStore.promote` refuse un
   résultat vide (`isEmpty` pour une forme qui n'est pas un tableau) sauf si la
   source passe `{ answeredEmpty: true }`. Le certifient : PriceCharting (page
   de résultats reconnue), eBay (réponse Browse valide), Chasse aux livres
   (`answeredEmpty`), Shopify (recherche prédictive), HowLongToBeat (réponse
   2xx) et Algolia. Coût : une recherche vraiment vide est refaite au passage
   suivant pour les autres sources.
   Reste possible plus tard, avec une ADR : déclarer `isSearchUrl` et la garde
   dans `defineProvider` pour supprimer les 33 `durableEvidence.ts`.
2. **En-têtes — fait le 9 décembre.** `browserHeaders("html" | "json",
"fr" | "en")` dans `lib/http/userAgents.ts` remplace 33 des 39 objets
   `HEADERS` (et le `BROWSER_HTML_HEADERS` de `shared/jsonLdHtml.ts`). Les
   en-têtes propres à un site (Referer, Origin, Cookie, Content-Type)
   s'ajoutent par-dessus. Restent à part, avec une raison : l'identité
   Placarr déclarée à BGG, l'`Accept` seul de MobyGames, les `Accept` mixtes
   JSON/HTML de bdovore et hdjv.
3. **`sleep` — fait le 9 décembre.** `sleep(ms, signal?)` dans `lib/async.ts`,
   annulable. 47 copies et 47 attentes en ligne migrées ; ESLint
   (`no-restricted-syntax`) interdit de recopier
   `new Promise((r) => setTimeout(r, ms))`, une course de délai reste permise.
4. **Entités HTML — fait le 10 décembre.** 25 sources décodaient les
   entités à la main (une centaine de `.replace(/&amp;/g, "&")`…, souvent
   partiels : `&eacute;` ou `&#x27;` restaient tels quels). Toutes passent par
   `decodeHtmlEntities` / `decodeHtmlLine` de `lib/text/html.ts` ; BGG et
   PriceCharting, qui encodent deux fois, décodent deux fois par le même
   décodeur ; AchatMoinsCher lit ses prix par `parseEuroPriceCents`. Une règle
   ESLint (`HTML_ENTITY_SELECTORS`, tout `src/` et `scripts/`) refuse désormais
   un décodage d'entités écrit à la main. `BARCODE_CACHE_VERSION` → v88 (titres
   LaunchBox).
5. **Similarité de titres — relevé du 10 décembre.** Le constat de départ
   surestimait : sur 11 sources, 8 utilisent déjà `editDistance` commun
   (`lib/text/editDistance.ts`) pour **classer** des candidats déjà retenus
   (Google Books, Open Library, IGDB, Wikidata, ScreenScraper, Deezer, BGG,
   TMDB) — pas un calcul maison. Les vrais doublons sont trois fonctions de
   similarité à seuil : Steam (`titleSimilarity`, bonus d'inclusion 0,86,
   seuil 0,42), HowLongToBeat (0,9 à partir de 4 caractères, seuil 0,52) et
   PriceCharting (`titleSimilarityScore`, mots communs + distance).
   **Fait le 10 décembre** : le relevé avant / après sur les recherches
   PriceCharting enregistrées a montré que `metadataTitleSimilarity` ne peut
   pas les remplacer — il retire les numéros de suite (« mario kart » →
   « Mario Kart 64 » et « Mario Kart 7 » à 1,00), donc Steam prendrait une
   autre suite que le jeu cherché. Les trois passent par un calcul commun sur
   clés déjà normalisées, `comparisonKeySimilarity`
   (`core/enrich/titles/keySimilarity.ts`), chaque source gardant ses notes.
   Résultat identique vérifié sur 5 060 paires × 3 sources (0 écart) : ce que
   les sources acceptent ne change pas, pas de nouvelle version du cache.
6. **HTML par Cheerio.** Les 53 fichiers qui lisent le HTML par regex migrent
   quand on y touche, avec une fixture avant / après (méthode de l'audit du
   7 décembre sur AtariAge, Geedie et Bédéthèque).
   **18 décembre** : relevé refait, 70 fichiers de `src/providers` lisent
   encore des balises par regex (en tête : MobyGames, PriceCharting, DVDFr,
   Coleka, Naruto Data Carddass, AchatMoinsCher, Chasse aux livres).
   Faits : **DVDFr**, **MobyGames**, **PriceCharting**,
   **AchatMoinsCher**, **LDDb**, **Redump**, **Blu-ray.com**,
   **PrestaShop** (lecteur partagé des 12 boutiques), **Babelio**,
   **Philibert**, **Planète BD**, **Freakxy**, **Games Database**,
   **iCollect**, les **tuiles Coleka**, **OGDB**, **BDphile**, **Gibert**,
   **Esprit Jeu**, **BDfugue**, **Fullset**, **HDJV**, **AbeBooks**,
   **Smartoys**, **CDandLP**, **The Cover Project**, **Bédéthèque** et
   les **tuiles et fiches produit des sites \*cards.fr**, **Goat** (Naruto
   Carddass), les **listes officielles Dragon Ball Masters et Fusion
   World**, **Booknode** (réparé), **Paninimania**, **galeries et checklists TCDB de Leclerc**,
   la **liste carddass.fr de Bleach**, **narutotcgcards**, **nindodb**,
   **narutocardguide**, **Narutopia**, **Suruga-ya** (Naruto), les
   **listes officielles Bandai** (bandaicg.com, carddas.com) et les
   boutiques **Avalon**, **Fril** et **stop2shop**, **Hinokunian**,
   **Manga-News**, l'**index Apache de carddass.fr** et les **titres de
   fiche Suruga-ya** (Naruto Carddass).
   Méthode
   retenue :

   - les fixtures du dépôt sont trop petites (souvent écrites à la main) :
     on récupère en lecture seule 20 à 40 vraies pages par source ;
   - un script lance les lecteurs sur chaque page avant et après, puis
     compare les sorties champ par champ. Un écart est soit corrigé, soit
     voulu, expliqué dans le commit et figé par un test ;
   - pas de nouvelle version du cache des codes-barres quand rien ne change
     sur les vraies pages de recherche par code-barres.

   `elementLine` (`shared/jsonLdHtml.ts`) donne le texte d'un élément Cheerio
   sur une ligne, une balise valant une espace comme `cleanHtmlText`
   (`.text()` colle les mots). `schemaOfType` accepte un document déjà
   chargé. Les sites derrière Cloudflare (DVDFr, MobyGames, PriceCharting,
   Nautiljon…) se lisent par Trawl : `TRAWL_URL` n'est pas lancé en local
   (port 8191), seule l'instance de Micromania (8192) tournait le
   18 décembre.

   Résultats :

   - DVDFr, aucun écart sur 46 pages, sauf les « autres éditions » des
     recherches par titre, maintenant lues avec leur propre format ;
   - MobyGames, aucun écart sur 27 pages (218 résultats) ;
   - PriceCharting, 79 pages (22 vraies, 57 réponses des golden-masters) :
     liens de recherche décodés (`&#43;` coupait l'URL à son `#`), galerie
     lue sans dépendre de `#full-prices` ;
   - AchatMoinsCher, 27 vraies pages : adresses d'images décodées
     (`&amp;`). `BARCODE_CACHE_VERSION` → v91 ;
   - LDDb, 23 vraies pages : fiches identiques (le verso n'est que dans le
     script qui retourne la pochette, il y est lu) ; recherche corrigée,
     sans résultat perdu : la ligne d'un résultat est celle de son lien
     (ses marqueurs n'ont pas les zéros de l'identifiant), les titres d'un
     seul mot et les titres surlignés ne sont plus perdus (« alien » ne
     trouvait aucun Alien de 1979, il en trouve 25). `BARCODE_CACHE_VERSION`
     → v92 ;
   - Redump, 28 pages : aucun écart ;
   - Blu-ray.com, 28 pages (12 recherches rapides, 14 fiches) : aucun
     écart ;
   - PrestaShop, 27 recherches AJAX de 9 boutiques et 16 fiches : la
     description longue des pages minifiées de BCD Jeux
     (`class=product-description` sans guillemets) est enfin lue (4 fiches
     sur 16) ; le prix des vignettes IQIT est décodé. La stratégie `iqit`
     reste gardée (décision prise au retrait de ChipWeld), aucune boutique
     ne l'emploie aujourd'hui.
   - Babelio, 20 vraies pages : **source cassée par la refonte du site**
     (fiches sans auteur, éditeur, ISBN, pages, date, série ni note ;
     recherche HTML vide). Lecteur réparé sur la mise en page actuelle
     (JSON-LD `Book`, `biblio-table`, grille `.lv-item`), l'ancienne gardée
     en repli. `BARCODE_CACHE_VERSION` → v93 ;
   - Philibert, 34 vraies pages : recherches et avis identiques ;
     descriptions complètes (l'ancien lecteur coupait au premier `</div>`)
     sans le titre ni les téléchargements, note du bloc d'avis lue (au-delà
     de la fenêtre de 5 000 caractères de l'ancienne regex) ;
   - Planète BD, 8 recherches et 27 fiches : **source cassée par la
     refonte du site** (Nuxt). `/recherche?mot-clef=` ne rendait plus de
     résultat, les fiches n'avaient plus ni auteur, ni éditeur, ni ISBN,
     ni date, ni genre, et la note comptait 46 étoiles (légende comprise).
     Lecteur réparé : recherche `/recherche.html` (BD et manga), JSON-LD
     `Book`, note lue sur `aria-label` (« 3 sur 4 »), palier nommé par la
     légende du site, barème du fait note lu sur la page (il affichait
     « /5 »). Limite : la carte de recherche ne donne que « Série Tn »,
     sans le titre d'album ; une recherche par titre d'album seul passe
     donc moins souvent le filtre d'alignement. `BARCODE_CACHE_VERSION`
     → v94 ;
   - Freakxy, 19 recherches (9 par EAN) : 16 prix faux retirés. Le badge
     de remise (« - 6% », classe `banner-special-price`) devenait 6,00 €
     sur les articles dématérialisés sans prix affiché.
     `BARCODE_CACHE_VERSION` → v95 ;
   - Games Database, 14 recherches et 14 fiches, choisies par le même
     postback ASP.NET que le provider : aucun écart ;
   - iCollect, 23 fiches (cookie `ice_human` de la page d'attente, comme
     `ICE_HEADERS`) : aucun écart. Les sitemaps XML restent lus en flux.
   - Coleka, 60 pages de liste déjà en staging (`data/*/staging/coleka*`,
     42 k5 et 16 historiques) : aucune tuile perdue, 2 749 identiques. Le
     lecteur partagé (`shared/coleka/listingItems.ts`) prend en plus les
     tuiles historiques `lib_has_1_lines` (sans « Ref. ») et les dumps
     navigateur (`data-cursor-ref` sur le titre) : 540 tuiles de plus.
     Leclerc et Bleach gardaient chacun leur copie de la regex historique ;
     ils lisent maintenant les deux gabarits par le lecteur partagé, avec
     des cartes et des rejets identiques sur leurs propres pages. Pas dans
     la recherche par code-barres : pas de nouvelle version du cache ;
   - OGDB, 8 recherches et 24 fiches : le système est lu dans sa cellule
     (la regex avalait la ligne d'en-tête « Allgemeine Informationen » dans
     le premier libellé, « System » retombait sur la balise <title> coupée
     au « / » : « Nintendo Super Famicom/SNES » donne enfin `snes`) ; un
     développeur par ligne (« Nintendo Co., Ltd. » n'est plus coupé).
     `BARCODE_CACHE_VERSION` → v96 ;
   - BDphile, 4 pages d'index, 11 listes de numéros, 23 fiches : index et
     listes identiques ; l'éditeur, dans un lien, est enfin lu (15 fiches),
     les descriptions perdent leurs retours chariot Windows. Reste ouvert :
     un hors-série (« Numéro HS2 ») ou un numéro sans libellé donne le
     titre « (A suivre) n°NaN » (composition du titre, pas la lecture) ;
   - Gibert, 8 recherches et 16 fiches : **fiches sans JSON-LD**, le titre
     était celui du référencement (« … livre pas cher - Rene Goscinny -
     bd classiques »), sans auteur, résumé ni jaquette. Lus maintenant :
     `<h1>`, contributeurs sans traducteur, résumé, `og:image` (sans
     `no_image`), attributs par `data-th`. Prix inchangés (option cochée
     du bloc d'achat, avant les offres d'occasion des microdonnées).
     `coverUrlHost` → `media.gibert.com`. `BARCODE_CACHE_VERSION` → v97 ;
   - Esprit Jeu, 8 recherches et 18 fiches : **source cassée**. La
     recherche ne gardait que `/jeu-de-societe/…` (les fiches sont rangées
     par catégorie : 1 résultat sur 8 recherches), le GTIN n'était plus lu
     (aucun code-barres, la recherche par code ne confirmait rien) et le
     prix était le premier `bp_prix` de la page, souvent une suggestion
     (17 faux sur 18). Lu maintenant dans le `Product` / `ProductGroup`
     JSON-LD, tuiles `.bp_designation`, repli hors `.product_box`. Pages
     en ISO-8859-1 décodées en Windows-1252 par `responseBodyText`
     (`lib/http/bodyText.ts`, jeu `"windows-1252"`), qui remplace aussi
     les décodeurs de Babelio et de Paninimania. `BARCODE_CACHE_VERSION`
     → v98 ;
   - BDfugue, 6 recherches et 26 fiches : recherche identique, mais la
     fiche avait changé de libellés (« Pages : », « Parution : ») et range
     éditeur et genres dans des liens : ni éditeur, ni genre, ni pages, ni
     date n'étaient lus, et un résumé en paragraphes était coupé au
     premier. Lu maintenant par `.product-attribute-value` et son libellé
     précédent. La cellule « Genre(s) » mêle rayons (`/bd/bd-polar`) et
     sélections (`/selections/…`, `/noel/…/…`) : seuls les rayons restent.
     Gagnés : éditeur sur 25 fiches, genre, pages et parution sur 26.
     `schemaOfType` accepte un `@type` en URL schema.org.
     `BARCODE_CACHE_VERSION` → v99 ;
   - Fullset, 6 recherches (326 cartes) et 24 fiches : sortie identique.
     La fiche donne parfois une « Référence » (code produit, `NES-AL-FRA`,
     `PCSB-00190`) que le lecteur ne prend pas encore ;
   - HDJV, 21 fiches et 21 galeries : **source cassée**. Derrière Anubis,
     le solveur rend les pages tantôt brutes, tantôt sérialisées par le
     navigateur, liens en `&amp;code=` : la regex (`&code=`) perdait le
     code du jeu (14 fiches jetées sur 21) et le nombre de pages de
     galerie (recto seul, 9 galeries). Cheerio décode les attributs ; une
     fiche sans galerie reprend le code de la recherche ; « n/c » vaut
     valeur vide (il passait comme code-barres et faisait rejeter la
     bonne fiche). `BARCODE_CACHE_VERSION` → v100 ;
   - AbeBooks, 19 fiches : **source réparée**. Fiches en ISO-8859-1
     lues en UTF-8 (« Ast�rix », « Herg� », 8 fiches) ; titre pris du
     seul `<title>`, dont l'auteur n'était retiré qu'après un numéro de
     tome (« Germinal - Emile Zola »). La notice `Book` du JSON-LD donne
     nom et auteur séparés, le `<title>` reste le repli. 9 titres et
     6 auteurs corrigés ; offres, couvertures et séries identiques.
     `BARCODE_CACHE_VERSION` → v101 ;
   - Smartoys, 8 recherches et 32 fiches (via le solveur, Cloudflare en
     direct) : sortie identique. Le prix d'occasion de repli (colonne
     « Prix min. » des magasins) se lit dans le texte de la cellule,
     donc aussi en « € » sur une page réécrite par le navigateur ;
   - CDandLP, 8 recherches (397 annonces) et 24 fiches : **source
     réparée**. L'année venait du premier « 19xx/20xx » du haut de page,
     l'espace de noms XHTML (`…/1999/xhtml`) : 22 fiches sur 24 sortaient
     en 1999. Elle vient du seul champ « Année » (17 années réelles,
     7 vides) ; la description, qui reprend le titre, n'est plus lue pour
     l'année. La recherche lisait alt et vignette dans une fenêtre de
     500 caractères (titres coupés à l'apostrophe, alts longs perdus,
     photos vendeur ignorées) : chaque carte est lue en entier, titre
     texte de la carte quand la pochette n'a pas d'alt. 59 titres
     complétés, 42 vignettes et une annonce gagnées.
     `BARCODE_CACHE_VERSION` → v102 ;
   - The Cover Project, 8 recherches et 24 pages de jeu : sortie
     identique ;
   - Bédéthèque, 25 fiches et 5 pages de série : **source cassée**. Le
     gabarit actuel range les détails dans une fiche `dl.bdt-sheet` par
     édition, le métier après le lien (`<small>(Scénario)</small>`) et
     les annonces en `div.bdt-classified` : éditeur, année, dépôt légal,
     format et auteurs étaient vides sur les 25 fiches. Le code-barres
     venait du champ caché `EAN` du widget d'achat, souvent celui d'une
     autre édition (réédition pour une EO sans ISBN, édition voisine,
     « bdg-22956 ») : il vient du champ « EAN/ISBN » de la fiche de
     l'album, ISBN-10 converti (`bookIdentifierToEan13`), vide sinon.
     3 codes-barres faux retirés, 2 corrigés ; « <Collectif> » gardé ;
     un one-shot ne prend plus « Connexion » pour sous-titre.
     `BARCODE_CACHE_VERSION` → v103 ;
   - sites \*cards.fr (`shared/tcgcards/tile.ts`, `parseProducts.ts`),
     20 pages de liste de 12 sites (690 tuiles) et 6 pages de catégorie +
     18 fiches produit de 5 sites : sortie identique. Chaque tuile est son
     sous-arbre `div[data-item]` (plus de borne heuristique pour la
     dernière) ; `elementLines` (dans `shared/jsonLdHtml.ts`) lit une
     cellule sur plusieurs lignes ;
   - Goat (`narutocarddass/parse/catalogues.ts`), 18 pages de 9 extensions :
     mêmes cartes, noms et faces. Les variantes ne venaient que du
     `data-name` du formulaire d'achat, absent d'un produit en rupture ; le
     `h4.name` de chaque tuile `li.product` est lu en plus : 136 variantes
     (291 → 427) et 9 raretés gagnées ;
   - liste officielle Dragon Ball Masters (`dbscg/parse/cardlist.ts`),
     13 recherches réelles (8 séries FR, 5 EN : 2 301 cartes, dont 162
     Leaders recto-verso) et les deux index : sortie identique. Le message
     du commit 3d92930e annonce par erreur 2 361 cartes et 177 Leaders ;
   - liste officielle Fusion World (`dbsfw/parse/cardlist.ts`), 12
     recherches réelles (6 séries EN, 6 asia-en : 2 132 cartes) et les deux
     index : sortie identique ;
   - Booknode, 10 recherches et 30 fiches : **source cassée**. Depuis le
     retrait de r.jina.ai (5 décembre), `/search?q=` arrive en HTML avec
     des résultats chargés par script ; le seul « livre » lu était l'aide
     (`/aide/route_1`). La recherche passe par
     `/qsearch/ajax_quicksearch.php` (JSON), que le site appelle lui-même :
     5 candidats par recherche. Les liens d'achat sont relatifs : la regex
     (URL absolue) ne lisait aucun prix, 128 lus sur 27 fiches.
     `BARCODE_CACHE_VERSION` → v104. Les lecteurs Markdown (`markdown*`)
     ne reçoivent plus de Markdown : chemin mort à retirer ;
   - Paninimania (`shared/paninimania/albumPage.ts`, fiches album lues
     par la Sync Leclerc), 20 fiches réelles : sortie identique ; seuls
     les blocs de finitions passent par Cheerio, le texte de page reste
     une conversion HTML → texte ;
   - galeries TCDB de Leclerc (`leclerc/tcdbFaces.ts`), 22 pages de 11
     sets : mêmes cartes, numéros et faces ; la regex du lien s'arrêtait
     à l'apostrophe du slug, d'où 10 noms coupés (« Bienvenue dans L ») ;
     le nom vient du titre `<h3>` quand la ligne n'en lie pas. Relevé de
     staging et ledger `tcdb-marvel20` à refaire par une Sync Leclerc ;
   - checklists TCDB de Leclerc (`leclerc/harvestViaFlare.ts`), 8 listes
     de 4 sets Marvel (432 cartes) : mêmes numéros et liens ; le nom
     venait du slug (« La Gu pe », « Le Ca d ») et vient de la cellule de
     description (« La Guêpe », « Le Caïd », « Courage +2 ») : 158 noms
     corrigés, 11 raretés gagnées (lues aussi après un texte simple). La
     liste Coleka Disney du même fichier (`parseColekaListingHtml`, appelée
     seulement par son `main`) ne lit plus rien : plus de
     `product-title` sur la page ;
   - article d'annonce Leclerc (`leclerc/ledgerSync.ts`, dates et seuil
     d'une opération), 8 articles réels : sortie identique ;
   - index des séries Pokécardex (`pokemon/tcgdex/scrape/pokecardex/
seriesIndex.ts`), liste réelle (251 séries) et 15 pages de série :
     sortie identique ;
   - feuilles Simey (`pokemon/live/foil/simeySheet.ts`), deux dépôts
     réels : identiques ; `pageStylesheets` (index.html) par Cheerio,
     `cardLayers` reste une lecture du source `Card.svelte` (pas du HTML) ;
   - fiches Lorcana de Play-In (`playin/tcgCards.ts`), 4 recherches et
     20 fiches : l'édition venait du premier « … Chapitre N » du texte,
     scripts compris (menu « Booster Hyperia City Chapitre 14 » du JSON,
     « Premier Chapitre » d'une autre édition) : 10 éditions fausses, la
     carte ne correspondait plus à son printKey. Elle vient de l'option
     choisie du sélecteur d'édition ; prix lus dans le texte visible
     (2 faux prix « neuf » tirés du JSON retirés) ;
   - Redump (`redump/parse.ts`), dernière regex de balise (cellule
     « Barcode » découpée aux `<br>`) : `elementLines` ; 28 fiches, sortie
     identique ;
   - ScanFlip (`shared/scanflip/client.ts`, Naruto Mythos et
     Yu-Gi-Oh!) : **source cassée**. La tuile porte le code en
     `<span title="KS-001">` et Naruto Mythos lie `/cards/` : la regex ne
     lisait plus aucune carte Mythos, et `harvestScanflipCards`, voyant
     0 carte en page 1, n'ouvrait aucune page suivante. Le ledger
     `data/naruto/mythos/sources/scanflip-mythos.json` a été réécrit vide
     le 17 décembre (`count: 0`), sans copie ailleurs. Tuiles lues par
     Cheerio (Yu-Gi-Oh! : 20 cartes, noms imprimés ; Mythos : 0 → 7
     codes). **Reste, moisson complète** : le serveur ne rend que
     20 tuiles (sur 403 et 42 740), l'appel Telefunc des pages suivantes
     répond 400, `?page=2` ne rend rien ; à rechercher (skill
     `source-research`) avant toute nouvelle Extract Mythos, qui
     réécrirait un ledger partiel ;
   - cardlists nikita (`shared/nikita/cardlist.ts`, Bleach SCB et Dragon
     Ball Card Game), quatre listes réelles : sortie identique ;
   - fiches Deckcardmania (`dragonball/dbsjcc/harvest/deckcardmania.ts`),
     24 albums réels : identiques, sauf la dernière carte de trois pools
     Super Série, perdue par le découpage du HTML et retrouvée ;
   - listes Hatatoy (`dragonball/dbsjcc/harvest/hatatoy.ts`), 5 pages
     réelles : sortie identique ;
   - liste officielle Dragon Ball Heroes (`dragonball/dbh/scrape/cardlist.ts`),
     hub et 5 catégories (671 cartes) : sortie identique ;
   - collections ColleX (`shared/collexstash/parseCollection.ts`, repli
     `<img>`), 6 collections avec et sans scripts : sortie identique ;
   - libellés du filtre Type des sites \*cards.fr
     (`shared/tcgcards/parseCommonBacks.ts`), 23 pages de 15 sites :
     sortie identique ;
   - dernières regex de balise de Myludo (meta), HowLongToBeat et Back
     Market (script JSON), The Cover Project et CDandLP (`elementLines`),
     fiche carte Fusion World (nœuds texte) : jeton, charge, 24 pages de
     jeu, 8 recherches et 7 fiches réelles identiques ; HowLongToBeat sans
     page réelle (défi client, même par le solveur) ;
   - Canal BD (`canalbd/fetch.ts`), **recherche réparée** : les ~30 cartes
     promo du menu (`card-booksm`) passaient avant les résultats
     (`card-book` sous `section#content`) et les appelants n'en gardent
     que 4 à 8, donc la recherche par titre ne lisait jamais un vrai
     résultat ; cartes lues sous `#content`, le reste par Cheerio. 14
     fiches et 6 pages d'offres identiques, 6 recherches sans les 26
     promos ; `BARCODE_CACHE_VERSION` → canonical-v105 ;
   - librairies (`shared/bookshopStorefront.ts`), **recherche Furet du
     Nord réparée** : furet.com est passé sous ePagine (fiches
     `/livre/<EAN>-…/`, attributs `p.libelle` + `p.info`) et la recherche
     ne trouvait plus rien (0 résultat sur 4 recherches réelles). Le format
     d'URL se déclare (`productPath`, `searchLinks`, `titleSelector`,
     `authorSelector`), le reste passe par Cheerio. 24, 1, 24 et 24
     résultats ; 10 fiches identiques sauf le nombre de pages, lu sur
     toutes, et les auteurs séparés (7 fiches) ; `BARCODE_CACHE_VERSION` →
     canonical-v106. **decitre.fr a fermé** (« Fermeture du site » sur la
     recherche et les fiches, renvoi vers furet.com) : le fournisseur
     `decitre` ne rend plus rien, son retrait est à trancher par le
     propriétaire ;
   - liste des cartes carddass.fr de Bleach (`bleachscb/parse/
carddassFr.ts`, copie Wayback dans `curated/`) : 80 lignes, identiques ;
   - jeu de cartes Naruto 2026 (`narutocardgame/`) : narutotcgcards, liste
     (47 liens) et 34 fiches ; nindodb, liste (44 liens) et 22 fiches ;
     narutocardguide, liste de 48 tuiles : sorties identiques ;
   - check-lists Narutopia (`naruto/shared/narutopia/`, Kayou, Héritage,
     Mythos), 24 pages, 1 248 entrées : identiques, sauf deux faces
     corrigées. La face se cherchait dans les 5 000 caractères avant le
     titre, `data-srcset` d'abord : les cartes NRZ08, qui n'ont qu'un
     `data-src`, prenaient le srcset d'une carte précédente (NRZ08-HR-001
     recevait HR-200). Chaque titre prend maintenant la face de la
     dernière image vue ;

   Pièges vus en route :

   - un `<td>` écrit hors de tout `<table>` disparaît au parseur HTML5
     (comme dans un navigateur) : les tests écrits à la main doivent l'y
     mettre ;
   - `.text()` décode déjà les entités : ne pas redécoder derrière ;
   - les réponses enregistrées tronquées (`<!-- truncated … -->`) gardent
     leur dernière ligne ouverte, que Cheerio referme.
   - tableaux imbriqués (Games Database) : itérer sur les `tr` reprend les
     lignes intérieures depuis la ligne englobante ; partir des cellules ;
   - `\bprice\b` d'une regex matche aussi `banner-special-price` : le
     sélecteur `.price` ne prend que la classe exacte.
   - une page en ISO-8859-1 lue par axios sans réponse en octets
     (`responseType` à `"arraybuffer"`) arrive décodée en UTF-8 : les
     accents écrits en clair (hors entités) deviennent `�`. Lire les
     octets et passer par `responseBodyText` en `"windows-1252"`.
   - une page servie par le solveur peut être la sérialisation du
     navigateur (balises en minuscules, `tbody` ajouté, `&amp;` dans les
     `href`) : une regex écrite sur le source brut la manque, Cheerio
     lit les deux.

   **AchatMoinsCher, décidé le 18 décembre** : les images différées
   (`data-src`) d'une fiche sont des produits suggérés ou des logos de
   marchands, jamais l'objet ; elles ne sont plus candidates de jaquette
   (32 retirées sur 4 des 20 fiches du corpus, première candidate
   inchangée partout).

   **Chasse aux livres, pas fait** : sa recherche passe par une session
   (page de recherche → jeton → `rest/search-results` en JSON) ; Trawl seul
   renvoie un corps vide. Constituer le corpus demande de rejouer ce
   parcours ; la fixture `search-results-byparr.html` ne suffit pas.

   **Chasse aux livres, relevé du 20 décembre (`recheck`)** : la source ne
   rend plus rien. Cause : à la requête du client partagé (en-têtes
   `browserHeaders("html")`), la page de recherche est une vérification
   reCAPTCHA (« Vérification robot »), sans jeton `data-hash` ; la requête
   de résultats rend alors `c: 0`, enregistrée comme réponse vide pour
   30 minutes. Un agent minimal (curl) reçoit la vraie page, et le parcours
   page → jeton → `rest/search-results?h=…&p=1&l=1&duih=` rend bien les
   résultats (`c`, `redir` vers la fiche). Non contourné : changer les
   en-têtes pour éviter la vérification reviendrait à esquiver la détection
   de robots. À voir avec le propriétaire (accès officiel, ou source
   abandonnée). Piège : ne pas lire le « 0 résultat » comme une réponse du
   site quand la page de recherche n'avait pas de jeton.

   **Nautiljon, pas fait** : Trawl est refusé (« Tier 3 failed (http-403) »,
   il réclame un proxy résidentiel `RESIDENTIAL_PROXY_URL`). Sans vraies
   pages, pas de migration ; la source elle-même passe-t-elle encore en
   production ? À vérifier dans l'admin (`recheck`).

   **Chocobonplan, pas fait** : la fiche se découpe par commentaires
   (`<!-- START_DESCRIPTION -->` … `<!-- END_DESCRIPTION -->`) et la
   « section produit » court du début d'un `<article>` jusqu'à ce
   commentaire, au milieu de l'article : aucun sous-arbre DOM n'y répond.
   Il faut d'abord décider, sur de vraies fiches, quels blocs portent les
   images du produit.

   **Fiche carte \*cards.fr (`shared/tcgcards/cardPage.ts`), retirée le
   19 décembre** : `parseDbscardsCardPage` n'avait aucun appelant hors de
   son test depuis son ajout (15 août) ; supprimé sur décision du
   propriétaire plutôt que migré. Il reste dans l'historique git si une
   lecture des fiches carte devient utile.

   **Suruga-ya (Naruto Carddass, 疾風伝, Data Carddass), fait le
   19 décembre** par le solveur local (`127.0.0.1:8192`, compatible
   FlareSolverr). Les trois copies passent par un lecteur partagé
   (`naruto/shared/surugaSearchPage.ts`). 23 vraies pages : 疾風伝,
   catégorie Data Carddass et prix d'occasion identiques. **Deux
   rattachements faux corrigés** : en recherche Carddass, 9 cartes sur 23
   recevaient le titre d'une autre tuile (un lien de fiche sans titre
   faisait partir la regex trop tôt) ; en rachat Data Carddass, le second
   champ `shinaban` (panier) décalait chaque titre d'une ligne et en
   perdait une. Les listes déjà enregistrées (`suruga-ya-*-listings.tsv`)
   ont les bons couples pour les identifiants vérifiés : le défaut aurait
   touché les prochaines moissons. Le prix lu dans les tuiles Carddass,
   jamais rempli, est retiré.

   **Listes officielles Bandai et boutiques (Naruto Carddass, 19 décembre)** :
   - `narutocarddass/parse/bandai.ts`, pages Wayback du staging (14
     anglaises, 1 752 lignes ; 23 japonaises, 1 317 lignes) : japonais
     identique ; 7 noms anglais corrigés, que la regex coupait au premier
     `<br>` (« Evil Illusion: » pour Evil Illusion: Death Mirage Jutsu)
     ou gardait avec `&quot;`. Titres anglais mis à jour à la prochaine
     Sync (étape checklists) ;
   - `narutocarddass/parse/marketplace.ts` : Avalon (EUC-JP, 39 cartes) et
     stop2shop (120 cartes, 12 fiches) identiques ; Fril, 7 recherches :
     **l'URL de chaque annonce était fausse**. Prise au n-ième lien de la
     page alors que chaque tuile en porte deux, elle menait à une autre
     annonce. Chaque annonce prend maintenant son propre lien.

   **Catalogue Carddass, suite (19 décembre)** :
   - Hinokunian (`narutocarddass/parse/catalogues.ts`), les 53 pages du
     relevé (1 808 cartes) : identiques ;
   - Manga-News (même fichier), 6 pages de decks par le solveur (403 en
     direct) : identiques ; le texte de page passe par `elementLines`
     partagé au lieu d'une copie locale ;
   - index Apache de carddass.fr (`pipeline/coverage.ts`), 8 pages
     Wayback : identiques ;
   - titres de fiche Suruga-ya (`scrape/titles.ts`) : **la regex ne lisait
     rien** sur les pages rendues par le solveur, que ce module demande :
     leur `<title>` garde « <中古> » en clair. Lus maintenant par
     `surugaPageTitle` (lecteur Suruga-ya partagé), testé sur les deux
     formes.
     `catalogues.ts` garde ses lecteurs Nikita, en attente du lecteur
     partagé `shared/nikita/cardlist.ts` : il reste au compteur.
   - arcadegamecards (`narutodatacarddass/arcadeGameCards.ts`), catégorie
     et index des envois par le solveur : **14 cartes au lieu de 5**. Le
     titre `<h2>` met son texte dans un lien, que la regex lisait vide ;
     la référence cherchée ensuite dans l'adresse (« dn1-08 », pas
     « dni1-08 ») manquait, et la carte disparaissait.
   - catalogue Data Carddass (`narutodatacarddass/parse/catalogues.ts`) :
     listes officielles DN, NM, NF et NX (43 pages du staging, 1 405
     cartes) et relevé du blog nao-yoshi (4 articles par le solveur, 746
     lignes) : identiques, ordre compris.
   - prix narutocardgame.gg (`naruto/shared/gg/ggArchiveHarvest.ts`),
     **source réparée** : vides depuis le 17 décembre, le site ayant
     déplacé ses tables vers `/prices/<jeu>` (liens `/<jeu>/cards/…`,
     pages de 100). Lus maintenant avec la pagination : 100 cartes par
     page, 49 sur 49 pour Mythos, numéro lu pour 92 à 100 % des lignes.
   - faces Ultra Anime Collection (`narutoultra/sources/faces.ts`) :
     100 lignes sur la page set réelle, identiques avant et après et au
     registre installé.
   - listing Arcade Game Cards des Ninja Ranks
     (`narutoranks/parse/catalogues.ts`) : 78 cartes et 3 refus sur les
     trois pages réelles, identiques avant et après.
   - cardlists Nikita du Carddass (`narutocarddass/parse/catalogues.ts`) :
     428 cartes, 13 et 393 faces, identiques champ par champ avant et
     après ; les entités sont maintenant décodées.
   - faces naruto-card.jp (`naruto/shared/narutocardjp/parse.ts`),
     **faux positif corrigé** : une tuile sans photo recevait le logo de
     la boutique comme face (51 lignes dans le registre Data Carddass,
     non installées). Six pages réelles : 122 faces, les mêmes qu'avant
     moins les six logos.

   **Faux positifs du relevé (Naruto)** : `narutokayou/pipeline/
relocateAliases.ts`, `narutocarddass/pipeline/index.ts` et
   `narutocarddass/scrape/scrapeCards.ts` n'ont un « < » que dans des
   commentaires (`cards/<set>/…`) ; ils sortent de la liste.

   **Primegame (Naruto Carddass), pas fait (19 décembre)** : la boutique ne
   liste plus de cartes Naruto (`/ajax/get_singles` répond « 0 result(s) »
   pour chaque extension, même avec la session de la page d'extension) ;
   le relevé déjà fait reste dans le ledger. Sans page réelle à comparer,
   le lecteur n'est pas migré.

   ~~**Hinokunian (Naruto Carddass), lecteur sans moissonneur**~~ —
   rebranché le 19 décembre (option « rebrancher », retenue par les deux
   sessions avec l'accord du propriétaire ; « figer en `curated/` »
   écartée : le site est vivant et `data/` doit rester re-dérivable).
   `goatLastPage`, sans appelant, est retiré. `scrapeHinokunian` revient
   dans `narutocarddass/scrape/catalogues.ts` et l'Extract Carddass
   l'appelle (étape japonaise, à côté des relevés Nikita) : 53 pages à
   900 ms, lecture SHIFT_JIS par `httpGet`. Une page sans réponse garde le
   relevé précédent entier, pour ne pas retirer de sorties à la checklist
   Data Carddass ni de noms japonais. Le commentaire de
   `narutodatacarddass/harvest.ts` dit maintenant qui moissonne. Contrôle
   en direct sur les trois pages `cardbattle` : 50, 42 et 41 cartes,
   comme le relevé du 20 août.

   **Reste au 19 décembre, recompté** (le compteur de `docs/backlog.md`
   était descendu à 2 en retirant des fichiers sans les recompter) :
   21 fichiers lisent encore du HTML par regex (20 sans le site officiel
   Lorcana, réécrit pour WordPress, ci-dessous).

   - part Naruto : aucune. `arcadeGameCards.ts`,
     `narutodatacarddass/parse/catalogues.ts`, `ggArchiveHarvest.ts`,
     `narutoultra/sources/faces.ts`, `narutoranks/parse/catalogues.ts`,
     les lecteurs Nikita de `narutocarddass/parse/catalogues.ts` et
     `naruto/shared/narutocardjp/parse.ts` faits depuis ;
     `narutodatacarddass/pipeline/probeG8903.ts`, sonde à usage unique
     déjà passée, supprimée avec l'accord du propriétaire (ce1bbac5) ;
   - autres sources : aucune. `canalbd/fetch.ts` (cca34c45) et
     `shared/bookshopStorefront.ts` (050d2030), deux lecteurs entiers et
     pas des restes d'une regex comme écrit d'abord, faits depuis. Faits
     avant (a4494e79) : Myludo,
     HowLongToBeat, Back Market, The Cover Project, CDandLP, fiche carte
     Fusion World. Hors du point : `steam/fetch.ts` (`supported_languages`
     de l'API JSON) et `dragonball/dbscg/harvest/mastersFacts.ts` (texte des
     cartes d'un dépôt JSON) nettoient des fragments HTML rangés dans du
     JSON, pas des pages.

   **Site officiel Lorcana (`lorcana/lorcanatcg/scrape/officialSite.ts`),
   fait (19 décembre)** : disneylorcana.com est passé sous WordPress ; le
   lecteur est réécrit en Cheerio contre le nouveau site. Menu Produits
   (tout lien vers `/<lang>/product/<slug>/`, libellé localisé) complété par
   le sitemap Jetpack (`/en/sitemap.xml`, seul à lister les anciennes
   extensions), images Jetpack `i0.wp.com/…?fit=` ramenées à l'original
   `wp-content/uploads/…`, spoilers reconnus au format carte des images
   (`width`/`height`), « Contents Include » / « Contenu : » lus bloc par
   bloc. Garde `judgeOfficialSiteHarvest` : une moisson vide, sans image, ou
   de moins de la moitié du ledger durable ne réécrit plus
   `official-site-pages.json` et ne purge plus le staging. Fixtures : vraies
   pages du jour (`scrape/fixtures/official-site/`). Moisson réelle dans un
   dossier de données temporaire : 24 fiches × 4 langues (94 pages, 2
   absentes en IT), 148 packshots, logos FR de 12 extensions ; une moisson
   tronquée à 2 fiches par langue est refusée (8 pages contre 94). Le ledger
   de `data/lorcana/` reste vide jusqu'à la prochaine Sync Lorcana, à lancer
   par le propriétaire. Restent des promos croisées classées sur la fiche
   qui les montre (le Trésor IQ3 sur Invasion épineuse, le coffret
   Collection Starter sur Contrées inconnues), comme sur l'ancien site.

   ~~**dbzcollection (Dragon Ball JCC et Lamincards), pas fait**~~ — fait
   le 19 décembre, contre le nouveau catalogue. Le site a été refait : toute
   page `/2v2/` redirige vers `/catalogue/serie.php?id=<ids>` (même `ids`
   que les ledgers) ou vers l'accueil (fiches AJAX). Les `cardId`, `packId`
   et chemins d'images (`/cartes/<idc>/<ids>/h400_…`, `h3000_` en HD) n'ont
   pas bougé. Chaque page série porte toutes ses cartes et packagings dans
   le JSON `<script id="apercu-donnees">` (numéro, nom, rareté, « Autres
   infos », images, fiche `/carte/<id>`), lu par Cheerio dans
   `shared/dbzcollection/site.ts` (`parseDbzcSeriePage`). Les fiches
   `/carte/<id>` n'en disent pas plus ; on ne les lit pas.
   Chaque pack garde sa grammaire : `D-1` / `DB-001` côté JCC,
   Regular/Silver/Gold et `S5` / `G7` côté Lamincards. Les noms IT/ES
   viennent maintenant de la page série : plus de requête par carte.

   Le nouveau site ne publie plus les stats TCG (prix d'appel, pouvoir,
   pouvoir caché, nature). Pour les parts 1 à 10, elles restent dans les
   fiches 2v2 archivées (`data/dragonball/jcc/staging/dbzcollection-contents`,
   1 398 fiches, 660 avec un pouvoir caché), lues par
   `dbsjcc/harvest/dbzcollectionArchive.ts` et jamais réécrites. L'archive
   l'emporte sur le site pour les champs qui fixent les printKeys : le site
   a renommé Prism → Holo sur trois cartes de la Série 10. Super (ss1–ss6)
   n'a pas d'archive et la Wayback n'a aucune fiche : les trois groupings
   ss1 qui venaient de l'AJAX (`db0184-main`, `db0189-holo`,
   `db0189-holohommesupersaiyan`) sont épinglés dans
   `dbsjcc/curated/sources/dbzcollection-groupings.json`. Preuve : la face
   HD actuelle du site est identique (md5) à la face installée. La moisson
   des pouvoirs ne fait plus de requête. La moisson « Autres infos » ne
   remplace que les sets qu'elle a relus : un set non relu garde ses lignes.
   Les anciennes captures (`listing.html`, `listing_<set>.html`,
   `<set>.listing.html`) restent ; les nouvelles pages sont mises en cache
   sous `serie*.html`.

   Avant/après, sur les 26 pages série relevées le 19 décembre (lecture
   seule) :
   - JCC parts 1–10, promo et SP : 1 398 cartes, comme les listings 2v2 en
     cache. Mêmes `cardId`. Pour numéro, nom, « Autres infos », canal et
     grouping : 0 écart avec les ledgers `dbzcollection-names`, `-contents`
     et `-pouvoirs`.
   - Super ss1–ss6 : 957 cartes, autant de dossiers que les prints
     installés. Les lettres d'art `a`/`b`/`c` de ss2–ss5 viennent de la
     carte canonique posée à l'install, pas de la moisson.
   - Lamincards : 1 443 cartes lues, contre 1 404 fiches en staging. Aucun
     dossier perdu, mêmes `cardId`. Seul écart sur les noms : 62 noms
     moissonnés avec des entités non décodées (`Ka&iuml;o`) sont maintenant
     propres (`Kaïo`). Nouveau : fror 212 (200), oro 202, smeraldo 225. Les
     tuiles IT `P`/`R`/`Z` (platino, smeraldo) donnent encore le même
     numéro que la carte Regular, et la première l'emporte : platino reste
     à 120 dossiers sur 192 cartes. C'est une grammaire à étendre, pas un
     défaut de lecture.
   - Packagings : le site en montre moins sur quelques sets (part6 5→3,
     part9 6→3, fr2008 4→3, fror 3→2). Les packshots déjà installés
     restent ; une moisson ne les retire pas.

   Aucune Sync n'a été lancée : elle attend l'accord du propriétaire.

   **iCollect (`icollect/indexStore.ts`) et Fusion World
   (`dbsfw/cdn/gus.ts`), hors du point** : sitemaps XML pour l'un,
   manifeste de version XML pour l'autre, pas des pages HTML (même raison
   que GameTDB ci-dessous).

   **GameTDB, laissé tel quel (19 décembre)** : ses regex lisent les bases
   XML (`wiitdb.xml`, `dstdb.xml`…, plusieurs dizaines de Mo une fois
   décompressées) bloc `<game>` par bloc, schéma fixe publié par GameTDB.
   Ce n'est pas du HTML de page, et charger la base entière dans un DOM
   coûterait plus que le gain ; il sort du point 6.

7. **Shopify côté TCG — vérifié le 9 décembre.** Le constat de départ était
   faux : seule la moisson Chitoroshop (Naruto Data Carddass, Dragon Ball
   dbsjcc) lit `products.json`, par une fonction déjà commune ; Mythos et
   Ultra lisent des relevés locaux. Cette fonction, générique à Shopify, vit
   maintenant dans `providers/shopify/collection.ts`
   (`fetchShopifyCollectionProducts`).

### Lot E — Découper les écrans géants (1 semaine, risque moyen)

| Fichier                                       | Lignes |
| --------------------------------------------- | -----: |
| `src/app/shelves/[shelfId]/[itemId]/page.tsx` |  4 154 |
| `src/components/modals/ItemModal.tsx`         |  3 987 |
| `src/app/admin/page.tsx`                      |  2 555 |
| `src/components/UnifiedScanCapture.tsx`       |  2 422 |

Fait le 9 décembre, première passe sur la fiche objet (4 157 → 3 156
lignes) : la logique pure de présentation des faits va dans
`[itemId]/_parts/itemDetailFacts.tsx` (850 lignes), les rangées « même
série / inclus dans » dans `_parts/ItemDiscoverySection.tsx`. Déplacement sans
changement de code, par l'API TypeScript (dépendances vérifiées avant
écriture), vérifié dans le navigateur (Beetlejuice, Arcane, Super Picsou Géant
2 et sa série). Reste le composant de page lui-même, dont il faut sortir
l'état et les requêtes dans des hooks.

Fait le 10 décembre, seconde passe (2 676 → 769 lignes ; le fichier avait
repris du poids avec le moteur de présentation). Dans `[itemId]/_parts/` :

- hooks : `useItemDetailQueries` (étagère, objet sondé pendant
  l'enrichissement, contenant, échanges, slug canonique, prix poussés dans la
  grille), `useItemMetadataRefresh` (lancement manuel ou automatique,
  réinitialisation, annulation, toast de fin), `useItemSave` (formulaire,
  retrait d'une image), `useItemDetailFacts` (prix, valeur de l'exemplaire,
  faits rangés par place), `useItemShelfGroups` (série, franchise, reste),
  `useItemGalleryImages` ;
- la décision « faut-il redemander la fiche » devient une fonction pure,
  `metadataRefreshNeed`, testée (`metadataRefreshNeed.test.ts`) ;
- composants : `ItemTitleBadges`, `ItemActionButtons` (avec l'état
  d'ouverture de scellé et de contenant), `ItemInfoStrip`, `ItemDescription`,
  `ItemDetailsGrid`, `ItemGallery`, `ItemZoomDialog`.

Déplacement sans changement de comportement. Vérifié dans le navigateur, sur
des fiches récentes pour qu'aucun rafraîchissement automatique n'écrive en
base : Anastasia (DVD : faits, galerie, zoom, formulaire ouvert puis fermé
sans enregistrer) et une carte Lorcana (zoom, retournement face/dos) ; seules
des requêtes GET sont parties.

Admin (2 555 → 288 lignes, 9 décembre). Onglet « Providers » :
`_parts/ProvidersPanel.tsx`, ses requêtes, filtres et tri dans
`_parts/useAdminProviders.ts` (appelé avant le retour anticipé de la page),
types et `SortIndicator` dans `_parts/adminProviderTypes.tsx` ; vérifié dans
le navigateur (124 lignes, recherche conservée après un changement d'onglet,
tri dans les deux sens). Onglet « Teardown » : types et aides du démontage dans
`admin/_parts/adminTypes.ts`, onglet « Teardown » dans
`_parts/ProductTeardownPanel.tsx`, son état dans `_parts/useProductTeardown.ts`
appelé par la page (les onglets démontent leur contenu : vérifié dans le
navigateur qu'une saisie survit à un aller-retour d'onglet).

Reste, avec une décision à prendre :

- ~~**`ItemModal`**~~ — fait le 11 décembre (4 093 → 218 lignes). Le schéma
  du formulaire et ses valeurs par défaut vont dans
  `modals/itemModal/itemFormSchema.ts`, testé ; la règle d'image, copiée six
  fois, n'y est plus écrite qu'une fois. La logique est découpée en six hooks
  appelés dans l'ordre (`useItemModalSetup`, `…Session`, `…Faces`,
  `…Covers`, `…Submit`, `…Lifecycle`) : chacun lit les props et ce que les
  précédents rendent, `ItemModalState` est le tout. Les onglets (Général,
  Face, Fond d'écran, barre d'onglets) et les dialogues reçoivent cet état.
  Vérifié sur la base de test (`pnpm dev:testdb`, copie de la sauvegarde du
  10 décembre, isolement contrôlé) : prix d'achat enregistré, couverture
  choisie et épinglée, onglets Dos et Fond d'écran, création puis
  suppression d'un objet ; rien n'a changé dans la base vivante.
- ~~**`UnifiedScanCapture`**~~ — fait le 11 décembre (2 426 → ~680 lignes) :
  calculs purs dans `scan/scanCaptureMath.ts` (testés), quatre hooks appelés
  dans l'ordre (état, session, identification, caméra), le fichier garde
  l'affichage. Ajouts du même jour : mode photo quand la caméra en direct
  est impossible (http), boîte noire des plantages, corrections mémoire iOS
  ([scan_mobile_memoire.md](../scan_mobile_memoire.md)). Vérifié dans le
  navigateur (mode photo, code-barres lu par ZXing) ; **essai sur iPhone à
  faire**.

Un onglet ou une section = un composant. L'état et les appels vont dans des
hooks (`useItemDetail`, `useItemForm`…), et les requêtes passent toutes par
TanStack Query. On vise moins de 800 lignes par fichier, la règle « fusionner
ou couper » de `src/core/CLAUDE.md`. On vérifie dans le navigateur à chaque
étape (fiche, édition, scan), pas seulement par les tests.

### Lot F — Pipelines TCG historiques (long terme, risque élevé, ADR requis)

`narutocarddass` (39 000 lignes), `pokemon/live` (12 300), `lorcanatcg`
(8 900), `dbsfw` (7 400) et `dbscg` (4 600) gardent leur propre chaîne. Les
nouvelles lignes passent par `createLocalTcgLine` ; seules trois lignes Naruto
récentes le font. Chaque correction faite dans la chaîne commune doit donc
être refaite cinq fois, ou n'est pas faite.

- ~~Écrire l'ADR de convergence~~ — **proposée** le 11 décembre (ADR-049) :
  l'index de tirages et le câblage du module convergent, le savoir du jeu,
  les ledgers Naruto, la chaîne Unity de Pokémon Live et les foils restent au
  pack ; la fabrique n'apprend qu'un comportement partagé par deux packs ;
  un pack à la fois, l'export `cards-index` identique avant et après Sync.
  À valider par le propriétaire.
- Pilote sur `dbscg`, le plus petit. Les tests golden et le catalogue SQLite
  servent de référence : même nombre de tirages, de titres et de faces, octet
  pour octet.
- Ensuite `dbsfw`, `lorcanatcg`, `pokemon/live`, et `narutocarddass` en
  dernier, par morceaux.

### Lot G — Rangement — fait en partie le 9 décembre

Fait :

- **12 fichiers morts supprimés** (aucun import, aucune référence) :
  `CardScanCapture`, `CarouselDots`, `ColorPicker`, `ui/avatar`,
  `ui/carousel`, `admin/LocalIndexesPanel`, `core/enrich/helperExports`,
  `lib/admin/foilCatalogSync` (doublon de `catalogMaxAgeMs`),
  `lib/admin/fusionWorldDigital`, `lib/client/catalogIndexSync`,
  `lib/client/scan/clientScanFlags`, `types/metadata`.
- **4 dépendances retirées** : `@radix-ui/react-avatar`,
  `embla-carousel-react`, `@tanstack/react-virtual`, `@arkntools/unity-js`.
- **Outils de dev rangés au milieu des sources** (audits Pokémon Live, outils
  foil, `benchFts`, scripts dbsjcc, sondes Naruto, `rebuildFromStaging`) :
  gardés en place et déclarés comme points d'entrée dans `knip.json`.
  Les déplacer dans `scripts/` changerait des chemins listés par les gardes
  sans rien gagner.
- **`scripts/README.md`** classe les 49 scripts : lancés par `package.json`,
  outils récurrents, modèles 3D, migrations ponctuelles.
- **Outils récurrents de `scripts/` (19 décembre)** : sur 22, plus aucun
  n'attend d'intégration.
  - 12 refaisaient ce qu'une Sync, un Extract ou l'admin font déjà ; ils
    sont supprimés (`bf70aa95`).
  - Intégrés :
    - l'index IDF des titres, jamais construit jusque-là, devient un job
      lancé depuis l'admin, onglet Rafraîchir (`fcc66d2a`) ;
    - les contrôles des surfaces FR Naruto passent dans le journal de la
      Sync (`1d1c3ee7`) ;
    - la Sync Fusion World rejoue une étape du kit foil dont les fichiers
      ont disparu (`d9cf4c2e`) ;
    - les prix Coleka sont déclarés par chaque provider et récoltés par
      la Sync commune (ADR-056, `2291302f`) ;
    - l'audit des sources sur des objets réels devient un job lancé
      depuis l'admin, onglet Providers (`4dc97405`).
  - `deleteChecklistMissing.ts`, nettoyage ponctuel de Naruto Carddass
    datant d'octobre, est supprimé avec l'accord du propriétaire.
  - Restent dans `scripts/` les outils de poste de dev (Chrome local,
    appareil Android, navigateur, document de travail) et les cotes
    premium Coleka, gardées hors de la Sync (POST `action=update`).
    `extractDonCardlist.py` (PDF Bandai → extrait relu par l'Extract One
    Piece) pourrait être porté dans l'Extract : décision du propriétaire.

Reste, à décider :

- **Migrations ponctuelles** (13 scripts listés dans `scripts/README.md`) :
  à supprimer une fois confirmé qu'elles ont tourné sur la base et `data/`.
- **Fichiers `index.ts` de façade** (`core/index.ts` et 6 autres, plus 3 dans
  `lib/`) : aucun import. CLAUDE.md présente `@/core` comme façade publique ;
  soit on s'en sert, soit on les retire et on corrige la doc.
- ~~**CCG Trader**~~ — branché le 13 décembre comme source secondaire de
  sets, à la demande du propriétaire. Une étape commune
  (`shared/ccgtrader/setIndex.ts`, testée) moissonne les sets à la Sync de
  MTG, Yu-Gi-Oh!, Pokémon et Dragon Ball (registre disque si le site ne
  répond pas ou hors ligne), les relie aux codes du catalogue (MTG par
  `url_title`, Dragon Ball par le code entre crochets normalisé, Yu-Gi-Oh!
  par le nom anglais de Fullset.fr, Pokémon par le nom TCGdex) et range nom,
  date et série dans `pack_documents` (`ccgtrader-set-index`). Usages : nom
  de set en dernier recours (MTG, Yu-Gi-Oh!), ordre chronologique des sets
  (MTG avec la date Scryfall d'abord, Yu-Gi-Oh!, Dragon Ball), et contrôle
  croisé : les sets connus de CCG Trader absents du catalogue sont listés
  dans le journal de la Sync. Contrôle à blanc sur les registres du
  10 novembre : MTG 901 sets reliés (202 absents, surtout Art Series et
  Alchemy), Yu-Gi-Oh! 493 (187), Dragon Ball 54 / 54, Pokémon 156 (37
  promos et kits). Effet visible après la Sync de chaque pack.
  MTG garde aussi les noms Scryfall (`scryfall-set-labels`), devant CCG
  Trader : 702 des 949 sets s'affichaient en code brut.
  **19 décembre** : l'API répondait 404 (« sets indisponibles … — registre
  disque », index figés au 10 novembre). Elle n'a pas fermé, elle a migré :
  `api.ccgtrader.co.uk/_/…` (Directus 8) → `api2.ccgtrader.co.uk` (Directus
  récent, `/items/game` filtré par `slug`, `/items/set` par `game_id`, ids
  UUID, `status` fermé au public). `shared/ccgtrader` suit le nouveau
  schéma ; slugs de jeux et de sets inchangés (MTG 1112 sets dont les 1103
  connus, Yu-Gi-Oh! 680, Pokémon 196 dont les 193, Dragon Ball 54). Reste :
  une Sync de MTG, Yu-Gi-Oh!, Pokémon et Dragon Ball par le propriétaire.
  Faces du CCG Naruto vintage : même migration, les anciens ids d'image
  sont morts, mais chaque carte garde son ancien numéro (`old_id` = le
  `ccg-NNNNNN` de Vintage Naruto) et son image (`default_variant_id.image_file`
  → `/assets/{uuid}`) : 4 417 / 4 417 cartes `naruto-ccg`. Fait le même
  jour : l'Extract Carddass relie chaque carte Vintage à son image api2
  (`shared/ccgtrader/cardImages.ts`, une requête pour tout le jeu), y
  compris le registre `staging/vintage-naruto-ccg/cards.json` d'avant la
  migration. Contrôle sur ce registre : 4 283 / 4 362 cartes ont une face
  (3 899 / 3 942 reliées à nos numéros) ; les 79 autres (surtout
  Foretold Prophecy) n'ont pas d'`old_id` correspondant et restent sans
  face. Effet visible après un Extract Carddass. À noter pour le
  propriétaire : `data/naruto/carddass/sources/vintage-naruto-ccg.json` est
  une copie figée du registre versionné que rien ne réécrit, et elle passe
  devant lui à la lecture.
- ~~**`date-fns`**~~ — retiré le 13 décembre. Les dates lues dans les
  sources passent par un module commun, `lib/text/dates.ts` (testé) : noms
  de mois tirés d'`Intl`, calcul en UTC, date impossible refusée. BD Fugue,
  Nautiljon, Babelio, OMDb (qui reculait d'un jour en France :
  `new Date("12 Mar 2010")` lu en heure locale), OGDB, OpenLibrary, les
  plages « du 3 novembre au 20 décembre » et la liste des mois des titres
  d'annonces (mêmes 27 mots, verrouillés par un test) y passent. Les
  `Date.parse` restants relisent des horodatages ISO écrits par l'app :
  c'est l'API standard, pas une copie.
- **Racine** : `.tmp-commit-split/` et `scratch/` sont ignorés par git mais
  encore sur disque ; à supprimer à la main après vérification.
- ~~**Docs** : `docs/shared_blocks_audit.md` en `archive/`~~ — fait le
  11 décembre. Ses 15 étapes sont faites ; sa règle de frontière des packs
  vit dans `src/providers/CLAUDE.md`. Deux points restent reportés (P3), sans
  demandeur : les parseurs carddass.fr de Bleach et de DBS restent séparés
  (dialectes de chemins et de PK différents), et le JSON `arts_meta` voisin.

### Lot H — Fiabilité à l'exécution (au fil de l'eau)

- **Caches sans borne — fait le 9 décembre.** `lib/cache.ts`
  (`createTtlCache({ ttlMs, max })`, sur `lru-cache`, horloge `Date.now()`)
  remplace les caches à durée de vie recopiés d'eBay, Back Market et
  AchatMoinsCher : une entrée expirée jamais relue y restait pour toujours,
  pages HTML comprises. ScreenScraper (lecture « allowStale »),
  `remoteAssetExists` et le délai entre deux rafraîchissements de prix
  (`itemDisplay.ts`) passent sur des `LRUCache` bornés. Les registres de
  taille fixe restent des `Map`.
- **E/S synchrones sur les chemins de requête — tri fait le 9 décembre.**
  Les index visuels (`cardVisualIndex`, `productVisualIndex`…) lisent leur
  fichier une fois puis le gardent en mémoire tant que sa date ne change pas :
  rien à gagner à les convertir. Les routes de recadrage
  (`api/images/crop`, `crop/mirror`), qui lisaient et écrivaient des images
  entières à chaque requête, passent en `fs/promises`.
- **Avertissement `pg`** (« client.query() alors qu'une requête est en
  cours »), vu dans le worker le 9 décembre. Rien trouvé à la lecture : le
  seul client `pg` dédié (écoute des événements de collection, dans Next)
  n'enchaîne pas de requêtes concurrentes, et les transactions Prisma sont des
  lots séquentiels. Reste à le reproduire avec
  `NODE_OPTIONS=--trace-deprecation pnpm worker` sur de vrais jobs. Ce sera
  une erreur avec pg 9.
- **Quotas partagés — fait le 9 décembre.** `lib/http/quotaBlock.ts`
  (`createQuotaBlock(apiId)`) garde l'échéance en mémoire et sur disque, au
  même endroit que les circuits HTTP, relue au plus toutes les 30 s.
  TheGamesDB, RAWG et ScreenScraper s'en servent : quand Next apprend que le
  quota mensuel est épuisé, les workers s'arrêtent aussi, et un redémarrage
  reprend le blocage.
- **Durée des tests — mesurée le 9 décembre.** 448 s → 387 s. Les tests de
  sources payaient l'espacement d'une seconde par host de scraping alors que le
  réseau y est simulé (tests de 3 006, 4 008, 6 013 ms) :
  `tests/helpers/setup.ts` le coupe (`setHostLimiterEnabledForTests(false)`),
  les tests de cadence le rallument. Reste un plancher : le contrat Pokémon de
  `catalogContract.test.ts` (242 s) reconstruit toute la liste d'identités du
  catalogue Pokémon de l'admin (`tryBuildIdentityCatalogueRows`, ~250 s en
  solo selon son commentaire), la même lenteur que l'admin.
- **Liste d'identités Pokémon de l'admin — 60 s → 23 s le 9 décembre.**
  Profil CPU : `cardFoilDbPath()` appelait `ensurePokemonDbLayout()` à chaque
  carte, qui ouvrait deux bases SQLite pour vérifier leurs tables (35 s), et
  `card_foil` était recherchée dans `sqlite_master` à chaque lecture (3 s). La
  vérification de disposition est mémorisée tant que les fichiers ne bougent
  pas (dates, présence de l'ancien `prints.sqlite`), la présence de la table
  l'est par connexion. Sortie identique (même empreinte sur 59 630 cartes).
  `probeFaceFileDimensionsSync` lisait l'image entière pour en connaître les
  dimensions : il lit désormais 64 Ko (relecture complète si le SOF d'un JPEG
  est plus loin). Sans effet mesurable à chaud (fichiers déjà en cache
  système), il évite de relire des images entières à froid.

## 4. Bibliothèques

Le critère : une bibliothèque entre si elle remplace du code qu'on maintient
nous-mêmes, si elle est activement maintenue et largement utilisée, et si elle
ne contredit pas une règle du projet (HTTP par `lib/http`, provenance des
faits, sources aveugles).

| Bibliothèque                  | Remplace                                | Verdict                                                                                                                                       |
| ----------------------------- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| **pino**                      | 1 724 `console.*`                       | **Écarté** (lot B) : il écrit hors de `console`, or le tee des Extract recopie `console` dans le journal du job. Journal maison `lib/log.ts`. |
| **knip** (dev)                | balayage maison des imports             | **Adopter** (lot A). Code mort, exports et dépendances inutilisés, en une commande.                                                           |
| **jscpd** (dev)               | lancement ponctuel                      | **Adopter** (lot A), déjà utilisé le 7 décembre sans être installé.                                                                           |
| zod (déjà là)                 | 638 lectures de `process.env`           | **Étendre** (lot C). Pas besoin de `@t3-oss/env` : le schéma tient en un fichier.                                                             |
| cheerio (déjà là)             | 53 lecteurs HTML par regex              | **Étendre** (lot D.6), fichier par fichier, avec fixtures.                                                                                    |
| lru-cache (déjà là)           | `Map` de cache sans borne               | **Étendre** (lot H).                                                                                                                          |
| date-fns (déjà là, 1 import)  | 26 `Date.parse` maison                  | **À trancher** : l'utiliser pour les dates des sources, ou l'enlever.                                                                         |
| dependency-cruiser (dev)      | une partie des tests de garde par regex | **À évaluer** après le lot A : utile si les gardes d'architecture (cœur aveugle, `lib` sans `core`) se multiplient.                           |
| p-retry, undici RetryHandler  | `lib/http/retryBackoff.ts`              | **Écarté** (raisons de l'audit du 7 décembre : 429 rejoués, jitter différent).                                                                |
| axios → `fetch` natif / ky    | client HTTP                             | **Écarté** pour l'instant : intercepteurs, circuit et des centaines de tests reposent sur axios.                                              |
| fastest-levenshtein en direct | `fast-levenshtein`                      | **Inutile** : la version 3 l'utilise déjà. Le travail est de centraliser les appels (lot D.5).                                                |

## 5. Outillage Claude

Ce qui existe tient bien : 8 skills ciblées, CLAUDE.md par dossier, des
interdits Docker et base dans `.claude/settings.json`. Ce qui manque :

- **Hooks** (lot A). Ils donnent un retour immédiat sur le format, le lint et
  les fichiers générés, au lieu d'une découverte au `pnpm lint` final.
- **Skill `factorize`.** Avant d'écrire un helper : où chercher l'existant
  (le catalogue « un seul chemin » de CLAUDE.md), comment mesurer
  (`pnpm health`), comment migrer une famille de cousins (helper commun,
  migration par source, test de parité, règle ESLint pour verrouiller).
  CLAUDE.md garde une ligne qui y renvoie. Le long paragraphe « One way »
  devient un tableau dans `docs/shared_channels.md`, que la skill lit.
- **Skill `enrich-debug`.** Lire les journaux d'une récupération (worker et
  Next), relier chaque anomalie à sa source et à son code, vérifier en base ce
  qui a été gardé (`FieldEvidence`, `PriceOffer`). C'est la méthode suivie le
  9 décembre ; elle évite de « corriger » un garde-fou qui fait son travail.
- **Skill `code-health`.** Les mesures de cette note, reproductibles, avec le
  tableau de la section 2 mis à jour à chaque lot.
- **CLAUDE.md** : ajouter les nouvelles règles une fois outillées (journal,
  env, recherche avec preuve). Une règle n'y entre que si un test, une règle
  ESLint ou un hook la vérifie.

## 6. Ordre proposé

1. Lot A, outillage et verrous.
2. Lots B et C en parallèle (fichiers distincts).
3. Lot G, rangement, en continu.
4. Lot D, source par source, en commençant par la recherche avec preuve
   (D.1), qui touche le plus de fichiers.
5. Lot E, écrans.
6. Lot H, au fil des mesures.
7. Lot F, après son ADR, pilote `dbscg`.

On saura que c'est gagné quand le tableau de la section 2 baisse lot après
lot, sans que les tests golden, les gardes et le comportement vérifié dans
l'app bougent.
