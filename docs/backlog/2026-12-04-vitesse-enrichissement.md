# Vitesse et précision de l'enrichissement (2026-12-04)

Contexte : import de 2 061 objets depuis les notes, enrichis par le worker.
Mesures prises sur le vrai worker (`BackgroundWorkJob`, logs Byparr), pas sur
des estimations.

## Mesures de départ

| Mesure                                   | Valeur                                   |
| ---------------------------------------- | ---------------------------------------- |
| Débit d'enrichissement                   | ~2 objets / min                          |
| Durée d'un job (médiane)                 | 90 s : 98 jobs sur 105 coupés au plafond |
| Requête Byparr (moyenne)                 | 8,5 s, challenge résolu à chaque requête |
| Requêtes Byparr par objet (jeux)         | ~8,5                                     |
| URL Byparr répétées à quelques s d'écart | 13 sur 81 (16 %)                         |
| `/api/shelves?id=` en admin (306 objets) | 12 s, rejoué toutes les 5 s              |

## Fait

- **Byparr en parallèle** (`BYPARR_CONCURRENCY`, défaut 3) : Byparr 3 ouvre
  une page par requête ; 6 requêtes parallèles en 17 s contre ~42 s en série.
  Worker plafonné à 2 × `BYPARR_CONCURRENCY` (6 jobs) au lieu de 3.
- **Cookies d'un site gardés dans le sidecar** (`docker/byparr/endpoints.py`) :
  7,5 s → 3,6 s par page d'un site déjà résolu ; en charge, 74 challenges
  évités pour 6 cookies refusés (résolus comme avant). Latence moyenne
  8,5 s → 5 s.
- **GET Byparr identiques mutualisés** (`flareSolverrRequestGet`) : une
  requête en vol est partagée, une page réussie resservie 10 min (100 pages
  max) ; un échec n'est jamais retenu.
- **Balayage des flags d'enrichissement en une requête** : `/api/shelves` en
  admin 12 s → 0,15 s.
- **Délai souple d'une source compté depuis sa place dans sa file** : un appel
  qui attendait 20 s derrière les autres objets expirait sans être parti
  (RAWG, PriceCharting, Geedie, HDJV dans les logs).
- **Passe scrape informée** : titres et codes-barres des résultats alignés
  entrent dans ses requêtes et son `MatchContext` (saisie « Caleba's » →
  « Cabela's » trouvé par une source API).
- **Résumé par source dans les logs du worker** (`[ProviderStats]`, toutes les
  200 résolutions) : temps cumulé, réussite, timeouts, par type.
- **Journal SQL de Prisma opt-in** en dev (`PRISMA_LOG_QUERIES=1`).

## Deuxième passe (2026-12-04, après-midi)

Mesure après la première passe : ~4,1 objets/min (contre ~2,5), mais la
médiane restait à 90 s. Le résumé `[ProviderStats]` (jeux, ~40 objets) :

| Source        | Réussite | Moyenne | Timeouts |
| ------------- | -------- | ------- | -------- |
| pricecharting | 49 %     | 22,5 s  | 18/35    |
| geedie        | **0 %**  | 17 s    | 8        |
| rawg          | 51 %     | 15 s    | 8        |
| chipweld      | **0 %**  | 10,5 s  | 4        |

- **Sources muettes** : la table `ProviderEvidence` (kind `search`) montre
  d'un coup d'œil les sources dont toutes les recherches sont vides.
  - geedie : le lien produit porte désormais plusieurs classes ; parseur
    rendu tolérant, 27 résultats sur une vraie page au lieu de 0.
  - smartoys : liens relatifs, slugs de toutes catégories, prix d'occasion
    dans le JSON-LD (`UsedCondition`), image relative ; le chemin par
    code-barres ne pouvait jamais aboutir (code cherché dans l'URL
    `product_info.php`), il lit maintenant `gtin*`/`productID`/`url`.
  - eBay : `401 invalid_client`, le secret du `.env` n'est pas une vraie clé
    (à corriger côté compte). Le refus se voit dans les logs, n'est redemandé
    que toutes les 10 min, et n'est plus enregistré comme « rien trouvé ».
  - chipweld : hébergement suspendu (`/cgi-sys/suspendedpage.cgi`) depuis au
    moins le 21/11, indisponibilité réelle : **retiré du registre** le
    2026-12-04 (config dans l'historique git ; aucune image stockée). La
    stratégie de recherche `iqit` reste testée sur ses captures.
  - À zéro aussi, sur trop peu de recherches pour conclure : didacto (27),
    okkazeo (13), booknode, decitre, furet, planetebd (6–7).
- **File par source (ADR-037)** : l'intervalle déclaré espace chaque requête
  par host ; une source qui scrape ou déclare un intervalle mène 2
  recherches à la fois, seule une source `rateLimited` reste seule. Le
  solver prend aussi son créneau vers le host visé quand le direct est sauté.
- **Variantes de ponctuation** : `uniqueSearchQueries` et le collecteur de
  requêtes ignorent le deux-points d'un sous-titre (« X: Y » = « X : Y » =
  « X Y ») ; les variantes « A + B » / « A/B » d'un lot restent voulues.
- **Grille** : les tuiles reçoivent une étagère et un `onSelect` stables ;
  un poll qui change un objet ne re-rend plus toute la grille (306 objets :
  4 polls en 21 s, aucune tâche longue).

## Troisième passe (2026-12-04, fin d'après-midi)

- **didacto** : pas en panne. La recherche AJAX répond (« unlock » : 11
  produits, « dixit » : 7) ; ses recherches vides portaient sur des titres
  qu'elle ne vend pas.
- **okkazeo** : le site sert une page « Aucune annonce » en 200 à un client
  qui ne se présente pas comme une navigation (2 Ko, toutes recherches
  vides). Correctif commun : le client HTTP partagé ajoute les en-têtes
  `Sec-Fetch-*` d'une navigation à toute page demandée sous un UA de
  navigateur. Rejoué sur 34 sources scrapées : réponses identiques avec et
  sans, sauf okkazeo qui répond de nouveau.
- **Variantes d'élision fautives** (`buildApostropheTitleVariants`) : « de »
  devenait « d' » devant n'importe quelle lettre (« d'la momie »,
  « d'Brandonsbury »), envoyées à toutes les sources. Élision limitée aux
  voyelles et au h ; « du » devant voyelle donne « de l' ».
- **chipweld retiré** du registre (hébergement suspendu).
- **Byparr est le nouveau goulot** : 531 % de CPU sous charge (rendu
  navigateur). Avec ADR-037, les recherches attendent davantage dans la file
  Byparr au lieu de leur propre file ; le débit reste ~3 objets/min et la
  durée des jobs monte. Les pages HTML demandées à Byparr ne chargent plus
  images, médias et polices (`blockMedia`) ; à remesurer.
- **fullset** nous renvoie 429 (limite agressive connue) : sonder ses pages à
  la main suffit à la déclencher.

## eBay (2026-12-04, soir)

- Le secret eBay était faux (5 caractères) ; corrigé, Browse répond.
- `commerce.catalog.readonly` n'est accordé qu'aux jetons utilisateur (page
  des clés : absent des scopes « client credentials », confirmé par l'IA
  d'eBay). Compte lié depuis l'admin (Providers → carte eBay : page de
  consentement, puis adresse d'arrivée collée ; RuName
  `Cl_ment_MOINE-ClmentMO-Placar-xmrxw`, page d'arrivée eBay par défaut) ;
  le jeton de renouvellement est en base (`Setting`), à relier avant
  juin 2028. Un refus `invalid_scope` / `invalid_grant` n'est redemandé
  qu'une fois par jour.
- Mesure sur des EAN de la collection : Browse (`gtin`) trouve des annonces
  pour 14 EAN sur 25 ; le Catalog ne trouve que 1 jeu sur 8 et rien en jeux
  de société, musique ni TCG (204 sur FR, US et GB). Il apporte un titre
  propre et un ePID quand il répond, pas de couverture en plus.

## Alias d'éditions bornés (2026-12-04, soir)

- Chaque livre enrichi attendait la recherche d'auteur d'Open Library
  (`search.json?author=`), jusqu'à 12 s et deux fois sur un délai ; Open
  Library ne répondait plus, ce qui ajoutait ~24 s par livre et faisait
  dépasser leur délai à deux tests de `fetch.test.ts`. Ce code vivait dans
  le cœur et y nommait la source.
- Crochet `ProviderModule.suggestCrossEditionAliases` (Open Library le
  déclare) ; le cœur (`withCrossEditionAliases`) donne 5 s à chaque source,
  coupe la requête au-delà et continue sans.
- Garde `src/core/catalog/hostBlindnessGuard.test.ts` : le cœur n'écrit plus
  d'adresse de source. Les hôtes d'images de boutiques (ex-
  `scrapeCatalogImageHosts.ts`) viennent désormais des providers :
  `core/catalog/shopImageBaseUrls.ts`, tranche légère du registre lue par
  l'allowlist `/_next/image`, assemble les configs PrestaShop/Shopify et le
  `site.ts` de chaque boutique dédiée ; l'inventaire de la dette ne garde que
  la Wayback Machine.

## Où passe le temps de Byparr (2026-12-04, 18 h)

Mesure au calme (aucun rechargement du worker) : 40 métadonnées/h, médiane
262 s, contre 170/h et ~110 s plus tôt ; Byparr tient ses 3 places. Ses
journaux sur 20 min : gibert 131 pages (9,5 s en moyenne, 1 238 s),
chasse-aux-livres 229 (983 s), puis bdfugue, furet, bedetheque, nautiljon.

- **Gibert** : une recherche sans résultat se rabattait sur « tout lien
  `.html` » de la page (113 liens : menu, promotions, produits mis en avant)
  et en ouvrait 8, tous rejetés — ~100 des 131 pages. Repli supprimé.
- **chasse-aux-livres** : `rest/search-results` n'accepte que `l=1` (`l=8`
  rend `c=0`) ; pas de gain par lot. Chaque EAN apparaît deux fois en
  20 min (métadonnées puis prix, sans preuve gardée pour une recherche
  vide) : à creuser.

## Livres par numéro de tome (2026-12-04, 21 h)

Trace d'un job réel par livre (Naruto 37, Lui ou Rien 01, Trésors de Donald 3,
Zombie) : 90–100 s, dont l'essentiel à attendre Byparr pour rien.

- **JSON derrière Byparr** : le navigateur du solver affiche une réponse JSON
  dans sa vue texte (`<body><pre>…</pre>`). `parseFlareBody` (et le repli
  challenge de `httpClient`) rendait ce HTML : toute source JSON passée par
  Byparr (autocomplete bedetheque…) ne trouvait rien. Lecture commune dans
  `lib/http/solverBody.ts`.
- **ISBN d'une traduction** : Google Books renvoyait l'édition allemande de
  « Naruto 37 » ; son ISBN (978-3…) relançait cinq boutiques françaises par
  Byparr, chacune jusqu'à son délai de 20 s. Le bootstrap écarte l'ISBN d'un
  résultat qui déclare une autre langue (fait `language`, code à 2 lettres)
  que la langue préférée ou celle du titre, et ne la partage plus par le
  MatchContext ; la fiche en cache ne repropage plus son code non confirmé
  (ADR-040).
- **Numéro nu final** : « Naruto 37 » n'était pas lu comme un tome
  (`trailingVolumeNumber`, candidat à vérifier, jamais un fait) ; bedetheque
  cherche alors la série puis vérifie le numéro de l'album.
- **Variantes de requête** : une notice « Naruto N° 37 / Masashi Kishimoto /
  Kana, 2008 » servait de nom de repli (puis ×4 graphies chez booknode,
  ×2 avec l'étagère) ; on cherche le titre avant le « / ». Plus de romain
  au-delà de 20 (« Naruto XXXVII »). Bedetheque ne relance plus une variante
  qui ne diffère que par la casse ou les accents.
- Reste : la requête préfixée de l'étagère (« Mangas Naruto 37 ») coûte une
  page de plus par source quand la première ne donne rien ; Google Books ne
  filtre pas la langue (un filtre serait une logique de langue dans le
  provider).

## Jeux de société : fiches ouvertes pour rien (2026-12-04, 23 h)

Trace de « Unlock! Le cœur de l'océan » et « Zombie Burrito » : 75–90 s,
300 requêtes, des dizaines de 429 sur une boutique Shopify.

- **Ouvrir seulement ce qui ressemble** : Philibert, Play-in, Okkazeo et les
  boutiques Shopify ouvraient chaque fiche de la liste de résultats (« 14
  Minutes », « Garçon s'il vous plaît »… pour « Zombie »). Sans code-barres,
  une ligne n'est ouverte que si son libellé (titre affiché ou slug d'URL)
  couvre strictement plus de la moitié des mots distinctifs du nom demandé
  ou de la requête (`retailerListingHitWorthOpening`,
  `core/commerce/retailer/metadataLookup.ts`). L'acceptation finale reste
  celle de la fiche ; Philibert retrouve les mêmes 16 jeux sur 20.
- **Shopify, recherche prédictive** : `/search/suggest.json` (JSON, rapide,
  sans Byparr) remplace la page `/search`, souvent rendue en JavaScript et
  qui ne contenait alors que les liens du gabarit. Sa réponse fait foi ; la
  page HTML ne sert que si la boutique ne sert pas la prédictive, ou si sa
  config déclare `searchPageFindsBarcodes` (page indexée par code-barres).
  Les liens du gabarit (page de recherche vide) sont soustraits du HTML.
- **Shopify, 429** : les fiches passent par le profil `scrape` (1 s par
  host) ; un 429 arrête la boucle au lieu d'enchaîner les refus. Une fiche
  déjà ouverte n'est pas rouverte entre requêtes. Les preuves de recherche
  stockent `{ handles }` ; l'ancien format (tableau nu) est ignoré.
- Mesures : Unlock 56 s, 0 × 429 ; Zombie 45–61 s, 67 requêtes au lieu de 303. Reste : chasseauxlivres atteint souvent son délai de 20 s.

## Jeux vidéo, films, musique (2026-12-05)

Trace d'un objet par type et état restant (jeu en loose ou complet, avec ou
sans code-barres, film, deux disques, une carte) : 15–90 s.

- **Délai par source qui coupe vraiment** : passé son délai de 20 s, une
  source sourde au signal continuait ses requêtes (12 s de Byparr pour un
  résultat jeté). La source tourne désormais sous le signal ambiant de la
  couche HTTP (`runWithJobAbortSignal`, combiné à celui du job) : ses
  requêtes s'arrêtent avec son délai.
- **Geedie** : la galerie ouvrait ses 6 fiches une à une derrière Byparr
  (~5 s chacune, 32 s). Elles s'ouvrent à 3 en parallèle, dans l'ordre de la
  liste : Colin McRae Rally 2.0 passe de 89 à 55 s.
- **Titres régionaux TMDB** : TMDB jetait le pays de ses titres
  alternatifs ; le tri des noms de repli ne voyait que des chaînes et
  devinait la langue au texte (« Cosmar inainte de Craciun » lu comme du
  français à cause de « de »). TMDB déclare ses titres en `regionalTitles`,
  et un nom qu'une source situe dans la région préférée passe avant les
  devinettes ; un nom situé ailleurs n'est plus repêché par elles.
  Corpse Bride cherche « Les Noces funèbres » au lieu du titre roumain
  (62 → 47 s), titre affiché inchangé.
- **RAWG** cherchait aussi la jaquette chez Cover Project (32 URL de CDN
  devinées puis la recherche par Byparr, ~15 s) : travail que la source
  Cover Project fait déjà. RAWG ne parle plus qu'à son API.
- **chasseauxlivres ne lisait aucun résultat par Byparr** : la page
  `rest/search-results` arrive dans la vue texte du navigateur du solver
  (`<pre>`, entités échappées) ; le parseur local prenait le JSON sans
  décoder, la liste HTML restait échappée et aucune ligne n'était lue. Il
  feuilletait alors 2 à 3 pages vides par requête jusqu'au délai. Lecture
  par `solverJsonBody` (canal commun) : Corpse Bride trouve « Les Noces
  funèbres » (Blu-ray Warner) au lieu de rien.
- **Extraits audio téléchargés comme des images** : les pistes MP3 d'un
  album (Deezer) partaient au téléchargement local des images à chaque
  passe, rapatriées en entier puis rejetées (~35 requêtes par job, jetons
  expirés compris). Seules les images sont localisées.
- **Prix chasseauxlivres** : avec un EAN connu, la recherche par nom
  ouvrait toutes les fiches de la liste (compilations, autres éditions)
  jusqu'au délai du job (60 s). Une fiche dont l'URL porte un autre EAN est
  écartée avant d'être ouverte : Therapie Taxi 60 → 30 s. Sans EAN, une
  ligne n'est ouverte que si son libellé ressemble au nom demandé ou à la
  requête (`retailerListingHitWorthOpening`, comme les boutiques de jeux de
  société) : prix de Corpse Bride 25 → 13 s, de VSO 23 → 11 s.
- **Recherches vides retenues** : chasseauxlivres relançait la même
  recherche à chaque passe d'une fiche (3 fois pour VSO, ~11 s de Byparr
  chacune), une réponse « rien » n'étant jamais enregistrée. Une recherche
  à laquelle le site répond `c = 0` dès la première page est retenue comme
  liste vide (preuve de recherche, 30 min) ; une page sans réponse ne l'est
  pas. Une preuve fraîche, vide ou non, fait foi, y compris pour la
  recherche par code-barres : fiche de VSO 33 → 23 s.
- **Cover Project** devinait 28–32 URL de CDN une par une (~6 s), puis
  rendait deux fois par Byparr une recherche `search_simple.php` morte
  (404) : 17 s sur Delta Force, coupé à 20 s ailleurs, pour rien. Le CDN
  ne sert que des `_thumb` (les 43 jaquettes en base le sont toutes, le
  `_cover` essayé avant n'a jamais existé) : moitié moins d'essais, par
  lots de 4 (Mario Kart DS, Tekken 4 : 0,6 s). La recherche passe par la
  vraie, `view.php?searchstring=` (chaîne littérale : `:` et `-` retirés),
  n'ouvre la page du jeu que pour un titre identique sur la même
  plateforme, et n'y prend qu'une « Retail Cover », de la région préférée
  (pays du drapeau). La citation devient la page du jeu. Colin McRae Rally
  2.0 trouve ainsi sa jaquette EU (17 s, deux rendus) ; Delta Force n'a que
  des « Custom Cover » sur le site : vide honnête.
- **Livres sans code-barres** (Super Picsou Géant 179, 2026-12-05) : 119
  des 163 rafraîchissements de prix de livres touchaient le plafond de
  60 s ; fiche 76 → 27 s.
  - `httpPost` ne passait pas par le circuit du host : Babelio, injoignable
    (connexion jamais établie), alternait GET et POST et relançait 7 fois
    5 s par fiche. Les POST comptent et sont coupés avec les GET.
  - izneo relisait les tomes des 4 mêmes séries pour chaque nom de l'objet
    (16 lectures) : une fois par résolution.
  - booknode passait par le lecteur r.jina.ai, qui ne rend plus que la page
    de blocage Cloudflare — acceptée comme une page, elle empêchait le
    repli Byparr, qui, lui, passe. Lecteur retiré, page via `fetchHtmlPage`
    (`flare`). Les graphies du numéro (« n 179 », « n179 ») ramènent la
    même liste ou moins : la recherche s'arrête dès que le site répond.
  - `fetchRemoteImageBuffer` rejouait 3 fois, avec 0,4–1 s de pause, une
    image refusée franchement (403) : le CDN booknode refuse tout accès
    hors navigateur, 129 requêtes et ~1 min de pauses par fiche. Seuls 429
    et 5xx sont rejoués. Les URL lues dans le JSON encodé de la page
    gardaient `&quot;` : page décodée avant lecture.
  - Essayé sans succès : réutiliser le `cf_clearance` de Byparr en direct
    (toujours 403, empreinte TLS), et une session Byparr (rendus 6,9–7,8 s
    contre 5,8–8,9 s sans).
  - À revoir : `booknode/coverUrl.ts` suppose des vignettes `.webp`, le CDN
    sert désormais des `.jpg` (`mod11/…-121-198.jpg`) ; seules les cibles
    `/full/` servent au téléchargement Byparr, qui les trouve.
- **Sous charge** (fin de campagne, 2026-12-05) : un jeu seul prend 9,5 s de
  prix, 47–54 s dans le worker ; un livre ~19 rendus Byparr pour 3 places.
  La capacité de Byparr fixe le débit : chaque rendu évité compte.
  - Noms de repli dédoublonnés sans les accents : « Super Picsou Geant
    179 » n'est plus cherché après « Super Picsou Géant 179 » (nautiljon,
    vivlio : un rendu chacun) ; le nom demandé n'est plus repris sous la
    graphie d'une annonce.
  - Le pré-filtre des listes de boutique n'ouvre plus la fiche d'un autre
    numéro de la série (`listingVolumeConflictsWithRequest` : n° 225, 211,
    88 bis pour un 180 — trois rendus chasseauxlivres).
  - Le titre d'annonce eBay (« Disney Super Picsou Géant n°180 BD Couleur
    Français Fantôme Noir ») devenait un alias de la fiche, cherché ensuite
    sur quatre sources par la passe prix. La fusion n'adopte plus un nom que
    sa source marque `searchAlias` faible (rôle `listing_title`).
  - Résultat sur un numéro jamais traité : prix 60 s (coupé) → 17 s.
- Reste : un rendu Byparr coûte 5–7 s quand le solver est chargé ;
  chasseauxlivres en enchaîne 3 par nom (recherche, résultats, fiche) et
  Cover Project 2 quand le CDN ne devine pas.

## Numéros « bis » sans fiche (2026-12-06)

Après la relance des ~160 livres sans fiche, 28 Super Picsou Géant en
restaient privés : 15 numéros « bis » (« Super Picsou Géant 102bis ») et
des petits numéros (3, 10, 12…).

- **Petits numéros** : rejoués un par un, ils trouvent leur fiche (n°10 :
  babelio, bdovore, bedetheque, bdphile, booknode). L'échec venait de la
  charge (Byparr saturé pendant la relance), pas du code.
- **« 102bis »** : `explicitVolumeNumbers` lisait déjà le numéro nu à suffixe
  comme un n°, mais `identityTokens` le gardait comme mot d'identité et
  `stripVolumeMarkersFromTitle` comme partie de la série. Résultat : la fiche
  BDphile « Super Picsou Géant n°102bis » était rejetée (« ligne de série
  inexpliquée »), et bedetheque cherchait « super picsou geant 102bis »,
  que son autocomplétion de séries ne connaît pas. Les deux retirent
  maintenant ce numéro ; bedetheque trouve la série « (Supplément Picsou
  Magazine) » et son album « Tome-102Bis ». (`canonical-v81`.)
- **BDphile** : l'index des revues (10 pages, 1 s chacune par le limiteur)
  est en cache 6 h dans le processus, mais après un rechargement du worker
  chaque recherche parallèle le reparcourait et dépassait le garde-fou de
  20 s. Un parcours en cours est maintenant partagé.
- **Couvertures (ADR-042)** : 8 520 images locales hachées (dHash). Une même
  image sert de couverture à plusieurs objets (« Noces de sang » chez
  booknode sur 8+ numéros de Super Picsou Géant, un lien babelio sur
  101/102/104/107/110) : retirée quand les titres sont incompatibles. La
  recherche de jumeaux en SQL (`bit_count`) prend 20 à 90 ms. Les distances
  entre sources vont de 0 à 42 sans coupure nette : l'accord de deux sources
  décide, pas un seuil.

## Pistes restantes

1. **Rendu d'une grande étagère** : 1 045 tuiles, tâche bloquante de 657 ms
   en dev. Un rendu progressif raccourcirait la page au premier affichage :
   à traiter avec la restauration du défilement au retour d'une fiche.
2. **Poll différentiel** : écarté pour l'instant — la prod compresse le JSON
   (standalone), le serveur répond en 0,04–0,4 s, et la grille ne se re-rend
   plus en entier.
3. **Détecteur de sources muettes** dans l'admin : même requête que
   ci-dessus (dernière recherche non vide par source), pour voir une source
   cassée sans aller la chercher.
