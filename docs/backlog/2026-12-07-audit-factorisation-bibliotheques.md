# Audit des factorisations et des bibliothèques

Note de reprise du 7 décembre 2026. L’audit porte sur les changements depuis le
16 novembre, y compris les versions en cours dans le workspace. Il couvre
366 commits, dont 110 merges. Les diffs de fusion ont révélé trois écarts par
rapport aux fusions rejouées. Le premier balayage a examiné 1 157 fichiers
TypeScript de production modifiés. Un second passage avec jscpd a signalé
180 blocs dupliqués dans 1 702 fichiers TS et TSX analysés, avec des seuils de
12 lignes et 85 jetons et des exclusions pour les tests, les fixtures et le
code généré. Les nombres sont ceux des passes réalisées et dépendent des
exclusions de chaque outil.

## Fuse.js intégré

- Le [champ Nom](../../src/components/modals/ItemModal.tsx) reclasse les suggestions déjà disponibles. Le titre exact passe en tête, Fuse remonte ensuite les titres proches et les autres propositions restent accessibles.
- Le [sélecteur de scellés](../../src/components/modals/SealedPickerModal.tsx) ajoute un repli sur le nom des produits quand le filtre habituel est vide. Une recherche contenant un chiffre conserve le filtre habituel pour les numéros et codes.
- La [checklist](../../src/app/shelves/[shelfId]/checklist/page.tsx) propose jusqu’à cinq titres ou noms d’extensions à cliquer après une recherche vide. Le clic relance le filtre existant. Les recherches qui contiennent un chiffre et les règles de visibilité des cartes gardent leur fonctionnement.
- L’[administration des providers](../../src/app/admin/page.tsx) essaie les libellés proches seulement si le filtre par nom ou identifiant ne renvoie aucune ligne. Les filtres de type et de statut s’appliquent en amont.

Le [helper partagé](../../src/lib/text/rankSuggestions.ts) utilise la distribution légère de Fuse, épinglée à la version 7.5.0. Les résultats restent des choix explicites de l’utilisateur. Les essais ont montré que Fuse peut proposer _Defender II_ à côté de _Defender_ et _FIFA 15_ à côté de _FIFA 13_. Les clés de tirage, codes-barres, rapprochements automatiques et actions par lot continuent d’utiliser leurs règles métier. Les listes paginées des objets, des tirages et des catalogues administratifs filtrent déjà côté serveur. Un repli local sur leur seule page courante manquerait des candidats.

## Pilote HTML livré

- Cheerio 1.2.0 lit les résultats de recherche et les scans d’AtariAge. La comparaison avant/après porte sur tous les champs des 30 entrées de la fixture River Raid et sur les deux URL de scans. Des tests couvrent les attributs réordonnés et le choix de `src` en présence de `data-src`.
- Le lecteur JSON-LD partagé analyse le JSON brut avant de tenter le décodage du bloc entier. Les champs affichés passent par le nettoyage existant. Les blocs invalides sont ignorés et le repli couvre encore les blocs entièrement encodés. Les helpers d’attributs distinguent `src` de `data-src` et acceptent un chevron à l’intérieur d’une valeur entre guillemets.
- Les tests AtariAge, du lecteur partagé et des providers couverts passent dans 51 fichiers, pour 302 tests. La vérification TypeScript passe. Les pages publiques de River Raid, Defender et Jr. Pac-Man renvoient aussi les scans de face et du dessus lors d’un essai en lecture seule.

### Extension à Geedie et Bédéthèque

- Geedie lit les vignettes dans leur carte et garde les résultats sans vignette quand le lien porte le titre. La fiche réutilise le lecteur JSON-LD partagé sur le même document que le pays de sortie. Les tests couvrent les attributs réordonnés, les vignettes manquantes et une fiche qui contient plusieurs entités JSON-LD. [Parseur Geedie](../../src/providers/geedie/fetch.ts)
- Bédéthèque lit les champs d’album et l’en-tête de série dans le DOM. Les tests couvrent le code-barres, la couverture et le titre original, ainsi que les numéros classiques, les suffixes et les hors-série. [Parseur Bédéthèque](../../src/providers/bedetheque/fetch.ts)

Les 68 tests ciblés des deux providers et du lecteur partagé passent, ainsi que
les 36 tests de routage de l’enrichissement avec le PostgreSQL local. TypeScript
et ESLint passent.

Le repérage initial a trouvé 68 fichiers de production avec des motifs HTML
par regex. Cette passe cible les extractions sensibles au balisage dans ces deux
providers. [Lecteur partagé](../../src/providers/shared/jsonLdHtml.ts) · [Cheerio](https://cheerio.js.org/docs/advanced/configuring-cheerio/)

## Cache du sélecteur d’éditions livré

L’étagère et le sélecteur utilisent la même définition TanStack Query.
Le préchargement de l’étagère garde une souscription sans déclencher le rendu
de la grille quand les données arrivent. Le sélecteur conserve une réponse
distincte par langue et peut afficher l’arborescence générale pendant le
chargement d’une langue. Les réponses restent fraîches une minute.

Les tests vérifient la réutilisation du préchargement, la séparation des langues,
la conservation du chargement à la fermeture du sélecteur quand l’étagère
l’utilise encore, et l’annulation après le départ du dernier observateur.
Les 16 tests ciblés, TypeScript et ESLint passent. Dans le navigateur, les
filtres de Lorcana étaient accessibles à l’ouverture du sélecteur et après
un changement de langue. Aucun ajout n’a été enregistré.

[Définition de requête](../../src/lib/client/printCataloguesCache.ts) · [Annulation TanStack](https://tanstack.com/query/latest/docs/framework/react/guides/query-cancellation)

## Files en mémoire migrées vers p-queue

L’adaptateur commun utilise p-queue 10.0.0 pour les trois consommateurs de
la file en mémoire, à savoir les providers de métadonnées, les pools d’arrière-plan
et les accès au solveur. Les tâches interactives gardent leur priorité et
l’appelant reçoit le résultat ou l’erreur avant le départ de la tâche suivante.
Une exception synchrone libère le créneau. Un autre test vérifie que la tâche
en attente retrouve le contexte du job qui l’a soumise.

Les temps limites par source, la cadence par hôte et les jobs persistants
PostgreSQL restent gérés par leurs couches actuelles. La migration vers
p-map est différée. Son contrat d’annulation rejette la promesse, tandis que
des appelants du helper de concurrence dépendent d’un retour partiel ou
d’une pause entre opérations.

Les 133 tests ciblés couvrent la file, les providers, les workers et la couche
HTTP. [Adaptateur commun](../../src/lib/async.ts) · [p-queue](https://github.com/sindresorhus/p-queue) · [p-map](https://github.com/sindresorhus/p-map)

## Rafraîchissement progressif des fiches

Les passes locales, API et web partagent les résultats de l’objet en cours.
Les alias explicites d’une source alignée rejoignent les requêtes apprises,
après les titres canoniques et régionaux, sous la borne existante. Une source
API qui n’a rien trouvé peut ainsi être relancée dans le même job. Les passes
publient aussi les descriptions, les faits et les galeries quand la couverture
reste identique. La recherche facultative d’alias d’autres éditions se fait
une fois avant la dernière recherche qui peut les utiliser.

La mémoire d’un job réutilise les réponses positives et les recherches
infructueuses à paramètres identiques. Une relance propose aux sources
éligibles un titre, un identifiant partagé, une URL de fiche ou un code-barres
qu’elles n’ont pas encore reçu. Les sources qui ont trouvé l’objet peuvent
transmettre de nouvelles pistes à celles restées sans résultat. Les alias
d’autres éditions restent des pistes de recherche et les résultats doivent
confirmer l’identité avant la fusion.

Le worker tente la confirmation du code-barres après les résultats partiels,
puis remet le code confirmé dans les recherches du même job. La confirmation
vérifie toujours la plateforme et la région, et l’écriture est conditionnée
à la génération courante du rafraîchissement. Les appels restent bornés par
les limites des providers et le délai du job. Les adaptateurs peuvent effectuer
plusieurs requêtes HTTP pour une recherche.

[Orchestration des passes](../../src/core/enrich/fetch.ts) · [Client HTTP](../../src/lib/http/httpClient.ts) · [Worker](../../src/core/collect/jobs/workRunner.ts)

### Vérification du 7 décembre

Un rafraîchissement de Jr. Pac-Man s’est terminé en environ 40 secondes avec
plusieurs écritures intermédiaires. Le job a conservé les étiquettes AtariAge
de face et du dessus déjà présentes et a rétabli « Pac-Man Junior » comme alias
de la fiche. Le profil affichait encore un lien produit vers une console
d’une boutique. Le contrôle commun écarte désormais ce type de lien des
fiches de jeux et des URL mémorisées pour la recherche suivante. La fiche
corrigée a été vérifiée dans le navigateur sans lancer de nouveau job.

Une réponse vide d’un provider dans une passe tardive conserve son résultat
antérieur. La publication intermédiaire consulte les réponses de la passe
sans modifier les résultats retenus par l’orchestrateur. Une relance par ISBN
couvre ce cas dans les tests.

### Diffusion vers l’interface

Le worker publie les changements de fiche après écriture avec
PostgreSQL `LISTEN/NOTIFY`. Next partage une connexion PostgreSQL d’écoute
entre les flux SSE authentifiés et filtre les notifications par propriétaire.
Le navigateur regroupe les événements reçus et relit les requêtes TanStack
Query concernées. Après une coupure, il relit l’état courant. Le polling rapide
reprend si le flux tombe et une lecture plus espacée protège les rafraîchissements
en cours quand le flux est disponible. La file de jobs garde son polling pour
les autres types de travaux.

Les tests vérifient l’isolation entre propriétaires, le regroupement des
notifications et le rattrapage après une coupure simulée. La notification
PostgreSQL a été vérifiée sur l’instance locale et la fiche Defender a été
rafraîchie dans le navigateur. Un proxy nginx 1.30.8 temporaire a transmis
le signal de disponibilité, une notification réelle et le signal de maintien
de connexion. La reconnexion a également fonctionné. Le Compose de production
expose directement Next sur son port 3000. [Route SSE](../../src/app/api/collection-events/route.ts) · [Client](../../src/core/collect/subscribeCollectionEvents.ts)

## Normalisation Unicode des titres

La clé commune rapproche les graphies pleine et demi-chasse, les caractères
précomposés et décomposés, ainsi que les variantes françaises de casse,
d’accents et d’apostrophe. Elle conserve les signes des autres écritures.
Les tests vérifient que le voisement japonais et le numéro d’un titre
restent distincts. Le score de rapprochement accepte les titres sans lettres
latines. Fuse utilise le même traitement des accents latins et conserve le
classement des résultats exacts. [Clés de texte](../../src/lib/text/fold.ts) · [Unicode](https://www.unicode.org/reports/tr15/)

Le décodeur HTML partagé couvre maintenant les titres des pièces jointes,
y compris quand ils sont les seuls champs encodés. Les URL restent intactes.
La fusion traite les nouveaux alias comme du texte déjà décodé. La lecture
des anciens alias JSON accepte encore les entités enregistrées.
[Décodage des métadonnées](../../src/core/enrich/metadataText.ts) · [html-entities](https://github.com/mdevils/html-entities)

Les clés des index persistés gardent leur format actuel. La tentative avec
un sigle ponctué reste dans AtariAge, qui a besoin d’un résultat source
en majuscules pour la déclencher. Le balayage n’a trouvé qu’un appel qui
construit cette variante.

## Caches serveur avec lru-cache

Le cache d’images locales est borné à 1 500 fichiers. Les empreintes, les
dimensions, les mesures d’exposition et la détection des fonds plats prennent
en compte la version du fichier sur disque. Les analyses concurrentes
partagent la lecture des octets. Le cache ne garde que leurs résultats une
fois les calculs terminés. Un téléchargement tardif, un remplacement au même
chemin ou un échec transitoire de lecture permettent une nouvelle mesure.
[Cache d’images](../../src/core/enrich/media/localImageCache.ts)

Les caches de réponses HTTP terminées et de recherches de métadonnées
utilisent aussi l’éviction selon le dernier accès. Les délais de fraîcheur,
la coalescence et les règles d’annulation restent celles de leurs couches
existantes. Une ancienne recherche de métadonnées devenue vide ne supprime
plus le résultat récent qui l’a remplacée.
[Client HTTP](../../src/lib/http/httpClient.ts) · [Cache de métadonnées](../../src/core/enrich/index.ts) · [lru-cache](https://github.com/isaacs/node-lru-cache)

## Anciennes couvertures Izneo

Le parcours commun des images convertit les anciennes URL des JPEG d’album
vers le CDN HTTPS Izneo. AchatMoinsCher vérifie aussi l’URL convertie avant
de l’enregistrer. L’ancienne couverture d’_Alice 19th 07_ et sa version CDN
ont la même empreinte SHA-256. La migration a corrigé les trois références
en base locale et la fiche charge le JPEG de 800 × 1 252 px sans lancer
d’enrichissement. Les 562 tests ciblés, dont le contrôle des hôtes d’images
enregistrés en base, passent.
[Normalisation des URL](../../src/core/enrich/media/imageUrls.ts)

## Choix automatique du dessus de cartouche

La fiche et l’éditeur cherchent le dessus à partir de la face affichée et
peuvent partager l’empreinte lue sur cette image. Une sélection dans l’onglet
Face met à jour « Meilleure source » dans l’onglet Dessus, avant
l’enregistrement. Sur Battlezone, les deux écrans proposent le même dessus
européen à l’ouverture. Choisir la face américaine AtariAge dans l’éditeur
fait apparaître le dessus américain. Les 150 tests ciblés passent.
[Sélection des faces](../../src/core/enrich/media/resolveBoxFaces.ts)

## Cycle de vie de la caméra

Le scanner unifié et le scanner de cartes utilisent le même hook pour ouvrir
et arrêter le flux vidéo. Ils demandent respectivement 1080p et 720p. Le
nettoyage arrête aussi les pistes obtenues après fermeture et ignore la fin
d’une lecture vidéo devenue obsolète. Dans le navigateur local, le scanner
unifié s’ouvre et se ferme pendant l’attente de la caméra. Le flux matériel
n’a pas été validé. Les 195 tests du scanner passent, dont les cas de
fermeture et de réouverture simulés.
[Hook caméra](../../src/lib/client/hooks/useScannerCamera.ts) · [Cycle de vie du flux](../../src/lib/client/scan/cameraStream.ts)

## Repli des images de checklist

Les symboles d’extensions, les miniatures et leurs aperçus utilisent la
même gestion des tentatives que `RemoteImage`. Deux erreurs sur la même
tentative font avancer la liste une seule fois. La checklist passe par le
chemin commun de proxy pour les sources protégées. Quand les URL sont
épuisées, la miniature laisse place à un emplacement vide. Les images
des cartes et des produits scellés ont été vérifiées dans la checklist
Lorcana, section Premier Chapitre.
[Hook de repli des images](../../src/lib/client/hooks/useImageFallback.ts)

## Identité produit et couvertures des libraires

Decitre, Furet du Nord et BD Fugue partagent la recherche de métadonnées et
la validation par code-barres des fiches de prix déjà connues. Une
redirection vers une autre édition écarte le prix reçu puis déclenche la
recherche habituelle. Les tests simulent cette redirection et les conflits
entre code-barres de fiche et d’URL. Les sites gardent leurs propres
parseurs, et la recherche directe de BD Fugue reconnaît ses redirections
vers une fiche produit.

Seize providers partagent la création des pièces jointes de couverture.
Les sept libraires concernés joignent l’URL de la fiche qui fournit le
visuel. Les rôles, les titres et les sources sont fournis par chaque
adaptateur.
[Recherche distributeur](../../src/core/commerce/retailer/productLookup.ts) · [Pièces jointes](../../src/core/enrich/media/catalogCoverAttachments.ts)

## Réutilisation des empreintes visuelles

Les index de cartes et de produits scellés partagent la comparaison
des fichiers et la sélection des vecteurs réutilisables. Le calcul de
l’empreinte reste fondé sur la taille et la date de modification. La
synchronisation inspecte les fichiers même quand le catalogue ou le
dossier parent n’a pas changé. Sur les fixtures, un fichier remplacé
déclenche un seul décodage. Une seconde passe sans changement ne décode
rien et conserve le fichier d’index. Le recadrage des cartes et les
signaux pleine image des scellés gardent leurs réglages.
[Règles de réutilisation](../../src/core/identify/visualIndexReuse.ts)

## Nouvelle passe de détection des doublons

La passe locale jscpd 5.4.3 a relevé 176 correspondances exactes dans
1 753 fichiers TypeScript et TSX sous `src` et `scripts`, soit 0,84 %
de lignes dupliquées. Les seuils étaient de 12 lignes et 85 jetons.
Les tests, les fixtures et les fichiers générés étaient exclus.

### Options d’enrichissement mutualisées

Le point d’entrée avec cache réutilise le type `FetchMetadataOptions` et
transmet directement les options de recherche. Il consomme localement
`bypassCache`. La clé distingue aussi les recherches en arrière-plan et
les rafraîchissements légers, car ces modes peuvent modifier les providers
consultés. Deux appels identiques dans le même mode partagent leur résultat.
[Récupération](../../src/core/enrich/fetch.ts) · [Cache](../../src/core/enrich/index.ts)

### Checkpoints DINOv2 mutualisés

Les index de cartes et de scellés partagent la cadence, l’écriture des
checkpoints et la décision d’écrire le résultat final. Chaque index
fournit son encodeur et son format de fichier. Lors d’une erreur de
sauvegarde, les encodages déjà lancés se terminent et le build cesse
de planifier du travail. Les tests interrompent chaque build juste après
l’écriture d’un checkpoint puis relancent l’indexeur. Seules les faces
absentes du checkpoint sont encodées à la reprise.
[Checkpoints](../../src/core/identify/embeddingCheckpoint.ts)

### Faits bibliographiques mutualisés

Seize providers partagent la construction des faits d’éditeur, de code-barres,
de parution, de série et de tome. Les adaptateurs fournissent la valeur,
la confiance, la priorité et l’éventuel lien de chaque fait. La comparaison
des 61 déclarations migrées confirme la parité, y compris leur ordre.
Les libellés spécialisés de Nautiljon pour les éditions VF et VO et l’ISSN
de BDphile restent définis par leurs adaptateurs.
[Faits de livre](../../src/core/enrich/facts/bookFacts.ts)

### Reprises HTTP

Le client HTTP et les reprises des providers partagent la boucle de tentatives,
le délai exponentiel à jitter intégral et l’attente annulable. Chaque couche
fournit sa politique de reprise. Les 429 et 430 restent des signaux de quota.
Le limiteur d’hôte utilise la même attente et laisse le créneau libre si l’appel
est annulé. Deux tests couvrent l’annulation au moment où le délai expire et
l’annulation avant la réservation d’un créneau libre.
[Boucle de reprise](../../src/lib/http/retryBackoff.ts)

Undici RetryHandler inclut les 429 dans ses statuts rejoués par défaut.
p-retry permet de filtrer ces erreurs et de passer un signal. Son jitter
multiplie le délai par un facteur compris entre 1 et 2, ce qui demanderait
une adaptation pour garder le jitter intégral et le plancher `Retry-After`
des reprises des providers. La mutualisation a été faite avec les primitives
du projet.
[Documentation Undici](https://github.com/nodejs/undici/blob/main/docs/docs/api/RetryHandler.md) · [p-retry](https://github.com/sindresorhus/p-retry/blob/main/index.d.ts)

### Fusion des images par URL

Le classement général des pièces jointes et celui des couvertures partagent
la fusion des visuels qui ont la même URL. Chaque appel fournit son ordre de
classement. La fusion conserve le rôle régional, les informations de la
source et le bonus d’accord entre providers. Une sélection manuelle de la
même image n’ajoute plus de vote au bonus. Un test couvre ce cas dans les
deux classements. Les 523 tests ciblés passent. Dans le navigateur, la
jaquette d’Army Corps of Hell est la même dans l’étagère Vita, sur la fiche
et dans « Meilleure source ».
[Classement partagé](../../src/core/enrich/media/attachmentDisplayScoring.ts)

### Ajout manuel dans le scan rapide

Le scan rapide utilise un seul formulaire d’ajout manuel sous les résultats,
pendant leur actualisation et lorsqu’aucune suggestion n’est disponible. La
touche Entrée et le bouton Ajouter déclenchent la même soumission. Le champ
a un nom accessible. L’ajout avec le seul code-barres utilise le titre
provisoire existant.
[Scan rapide](../../src/components/modals/QuickScanModal.tsx)

## Audit global du 8 décembre

L’historique depuis le 16 novembre couvre 365 commits, dont 110 merges.
Les diffs de refusion font ressortir trois merges avec des différences propres
à la résolution, sur les exclusions ESLint, des changements de lint et
d’interface, et l’import des scans Pokécardex. Le balayage du code inclut
l’état courant de `src` et `scripts`, avec les changements locaux.

Avec jscpd 5.4.3 et les mêmes seuils que la passe précédente, la mesure passe
de 168 à 154 blocs identiques et de 3 415 à 3 004 lignes dupliquées
(0,79 % à 0,69 %, sur 1 756 puis 1 758 fichiers). Cet indicateur mesure les
répétitions textuelles. Les rapprochements métier demandent de comparer les
règles, les données et les parcours d’appel.

### Changements intégrés

- **Visuels de cartes.** Le client et le serveur appliquent le même filtre
  par tirage. Le serveur ajoute son contrôle du registre. Une image locale
  d’un autre jeu est écartée même si elle arrive par l’URL de repli.
  [Filtre d’affichage](../../src/core/collect/printKeyGallery.ts)
- **Visuels de scellés.** L’affichage et l’index visuel partagent le tri des
  fichiers raster. Des dossiers et des fichiers JSON portant un nom
  évocateur sont ignorés dès la lecture des candidats.
  [Sélection des fichiers](../../src/core/enrich/media/catalogueFaceFiles.ts)
- **Cache code-barres.** L’insertion et la mise à jour écrivent les mêmes
  champs d’identité, de prix et d’observation. Les opérations relationnelles
  sur les noms bruts restent adaptées aux deux écritures.
  [Résolution du code-barres](../../src/core/identify/resolver.ts)
- **TMDB.** Films et séries partagent le repli de synopsis, les faits et
  l’assemblage des visuels. Les tests simulent les réponses propres à un
  film et à la saison d’une série.
  [Résolveur](../../src/providers/tmdb/resolver.ts)
- **Dragon Ball.** Les catalogues Super Card Game et Fusion World
  utilisent la même requête de pagination. Un test SQLite en mémoire
  couvre la recherche sans accent, l’ordre par numéro, la pagination et
  les filtres de données manquantes.
  [Pagination](../../src/providers/shared/cardCatalogue/printCatalogueBrowseSql.ts)
- **Naruto.** Les listes japonaises Carddass partagent la fusion des
  tirages et des titres. Les variantes des listes promotionnelles et
  l’ordre de priorité des sources sont conservés.
  [Fusion des listes](../../src/providers/naruto/narutocarddass/parse/bandai.ts)
- **Diagnostic produit.** Les trois lectures d’observations et d’offres
  partagent leurs projections Prisma. Les plafonds de lecture restent
  propres à chaque relation.
  [Route de diagnostic](../../src/app/api/admin/product-teardown/route.ts)

### Candidats restant à qualifier

| Zone                            | Point à vérifier avant de mutualiser                                                                                                                                        |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pipelines Naruto et Dragon Ball | Comparer les contrats d’identité des tirages, les variantes et la priorité des sources. La pagination et les fusions Carddass ci-dessus couvrent deux des groupes détectés. |
| Providers marchands             | Comparer la sélection d’un résultat et l’interprétation du prix avec des fixtures d’éditions, de devises et de produits indisponibles.                                      |
| Rendus 3D livre et boîtier      | Vérifier les interactions, le plein écran et la gestion du chargement avant de partager leur code de présentation.                                                          |

Cette passe réemploie les fonctions de normalisation et les primitives
SQLite déjà présentes. Les règles retrouvées dans les doublons relèvent des
contrats de Placarr.

Les 254 tests ciblés de 16 suites passent, dont ceux du cache code-barres,
des visuels, de la reprise du rafraîchissement et des catalogues.
TypeScript vérifie le projet. ESLint vérifie les fichiers modifiés par
cette passe. Les appels TMDB sont simulés par les tests. La route de
diagnostic a été vérifiée par comparaison des projections et typage.

### Suite de l’audit

- **Esprit Jeu et Play-In.** Les deux providers partagent la validation
  titre et code-barres, la déduplication des URL et la conversion des
  résultats en faits et observations. Play-In conserve son filtre par
  slug avant l’ouverture d’une fiche. Esprit Jeu conserve le titre de
  la ligne de recherche parmi les indices d’identité.
  [Résolveur commun](../../src/core/commerce/retailer/catalogueResolver.ts)
- **Catalogues Dragon Ball.** Masters et Fusion World partagent le tri,
  le cache de présentation et la vérification des scans sur disque avant
  de compter les visuels manquants. Le cache tient compte du chemin de
  l’index. Chaque catalogue fournit ses langues et Masters affiche la rareté.
  [Catalogue commun](../../src/providers/dragonball/catalogueBrowse.ts)
- **Visionneuses 3D.** Le livre et le boîtier partagent la mesure du cadre,
  la perspective et les événements de la visionneuse. Dans le navigateur,
  les onglets Ouvert et Dos ont été vérifiés sur _Alice 19th 01_, et Face
  et Dos sur le boîtier PlayStation 2 d’_Airblade_.
  [Cadre partagé](../../src/components/PhysicalObjectStage.tsx)

Le relevé jscpd passe de 154 à 145 blocs identiques et de 3 004 à
2 782 lignes dupliquées, soit de 0,69 % à 0,64 %.
Les 177 tests ciblés couvrent 23 suites, dont le rendu des deux
visionneuses et les fixtures des marchands.

Côté Naruto, le relevé restant fait ressortir 113 lignes communes
entre les parseurs Bandai et catalogues, et 90 dans l’installation
des faces. Ces groupes restent à comparer selon la provenance des
titres, les tirages ciblés et les écritures sur disque.

### Catalogues et scans Naruto

- **Identité des tirages.** Les listes Bandai, Carddas, BGG, Goat,
  Cardgameclub, NarutoCards.ca et Collectors Comet indexent les tirages
  avant la fusion. Une clé exacte reste prioritaire devant le premier
  tirage connu pour la même série et le même numéro. Les nouveaux tirages
  entrent dans le même index. La fusion des titres officiels, de BGG et des
  listes japonaises utilise la même règle de remplissage. Goat complète la
  rareté sur une copie de la fiche existante.
  [Identité](../../src/providers/naruto/narutocarddass/identity.ts) ·
  [Fusion de titres](../../src/providers/naruto/narutocarddass/mergeLedgerTitles.ts)
- **Index des visuels.** La lecture SQLite et l’export JSON assemblent les
  titres, scans, provenances et métadonnées de paysage au même endroit.
  Chaque parcours conserve sa convention de série et de nom. Le repli sur
  les scans présents sur disque reste associé à la lecture SQLite.
  [Assemblage des index](../../src/providers/naruto/narutocarddass/indexStore.ts)
- **Installation des scans.** eBay, Leboncoin, Mercari, Yahoo Auctions et
  Goat partagent le choix du dossier, la vérification des fichiers présents
  et l’écriture. Les règles de récupération d’image restent propres aux
  sources. Les simulations Mercari et Yahoo indiquent les faces prévues
  sans écrire leur apparition dans le catalogue.
  [Installation](../../src/providers/naruto/narutocarddass/install/faces.ts)
- **Listes Coleka.** Storm 3, Rampage Tornado et les promos US partagent la
  lecture des visuels et la déduplication par numéro. Chaque liste conserve
  la validation de ses références et de ses variantes.
  [Parseurs Coleka](../../src/providers/naruto/narutocarddass/parse/coleka.ts)

Le relevé jscpd passe de 145 à 123 blocs identiques et de 2 782 à
2 363 lignes dupliquées, soit de 0,64 % à 0,55 %.

Sur un jeu synthétique de 1 000 tirages et autant de recherches mêlant
clés exactes et clés historiques, les choix sont identiques. La médiane de
cinq mesures locales passe de 574 ms à 3,7 ms pour l’étape de résolution,
construction de l’index comprise.

Les 152 suites Naruto et catalogue partagé comptent 1 858 tests réussis et
trois ignorés. TypeScript, ESLint sur les fichiers concernés et le contrôle
des espaces du diff passent. Ce contrôle couvre les fixtures et les fichiers
locaux, sans relancer la synchronisation du catalogue de production.

### Routes d’administration, Dragon Ball et Pokémon

- **Administration.** Cinq routes partagent le contrôle des droits et la
  résolution des alias de packs. Les listes de cartes et de scellés
  réutilisent aussi la lecture de la pagination et des filtres.
  [Requêtes catalogue](../../src/lib/admin/catalogueRequest.ts)
- **Dragon Ball JCC.** Chitoroshop et Hatatoy partagent l’installation
  des scans japonais, le rapprochement des tirages et le bilan des
  opérations. Les titres restent associés à la langue de leur source.
  [Installation des scans](../../src/providers/dragonball/dbsjcc/install/japaneseShopFaces.ts)
- **Compatibilité SQLite.** La pagination lit aussi les anciens index
  Fusion World dont la table des titres ne possède pas de colonne de rareté.
  Les index récents continuent de fournir cette valeur.
  [Pagination](../../src/providers/shared/cardCatalogue/printCatalogueBrowseSql.ts)
- **Pokémon TCGdex.** Alamedyang, Pokellector, Dittobase et Limitless
  utilisent la concurrence bornée existante et partagent le comptage,
  l’écriture et l’indexation des scans japonais. Le catalogue et les
  logos utilisent le même calcul de l’ère d’une extension.
  [Lots de scans](../../src/providers/pokemon/tcgdex/scrape/japaneseFaceBatch.ts) ·
  [Identité des séries](../../src/providers/pokemon/tcgdex/localSetIds.ts)

Le relevé jscpd passe de 123 à 112 blocs identiques et de 2 363 à
2 118 lignes dupliquées, soit de 0,55 % à 0,49 %.
Le test existant du Détecteur utilise désormais un catalogue temporaire
et simule le téléchargement Hatatoy. Le premier lancement avait recopié
la face française locale. Les empreintes de la source et de la copie
concordent. Le fichier SQLite et sa vue avec journal donnent les mêmes
lignes pour les tirages, titres, visuels et scellés. Les 386 tests ciblés
passent dans 46 suites, ainsi que TypeScript et ESLint.

### Ouverture des scellés et reconstruction SQLite

- **Scellés.** L’ouverture et la déclaration partagent la lecture de
  l’objet, la recherche de titres et l’écriture des enfants, avec leur
  part du prix et leurs liens de contenance. Une mise à jour conditionnelle
  de la date d’ouverture précède la création des enfants. Deux demandes
  concurrentes ne peuvent donc pas matérialiser deux fois le même
  contenu garanti. Les déclarations restent cumulables et enregistrent
  une seule ouverture initiale. Les recherches de titres couvrent
  les cartes effectivement prévues, y compris les anciennes listes
  de composition, et ignorent les titres déjà saisis à la déclaration.
  [Opérations communes](../../src/lib/collect/sealedLifecycle.ts)
- **SQLite.** Masters, Fusion World et Lorcana partagent la reconstruction
  dans un fichier temporaire, la transaction et son nettoyage. Un échec
  de construction laisse le catalogue actif en place. Le remplacement
  vérifie l’existence du fichier de construction avant de toucher au
  journal et publie le nouveau fichier par renommage direct.
  [Reconstruction](../../src/providers/shared/cardCatalogue/rebuildPrintCatalogueSqlite.ts) ·
  [Publication](../../src/providers/shared/sqliteLiveReplace.ts)

Le relevé jscpd passe de 112 à 107 blocs identiques et de 2 118 à
2 006 lignes dupliquées, soit de 0,49 % à 0,46 %. Les tests de concurrence
simulent les résultats de la mise à jour Prisma. Les tests de remplacement
utilisent des fichiers SQLite temporaires. Au total, 325 tests ciblés
passent, dont deux reconstructions supplémentaires pour Masters et
Fusion World.

### Index de reconnaissance visuelle

- **Navigateur.** Cartes et scellés partagent le chargement mémoire,
  IndexedDB et réseau. Un chargement concurrent du même pack partage sa
  promesse. Une copie valide est utilisable pendant la vérification
  conditionnelle par ETag. Une erreur de stockage laisse le téléchargement
  utilisable en mémoire, et un téléchargement incomplet n’entre pas en
  cache. Les connexions IndexedDB se ferment après chaque opération.
  [Chargement des index](../../src/lib/client/scan/embeddingShardLoader.client.ts)
- **Disque.** Les deux formats partagent la validation du modèle, des
  dimensions, des lignes et de la taille des matrices. Le lecteur serveur
  accepte un index f16 seul et le convertit au besoin. Sur les 54 index
  locaux inspectés, le pack de scellés Lorcana est le seul sans f32.
  Le serveur et le manifeste client exposent désormais ses 258 entrées.
  [Lecteur et écriture](../../src/core/identify/embeddingShardFiles.ts)
- **Publication.** L’écriture valide la taille de chaque vecteur puis
  publie les matrices avant les métadonnées. Le manifeste ne propose que
  les matrices f16 de la taille attendue. La publication porte toujours
  sur trois fichiers. Un mélange de générations de même taille reste
  indétectable par ces contrôles.
  [Manifestes](../../src/core/identify/clientPackManifest.ts)

Le relevé jscpd passe de 107 à 104 blocs identiques et de 2 006 à
1 959 lignes dupliquées, soit de 0,46 % à 0,45 %.

## Vérification

Les 56 tests ciblés passent pour les suggestions, les titres et les checklists.
Les parcours vérifiés dans le navigateur couvrent le champ Nom de _River Raid_,
le clic sur la suggestion « Premier Chapitre » dans la checklist Lorcana,
la recherche « Archzia » dans le sélecteur de scellés et la recherche « AtarAge »
dans l’administration des providers. Les essais n’ont enregistré aucun objet.
Les premiers essais de bibliothèques ont été exécutés dans un dossier temporaire.
Fuse, Cheerio et p-queue sont désormais des dépendances du projet.
