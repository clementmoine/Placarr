# Backlog

## Ordre de priorité (28 décembre)

Décidé par le propriétaire : **d'abord finir la récolte des données officielles** (masques, foils,
faces) de tous les jeux et la mettre dans la Sync ; elles servent ensuite à entraîner le modèle de
masques. Le détail de chaque ligne est dans les bilans du 28 décembre
([dossier](archive/2026-12-28-bilans/)), nommés entre parenthèses.

### P0 — Commiter ce qui est écrit

Validé le 28 décembre (audit-data) : suite complète, 12 466 tests passés et un échec attendu (cinq
fiches Atari), puis 3 379 tests relancés après les trois derniers correctifs ; `tsc` et ESLint propres.

- [x] Douze commits, un par sujet, poussés le 28 décembre.
- [ ] Heroes, Yu-Gi-Oh! (codes imprimés), vitrines Magic et Minidraco : jamais vus dans une vraie Sync.

### P1 — Finir la récolte officielle, jeu par jeu

| Jeu                                                    | Masques officiels                                                              | Foils officiels                      | Faces                            | Reste à faire                                                                                                                  |
| ------------------------------------------------------ | ------------------------------------------------------------------------------ | ------------------------------------ | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Pokémon                                                | branchés (TCG Live, FR et EN)                                                  | branchés                             | FR, EN, JA                       | aucun masque officiel avant 2011 ni en japonais : 3 786 tirages au moins à calculer ; 3 textures absentes (`smbsp` 2, `bw5` 1) |
| Lorcana                                                | branchés, FR 3 351 et EN 3 433 cartes                                          | branchés                             | complètes au catalogue           | lire l'allemand et l'italien, que LorcanaJSON publie ; 19 promos de l'éditeur (accord)                                         |
| Fusion World                                           | branchés, 1 055 cartes par langue                                              | branchés                             | EN, JA                           | Syncs faites les 28 et 30 décembre ; 8 fiches japonaises à lire (voir plus bas)                                                |
| Magic                                                  | branchés, 4 004 tirages posés le 28 décembre                                   | reflet maison                        | complètes                        | contrôler dans l'app ; 1 289 tirages au masque connu mais au cadre non géré, dont 414 arts étendus                             |
| Yu-Gi-Oh!                                              | n'existent pas chez Konami ; zones par rareté calculées                        | Shine et Royal                       | EN complètes, FR : 51 sans image | une cote par rareté ; 533 monstres animés utilisables comme silhouettes, avec un tri                                           |
| Dragon Ball Masters                                    | aucun dans les applications ouvertes                                           | aucun                                | FR, EN                           | rien : Sync contrôlée le 28 (7 429 cartes FR, 371 scellés)                                                                     |
| Dragon Ball Heroes                                     | aucun trouvé                                                                   | aucun trouvé                         | JA                               | Sync : +6 682 cartes officielles                                                                                               |
| One Piece                                              | aucun dans les applications ; 117 DON!! mesurées sur le PDF officiel           | reflet maison sur les DON!!          | FR, EN, JA                       | rien : Sync faite le 28 (124 faces Teaching, 26 promos TCG+)                                                                   |
| Naruto Kayou                                           | aucun dans la partie lisible                                                   | lenticulaire maison                  | 1 159 officielles                | rien : le reste est protégé                                                                                                    |
| Naruto Mythos                                          | aucun ; 2 couples normale / holo dans le guide officiel                        | foil par rareté décrit dans le guide | FR 395, EN 251                   | 101 autres communes et peu communes de la série 1, par le modèle ; galerie officielle en 401                                   |
| Naruto Carddass, CCG, Bleach, Leclerc, Lamincards, JCC | aucun, [recherche faite le 28](backlog/2026-12-28-sources-foil-autres-jeux.md) | finitions par rareté, sans zone      | branchées                        | Bleach : ajouter la finition des 80 cartes françaises ; le reste au modèle                                                     |

Ordre des Syncs, une à la fois : Dragon Ball Masters, Yu-Gi-Oh!, Pokémon, Fusion World, One Piece,
Magic, Heroes, Lorcana. Contrôle après chacune, chiffres attendus dans le bilan du jeu.

**En cours le 28 décembre, 12 h 30** : Syncs relancées une par une, dans l'ordre Masters, Yu-Gi-Oh!, Magic,
Mythos, Lorcana, Fusion World, One Piece, Heroes, Bleach ; Pokémon après son extraction de foils. À
contrôler à la fin :

- [x] Masters : contrôlée le 28 : 7 429 cartes françaises (7 765 est la longueur de la liste dbscards, variantes
      comprises), 371 scellés, copies Arena parties, aucune face en échec.
- [ ] Magic : Sync finie le 28 à 14 h 35, 4 004 masques officiels et 10 zones mesurées, aucun échec.
      Vitrines vues dans l'app avec des masques d'essai ; à revoir avec les masques posés.
- [x] Lorcana : première Sync du 28 en échec (quatre promos changeaient de référence avec le catalogue
      de l'éditeur, leurs anciennes images revenaient sous une clé disparue). Corrigé ; repassée à
      15 h 15 : 3 608 tirages, tous avec une image, 20 promos `c2` en place.
- [x] Worker arrêté sans raison apparente : un signal de vie refusé par la base (« connection timeout »,
      Mac saturé) n'était attrapé nulle part et tuait toutes les tâches en cours. Corrigé et testé le 28.
- [ ] Au redémarrage du worker, l'extraction Pokémon en cours est annulée puis recréée
      (`maybeEnqueueApkStoreFetches`) : elle devrait reprendre.
- [x] Yu-Gi-Oh! : les 11 593 faces françaises ScanFlip sont revenues et la Sync ne peut plus réduire la
      liste (28 décembre).
- [x] Yu-Gi-Oh! : récolte ScanFlip refaite par page d'extension. L'explorateur ne montrait plus que
      20 cartes, et sa lecture avait renommé 1 397 tirages d'après l'adresse (« la fin danubis »), sans
      rareté : réparés à l'essai, à revoir après la Sync `yugioh`.
- [ ] Yu-Gi-Oh! : 199 tirages français sans image (et non 49, compté sur l'index sans regarder les
      fichiers). [146 viennent du Repaire du Dragon](backlog/2026-12-27-app-yugioh.md#faces-françaises-introuvables-28-décembre),
      avec l'autorisation du site : 146 posées par la Sync du 28 au soir. Restent 54 : `SAST-FRSE3`, vue seulement chez
      Ultrajeux (qui bannit les robots), 52 sans source connue, dont 48 cartes conseil, et `DR2-FR33`, dont
      l'image rangée en français était anglaise.
- [x] **Images rangées sous une langue qui n'est pas la leur** (28 décembre) : 262 DON!! japonaises en français
      et en anglais, 228 fichiers anglais du Naruto Card Game en français et en japonais, une carte Yu-Gi-Oh!.
      Elles passaient pour de vraies faces, donc sans « Art emprunté ». Code corrigé, copies retirées par la Sync
      (`dropMisfiledFaces`). Vu dans l'app après les Syncs du soir : 262 DON!! et 62 cartes du Card Game
      marquées comme empruntées, `DR2-FR33` sans image.
- [x] One Piece, liste « anglaise » des DON!! (29 décembre) : le PDF `asia-en` était déjà téléchargé. 247
      cartes contre 262, mêmes images que le PDF japonais, texte japonais compris : rien à récolter.
- [ ] Yu-Gi-Oh! : ScanFlip liste 162 extensions françaises que le catalogue n'a pas (tournois, jeux vidéo,
      magazines). Pas récoltées : l'accord porte sur les faces françaises manquantes.
- [x] Yu-Gi-Oh! : toutes les raretés d'un code au choix de l'exemplaire (`rarityChoices.ts`). Sync du
      28 : 5 009 tirages à plusieurs raretés, 12 cartes débordantes sur 18 reliées. Vu dans l'app : `RA03-EN001`
      propose ses sept raretés, chacune avec son masque.
- [ ] Yu-Gi-Oh! : une cote par code seulement, alors que ygocards.fr en donne une par rareté
- [x] Admin : la recherche du catalogue ne compte plus le dos de carte (« 10 / 9 cartes »), 28 décembre.
- [x] Atari : cinq fiches gardaient des images AtariAge que le site interdit d'afficher à distance. Quand la
      source dépassait 20 s, l'ancienne adresse était réinscrite à chaque passage. Corrigé, copies
      faites et contrôlées en base le 28 décembre.
- [x] Contrôle dans l'admin (29 décembre, 12 catalogues hors Pokémon) : aucune carte sans nom, 53 sans image (51 Yu-Gi-Oh!,
      2 Naruto Carddass), environ 2 800 images de cartes testées, toutes servies. Bleach, Naruto et Magic vus à l'écran.
      « la fin danubis » a disparu de Yu-Gi-Oh!, les masques Magic testés sont servis.
- [x] **Magic, brillantes marquées dans l'admin** (29 décembre) : `catalogueBrowse.ts` écrivait `hasFoil: false` en dur.
      Désormais `hasFoil` suit le masque officiel (`mtgFoilMaskUrl`) ; les cartes à masque portent « · foil » (vu sur
      `fdn-216`). Test `catalogueBrowse.hasFoil.test.ts`. **Reste** : le _filtre_ « Foil » du menu reste vide pour Magic
      (`foilAwareBrowse` off ; le matérialise complet est trop lent pour un clic) — l'index SQLite devrait porter un
      drapeau foil, posé au Sync. Zéro aussi pour Yu-Gi-Oh!, One Piece, Fusion World, Masters et Mythos : à regarder jeu par jeu.
- [x] **Scellés sans image : vignette réparée** (29 décembre). La vignette donne toujours une adresse `/products/…/face`
      (pas de readdir par ligne), mais `CatalogueSealedBrowser` bascule sur « sans image » quand l'image échoue (`onError`).
      Vu sur les decks Septième Édition : 0 image cassée. Concernait au moins 400 Magic, 6 One Piece, 4 Fusion World, 3 Heroes, 1 Masters.
- [x] **Masters, noms FR manquants repris de dbscards** (29 décembre) : 80 tirages (surtout `ex13`) imprimés en français
      mais absents de la liste officielle Bandai FR. `mergeDbscardsFrNamesIntoCatalog` pose leur nom FR depuis dbscards, pour
      des tirages déjà au catalogue sans titre FR (structure reprise de l'anglais). Test `dbscardsFrNames.test.ts`.
      **Reste** : visible après une Sync Masters (le code tourne à l'étape `dbscards`).
- [ ] Pokémon : retour de DP55, foil de Minidraco 2018, « Montre aussi : Aspicot » sur `base1-78`.

Autres points de récolte :

- [ ] Pokémon, 38 holos au motif prouvé mais pas posées et reverses `ex11` à `ex16` (motifs-foil) ;
      397 cartes sans face française ; 65 séries japonaises vides chez TCGdex.
- [ ] Yu-Gi-Oh! : 290 faces françaises prises au scan d'un autre tirage ; cinq raretés sans zone.
- [x] Naruto Mythos : raretés `R`, `SP`, chibi, Shinobi et POP brillantes, d'après le guide officiel.
- [x] Naruto Mythos : les 2 couples normale / holo du guide sont branchés (`sources/guideFoil.ts`), mesurés à
      chaque Sync ; à ne jamais montrer pendant l'entraînement
- [x] Bleach : finition des 80 cartes françaises lue dans la liste officielle, affichée comme rareté.
- [ ] Bleach : aucun rendu brillant, faute de savoir où ces cartes brillent
- [ ] Naruto Mythos : la galerie officielle répond 401 depuis le 28 décembre ; à revoir avant la prochaine
      Sync, sans contourner.
- [ ] Image Docker : ajouter `apksigner`, sinon le NAS ne lira pas les applications.
- [ ] `docs/one_piece_tcg.md` (tableau de la partie 2) et `docs/backlog/2026-12-27-masques-yugioh.md`
      (compte des faces absentes, `dl13`) à corriger.

### Syncs et applications Bandai : ce qui reste (30 décembre, 12 h)

Détail et comptes : [applications Kayou, Bandai et Ninja Cards](backlog/2026-12-27-app-kayou-bandai.md).

**Série de Syncs du 29 décembre à 23 h 53** : finie le 30 à 14 h 07, sans échec

- [x] Masters : finie le 30 à 12 h 15, au sixième départ (le worker se recharge dès qu'un fichier de `src/` ou
      `scripts/` change, et plusieurs sessions codaient). 8 698 tirages, 371 produits, 4 105 contenus, 8 685 titres
      EN et 7 506 FR (77 de plus, repris de dbscards), aucune face en échec.
- [x] Scellés Pokémon recomptés le 30 à 14 h : 420 produits, dont 414 avec leur contenu.
- Les Leclerc et des Naruto reviennent seuls dans la file, six fois au plus : c'est la reprise prévue quand un
  site bloque (Coleka ici), pas une boucle.
- [ ] Pour une nuit de Syncs, lancer `pnpm dev` depuis Terminal ou VS Code : le 30 à 2 h 44, l'application
      Claude s'est mise à jour seule et a fermé celui qu'elle avait lancé.

**Série de Syncs du 30 décembre à 21 h 06** : huit échecs, tous par coupure réseau du Mac (noms de sites
introuvables), qui n'était pas en veille. Contrôlée le 31.

- [x] Relancées le 31 à 18 h 04, les sept sont finies à 20 h 37 : Magic (108 079 cartes), Masters (8 720),
      Fusion World (2 350 fiches), Heroes (9 249), JCC (2 721), Bleach (205) et Pokémon Live (46 619).
      Heroes a réussi au deuxième essai, après une connexion interrompue. Bleach revient seule dans la file :
      Coleka lui oppose encore sa page de défi. Naruto Ranks, non relancée, n'avait échoué qu'à sa
      quatrième reprise, à 2 h 25 : ses passages précédents avaient fini.
- [x] JCC : la moisson dbzcollection restait « incomplète » pour toujours et gardait 116 Mo dans `staging/`.
      Elle attendait les séries classiques, déjà lues, et n'enregistrait jamais les Super comme lues. Corrigé le
      31 : les deux sont closes ensemble, et les Super relues seulement avec les classiques. Rejoué sur une copie :
      catalogue identique ligne à ligne. La prochaine Sync JCC videra le dossier.
- [x] Lorcana : la liste des séries attendait LorcanaJSON, 85 secondes le 31 au soir, alors que le catalogue local
      était prêt. L'app retéléchargeait les fichiers à chaque démarrage, même inchangés. Corrigé le 31 : la copie
      sur disque sert tant que son empreinte est la bonne, et l'attente du site est limitée à 3 secondes.
- [x] Une Sync qui échouait sur un site injoignable abandonnait après trois essais, en cinq minutes environ : la
      reprise automatique ne servait que si la Sync allait au bout. Corrigé le 31 (ADR-028, addendum) : elle revient
      seule, entière, au moins quinze minutes plus tard, six fois au plus. Pas encore vu lors d'une vraie coupure.

**Codé le 30 décembre**, contrôlé dans les données le 31 après les Syncs Fusion World et Masters.

- [x] Fusion World : les 8 cartes sans fiche anglaise (`E-91`, `E-92`, `FP-022`, `FP-023`, `FP-084`, `FP-085`,
      `FP-093`, `FP-094`) sont lues sur le site japonais. 2 350 fiches sur 2 350.
- [x] Masters : 22 Merit Cards ajoutées (`MC-001` à `MC-022`), dont les 12 « Championship 2019 Warrior » citées
      par leur sachet. 8 720 tirages ; plus aucun contenu sans carte au catalogue (12 le 30 décembre).
- [x] Masters : la liste validée de `SD21`, celle que l'application lit, a ses 20 cartes avec `TB1-003`.
- [ ] Masters : un deck garde les cartes déjà lues quand dbscards en montre moins. Pas encore vu à l'œuvre :
      l'aperçu de `SD21` était déjà retombé à 15 cartes avant la correction, et il y est resté.

**À trancher sur preuve**

- [ ] One Piece : cinq images TCG+ non rattachées, faute de preuve du tirage montré : `P-040` et `P-137` (EN),
      `P-108` (deux images) et `ST10-006` (FR).

### Yu-Gi-Oh! : ce qui reste (30 décembre, 12 h)

Sync finie le 30 à 2 h 28 et contrôlée. Détail : [applications Master Duel et Neuron](backlog/2026-12-27-app-yugioh.md).

- [x] Mention « empruntée à » : l'illustration de Master Duel est dite « image en plus ». Corrigée le 30,
      21 tests passent, vue dans l'admin sur `RA05-FR141`.

**À coder**

- [ ] Lien de source des faces ygocards.fr : 8 078 gardent un lien vers ScanFlip, 100 (série `SAST`) n'en ont
      aucun. Y écrire l'adresse ygocards.fr ; la Sync doit réparer les lignes déjà en place.
- [ ] Face anglaise des 18 cartes débordantes : YGOPRODeck sert l'illustration ordinaire.
- [ ] Six cartes débordantes sans tirage relié : `MAMO` 001, 003 et 004 (la face française montre la version
      ordinaire), `MAMS` 004, 122 et 123 (aucune face française). La Sync les relie dès qu'une bonne face existe.
- [ ] Région japonaise de Master Duel (`ocg`) : ni listes ni images, il faut un passage du jeu en japonais.
- [ ] Dix noms illisibles à l'étape des masques, à chaque Sync : cause non cherchée.

**À décider par le propriétaire**

- [ ] Prendre chez ScanFlip les 18 images anglaises « extended art » de `MAMO` ? Elles pourraient prouver
      `MAMO` 001, 003 et 004, mais l'accord du site porte sur les faces françaises.
- [ ] Ouvrir Duel Links (81 Mo à télécharger) ?
- [ ] Supprimer la copie de travail de Master Duel (5,5 Go) et la capture réseau, hors du dépôt ? La Sync
      n'en a pas besoin.
- [ ] Retirer la copie de travail `data/.claude/worktrees/apps-reverse-30ff72` (649 Mo) ? Sa branche est
      fusionnée et poussée.

### P1 — Le modèle de masques, tous jeux et toutes langues

Plan : [backlog/2026-12-28-modele-masques-tous-jeux.md](backlog/2026-12-28-modele-masques-tous-jeux.md).

- [ ] **Modèle qui corrige** (29 décembre) : même modèle, qui reçoit la silhouette de l'app et apprend à la
      corriger, avec des cartes de neuf jeux sans masque étiquetées là où deux méthodes sont d'accord. Essai court
      d'abord, long entraînement seulement s'il gagne sur Ninja Cards, jamais appris.
- [ ] **Masque composé** (29 décembre) : mesuré, il gagne sur les cinq jeux qui ont des masques (Magic + 6,8).
      Reste à poser les motifs officiels et à le brancher.
- [ ] Banc d'essai : le cadre mesuré s'abstient sur les pleines illustrations ; un masque y couvre toute la carte.
- [ ] Banc d'essai : ce qui est imprimé sur le dessin est détouré à sa forme (`printedShape`) quand toute la série
      le porte. Une pastille qui change selon la carte (élément des Naruto CCG) reste brillante. Essayé et écarté :
      chercher un groupe de cartes qui la partage ; cela mange aussi les décors communs à plusieurs cartes.
- [ ] Naruto Mythos : étendre aux 101 autres communes et peu communes de la série 1 la règle lue sur les 2
      couples du guide (décor, titre et cadres brillent, personnage mat). Naruto 009 « holo » vu dans l'app
      le 30 décembre.
- [ ] Admin : le filtre « foil » de Naruto Mythos reste éteint (`hasFoilEffects: false`), alors que
      `mythos:ks1-0009` a désormais son masque officiel.
- [x] **Test commun à tous les jeux : un masque officiel n'est jamais remplacé**
      (`officialMaskContract`, exigé par `officialMaskGuard.test.ts`).
- [ ] **Modèle sur carte entière** (règle du propriétaire, 28 décembre : la carte entière en entrée, son
      masque entier en sortie). Quatorze plaques à la fois, tous les types officiels qui peuvent s'apprendre, plus le filigrane. Il s'aide du gabarit du jeu et d'un exemple de masque quand ils existent. Relancé à 17 h 10 pour la nuit. Il remplace les essais sur l'illustration seule
      et à sept couches, abandonnés.
- [x] **Kaggle : entraînements longs** (29 décembre) : finis, aucun gain mesurable. Le juge Ninja Cards comptait le
      bord de la carte ; corrigé. [Bilan](backlog/2026-12-28-modele-masques-tous-jeux.md).
- [ ] **Brancher le modèle qui corrige** pour les jeux sans masque : à l'œil, il évite le texte et le cadre, où l'app
      déborde. Publié (`card-silhouettes-2`) et branché au banc d'essai le 30 décembre.
      Réentraîné le 30 décembre (`essais/effets.pt`) : 97,5 sur 39 vraies cartes contre 89,4 pour le modèle publié,
      90,8 contre 84,0 sur 23 cartes de jeux jamais appris
      ([bilan](backlog/2026-12-28-modele-masques-tous-jeux.md)).
      Publié le 30 décembre au soir (`card-silhouettes-3`), avec l'accord du propriétaire malgré Danbooru.
      Branché au banc d'essai le 30 décembre à la place de la version 2.
      **Reste** : la Sync ; Ultra Challenge, traînées d'énergie de Kayou, personnages minuscules ;
      essayer sans la silhouette de l'app, meilleur sur les jeux jamais appris.
      L'app reste meilleure quand la fenêtre du dessin est connue (Yu-Gi-Oh!, Magic).
- [ ] Écrire la reprise du masque officiel quand la même illustration existe sur une autre carte (accord mesuré : 98 à 100 % en général).
- [ ] Refaire l'épreuve du jeu caché avec ce modèle, en cachant Magic, puis Fusion World.
- [ ] Le noter aussi sur les 28 couples Dragon Ball Heroes et les 2 de Naruto Mythos, à ne jamais
      montrer pendant l'entraînement ([note](backlog/2026-12-28-sources-foil-autres-jeux.md)).
- [ ] Ajouter les 533 monstres de Master Duel à l'entraînement (masques Magic : ajoutés le 28 décembre).
- [ ] **Retirer « SAMPLE » d'une face** (idée du propriétaire, 28 décembre) : un modèle à part, après celui des
      masques. [Méthode et projets trouvés](backlog/2026-12-28-retirer-sample.md).
- [ ] Mettre les scripts d'entraînement à l'abri.

### P2 — Erreurs visibles dans le catalogue

- [x] **Fusion World : 98 faces éveillées sans leur dessin, 166 rectos de Leaders parallèles qui montrent
      le dos** (28 décembre). Cause : avant `876f3400`, le matériau du paquet était toujours rangé sur le
      recto ; l'étape « faces » n'avait pas repassé depuis. Sync `dragonball/fw` du 28 au soir : 624 faces
      écrites, aucune en échec ; `FB03-001` et `FB03-001-p1` regardés, recto et face éveillée.
- [x] **Fusion World : l'app montrait encore les images d'octobre** (28 décembre). `face.json` n'est plus
      écrit depuis le 8 novembre, et Fusion World était le seul jeu à ne lire que lui : 400×560 en
      anglais, « SAMPLE » de Bandai en japonais. Le classement se fait maintenant sur le disque, par la
      fonction commune `resolveFaceFile`. La face du client s'efface quand il lui manque un morceau
      (dorure, cadre, coût : 1 055 sur 4 867), mesuré par la Sync face à l'image de l'éditeur. La liste de l'admin prenait, elle, le premier
      fichier par ordre alphabétique (Masters aussi) : elle demande maintenant la même face que la fiche.
      Sync passée le 29 à 0 h 30, extension FB03 japonaise regardée.
- [ ] Fusion World : rendre entières les 1 055 faces du client incomplètes (dorures des parallèles, cadre
      des marqueurs d'énergie) ; `SB01-045-p1` et `E-106-p1` montrent un autre dessin que l'éditeur.
- [x] **Listes du catalogue restées sur l'ancienne version après une Sync** (28 décembre). Les caches
      étaient datés sur `catalog.sqlite`, alors qu'une Sync écrit d'abord dans son journal `-wal`. Dix
      endroits passent par `sqliteMtimeMs` (`src/lib/fs/dirs.ts`). Vu sur le filtre « Art emprunté » de
      Naruto Card Game : 0 avant, 62 après.
- [ ] Fusion World : 122 rectos refaits à chaque passage de l'étape « faces » (106 marqueurs d'énergie,
      16 cartes sans calque S3TC) ; cartes noires sans cercle de coût ; `E-111-p1` sans son cadre.
- [ ] Naruto Carddass, séries 16 à 28 : environ 1 100 faux tirages et 900 titres anglais faux
      (liens-sources, entrée détaillée plus bas).
- [ ] Prix faux : 112 objets, dont 110 promos CardNexus ; 11 promos Lorcana cotées à la carte de même
      numéro (decks-liens, audit-lorcana). Scellés CardNexus au prix du plus bas annonceur.
- [ ] Scar `10-21-p3` et Jasmine `10-26-p3` à « Réinitialiser » ; image de `26/P2` EN.
- [x] Retour des 420 scellés Pokémon vérifié le 30 décembre.
- [ ] Lorcana : double arbre de faces, 5 scellés curés absents, `set_code` à unifier.
- [ ] 2 481 tirages Pokémon absents de l'index de liens, cause inconnue (liens-base).

### P3 — Ensuite

- [ ] **Dragon Ball Super Divers** (demandé le 29 décembre) : chercher les **faces, les foils et les masques**.
      Suite japonaise de Super Dragon Ball Heroes (arcade et paquets). Relevé sur la
      [liste officielle](https://www.dbsdv.com/cardlist/) : 25 listes, 1 521 cartes (N 486, R 292, GDR 221, SR 203,
      PR 130, PUR 106, EXR 39, SEC 30, CP 14), recto et verso en 600 × 874, parfois une version parallèle
      (`/images/cardlist/card/SDV13-001.webp`, `_p_1`, `_b`). Beaucoup de dorures et de fonds arc-en-ciel ; aucun
      masque vu sur le site. **Reste** : application officielle et ses téléchargements, finition par rareté,
      photos de cartes réelles, puis nouvelle ligne sur le modèle de `dbh`.
- [ ] Liens : aucun lien entre cartes pour One Piece, Heroes, JCC, Lamincards, Naruto, Bleach, Leclerc ;
      decks sans quantités ; copier les 83 decks de `pokemon-tcg-data` avant le 1er mars 2027 (copie
      déjà dans `data/pokemon/sources/`, à vérifier) ;
      [note Lorcana et decks](backlog/2026-12-26-liens-lorcana-decks.md).
- [ ] Prix et scellés absents : FB11, FB12, FS13, FS14, BT32, EX25 ; Heroes sans source de prix.
- [ ] Codes-barres des scellés Pokémon : aucun en base.
- [ ] 3D : dessus des NES (NesCartDB refuse l'app), Mega Drive, SNES américaine ; étiquette de la SNES
      européenne étirée d'environ 15 % (modeles-3d).
- [ ] Listes que la Sync ne sait pas refaire : voir la question 6.
- [x] **Faces Kayou en 404** (29 décembre). L'adresse `/prints/<tirage>/face` passait par le slug d'un
      objet, qui efface les points du numéro (`nrss.hr.005`). Elle garde maintenant la clé telle quelle
      (`printKeyReference`), et `nr.slr..001` (« NR-SLR--001 » imprimé) n'est plus pris pour une remontée
      de dossier. 4 424 faces sur 4 424 répondent 200, contre 0 avant ; aucune adresse sans point n'a changé.
- [ ] Pokémon, même adresse (vu le 29 décembre) : 1 620 faces sur 6 243 clés à point ne se résolvent
      toujours pas, car le disque range `p.a` dans `p-a`. Pas visible dans les fiches, qui utilisent
      l'adresse directe `cards/…` ; seul le repli du scan sans `artRel` peut la demander.
- [ ] Kayou `nrss.hr.009` (vu le 29 décembre) : la planche a deux images, elle était enregistrée avec
      quatre, donc affichée trop agrandie. Règle corrigée ; l'ancienne valeur part à la prochaine Sync Kayou.
- [ ] Kayou et Konami : [ce que les éditeurs donnent](backlog/2026-12-29-kayou-neuron-master-duel.md). Aucun
      masque de foil. Sync Kayou faite le 29 décembre : 3 958 cartes, toutes avec image. **Reste** : relancer
      la Sync pour 466 cartes de narutocards.ca (dont 186 de T4W9), lecture réparée.
- [ ] Yu-Gi-Oh!, Konami (29 décembre, accord obtenu d'après le propriétaire) : 63 illustrations
      gardées, 57 posées chez 119 tirages par la Sync du 30. Aucune rareté française ne manquait. **Reste** :
      six illustrations de cartes absentes du catalogue, et décider si la base de Konami corrige ScanFlip, qui
      inverse `AST-FR012` et `AST-FR014`.
- [ ] Cartes sans image : [causes et sources](backlog/2026-12-29-images-manquantes.md). Pokémon fait le
      29 décembre (799 images) : **reste 12 françaises** sans source propre. Yu-Gi-Oh! (51 FR) et Naruto
      Carddass (15 JA, 2 FR) : aucune source trouvée.
- [ ] Pokémon japonais : [séries, foils, prix et restes](backlog/2026-12-29-pokemon-japonais.md). 293 séries au
      catalogue. **Reste** : séries d'avant 2011 sans source, 98 cartes sans image, 1 210 brillantes sans foil,
      trois écrans à regarder, et décider d'une clé distincte pour les tirages japonais.
- [ ] Applications étudiées sans rien à récolter :
      [Magic Arena](backlog/2026-12-27-app-magic-arena.md) (36 vitraux en suspens),
      [Kayou et Bandai](backlog/2026-12-27-app-kayou-bandai.md),
      [Master Duel et Neuron](backlog/2026-12-27-app-yugioh.md).

### Décisions qui attendent le propriétaire

1. ~~Commiter les lots de P0~~ : fait.
2. ~~Faces françaises Yu-Gi-Oh! par ScanFlip~~ : le site a donné son accord au propriétaire (confirmé le
   28 décembre). Faces revenues, correctif posé.
3. ~~Retirer les 3 970 faux tirages Naruto Carddass~~ (953 en séries 16 à 28, 3 017 en série 1) : accordé le
   28 décembre. Sync en file. Copie d'avant : `~/Placarr-sauvegardes/2026-12-28-naruto-carddass/`, à supprimer
   une fois le résultat contrôlé.
4. ~~Mickey `p2-36`~~ : masque Figma et attestation retirés le 29 décembre, avec l'accord du propriétaire.
5. ~~**Ménage** des anciens fichiers (environ 7 Go : ancien rangement Lorcana, paquets Magic Arena, copies
   décompressées de Teaching, Tutorial et TCG+, 103 PDF Pokémon en double)~~ : **tout est gardé**, décision du
   propriétaire le 29 décembre. Ne pas le reproposer.
6. ~~Remettre dans `curated/` les listes faites à la main~~ : accordé et fait le 30 décembre, neuf listes et
   trois articles nao-yoshi ([détail](backlog/2026-12-27-audit-data-rejouable.md)). Fril n'est pas gardé.
7. ~~Promos Lorcana de l'éditeur~~ : accordées le 28 décembre (ADR-064).
8. ~~Yu-Gi-Oh!, scan d'un autre tirage~~ : gardé et marqué « art emprunté » (29 décembre, 319 faces).
9. ~~Dragon Ball Super Divers~~ : le propriétaire veut la recherche, voir « P3 — Ensuite ».
10. ~~Séries japonaises Pokémon~~ : accordées et faites le 29 décembre, avec masques et foils (voir la ligne
    « Pokémon japonais » ci-dessus).
11. **Photos utiles, si tu as les cartes** : une holo `hgss2` et `hgss4`, une reverse Aquapolis ou
    Skyridge, une McDonald's 2021 brillante (n° 1, 2, 4, 10, 12, 20, 25), une holo de kit NB, XY ou SL,
    un vitrail Magic SLD 501 à 536 en foil.

### Archivage Wayback (30 décembre)

- [x] Tâche de fond, panneau admin (Sources → Archivage des sources), registre et relecture de la copie quand
      l'origine est morte (ADR-068, [note](backlog/2026-12-30-archivage-wayback.md)).
- [ ] Laisser tourner l'archivage, lancé le 30 décembre : 188 276 adresses, environ 45 à 50 jours : le compte n'a que 3 captures
      par minute, pas les 7 de la documentation. Les 4 411 adresses d'annonces passent en premier (un à deux jours).
- [x] Premier passage contrôlé dans le vrai worker (30 décembre) : tranches enchaînées, copies relues.
- [x] Relance automatique : une fois tout envoyé, la tâche dort et relit les catalogues chaque jour.
- [ ] Contrôler les copies publiées en retard, à partir du 5 janvier 2027. Le 30 décembre, 324 images de Suruga-ya
      annoncées réussies restaient en 404 plus d'une heure après ; elles repartent le 31 au soir et la relecture
      insiste quatre jours. À regarder dans Sources → Archivage des sources, « Refus par site » : le motif « copie
      jamais publiée par Archive.org » doit rester rare. Sinon, chercher la cause avant de renvoyer (statut de la
      capture, index CDX) et revoir la durée estimée.
      Relevé du 31 décembre, 16 h 40 : 2 561 archivées et relues, 478 annoncées mais pas encore lisibles, sur
      plusieurs sites (339 images eBay, 90 adresses Mercari, 27 Suruga-ya) : le retard ne vient pas d'un site.
- [ ] Coupure de l'archivage du 31 décembre, de 1 h à 11 h environ : Archive.org injoignable depuis le Mac (« réseau »),
      cause inconnue, reprise toute seule. À chercher si elle revient. Hors coupure : environ 150 copies par heure,
      soit une cinquantaine de jours sans interruption.
- [ ] Pages d'annonces eBay : refusées au robot d'Archive.org (403). Leurs images passent. À garder sur le NAS.
- [ ] Éditeurs et grandes bases (Scryfall, TCGdex, Bandai…) : pas envoyés, à décider plus tard.
- [ ] Les citations affichées sur les fiches ne basculent pas encore vers la copie quand la page est morte.

### Motifs de foil Pokémon maison : dose et lisibilité (30 décembre)

Six finitions dessinées par nous étaient trop fortes : `Fireworks`, `Pinwheel`, `BigGlitter`, `Sequin`,
`AcidWash` et `Disco`. Cause commune : nos masques sont blancs ou noirs, alors que ceux du client portent
aussi la dose du foil en gris. Corrigé et commité le 30 décembre
([explication](foil_effects.md), « Dose du masque »).

- [x] Suite complète du 30 décembre : 12 768 tests passés, deux échecs, tous deux verts une fois relancés.
      L'un était un délai dépassé (`blindnessGuard`, Mac saturé), l'autre mes deux fichiers neufs inconnus de
      git (`untrackedSourceGuard`), déclarés depuis par `git add -N`.
- [x] Six finitions revues dans l'admin le 30 décembre : texte lisible, dessin visible, `BigGlitter` net en grand.
- [x] `pnpm lint` échouait sur `.github/modernize/`, posé par un outil externe et ignoré par git : dossier exclu
      dans `eslint.config.mjs` et `.prettierignore` le 30 décembre.
- [ ] Faire valider les six par le propriétaire (Admin, Catalogue, Pokémon, Rendu).
- [ ] À décider : appliquer la même dose à `EnergySymbols`, `EnergyCosmos`, `PokeBalls`, `PokeBallsDeep` et
      `SquareConfetti`. Leurs masques sont aussi à pleine force, mais personne ne les a signalées : laissées
      telles quelles. Comparer d'abord avec des photos de vraies cartes.
- [ ] Affiner la dose : 0,53 est la médiane des holos officielles (829 cartes), appliquée aux six. Celle des
      reverses est plus basse, 0,31 (656 cartes) : voir si `Fireworks`, une reverse, doit la prendre.
- [ ] `AcidWash` : le quadrillage noir est très atténué, mais une trame fine reste visible de près dans la grille
      de l'admin. La comparer avec une vraie carte.

## Ordre de priorité précédent (10 décembre)

_Reprend après la récolte officielle ci-dessus._

Décidé avec le propriétaire : **la fiabilité et la simplification d'abord**,
les nouvelles fonctions ensuite.

**Maintenant — fiabilité et simplification**

1. **Audit global, lot D** : une seule façon d'écrire une source (entités
   HTML, similarité de titres, HTML par Cheerio), source par source sous les
   tests. Le plus gros gain : une correction profite à toutes les sources.
   Reste le HTML par Cheerio : DVDFr, MobyGames, PriceCharting,
   AchatMoinsCher, LDDb, Redump, Blu-ray.com, PrestaShop, Babelio,
   Philibert, Planète BD, Freakxy, Games Database, iCollect, les tuiles
   Coleka (lecteur partagé, Leclerc et Bleach compris), OGDB, BDphile,
   Gibert, Esprit Jeu, BDfugue, HDJV, AbeBooks, CDandLP et Bédéthèque
   (réparés), Fullset, Smartoys, The Cover Project, tuiles et fiches
   produit \*cards.fr, Goat (Naruto), listes Dragon Ball Masters et Fusion
   World, Booknode (réparé), Paninimania, galeries et checklists TCDB, article d'annonce de Leclerc, index Pokécardex, feuilles Simey, fiches Lorcana de Play-In (réparées), liste carddass.fr de Bleach, narutotcgcards, nindodb, narutocardguide, Narutopia, Suruga-ya (Naruto), listes Bandai, Avalon, Fril, stop2shop, index Apache, titres Suruga-ya, arcadegamecards, catalogue Data Carddass, prix narutocardgame.gg (réparés), faces Ultra Anime Collection, listing Arcade des Ninja Ranks, cardlists Nikita du Carddass et faces naruto-card.jp (logo écarté), site officiel Lorcana (réécrit pour WordPress) et dbzcollection (réécrit contre le nouveau catalogue) faits les 18 et 19 décembre (fiche carte sans appelant retirée ;
   iCollect, GameTDB et le manifeste Fusion World sont du XML), aucun
   fichier à suivre au 19 décembre (sonde probeG8903 supprimée ; méthode, pièges et liste dans
   l'audit, lot D, point 6 ; Nautiljon, Chasse aux livres et Chocobonplan
   reportés, GameTDB (XML, pas du HTML) écarté, avec leur raison).
2. ~~**Rôles des images de chaque source**~~ — fait le 10 décembre
   (vocabulaire `imageRole`, verrou ESLint, `pnpm images:audit`, étape du
   skill `add-provider` : `docs/image_roles.md`). Reste : les images déjà
   stockées de Bédéthèque, MobyGames et PriceCharting prennent leur rôle au
   prochain rafraîchissement de leur fiche (écrit en base : au fil des
   rafraîchissements, ou un rafraîchissement groupé avec l'accord du
   propriétaire) ; LaunchBox « Poster », « Icon », « Arcade - Marquee » et
   Discogs `secondary-N` sans nature ; les galeries de boutiques sans
   libellé restent inconnues, honnêtement.
3. **Audit global, lot E** : ~~la fiche objet en hooks~~ (fait le
   10 décembre, 2 676 → 769 lignes) ; ~~`ItemModal`~~ (fait le 11 décembre,
   4 093 → 218 lignes, vérifié sur la base de test `pnpm dev:testdb`) ;
   ~~`UnifiedScanCapture`~~ (fait le 11 décembre, 2 426 → ~680 lignes, avec
   le mode photo sans caméra et les corrections mémoire iOS :
   [scan_mobile_memoire.md](scan_mobile_memoire.md)) — **à vérifier sur
   l'iPhone** (voir « En attente du propriétaire »).
4. ~~**Enrichissement qui perd ses résultats**~~ — fait le 11 décembre :
   toutes les passes publient chaque réponse dès qu'elle arrive, la passe de
   repli comprise (seul trou restant) ; les sources lentes y étaient déjà
   bornées. Relevé sur 7 jours : 24 120 enrichissements réussis (12,9 s en
   moyenne), 9 coupés au budget, tous le 4 décembre, aucun depuis ; Death
   Note 1 a sa fiche depuis le 5 décembre. Reste : « Zombie - 60 minutes
   pour vous échapper » sans fiche (coupé 7 fois le 4 décembre) et Death
   Note Kana 2 / Kana R sans fiche, à rediagnostiquer source par source.
5. **Moteur de présentation, reliquats** : suppression des trois anciennes
   colonnes d'images (migration, accord du propriétaire), variantes de
   consoles, petites suites (~~reflet sur la cartouche WebGL~~, fait et
   vérifié le 11 décembre ; sachet hors cartes, sélecteur d'impression) —
   [backlog/2026-12-09-moteur-presentation-objets.md](backlog/2026-12-09-moteur-presentation-objets.md).
6. **Audit global, lot G** : décisions prises le 13 décembre. ~~`date-fns`~~
   (module `lib/text/dates.ts`), noms des sets MTG par Scryfall et ~~CCG
   Trader~~ (branché : noms, dates, ordre et contrôle croisé des sets ; à voir
   après la Sync de MTG, Yu-Gi-Oh!, Pokémon et Dragon Ball) faits ;
   ~~10 façades `index.ts` inutilisées et 13 migrations ponctuelles~~
   supprimées le 13 décembre. Ensuite : intégrer dans l'admin les outils
   récurrents de `scripts/` (pas d'outil en ligne de commande en prod).
7. **Audit global, lot H** : avertissement `pg` du worker à reproduire ;
   surveiller la sauvegarde automatique (le partage de fichiers de Docker
   Desktop l'a bloquée le 10 décembre, reprise après redémarrage).
8. **Audit global, lot F** : ADR de convergence des pipelines de cartes
   **proposée** le 11 décembre (ADR-049 : index partagé et
   `createLocalTcgLine`, un pack à la fois sous garde d'équivalence de
   l'export, pilote `dbscg`) ; à valider, puis pilote (demande une Sync du
   pack depuis l'admin).

8 bis. **Audit d'harmonisation du 11 décembre** —
[backlog/2026-12-11-audit-harmonisation.md](backlog/2026-12-11-audit-harmonisation.md) :
~~montants, dates, deux caches sans borne~~ (lots 1 et 2, faits le
11 décembre), ~~canaux contournés~~ (lot 3, sauf les canvas), ~~code mort~~ (lot 4, 12 décembre) ; reste :
ré-exports des façades (lot G), familles de code
dupliqué restantes (lot 6, lint, fait le 13 décembre ; lot 5 : librairies et JSON-LD faits le 12 décembre ;
Dragon Ball, rendu 3D, index d'empreintes, pages d'étagères, API objets).

8 ter. **Audit refacto et optimisation du 15 décembre** —
[backlog/2026-12-15-audit-refacto-optimisation.md](backlog/2026-12-15-audit-refacto-optimisation.md) :
~~gains de perf rapides~~, ~~code mort~~ (dont les façades et migrations du
lot G, commitées ce jour-là) et ~~hub Catalogue dérivé des providers~~
(ADR-050, six étapes : `src/lib/admin` n'importe plus aucun provider nommé),
faits le 15 décembre dans la PR `perf/gains-rapides`. Faits le 16 décembre :
~~file de jobs~~, ~~validation des corps de requête~~, ~~preuves et recherche
des sources~~, ~~index visuels~~. Reste, résumé dans la section « État au
16 décembre au soir » du fichier : récolte des faces, copies navigateur des
index visuels, Naruto Carddass, rapport d'erreur des routes, lectures
d'étagères, gros modules du core, build Docker, et ce qui n'a pas été vérifié
dans l'app.

**Ensuite — nouvelles fonctions** (section « En attente » ci-dessous)

9. Catalogue des jeux par plateforme, puis plateformes autogérées.
10. Consoles : PS Vita à remplacer, consoles modernes, versions par région,
    manettes.
11. Le reste du backlog, dans l'ordre de ses sections.

## Nuit du 20 décembre — fait sans le propriétaire, et ce qui l'attend

Onze commits sur `main` (celui-ci compris), **non poussés** (`git log origin/main..main`).
Chacun est passé par `pnpm check` et la suite complète (11 636 tests à la
fin) ; les sources touchées ont été relues en vrai.

**Fait** :

- Naruto Carddass : onze téléchargeurs d'images passent par
  `downloadCardFaceBytes` (qui prend `accept`, `headers`, `requireImage`,
  testé sur serveur local), le POST Primegame par
  `fetchPostTextWithFlareFallback` (39b3ad48). Faces relues : Nikita, Goat,
  Fril, Vintage (api2).
- `identify/titleUtils.ts` découpé : la comparaison d'annonces part dans
  `productTitleMatch.ts` (ffdf5127).
- `fetchMetadata`, premier pas : repli des identifiants externes en un seul
  endroit (`foldExternalIds`), quatre champs communs des contextes de
  correspondance (b9d82beb). Le découpage en passes reste à faire.
- Exports morts relevés par knip retirés (5cc404e5) ; knip ne signale plus
  que `content-types.ts`, laissé.
- AbeBooks : l'ISBN seul de la page « introuvable » n'est plus pris pour un
  titre, et la page UTF-8 est bien lue (`responseBodyText(…, "auto")`) ;
  `BARCODE_CACHE_VERSION` → v108 (34894bc7).
- Doublons internes réunis : suites numérotées des descriptions, session
  anti-robot de Chasse aux livres, logos des scellés (35e75b87), détail
  d'étagère avec ou sans recherche (c08a64bd), avec deux tests nouveaux.
- Docs : table « Modules forkés » recoupée avec le code (41095330), note
  Vintage corrigée (eca5db24).

**À décider par le propriétaire** :

- **Pousser** les onze commits.
- ~~**ADR-057**~~ : acceptée et codée le 20 décembre (relevé des sites par
  Sync, sites muets ou partiels dans l'onglet Catalogue). À voir à la
  prochaine Sync.
- **Chasse aux livres** rend « rien » à des recherches neuves, avec
  l'ancien comme le nouveau code (relevé de la nuit) : déjà noté comme
  site refait et reporté (lot D) ; à rouvrir si la source compte.
- **Brouillon de la fabrique de récolte** (autre session) : le patch
  `fabrique-harvest-brouillon.patch` n'est pas sur ce Mac ; le déposer dans
  le dépôt pour le reprendre.

**Laissé de côté, et pourquoi** : étiquette NES décentrée (photo de
cartouche introuvable en base, à voir dans l'app) ; titres AchatMoinsCher
(pas de fiche fautive sous la main) ; doublon d'accès de la route
`containment` (chaque méthode déclare son accès, ADR-051).

## Prix des lignes Coleka : sources plus fiables (20 décembre)

Les objets des packs qui n'ont que des cotes Coleka (Ultra Challenge,
Ninja Ranks, Lamincards, Bleach SCB, Pokémon McDo, Leclerc) n'ont pas de
prix : la cote Coleka, essayée sur les objets le 20 décembre, en a été
retirée sur décision du propriétaire (lisible carte par carte seulement en
premium, annonces mal rattachées sur plusieurs lignes). Le navigateur du
catalogue l'affiche toujours. **À faire** : chercher, ligne par ligne, une
source de prix plus solide (ventes réalisées plutôt qu'annonces, marché
français) ; skill `source-research`. Constats, essais fermés (fourchette ×
rareté) et pièges :
[catalogue_sources_underexploited.md](catalogue_sources_underexploited.md),
session du 20 décembre.

## Foils Pokémon en CSS

- ~~**CSS des foils Pokémon**~~ (17 décembre) : fait, ADR-055 et
  [foil_css_sources.md](foil_css_sources.md).
- **Laminés de `zsv10-5`** : la série manque à `laminates.json`, alors que sa
  jumelle `rsv10-5` y est. Relire ses manifestes au prochain Sync complet.
- ~~**`ensureCssStencilAlpha`**~~ — retiré le 18 décembre. Plus aucun lecteur
  CSS (les plaques CSS viennent des masques de chaque carte). En WebGL,
  `TEX_SouthernCross` ne sert qu'à `SunPillar`, qui n'en lit que `.x` ; le
  client l'a opaque. **Reste** : la copie sur disque garde l'alpha cuit (une
  texture déjà présente n'est pas réécrite) ; supprimer
  `data/pokemon/foil/textures/TEX_SouthernCross.webp` juste avant la
  prochaine extraction Pokémon pour retrouver la plaque d'origine.

## En attente du propriétaire (nuit du 10 au 11 décembre)

Ce que la session ne peut pas faire seule. Le reste des priorités 1 à 8 est
fait.

- **À vérifier dans TCG Live — vitesse des foils** (17 décembre). Avec la
  dernière version de l'application, ouvrir en grand une carte `SunBeam` ou
  `Cosmos` et la laisser plusieurs minutes : le reflet accélère-t-il, comme chez
  nous ? Le rendu suit la dernière version telle quelle, sans correctif ; si
  l'app n'accélère pas, c'est nous qui la lisons mal. Marche à suivre et pistes :
  [écarts foil, P1](backlog/2026-12-16-foil-ecarts-clients-unity.md).
- **À vérifier sur l'iPhone — scan** (11 décembre,
  [scan_mobile_memoire.md](scan_mobile_memoire.md)). Avant les corrections,
  Safari tuait la page en 13 à 30 s de scan (700 à 1 000 Mo de mémoire).
  - Avec `pnpm dev:ssl` : scanner une bonne minute (codes-barres, cartes,
    objets) avec la chronologie Mémoire de l'inspecteur. La courbe
    JavaScript doit rester plate et le total nettement sous 700 Mo, sans
    plantage.
  - Retirer l'interrupteur de diagnostic s'il est encore posé :
    `localStorage.removeItem("placarr.scan.serverIdentify")`.
  - Vérifier aussi le mode photo en http (`http://<ip>:3000`), le petit
    bouton photo de la caméra en direct (lit maintenant les codes-barres),
    et une carte Magic ou Yu-Gi-Oh (reconnue par le serveur, plus sur le
    téléphone).
  - En cas de plantage : recharger la page, le rapport de la boîte noire
    arrive dans `data/diagnostics/scan-crashes.jsonl`.
- **À vérifier à l'écran — admin Catalogue** (15 décembre, ADR-050) : les
  onglets Catalogue, Foil et Effets TCG reçoivent maintenant le hub par un
  layout serveur et lisent les crochets des packs. Vérifié par les tests et
  sur les données réelles, pas à l'écran (mot de passe). Une Sync Leclerc,
  une Sync Lorcana et une extraction Leclerc sont passées ; une extraction
  complète de Lorcana ou de Pokémon reste à lancer.
- **Décisions** :
  - ADR-049 (convergence des packs de cartes), puis une Sync de `dbscg`
    pour le pilote ;
  - lot G : supprimer les 13 migrations ponctuelles, les façades
    `index.ts`, brancher ou retirer CCG Trader, `date-fns` ;
  - migration de suppression des trois anciennes colonnes d'images ;
  - rafraîchissement groupé pour re-rôler les images déjà stockées.
- **À relancer en écrivant en base** : l'avertissement `pg` du worker
  (lot H), à reproduire sur de vrais jobs, par exemple sur la base de test.
- **Sans fiche, à rediagnostiquer** : « Zombie - 60 minutes pour vous
  échapper », Death Note Kana 2 et Kana R.
- **Bases de test** : `placarr_test` sert à `pnpm dev:testdb`.
  `placarr_test_itemmodal`, une première copie du 10 décembre, ne sert plus :
  à supprimer quand tu veux (`DROP DATABASE`, donc ton accord).

## En attente — demandes du 10 décembre, à reprendre après le chantier de fiabilisation

Priorité fixée par le propriétaire le 10 décembre : **finir d'abord le
chantier d'harmonisation, de factorisation et de simplification** (audit
global ci-dessous, moteur de présentation ADR-048) pour rendre l'app plus
fiable et stable ; les demandes suivantes attendent (et les crédits).

- **Catalogue des jeux par plateforme** (Jeux / Matériel / Documents / Le
  saviez-vous ? / Rendu, même structure et mêmes composants que le
  catalogue des cartes ; les corpus LaunchBox, No-Intro, GameTDB, Redump,
  iCollect Everything, IGDB sont des sources, pas des catalogues) et
  **plateformes autogérées** (une nouvelle console apparaît seule par
  consensus des sources) : [backlog/2026-12-10-catalogue-jeux-par-plateforme.md](backlog/2026-12-10-catalogue-jeux-par-plateforme.md).
- **Consoles en 3D** : [backlog/2026-12-10-consoles-3d.md](backlog/2026-12-10-consoles-3d.md).
  - Exigence : des modèles **haute fidélité** seulement.
  - Consoles modernes : candidats Sketchfab CC BY listés (PS3, PS4, PS5,
    Xbox One S, Series X, Switch OLED), à télécharger par le propriétaire ;
    recherche arrêtée pour économiser les crédits, Wii U et 3DS à chercher.
  - **PS Vita** : modèle jugé laid, à remplacer (console Sketchfab reprise de
    Cartouche ; vérifier aussi la cartouche Vita).
  - **Versions par région et par modèle** (PAL, NTSC, Japon ; PS2 fat /
    slim…) : le manifeste de Cartouche porte déjà les codes de modèle.
  - **Sources de modèles** : chercher d'abord un gros dépôt qui couvre le
    plus de consoles d'un coup (ensemble homogène), avant les modèles
    isolés ; recherche GitHub faite le 10 décembre : Cartouche est la seule
    source Godot, aucune autre.
- **Manettes et accessoires** : recenser des modèles 3D des manettes et de
  leurs coloris (DualSense et autres) pour l'onglet Matériel.
- **Rendu harmonisé 3D / 2D / CSS / WebGL** (question du propriétaire) :
  fait par le moteur de présentation (ADR-048 : une description, un
  composant, un ordonnanceur de rendu) ; reste à le vérifier type par type
  dans l'app au premier objet de chaque type (films, musique, matériel,
  jeux de société : voir le tableau ci-dessous).
- **Rôles des images de chaque source** (fait le 10 décembre, voir priorité 2) : toute image reçue d'une source doit
  être rangée par rôle (face, dos, tranche, support…) ; aujourd'hui ce n'est
  pas toujours su (jeux de société : 816 images sans rôle). En faire une
  procédure suivie automatiquement à chaque nouvelle source (skill
  `add-provider` + garde de test), avec les règles habituelles : rien de
  propre à une source dans le cœur, tout déclaré dans le module de la source.

## P1 — Fiabilité, factorisation et outillage (2026-12-09)

Audit global en huit lots : verrous d'outillage (hooks Claude, règles ESLint, knip, jscpd), journal structuré (pino), variables d'environnement typées (zod), une seule façon d'écrire une source (29 séquences de recherche, 37 en-têtes, 51 `sleep`), écrans géants, convergence des pipelines TCG historiques (72 000 lignes, ADR requis), rangement, fiabilité à l'exécution. Reprend l'audit du 7 décembre. Détail : **[backlog/2026-12-09-audit-global-fiabilite-maintenabilite.md](backlog/2026-12-09-audit-global-fiabilite-maintenabilite.md)**.

## P1 — Vitesse et précision de l'enrichissement (2026-12-04)

**Fait 2026-12-04** : Byparr en parallèle + cookies d'un site gardés (8,5 s → 5 s par page), GET Byparr identiques mutualisés, `/api/shelves` admin 12 s → 0,15 s, délai souple compté depuis la place en file, passe scrape informée par les résultats alignés, résumé `[ProviderStats]` dans les logs du worker. **Deuxième passe** : sources muettes réparées (geedie, smartoys ; eBay : clé refusée), file par source espacée requête par requête (ADR-037), variantes de deux-points, grille stable pendant les polls. **Reste** : rendu progressif des grandes étagères, détecteur de sources muettes dans l'admin, chipweld retiré (boutique suspendue). **Troisième passe** : okkazeo réparé (en-têtes Sec-Fetch communs), élisions fautives corrigées, didacto sain, Byparr identifié comme goulot CPU (`blockMedia`). Détail et mesures : **[backlog/2026-12-04-vitesse-enrichissement.md](backlog/2026-12-04-vitesse-enrichissement.md)**.

## ~~P2 — Détection de blocage : faux positifs~~ (2026-11-26) — fait

**Fait 2026-11-26** (`9b84b03a`) : `scrapeAccessBlocked` ne regarde plus que le `<title>` exact et `isChallengePage` (marqueurs de challenge). ~~**Reste mineur** : `flareSolverrCookiesFor` / `flareSolverrDownloadImages` ne résolvaient pas le signal de job ambiant~~ (fait : `resolveRequestAbortSignal(options.signal)` dans `lib/http/flareSolverr.ts`, relevé du 15 décembre) ; la file Byparr reste par processus (Next + 2 workers).

## P1 — Leclerc : fetch serveur TCDB et Coleka (2026-11-26)

**Code livré 2026-11-26** : fetchers TCDB / Coleka branchés dans la Sync, test golden (928 cartes) vert. **Reste** : lancer la première moisson réelle et comparer `gallery.txt` à la référence + compteurs du journal (coût réseau, murs Coleka). Détail : **[backlog/2026-11-26-leclerc-tcdb-coleka-fetch-serveur.md](backlog/2026-11-26-leclerc-tcdb-coleka-fetch-serveur.md)**.

## P1 — Présentation d'objet identique sur toutes les étagères (ADR-033, 2026-12-02)

> **Suite (2026-12-09)** : moteur de présentation unique pour tous les types — plan [`backlog/2026-12-09-moteur-presentation-objets.md`](backlog/2026-12-09-moteur-presentation-objets.md), décision ADR-048 (acceptée).

> **Suite (2026-12-10)** : consoles nues en 3D — [`backlog/2026-12-10-consoles-3d.md`](backlog/2026-12-10-consoles-3d.md) ; catalogue des jeux par plateforme (Jeux / Rendus / Matériel) — [`backlog/2026-12-10-catalogue-jeux-par-plateforme.md`](backlog/2026-12-10-catalogue-jeux-par-plateforme.md).

Règle : tuile = maquette du support si loose, sinon affiche ; fiche = vue 3D au repos ; clic = plein écran. État relevé dans le code le 2026-12-02 (✓ fait, ~ partiel, ✗ manquant, ? à vérifier dans l'app) :

| Type / support                  | Tuile loose (maquette)                                                                                                                                                                                                                            | Fiche 3D au repos                                                                                                                                                                                                                                                          | Plein écran                   |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| Jeux — cartouche / carte de jeu | ✓ géométrie mesurée sur le modèle 3D (2026-12-03) ; PS Vita et Atari 2600 mesurées sur scans (2026-12-06) ; vu dans l'app : DS, GB, GBC, GBA, NES, Mega Drive, Master System, Game Gear, Vita, Atari 2600, Neo Geo AES (2026-12-24, base de test) | ✓ `Cartridge3D` : modèle GLB pour DS, 3DS, Switch (1 et 2), GB, GBC, GBA, NES, SNES (PAL), N64, Mega Drive, Master System, Game Gear, Atari 2600 (2026-12-06, via RetroXR), Vita (2026-12-09), Neo Geo AES (2026-12-23) ; forme générique ailleurs                         | ✓                             |
| Jeux — disque                   | ✓ `DiscFaceArt` ; UMD (PSP) : coque mesurée sur son modèle (ADR-035)                                                                                                                                                                              | ✓ `Disc3D` (CSS, gardé : ADR-035) ; UMD : `Cartridge3D` modèle GLB, ? à voir dans l'app                                                                                                                                                                                    | ✓                             |
| Jeux — complet / boîte          | affiche ✓                                                                                                                                                                                                                                         | ✓ `CaseBox3D` (44/44 DS complets ont boîte, dos, tranche) ; ~ sans faces : image plate                                                                                                                                                                                     | ✓                             |
| Films, musique — disque loose   | ✓ `DiscFaceArt`                                                                                                                                                                                                                                   | ✓ `Disc3D`                                                                                                                                                                                                                                                                 | ✓                             |
| Films, musique — complet        | affiche ✓                                                                                                                                                                                                                                         | ? boîtier (non limité aux jeux dans le code)                                                                                                                                                                                                                               | ?                             |
| Cartes (TCG)                    | sans objet (face de carte)                                                                                                                                                                                                                        | ✓ `IdleCardLean` (balancement de `FlippableCard`, 2026-12-02)                                                                                                                                                                                                              | ✓ face / dos                  |
| Matériel — loose (console nue)  | ✗ photo « system only » brute                                                                                                                                                                                                                     | ~ photo plate qui se balance                                                                                                                                                                                                                                               | ✗ zoom d'image                |
| Livres                          | sans objet : la tuile est la couverture (un livre n'a pas d'autre support)                                                                                                                                                                        | ✓ `Book3D` (2026-12-06) : plats, dos (scan ou bord du plat prolongé), bloc de pages en retrait, mors ; épaisseur lue sur la tranche, sinon selon le nombre de pages ; le plat s'entrouvre au repos et s'ouvre au survol ; quatrième absente → aplat à la teinte de l'avant | ✓ onglets Face / Ouvert / Dos |
| Jeux de société, jouets         | ✗ pas de maquette (le loose a-t-il un sens ?)                                                                                                                                                                                                     | ~ affiche plate qui se balance (`IdleCardLean`), pas encore un objet 3D                                                                                                                                                                                                    | ✗ zoom d'image                |

**Objets réels ajoutés le 2026-12-02** (pris dans les notes « 🎮 Collection », étagères créées : DVD, Blu-ray, CD, Mangas, Unlock!, Nintendo Gameboy, Nintendo Game Boy Advance, PlayStation 2) :

| Objet (état)                         | Tuile                                         | Fiche                        | Écart                                                     |
| ------------------------------------ | --------------------------------------------- | ---------------------------- | --------------------------------------------------------- |
| Pokémon Jaune, Game Boy (loose)      | ✓ cartouche dessinée                          | ✓ cartouche 3D (modèle GB)   | à revoir dans l'app avec le modèle GB (2026-12-03)        |
| Donkey Kong Country 3, GBA (loose)   | ✓ cartouche dessinée (photo LaunchBox cadrée) | ✓ cartouche 3D (modèle GBA)  | —                                                         |
| Burnout Revenge, PS2 (loose)         | ✓ disque                                      | ? `Disc3D`                   | —                                                         |
| Anastasia, DVD (occasion)            | affiche de cinéma TMDB, pas la jaquette DVD   | ✗ image plate qui se balance | données : jaquette d'édition DVD ; rendu : boîtier DVD 3D |
| Là-haut, Blu-ray (occasion)          | affiche de cinéma TMDB                        | ✗ image plate                | idem, boîtier Blu-ray (bleu)                              |
| Linkin Park – Meteora, CD (occasion) | ✓ pochette                                    | ✗ image plate                | rendu : boîtier CD (cristal) 3D                           |
| Naruto 37 (loose : sans jaquette)    | couverture complète                           | ✗ image plate                | rendu : maquette « livre sans jaquette »                  |
| Death Note 1 (occasion)              | ✗ aucune image                                | ✗ aucune donnée              | données : aucune source n'a trouvé ce titre               |
| Unlock! Le réveil de la momie        | ✗ aucune image                                | ✗ pas d'image                | données : aucune image de boîte ; rendu : boîte de jeu 3D |

**Sources muettes, diagnostic source par source (2026-12-02)** — chaque source candidate appelée seule sur l'objet réel, puis le pipeline complet :

- **Corrigé** (révision d'enrichissement 6) : Unlock! — 9 boutiques trouvaient la boîte, la fusion jetait leurs images (titre « Unlock ! … ») ; Anastasia — jaquette DVD Chasse aux Livres jetée sur un identifiant d'image (`41Yior2iEaL`) ; films — les boutiques de jaquettes d'édition n'étaient jamais interrogées quand TMDB donnait des affiches.
- **Résolu — Death Note 1** (fiche et image depuis le 5 décembre) : le job dépassait son budget (90 s) sans rien garder. Les sources lentes sont bornées (délai souple par source, passe de repli comprise) et, depuis le 11 décembre, chaque passe publie ses réponses au fil de l'eau, la passe de repli aussi.
- **Affiche d'un film — moitié faite (20 décembre)** : l'affiche porte la face `poster` (TMDB, OMDb, SensCritique films et séries) et passe après toute face de l'édition, même sans région ou photographiée (révision d'enrichissement 12, `docs/image_roles.md`). Relevé du même jour : 41 films sur 173 montrent encore une affiche, dont 39 n'ont **aucune** jaquette d'édition en base (seulement TMDB et SensCritique) — manque de données, pas de classement ; Tarzan 2 et Cars Toon avaient la jaquette DVDFr derrière une affiche TMDB française. **Reste ouvert — LaserDisc sur une étagère DVD** : les jaquettes LDDB (15 films : Moulin Rouge, Akira, Anastasia…) ne sont écartables que si l'étagère de films connaît son support ; aujourd'hui les étagères DVD et Blu-ray 4K sont au format `default`, sans plateforme. À trancher : support déclaré par étagère de films (comme `platformKey` des jeux) et support déclaré par la source d'image (LDDB = LaserDisc).
- **Bruit relevé** (rejeté par la fusion aujourd'hui, à surveiller) : Gibert renvoie le `<title>` de la page comme titre produit ; ChocoBonPlan propose le vinyle de la BO de Death Note ; AchatMoinsCher un coffret DVD ; OMDb « Là-haut sur ces montagnes » pour Là-haut. Vides sur Death Note 1 : Open Library, Nautiljon, Babelio, Booknode, Bédéthèque.

Vérifié dans l'app le 2026-12-02 : DS (loose et complets) et cartes Lorcana. La collection n'a pas encore de films, musique, matériel, livres, jeux de société, jouets ni d'autres consoles : leurs « ? » restent à voir au premier objet ajouté. Ordre proposé : matériel loose, puis boîtes 3D génériques (livre, boîte de jeu de société, boîte de jouet) avec une géométrie par format partagée tuile ↔ 3D.

### Passe « tous les loose » (2026-12-06)

Un objet loose par étagère ouvert dans l'app (tuile + fiche). Loose présents : Atari 2600 (18), DS (17), PS1 (26), PS2 (27), NES (8), Xbox 360 (8), Mega Drive (7), Vita (5), Xbox OG (5), GB/GBC/GBA/GameCube/PS3 (3), Wii/Game Gear (2), Wii U/PSP/Dreamcast/Master System/Xbox One (1), 1 manga.

**Fait** : PS Vita et Atari 2600 tombaient sur la forme générique (5/4, paysage) ; formes mesurées sur les scans « Cart - Front » de LaunchBox (URLs dans `cartridgeGeometry.ts`) : carte Vita portrait 0,71, face Atari 0,82, étiquette presque bord à bord. Tuile et repli 3D de la fiche suivent.

**Fait (2026-12-07)** : étiquette de tranche des Atari 2600 — provider `atariage` (photo de la cartouche `cart-<région>` + tranche `cart-end-<région>` par variante d'étiquette, copiées dans `/uploads` : trait `localImageCopyOnly`), recadrée sur l'étiquette et posée sur le dessus du modèle (`cartridgeModels.endLabel`), onglet « Dessus » dans la vue agrandie. La tranche suit la variante de la face affichée (même titre, sinon empreinte dHash la plus proche, lue sur l'image affichée si l'attachement n'en a pas). Vu dans l'app sur River Raid (tranche Activision rouge). Détails : `docs/catalogue_sources_underexploited.md` § AtariAge.

**Ouvert, avec exemple dans la collection :**

| Objet                                        | Écart                                                                                                                                                                                                                                                                                                                                                                                                                                               | Piste                                                                                                                                                             |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| NES loose (Blades of Steel, Captain Skyhawk) | la photo de la cartouche entière tient dans l'autocollant : `detectCartridgeLabelCrop` renvoie `null` (étiquette décentrée en haut à droite, ≈ 45 % de la largeur, grip strié à gauche ; le détecteur suppose une étiquette centrée ≥ 50 %) → cadre type 0,82 × 0,84                                                                                                                                                                                | détection 2D (plus grande région non-coque) ou cadre de l'étiquette rapporté à la silhouette de la coque lue dans la photo ; fixtures : les deux photos ci-dessus |
| PSP « Buzz Master Quizz » (loose)            | aucune image                                                                                                                                                                                                                                                                                                                                                                                                                                        | données                                                                                                                                                           |
| ~~Atari 2600 « Hero », « Volleyball »~~      | **Réglé, vu dans l'app le 2026-12-20** : la fiche montre la photo de cartouche AtariAge (Hero : HES ; Volleyball : Quelle) devant les grilles SteamGridDB. Volleyball prenait aussi la description et l'alias de la « Console Atari 2600+ » (ChocoBonPlan, requête « Volleyball Atari 2600 ») : un titre admis par le nom qualifié par l'étagère doit maintenant porter un mot distinctif de la demande (révision d'enrichissement 13, cache v109). | —                                                                                                                                                                 |
| NES, Mega Drive, SNES américaine — dessus    | la bande de titre repliée sur le dessus manque. NES : le modèle sait l'afficher (2026-12-24), mais NesCartDB refuse l'app par un challenge (2026-12-28), aucune fiche n'a donc de photo. Mega Drive, SNES américaine : aucune source ne la montre                                                                                                                                                                                                   | accord de NesCartDB ou autre source de photos du dessus ; Sega Retro à revoir (challenge) — `docs/catalogue_sources_underexploited.md`                            |
| Livres — quatrième et dos                    | aucun livre de la collection n'a de scan de quatrième ni de tranche : `Book3D` les prend (via `resolveBoxFaces`) mais ce chemin n'est pas encore vu dans l'app                                                                                                                                                                                                                                                                                      | une source livres qui donne la quatrième (ou un import manuel `backImageUrl`)                                                                                     |

GameCube (disque 8 cm), Dreamcast, Wii, Wii U, PS1–PS3, Xbox : disques corrects (l'art porte son propre trou central).

**Sans exemple loose dans la collection (en attente du premier objet) :** 3DS, N64, SNES, Switch / Switch 2 (modèles présents, jamais vus en loose) ; Atari 5200 / 7800, Game & Watch, Saturn ; PS4, PS5, Xbox Series ; films et musique en disque loose (DVD, Blu-ray, 4K, CD), VHS (pas de support dessiné) ; matériel loose (console nue) ; jeux de société et jouets.

## P1 — Audit des sources sur les objets réels (2026-12-02)

Audit des sources sur des objets réels (script `providerItemAudit.ts`, devenu le 19 décembre un job lancé depuis l'admin, onglet Providers, rapport dans `data/diagnostics/provider-item-audit.json`) : chaque source candidate appelée seule sur 20 objets réels (6 DS, GB, GBA, PS2, CD, 2 mangas, Unlock!, DVD, Blu-ray, 5 cartes), avec les entrées du pipeline — 575 appels. Les timeouts du premier passage (en parallèle) ont été rejoués un par un : 14 sur 16 répondaient. Limite connue : l'audit aligne sur le seul nom de l'objet, le pipeline apprend aussi les titres régionaux (« Pippa Funnell 2 » = Alexandra Ledermann 2, « … : Mon Aventure au Haras » : justes).

| Priorité               | Problème                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Sources                                                                                                                                                                                                                                                                       |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ~~P0~~ fait 2026-12-03 | **Code-barres faux posé** (corrigé : la synchro après enrichissement n'écrit plus le code de la fiche fusionnée, seul `barcodeFill` pose un code confirmé) : Naruto 37 a reçu l'ISBN de l'édition allemande (Carlsen, `9783646703771`) trouvée **au titre seul** ; toutes les sources livres cherchent ensuite ce code et reviennent vides. Contourne ADR-032 (code confirmé et vendu sur le marché).                                                                                                                                                                                                                               | Google Books → fusion → `Item.barcode`                                                                                                                                                                                                                                        |
| P1                     | **Titre anglais d'un autre jeu accepté** : « Mario and Sonic at the Olympic Games » (été) passe pour « Mario & Sonic aux Jeux Olympiques d'Hiver » par la tolérance FR↔EN (`bilateral_unexplained` → score sur le nom principal) ; le mot « Hiver » manquant n'est pas vu. Corrigé le 2026-12-03 : le « & » pris pour un lot, et le titre contenu dans la demande mais privé d'un mot (« Olympic Games » refusé pour le nom appris « Olympic Winter Games »). **Reste** : quand seul le nom français est connu, la paire FR↔EN est incertaine et jugée au score — il faudrait un titre régional de la source (alias) pour trancher. | `metadataTitleAlign` (score final)                                                                                                                                                                                                                                            |
| P1                     | Bloquées au-delà de 60 s même seules                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Jikan, Gibert                                                                                                                                                                                                                                                                 |
| P1                     | Lentes seules (font tomber le budget de 90 s d'un job)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Fair Play Jeux 54 s, MobyGames 33 s, CDandLP 21 s, PriceCharting 20 s, Nautiljon 18 s, Cover Project 17 s, BDfugue 12 s, RAWG 11 s, AchatMoinsCher / Games Database / Net Games Retro ≈ 11 s                                                                                  |
| P1                     | Mauvais objet ou mauvaise plateforme (la fusion les écarte, coût et bruit)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | LaunchBox « Pokémon Red » pour Jaune ; TheGamesDB « Pokémon Soleil » (3DS) sur Game Boy ; IGDB Another Code → remake Switch ; SensCritique (remakes, Discovery Tour, artbook) 5/13 ; BackMarket AC Valhalla ; OMDb « Là-haut sur ces montagnes » ; BDovore tome 2 pour tome 1 |
| P1                     | Titre produit illisible. ~~AbeBooks~~ (fait le 20 décembre : la page « introuvable » ne titrait que l'ISBN, en UTF-8 quand les fiches sont en ISO-8859-1 ; encodage lu dans les octets, `responseBodyText(…, "auto")`, cache v108) ; ~~Gibert~~ (fiche lue par Cheerio, lot D). **Reste** AchatMoinsCher, à revérifier.                                                                                                                                                                                                                                                                                                             | AchatMoinsCher (« Xbox Games One Agatha… », « Freaks And Geeks Contrôleur… »)                                                                                                                                                                                                 |
| P2                     | Jamais de réponse sur 9 à 15 objets réels                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | HowLongToBeat, Wikidata, eBay (métadonnées), Tokyo Game Story, Chipweld, Geedie (vide en 17 ms : circuit ouvert ou accès refusé ?) ; Steam attendu vide sur DS                                                                                                                |
| P2                     | Alignés mais sans image                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | iCollect 5/8, AchatMoinsCher 0/5, HDJV 1/3 (Full Set, No-Intro, OGDB, Redump : sans image par choix)                                                                                                                                                                          |
| —                      | Normal                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | lignes TCG vides sur les cartes d'un autre jeu ; LDDB vide hors LaserDisc                                                                                                                                                                                                     |

## P2 — Modules forkés à réunir (2026-12-02)

Les copies de **fonctions** ont été factorisées le 2026-12-01/02 (scanner structurel : 88 → moins de 20 groupes identiques, 1 079 → < 300 lignes ; canaux listés dans CLAUDE.md « One way to do a thing »). Restent des **modules entiers** dérivés l'un de l'autre, mesurés en lignes communes (hors imports et commentaires) — chacun est un chantier à mener et vérifier pour lui-même :

**Relevé du 20 décembre** (code et jscpd) : il ne reste que les paires
Dragon Ball et Pokémon, liées à l'ADR-049 (convergence des packs
historiques, toujours « Proposé »).

| Lignes communes          | Modules                                                                                                                       | État                                                                                                                                                     |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ~~391~~                  | ~~`core/identify/cardEmbeddingIndex.ts` ↔ `productEmbeddingIndex.ts` (+ 219 entre `cardVisualIndex` ↔ `productVisualIndex`)~~ | fait le 16 décembre : `visualIndexStore.ts` et `embeddingIndexStore.ts`                                                                                  |
| ~~390~~                  | ~~`app/shelves/[shelfId]/page.tsx` ↔ `app/items/page.tsx`~~                                                                   | fait le 2 décembre : `SelectableItemTile`, `useItemBulkSelection`, `ItemBulkSelectionUi`                                                                 |
| 349 (35 au relevé jscpd) | `dragonball/dbscg/indexStore.ts` ↔ `dbsfw/indexStore.ts`, et leurs `search.ts`                                                | ouvert : ADR-049                                                                                                                                         |
| 329 → 64                 | `dragonball/dbsjcc/scrape/dbzcollection.ts` ↔ `dbslamincards/scrape/dbzcollection.ts`                                         | lecture du site commune depuis le 19 décembre (`dragonball/shared/dbzcollection/site.ts`) ; restent 64 lignes de moisson communes, à voir avec l'ADR-049 |
| ~~249~~                  | ~~`naruto/narutocarddass/scrape/marketplace.ts` ↔ `catalogues.ts`~~                                                           | fait le 19 décembre : un module par site, `catalogues.ts` n'existe plus                                                                                  |
| ~~197–239~~              | ~~libraires `furet` / `decitre` / `bdfugue` / `gibert`~~                                                                      | fait les 16 et 19 décembre : `shared/bookshopStorefront.ts`, `bookshopMetadata`                                                                          |
| ~~165–175~~              | ~~boutiques jeux de société `playin` / `espritjeu` / `okkazeo` / `philibert`~~                                                | fait le 19 décembre : résolveur commun                                                                                                                   |
| ~~237~~                  | ~~`components/UnifiedScanCapture.tsx` ↔ `CardScanCapture.tsx`~~                                                               | `CardScanCapture` supprimé (code mort, lot 4 de l'audit d'harmonisation)                                                                                 |
| 164 (13 au relevé jscpd) | `pokemon/tcgdex/indexStore.ts` ↔ `shared/cardCatalogue/localPrintsIndex.ts`                                                   | ouvert : Pokémon sur l'index d'impressions partagé, pack historique (ADR-049)                                                                            |
| ~~164~~                  | ~~`app/admin/page.tsx` ↔ `components/admin/MetadataRefreshPanel.tsx`~~                                                        | plus relevé par jscpd le 20 décembre (`admin/page.tsx` : 293 lignes)                                                                                     |

## ~~P2 — Jeux : code produit, titres régionaux et codes-barres~~ (2026-12-01) — fait

**Fait 2026-12-01** (ADR-031) : GameTDB, No-Intro libretro + Retool, OGDB et Redump branchés autour de `externalIds.productCode`. Reste : clarifier l'usage public des jaquettes GameTDB (FAQ). Plan d'origine : Le pivot est le **code produit** du jeu (`YHZP`, `AMCP`), présent dans les numéros de série boîte et cartouche. Corpus à brancher via `local_catalog` (Sync admin), puis écrits dans le `MatchContext` :

- **Retool clone lists** (BSD-3) : groupes du même jeu entre régions (« Petz - Horsez 2 » ↔ « Pippa Funnell 2 ») → alias.
- **libretro-database** : nom No-Intro, région, langues, code produit (URL git stable).
- **GameTDB** : titres par langue et jaquettes par région pour chaque code produit. L'usage public des images est à clarifier (FAQ).
- **OGDB** à la demande : code-barres → codes boîte et cartouche + langues ; 7 des 25 codes DS de la collection trouvés.
- **Redump** : export `redump.org/barcodes/` (78 000 disques) pour les jeux sur disque.

**Données de la collection** : le code `5060138433502` est porté par « Mario & Sonic aux Jeux Olympiques » et par « …D'Hiver » ; OGDB l'attribue au jeu d'été.

Mesures, URLs et pièges dans [catalogue_sources_underexploited.md](catalogue_sources_underexploited.md) § « codes-barres et titres régionaux ».

## P3 — Voir les données inutilisées dans `data/` (2026-11-29)

Une vue admin qui liste ce qui, sous `data/`, n'est plus référencé par rien, pour **diagnostiquer** (une image détachée par erreur, un pack qui écrit à côté) et **purger** en connaissance de cause. Aujourd'hui rien ne le fait : retirer une image d'une fiche, réinitialiser une fiche ou recadrer laisse le fichier sur le disque.

- **Mesure de départ** (2026-11-29, lecture seule) : `data/uploads/` = 4 053 fichiers, 3 778 référencés en base (`Attachment.url`, `Item.imageUrl` / `backgroundImageUrl` / `backImageUrl` / `spineImageUrl`, `Metadata.imageUrl` / `heroImageUrl`, `Shelf.imageUrl`) → **~275 orphelins, 27 Mo**. À affiner : sidecars de recadrage (`*.json`) et dérivés `_edited` liés à leur original, références dans les faits / preuves / offres.
- **Fait le 20 décembre (9a48a8be), `uploads/` en lecture seule** : panneau
  « Fichiers d'uploads non cités » dans l'onglet de maintenance de l'admin
  (`UploadsOrphansPanel`, `GET /api/admin/uploads-orphans`,
  `lib/admin/uploadsOrphans.ts`). Un fichier est cité quand son nom paraît
  sous `/uploads/` dans n'importe quelle colonne texte ou JSON de la base ;
  raisons : non cité, recadrage `_edited` abandonné, réglage `.json` d'un
  recadrage non cité. Relevé du 20 décembre : 16 248 fichiers (3,6 Go),
  3 639 non cités (927 Mo), dont des fichiers du jour (images candidates
  téléchargées par l'enrichissement, ou référence pas encore écrite : filtre
  « plus de 30 jours »). Restent : la purge sur confirmation, et les packs.
- **Portée** : `uploads/` d'abord, puis les packs (`data/<pack>/` : faces, staging, sqlite) avec leurs propres règles de référence — déclarées par le pack, jamais listées dans le core.
- **Règles** : liste à blanc (chemin, taille, date, raison « non référencé »), filtres par dossier / âge ; purge seulement sur confirmation explicite, jamais de `rm -rf` d'un dossier (CLAUDE.md, ~120 Go sous `data/`) ; un `pnpm db:backup` récent avant toute purge de fichiers référençables par la base.

## P3 — Objectif de collection par étagère (2026-11-29)

**À réfléchir, rien de codé.** Chaque étagère doit pouvoir dire ce que le collectionneur traque : master set (Naruto : toutes les cartes dans toutes les finitions), « toutes en normale, foil et Enchantées en bonus » (Lorcana : **avoir la foil ne coche pas la normale**), ou « toute version coche la carte ». Aujourd'hui seul un booléen `masterSet` en `localStorage` existe, et le cas Lorcana n'est exprimable dans aucun des deux modes. Piste : objectif persistant sur `Shelf`, lignes `print × finish` classées requis / bonus / ignoré, axes fournis par le catalogue ; ADR avant code. Détail : **[backlog/2026-11-29-objectif-collection-par-etagere.md](backlog/2026-11-29-objectif-collection-par-etagere.md)**.

## P0 — Reconstruction des étagères : ajout sans friction + catalogues (2026-11-21)

**Juste après la remise en route** de l'environnement et des données. Les étagères utilisateur ont été perdues avec la base (recréée vide le 2026-11-18) ; tout est à ressaisir. Détail : **[backlog/2026-11-21-reconstruction-etageres.md](backlog/2026-11-21-reconstruction-etageres.md)**.

| Ordre | Item                                     | Résumé                                                                                                                                                                                                                                                                                                                                                      |
| ----- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ~~1~~ | ~~**Chemin « pas au catalogue »**~~      | **Code livré 2026-11-29** — origine visible sur la fiche (`ItemCatalogOrigin` : catalogue / relié le … / manuel), même `Item`.                                                                                                                                                                                                                              |
| ~~2~~ | ~~**Liaison automatique a posteriori**~~ | **Code livré 2026-11-29** — `runCatalogAutoLink` après chaque `catalogProviderSync` : GTIN → un seul scellé du pack ⇒ lien auto tracé + refresh doux, annulable ; GTIN partagé ou titre exact ⇒ proposition (`ItemCatalogLink`). **Reste** : appliquer la migration `20261129115603_item_catalog_link` ; ids externes (IGDB, TCGdex…) pas encore exploités. |
| 3     | **Ajout en série + récap commun**        | Enchaîner les ajouts sans fermer la modale, défauts mémorisés, page récap accepter / corriger / rejeter, validation groupée.                                                                                                                                                                                                                                |
| 4     | **Scan d'une page de classeur**          | Caméra sur une page 9 / 16 / 18 cases → toutes les cartes détectées et identifiées → récap → ajout en masse. Rend prioritaire « Identify batch parallèle » (P4).                                                                                                                                                                                            |
| 5     | **Catalogues jeux vidéo**                | Promouvoir LaunchBox / iCollect / No-Intro / Full Set en corpus d'identité par plateforme (checklist, Sync `living`) ; identité VG à définir par ADR. Puis les autres domaines.                                                                                                                                                                             |

**Faces Fusion World sans GPU** — **fait 2026-11-21/22** (ADR-025, `src/lib/unity/bcn.ts`, Chrome supprimé) ; manifeste foil Lorcana présent depuis le 2026-11-22. Détail : [backlog/2026-11-21-fw-faces-sans-gpu.md](backlog/2026-11-21-fw-faces-sans-gpu.md).

**Prérequis — audit du 2026-11-21** ([backlog/2026-11-21-audit-catalogues-reseau-data.md](backlog/2026-11-21-audit-catalogues-reseau-data.md)) — **levés** : ledgers versionnés dans `curated/sources/` (ADR-006), retry + circuit breaker par défaut (ADR-024), `fetch()` nus serveur retirés, lint et `tsc` à zéro, la Sync ne réécrit plus `reconstructed-provenance.json`. **Reste** : 6 853 / 8 486 entrées de ledgers Carddass / Shippuden sans URL (scraper vers `data/`) ; `axios` direct dans `lib/admin/apkStoreFetch.ts` ; seed scellé Leclerc à une seule face (`pickBestCatalogueFace`) ; `pnpm dev` relance les workers à chaque édition.

> Dernière vérification : **2026-11-29** (bilan P0–P2 recoupé avec le code ; P0 §4/§5 en cours).
> Index docs : [README.md](README.md). Vision : [ARCHITECTURE.md](../ARCHITECTURE.md) § Vision.

## Absence étagère — reste (2026-11-08)

Socle livré (schéma, ItemModal lifecycle, badges, filtre grille, bulk edit dirty-only, checklist, scellé MVP).  
Détail + exemples : **[backlog/2026-11-08-absence-reste-plan.md](backlog/2026-11-08-absence-reste-plan.md)**.

| Priorité   | Item                                        | Exemple                                                                                          |
| ---------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| ~~**P1**~~ | ~~Matching « tu l’attendais ? »~~           | **Fait 2026-11-08** — PrintPicker + ItemModal + Scan/QuickScan + barcode                         |
| ~~**P1**~~ | ~~Modal d’ajout Catalogue vs Saisie libre~~ | **Fait 2026-11-08** — menu hints + titres saisie libre + FAB/grille catalogue                    |
| ~~**P1**~~ | ~~Trocs `ItemTradeLink` UI+API~~            | **Fait 2026-11-08** — API `/trades` + panneau fiche + badge `Échangé ↔` ; reste picker ItemModal |
| ~~**P2**~~ | ~~UI declare pulls scellé random~~          | **Fait 2026-11-08** — `SealedDeclareModal` + bouton fiche                                        |
| ~~**P2**~~ | ~~Export présence / raison / prix~~         | **Fait 2026-11-08** — `formatCessionMarkdown` + export vue past                                  |
| ~~**P2**~~ | ~~Stats cession~~                           | **Fait 2026-11-08** — encart ventes en vue past                                                  |
| ~~**P2**~~ | ~~Badges / timeline ItemModal~~             | **Fait 2026-11-08** — prix + échangé + 3 events compact dans modal                               |
| ~~**P3**~~ | ~~Rappels / anti-doublon / troc récup~~     | **Fait 2026-11-08** — badges âge/retour, warning ordered, dialog troc                            |

## Plan perf métadonnées — terminé (2026-07-25)

Suite de l'audit refresh (#1 passes parallélisées et #2 split des pools déjà
livrés).

| Priorité | Item                             | Détail                                                                                                                                                                                                                                                                               |
| -------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| ~~#3~~   | ~~Client HTTP partagé~~          | **Fait 2026-07-25** — `src/lib/http/httpClient.ts` : timeout par défaut, signal d'abort ambiant, dédup des GET identiques en vol. Tous les appels `src/providers` + `src/core` y passent (guard test).                                                                               |
| ~~#4~~   | ~~Correctifs ciblés~~            | **Fait 2026-07-25** — `retry()` par défaut 5 → 3 (aucun appelant ne s'appuyait sur 5 ; les jobs background étaient déjà à 3) ; FlareSolverr : solve par défaut 30 s (`FLARESOLVERR_MAX_TIMEOUT_MS`) et abandon au-delà de 45 s d'attente en file (`FLARESOLVERR_MAX_QUEUE_WAIT_MS`). |
| ~~#5~~   | ~~Mode light-refresh~~           | **Fait 2026-07-25** — `src/core/enrich/lightRefresh.ts` : fiche à cover canonique + titre aligné + galerie complète + prix < 7 j ⇒ la passe scrape est sautée entièrement (même les fiches épinglées). Un manque de capability Tier 0+1 l'emporte toujours.                          |
| ~~#6~~   | ~~Double-throttle admin-enrich~~ | **Fait 2026-07-25** — la route ne fait que stamp + enqueue ; le rythme réel est celui du pool I/O background. Le `runWithConcurrency(2)` en plus ne freinait que la réponse admin.                                                                                                   |

**Contrainte post-#2 levée 2026-07-25** : les queues par provider ne sont plus
toutes en concurrency 1. Chaque provider déclare `minRequestIntervalMs` /
`maxConcurrentRequests` dans son `info` ; `providerQueueSettings` en dérive la
forme de la queue (scrape, `rateLimited` ou intervalle déclaré ⇒ sérialisé ;
sinon `API_PROVIDER_CONCURRENCY` = 3). Les deux tables id → valeur du core ont
disparu.

## Ouverts

### Shared blocks / adapters — **P1 architecture** (2026-11-08)

Audit Phase 0 : **[archive/shared_blocks_audit.md](archive/shared_blocks_audit.md)** (covers, foils, digs ; tout fait sauf deux points P3 reportés).  
Baseline `pnpm test` vert avant chantier. Ordre : Wayback shared → face.json unifié → métadonnées art + Affiche auto/pin → retirement basename/`face.json` préférence → foil policies + Unity↔WebGL gates.

| Priorité   | Item                                   | Détail                                                                                                                                                                                                                                                                                                                                                      |
| ---------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ~~**P1**~~ | ~~**`waybackRawUrl` shared**~~         | **Fait 2026-11-08** — `waybackRawUrl` + `cdx` (`fetchCdxRows` / `pickLatestCdxRow`)                                                                                                                                                                                                                                                                         |
| ~~**P1**~~ | ~~**`providers/shared/wayback` CDX**~~ | **Fait 2026-11-08** — Carddass titles wrap shared `fetchCdxRows`                                                                                                                                                                                                                                                                                            |
| ~~**P1**~~ | ~~**Un scorer face + métadonnées**~~   | **Fait 2026-11-08** — stamps + soft-fill ; `mergeWriteFaceDecision` ; `NARUTO_SPECIAL_ART_RE` ; DBS CG/FW + PK resolve sans sidecar ; shelf `/prints` + Affiche collapse ; `promoteResolvedFace` ; Ranks display ; `observeCatalogueFace` ; Fullset PK → `harvestFullsetSets` ; `resolveDiskFaceAttachmentMeta` (winner DB stamps Naruto/PK + localTcgLine) |
| ~~**P1**~~ | ~~**Affiche auto vs pin**~~            | **Fait 2026-11-08** — `Item.coverMode` ; tuile « Meilleure source » ; densify `preserveUserCover` seulement si pinned                                                                                                                                                                                                                                       |
| ~~**P2**~~ | ~~**Foil motor policies**~~            | **Fait 2026-11-08** — `leanPolicy` ; `finishMatrix` ; ASTC/RGBA + Linear/sRGB policies ; second varnish via `resolveCardMaterial` ; hydrate PK+Lor `afterHydrate` ; Kayou lenticular e2e                                                                                                                                                                    |
| ~~**P2**~~ | ~~**`loadCuratedDocuments` ×15**~~     | **Fait 2026-11-08** — `providers/shared/documents/loadCuratedDocumentsJson` ; packs = thin wrappers                                                                                                                                                                                                                                                         |

### Provenance & items vivants — **P1 produit** (2026-11-03)

Critère : **citer = preuve ouvrable**, pas un hostname — **tous les providers**
(catalogue Sync, scrape, API live, commerce). Un Sync corpus ou un refresh item
doit pouvoir **ajouter / mettre à jour** des faits sans perdre l’identité
(`printKey`). Aligné [catalogue_contract.md](catalogue_contract.md) (faits
`lang` + `provenance` + `source`) et le modèle d’observations d’enrich.

| Priorité   | Item                                                       | Détail                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **P1**     | **Citations vérifiables sur chaque fait (tous providers)** | **Garde core 2026-11-05** : `sanitizePublicCitationUrl` / `isOpenablePublicCitationUrl` — refuse homepage / hub shallow ; Wayback OK si l’original est un deep link. Branché observations, field evidence, price offers, external links. **Stamps 2026-11-05** : TCGdex / Cover Project / LorcanaJSON Cardmarket / Détecteur FR. **2026-11-08** : Carddass digs + LocalTcgLine ; UNS3 ; sealed hunts + `claims[]` ; FR S5 UltraJeux ; booster-s28 Sunny ; DBH Fullahead + Toy-Let/Chitoro/eBay/Club ; OPTCG ST13–28 Tier One ; Bleach display S1. **Bloqué** : Lorcana storytelling (pas de research-dig) ; displays Carddass FR S1–S5 (packshot) ; OP event boosters (pas de dig Pieces) ; DBH PUMS/starters orphelins. Voir [provider_external_links.md](provider_external_links.md). |
| ~~**P1**~~ | ~~**Re-sync item existant via `printKey`**~~               | **Fait 2026-11-08** — après `catalogProviderSync`, `enqueuePrintCatalogPropagate` soft-refresh (`clearRemoteCover: false`, `preserveUserCover: true` — pas de wipe crop `/uploads/`). Compteur `payload.propagatedItemCount` → menu jobs + toast / status FoilSources. Titres user déjà gardés via `adoptMetadataTitle`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ~~**P2**~~ | ~~**Promote shelf → corpus (confirm)**~~                   | **Fait 2026-11-08** : accept → `decideCorpusPromoteCandidate` → `catalog.applyCorpusPromote` (LocalPrintsIndex via `printGame` ; Pokémon = `applyCorpusPromotePokemon` → TCGdex `catalog.sqlite`). Dual-owner packs : prefer module with apply hook. Statut `applied` / `accepted`+reason.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| **P1**     | **Encart « Le saviez-vous ? » / storytelling objet**       | **Amorce 2026-11-08** : dig claims only (UNS3, sealed hunts `claims[]`, Tin verso, UltraJeux S2/S5, Sunny s28, Emporio IT, FB/Mythos/DBH Namek…). **Reste sans claim+URL dig** : displays Carddass FR S1–S5 ; forums hub ; booster-s8-it (titre listing seul) ; starters FR S1/S3/S4 (catalogues staging locaux, pas d’URL publique dig) ; Pokémon Live foil digs (hors track).                                                                                                                                                                                                                                                                                                                                                                                                         |

### Densif sealed / TCG — session 2026-10-15/16

| Priorité | Item                                          | Détail                                                                                                                                                                                                    |
| -------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ~~P2~~   | ~~DBSJCC Super JCC ss1–ss6~~                  | **Fait** — ingest [dbzc idc=112](http://www.dbzcollection.fr/2v2/cartes.php?idc=112), printKeys `dbsjcc:ssN-db####`, faces Super ; fausse membership ss→partN retirée. Ledger `dbzcollection-super.json`. |
| ~~P2~~   | ~~Suruga yen Naruto~~                         | **Fait** — ledgers Carddass + Data + 疾風伝 (Data `cardCount` 39→58 le 2026-10-15).                                                                                                                       |
| ~~P2~~   | ~~Bleach sealed packshots~~                   | **Fait** — Compagnons **adilsons** ; display S1 = **24** sachets (collectthemall).                                                                                                                        |
| ~~P2~~   | ~~Bleach Promo-N carddass.fr~~                | **Fait** — `curated/sources/wayback/promos/` + `carddass-fr-bleach-promos.json` ; face P### préfère GIF exclusif (pas collage).                                                                           |
| ~~P2~~   | ~~Bleach `Promo-15.gif`~~                     | **Fait 2026-10-17** — Wayback 200 ; curated `Promo-15.gif` + seed pack P015 (remplace collage `Promo-15-16`).                                                                                             |
| ~~P3~~   | ~~DBSJCC packshots sealed carddass.fr~~       | **Fait 2026-10-17** — ledger `carddass-fr-packshots.json` (20 SKU 1:1, `face:false`) ; collages / thumbs exclus.                                                                                          |
| ~~P3~~   | ~~carddass.fr SP → `art.carddass`~~           | **Fait 2026-10-17** — parse `Promos/` + `cartes_med/` ; SP-4 / SP-22 / SP-25 → `art.carddass.jpg` (dbzc/DCM restent face préférée).                                                                       |
| ~~P2~~   | ~~Naruto JA faces sur disque → print_assets~~ | **Fait 2026-10-17** — mint `maki*` + `attachNarutoDiskArtAssets` + mirror `narutoCollectorNumberKey` ; JA **98,2 %** (52 sans scan) ; FR **99,3 %** (15 = S6).                                            |
| P3       | Naruto JA trous restants (~52)                | Répartition : **34 promo**, 9 巻ノ (dont volume GIFs CDX 0/4), 4 s2, 3 s4, 2 s6 — pas de face sœur même collector à mirroir. Suruga/Ultrajeux/Fril/volume = 0 gain. Suite = paste eBay / VPN marché.      |
| P3       | Data Carddass JA faces (Suruga)               | **2026-10-17** : crawl Suruga cat. + NF/NX/NM/NFP → +22 listings TSV ; install → `titleWithoutImage` **261→253** (81,4 % images/titres). Reste ~253 (surtout NF/NX/DT absents du rayon).                  |
| P3       | 疾風伝 Suruga crawl (Flare)                   | **2026-10-17** : `harvestSurugaShippuden` passe par FlareSolverr (403 direct) ; +1 listing (`術伝-030`) ; gaps **141→140**. Rayon presque saturé.                                                         |
| ~~P3~~   | ~~Lorcast USD ↔ gap-fill art~~                | **Fait 2026-10-17** — `prices`/`tcgplayer_id` sur catalogue ; ledger `data/lorcana/lorcast-fill-prices.json` au fill ; refresh Lorcast en secours.                                                        |
| ~~P2~~   | ~~Naruto FR finitions S2/S3/S5/S4~~           | **Fait** — S2/S3/S5 (2026-10-17) + **S4 physical ledger** (2026-10-19, `s4-fr-physical-finishes.json`). Rarity display S4 backfill 2026-10-23 (pas carddass.fr Wayback).                                  |

| Priorité   | Item                                                      | Détail                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ~~P1~~     | ~~TCG — plein écran holo + dos~~                          | **Fait** — foil masqué (CSS/WebGL), flip Face/Dos, dos pack (print > set > pack). Plus de `Shelf.cardBackUrl`. Voir [tcg_support.md](tcg_support.md) §6.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ~~P2~~     | ~~TCG — border-radius fullscreen (Location / BREAK)~~     | **Fait** — clip _dans_ le `OrientedMediaRotator` (pas d’ancêtre `clip-path` au-dessus du `rotate`) + radii pré-rotate `3%/4%` (`cardFaceRadius` / `cardFaceClipPath`). Portrait et paysage (BREAK / Location).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| **P1**     | **TCG — foil Pokémon : terminer l’intégration**           | Pack + dumps CDN branchés. **Pré-Comparer 2026-10-23** : `simeyPaintSpace` (polarité + μ). **Reste playroom-gated (Comparer user)** — (A) WebGL leaf-by-leaf Comparer Unity\|CSS ; (B) ~~CSS dosage~~ (ADR-055) ; banc `/admin?tab=catalogue&pack=pokemon&view=compare`. Contrats : [foil_effects.md](foil_effects.md), [foil_css_sources.md](foil_css_sources.md).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ~~**P2**~~ | ~~**Unity — sortir UnityPy (Node)**~~                     | **Fait** (2026-08) — ADR-021 A–E : `@/lib/unity` + `unityfs-js` patché ; extract foil Node / admin ; scripts UnityPy / `PLACARR_UNITY_PYTHON` retirés. Frida QA hors périmètre.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ~~P3~~     | ~~TCG — Pocket effets~~                                   | **Supprimé** (jamais imprimé). Code Pocket retiré.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| **P2**     | **TCG — autonomie corpus (sources vivantes)**             | **Critère de fin produit.** L’app découvre / propose / intègre le nouveau contenu depuis les sources déjà câblées — sinon le dev ne se termine jamais. Contrat : [catalogue_contract.md](catalogue_contract.md) § Autonomie. **Avancé 2026-10-10** : `lastGrowth` + admin corpora ; TCGdex rareté/stage ; Coleka mint set-scoped ; **deltas Sync**. **Suruga yen** Carddass + Data + 疾風伝 (2026-10-15/16, Data 39→58). **Packs `finished`** (Carddass, Bleach SCB, DBSJCC, …) = densif manuelle / ledgers OK — **pas** d’auto-Sync ; densif Corpus fermé via Sync `--index-only` (2026-10-17 : JA Carddass **98,2 %** faces + `completeness` écrit à chaque index). Suite living = densités faces/prix (Lorcast USD joint au gap-fill 2026-10-17).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| **P2**     | **TCG — contrat catalogue une base**                      | Une sqlite SSOT par pack (zéro désync). Audits printkey / non-TCG. **Avancé 2026-10** : gardes anti-désync (OP / YGO / MTG / Kayou ⊆ checklist). Suite = autonomie ci-dessus.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **P2**     | **Catalogues universels (hors TCG)**                      | Même cycle alimenter / stocker / exploiter hors TCG (VG d’abord : LaunchBox Sync admin-first). **Wire 2026-11-05** : `catalogLifecycle: living` + admin `catalog-index-sync` route LaunchBox → `catalogProviderSync`. **Pas** gated derrière autonomie TCG.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ~~**P2**~~ | ~~**Découverte → confirm → corpus**~~                     | **Fait 2026-11-08** — `ProviderAffinity` + promote accept → `applyCorpusPromote` (LocalPrintsIndex / Pokémon TCGdex).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ~~**P2**~~ | ~~**TCG — harmoniser le contrat des packs cartes**~~      | **Livré 2026-10-10** (surface app) — [tcg_new_pack.md](tcg_new_pack.md) + factories ; gardes contrat. **Hors scope** : migration hérités → `LocalPrintsIndex`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ~~**P2**~~ | ~~**TCG — wiring auto (garde)**~~                         | **Livré 2026-10-10** + **hub ids dérivés 2026-10-23** — `CATALOGUE_PACK_IDS` ← `CATALOGUE_PACKS` ; Leclerc ← `LECLERC_ACTIVE_OPS`. Garde `localTcgWiring`. Croissance = Sync. Métadonnées UI hub encore déclaratives par pack.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ~~**P3**~~ | ~~**TCG — STEPS honorés par `runLocalTcgPipeline`**~~     | **Fait 2026-10-23** — empty / factory lines honorent `--only`/`--skip`/`--offline` (`seed`/`faces`/`products`, ± aliases). Packs hérités (Carddass, DBS Masters, Lorcana, Pokémon Live…) déjà branchés à part.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| **P3**     | **TCG — `print_assets` extension JSON pack-local**        | Noyau `art`/`back` livré. Colonnes riches (vernis Lorcana, wayback Naruto, foil Live) restent pack-local — **ne pas aplatir**. Option : colonne JSON d’extension documentée plutôt que N schémas divergents.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ~~**P3**~~ | ~~**TCG — dual owners (API vs dataPack)**~~               | **Fait 2026-10-23** — Lorcana (`lorcanatcg`) + Pokémon (`pokemontcglive`) = seuls owners picker/check-list (+ repli distant) ; `lorcanajson` / `tcgdex` = enrich (+ harvest/prix pour TCGdex).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ~~**P2**~~ | ~~**TCG — uniformiser data/foil (audit 2026-10-23)**~~    | **Fait 2026-10-23** — (A)(E)(F) + (B) dual-owners ; (C)(D) acceptés. Voir § Uniformité TCG.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| **P2**     | **Leclerc Disney 2026 (`disney26`)**                      | **Noms 2026-11-04** : ColleX album → **123/132** (+ 9 stubs illisibles) ; SKU `fixeez-integrale` (EAN 8718973125386, IG + Vinted). **Faces 2026-11-08** : eBay item-group Browse (`237160946134` album + `237152960926` Fixeez) → **132/132** `art.ebay.*` ; Coleka listing toujours null — watch jusqu’à fin d’op (13/12/2026). Reste : dos Paninimania, 9 stubs noms. Voir `leclerc/curated/BACK.md`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| **P3**     | **TCG — slots optionnels `LocalTcgLineSpec`**             | Logos set / `loadBoosterComposition` / playroom samples / prix encore branchés en spread pack (`…Module = { …built.module, … }`, ex. Kayou). Les remonter en champs optionnels de la factory quand ≥2 packs en ont besoin — pas avant.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| **P3**     | **Check-list de collection + conseil d'achat**            | _Fonctionnalité utilisateur_, pas de la dette. **À implémenter après** la consolidation de l'existant et l'ajout de nouvelles sources (nouveaux TCG) — décidé 2026-08-15. Vue par collection listant tout ce qui existe, case cochée si possédé, vignette, export imprimable. **Toute la donnée est déjà locale** : LaunchBox 4 613 jeux PS1 (182 172 tous supports, 1 290 570 images), Naruto 771 tirages, DBS Masters 8 434, Pokémon 93 777. C'est une jointure catalogue × items, aucun réseau. **Prérequis structurel** : il n'existe **aucune table de sets** — `set_name` est une chaîne dénormalisée, absente chez Naruto ; ni date de sortie, ni statut, ni territoire. Or le statut est **par territoire** : la S6 Naruto est annulée en France et sortie en Italie. Un set doit porter code/date/territoire/statut **avec sa preuve**. Et `Shelf` n'a aucun lien vers un catalogue : une check-list s'ancre sur un **catalogue + portée**, jamais sur une étagère. **Un catalogue ne contient pas que des cartes** : decks, coffrets, displays — et `set_name` confond déjà set de boosters et produit scellé (« BT31 » à côté de « DECK DE DÉMARRAGE -Final Radiance- »). Matière déjà là : pages decks Naruto sur disque, taxonomie produits dbscards. **Un produit contient des tirages, et ça traverse les sets** — mesuré : le deck _Final Radiance_ contient 19 cartes de **11 sets** d'origine, la _Premium Anniversary Box 2024_ 52 cartes de 9 sets. La donnée est déjà là, sous deux noms trompeurs : `set_code` = set d'origine, `set_name` = produit de distribution (même notion que le segment `evp17` des URLs dbscards). Ça débloque la vraie question du collectionneur : non pas « que me manque-t-il » mais **« que dois-je acheter »** — recouvrement d'ensembles pondéré, glouton suffisant à notre échelle. **Deux familles** : contenu déterministe (deck, coffret) → chiffre exact ; contenu aléatoire (booster, display) → **prix de bascule** « achète à l'unité sauf si tu trouves une display sous X € ». **Analyse poussée 2026-08-16** (détail dans [collection_checklist.md](collection_checklist.md)) : composition publiée pour Lorcana (6C+3UC+2 Rare-ou-mieux+1 foil / display 24), Pokémon SV+ (4C+3UC+2 reverse+1 holo / 36) et Naruto FR (8 dont 1 holo) ; DBS/FW = 12 cartes / 24 packs mais **slots non publiés** ; FW **sans colonne rarity**. La formule sans taux ne tient que pour les **emplacements dédiés** ; les chase vivent dans des slots partagés → fourchette d'EV, resserrée par les ouvertures. Pokémon `catalog.sqlite` = Live, pas le papier. Arts de wrapper ≠ contenu : une display crée N boosters génériques du set. **Archive data 2026-08-16** : Sync admin → `staging/dbscards-products/` + photos de decks Naruto. Hors boucle horaire (hôte tarpit). **Types TCG 2026-08-16** : `print`+`sealed` trop plat. Le noyau voit des comportements (`print`, `random_pack`, `pack_container`, `known_bundle`, `mixed_bundle`, `accessory`, `shell`) ; chaque catalogue nomme ses SKU (starter, Trove, ETB, Quest, tin, judge pack, Story Booster…). Accessoires hors graphe de complétion cartes. **Visuels scellés 2026-08-16** : Naruto packshots déjà locaux (`staging/carddass-fr/images/packshots/`, unused) ; DBS = `static.dbscards.fr/products/{slug}.webp` 400×400 + Bandai `/images/product/dbs-b31/img_item.png` ; FW idem sur `static.fw.dbscards.fr` ; Lorcana boutique Cloudflare ; Pokémon TCGdex = logo de set, pas packshot (`boosters[]` documenté, null en live). Une face de carte ne doit pas servir de vignette de booster. Manque : prix des scellés, rareté FW, poids des slots partagés. Les prix à l'unité existent déjà (7 092 cartes FR cotées, 99 212 € cumulés) et révèlent une falaise : BT31 coûte 2 404 € à compléter, médiane 0,10 €, max 399 € — viser « le set complet » n'a pas de sens, il faut montrer la marche. Forme retenue : **chaque catalogue déclare ses types d'entrée** sur un minimum commun, pas de taxonomie universelle du collectionnable. **Posséder du scellé est une nature, pas une condition** : un booster possédé est scellé par définition — ouvert, ce sont des cartes. `Item.condition` (`new | used | loose | damaged`) ne peut pas le porter. Hiérarchie uniforme `display → N boosters → M cartes`, `deck → K cartes`: **ouvrir = remplacer le contenant par son contenu**, donc « ouvert » n'est pas un état à stocker et un booster déballé cesse d'exister. Booster/display scellé = contenu inconnu ; deck scellé = contenu connu mais pas en main ; d'où **deux complétions défendables** (« cartes détenues » vs « scellé compris »), à ne pas trancher en silence. **Hors format non géré** :`faceQuarterTurns`existe au contrat et sert chez Pokémon/Lorcana, mais DBS ne le renseigne pas alors qu'il a de vraies cartes paysage (BT24-061, 20 faces hors ratio sur 27 739) ; et les cartes jumbo n'ont **aucune** notion de dimension nulle part. **Enregistrer les ouvertures dès le départ** : c'est ce qui produira les taux de tirage que les éditeurs ne publient pas, et c'est irrécupérable après coup. Base existante :`narutocarddass/buildCoverageChecklist.ts`, à généraliser en vue. Questions ouvertes et voie PDF dans [collection_checklist.md](collection_checklist.md) — dont la clé de jointure côté jeux, seule vraie inconnue. |
| **P3**     | **Gabarits de cartes / cartes personnalisées (DBS)**      | À discuter. Six PNG de cadres par couleur sont dans `src/providers/dragonball/dbscg/curated/template/` (`{red,blue,green,yellow,dark}-template.png` + `assets.png`, 428 Ko) — versés le 2026-08-15, **aucun code ne les référence**. Référence apportée par l'utilisateur : [custom card template for DBS Masters](https://www.reddit.com/r/DBS_CardGame/comments/1lznuui/custom_card_template_for_dbs_masters_on_card/). Sujet à cadrer : rendu de cartes personnalisées / proxies, et ce que ça implique côté catalogue (une carte custom n'est pas un tirage officiel — ne doit pas compter dans une complétion).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ~~**P1**~~ | ~~**Architecture — chemin de lecture + `BaseProvider`**~~ | **Livré** (2026-08) : `defineProvider` (ADR-009/016) ; [ARCHITECTURE.md](../ARCHITECTURE.md) ; [ADR.md](ADR.md) ; `core/enrich/{titles,media,search,facts}` ; `narutocarddass/sources/` (ADR-019) ; **`core/schemas/content-types`** (ADR-020 — schéma logique + domaines de lecture). **Non fait (volontaire)** : déplacement physique `domains/<domaine>/` (providers multi-domaines).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ~~**P1**~~ | ~~**Autonomie du conteneur — finir la couverture**~~      | **Livré** (2026-08) : reprise jobs `running` + checkpoints (ADR-017) ; softban HTTP persisté ; `fetch` nu = allowlist CDN Pokémon ; refresh granulaire (ADR-018). Softban pack CLI conservé volontairement. Admin = debug, pas surface de prod.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

| P2 | TCG — autres jeux | Pokémon (TCGdex, prix en €), Magic, Yu-Gi-Oh gratuits ; One Piece / DBS **Fusion World** via clé apitcg — [one_piece_tcg.md](one_piece_tcg.md) ; **DBS Masters** livré (`dbscg`, Catalogue Sync) — [dragon_ball_super_card_game.md](dragon_ball_super_card_game.md) ; Naruto (pack `naruto`, sets `s*` + lang `fr                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | en   | jap` puis autres lignes) — [naruto_carddass_tcg.md](naruto_carddass_tcg.md). |
| **P2** | **Catalogues locaux finis** | Modèle : [provider_supply_modes.md](provider_supply_modes.md). **Mesures 2026-10-17** (index-only + mint `maki*` + attach disque + mirror par `narutoCollectorNumberKey`) : **JA** 98,2 % (52 sans face) ; **EN** 100 % ; **FR** 99,3 % (15 = S6 jamais imprimée). Prerelease / stubs promo empruntent la face retail. Suite = harvest marché pour les ~52 JA encore sans scan. Historique : [naruto_source_sites_backlog.md](naruto_source_sites_backlog.md). |
| ~~**P2**~~ | ~~**Naruto Carddass — finitions attestées (pas holo partout)**~~ | **Fait** — S1 Bandai ; S2/S3/S5 physical + site ; **S4** `s4-fr-physical-finishes.json` (25 holo + NI-127 dual). Rarity display S4 depuis ledger (2026-10-23). Stubs / séries sans ledger restent dual. |
| ~~P2~~ | ~~Regroupement des doublons~~ | **Fait** — `groupCopies` (×N, condition hors clé) + filtre URL `duplicates=1` (tuiles multi-copies seulement). Voir [tcg_support.md](tcg_support.md) §4. Crop 4 coins toujours en P2 séparé. |
| ~~P2~~ | ~~Recadrage libre à 4 coins~~ | **Fait 2026-10-23** — mode Libre dans `ImageCropModal` ; homographie JS (`imageHomography.ts`) ; sidecar `_crop.json` `kind:"quad"`. |
| **P3** | **Reconnaissance visuelle via catalogues** | **Objectif produit** : photo → identité pour **tout objet** déjà dans un catalogue local (cartes TCG d’abord, puis scellés / jaquettes / etc.), top‑k + confirm user — jamais d’auto-accept. **MVP cartes 2026-10-23** — dHash + ScanFAB + API. **2026-10-30** — index multi-pack Sync ; caméra live + carrousel ; **art-band dHash** + marge relative (#1 vs #2) anti-FP cross-game ; **CLIP dans Catalogue Sync** ; **multi-signaux** dHash+aHash+grille couleur + vote pour « sure » ; **quad detect** + hybride. **Caméra unifiée** — Auto seul, accept multi-frame, quality gates, torch + pinch/digital zoom, session **batch** (tray → Done → review, pas d’ItemModal/hit), soft-embed abstain cross-game. **OCR collector#** : parse + rerank + **Tesseract client** bande basse (`recognizeCollectorOcr` → form `ocrText`). **Croissance sets** = ré-embed Sync (pas retrain) — [card_identify_learning.md](card_identify_learning.md) / ADR-023. Suite : admin status CLIP + **CLIP manquant (N)** bulk ; **embed incrémental** livré ; FT CLIP **seulement** si eval photo plafonne ; binder grille. |
| P3 | `loose` est une variante | L'enum `Condition` mélange état et complétude — voir ci-dessous. |
| P3 | Vue 3D retournable | Cartes : livré (Face/Dos). Boîte CSS (`CaseBox3D`) + disque loose (`Disc3D`). Suite : Redump, multi-disques, cartouches. |
| P3 | ~~Revoir title-IDF (`data/indexes/title-idf`)~~ | **Fait le 19 décembre.** L'index n'avait jamais été construit (dossier vide : l'identification ne comparait que les titres du lot en cours). Contrat : `core/enrich/titles/tokenCorpusRebuild.ts` le construit à partir des noms bruts, des objets et du cache des codes-barres ; le job `titleIdfRebuild` l'écrit, lancé depuis l'admin (Rafraîchir → Index IDF des titres) ; `tokenCorpusIndex.ts` le relit à chaque changement du fichier et, sans fichier, retombe sur les titres du lot. Le script `buildTitleIdfIndex.ts` est retiré. |
| ~~P3~~ | ~~Clarifier No-Intro (usage produit)~~ | **Fait 2026-12-01** (ADR-031) : source par défaut libretro-database (URL git stable, sans configuration) + clone lists Retool ; rôle produit = code produit, région, langues et équivalences de titres entre régions, en plus des empreintes ROM. `NOINTRO_DAT_*` reste prioritaire si configuré. |
| ~~P3~~ | ~~Renommer / scinder `data/<pack>/foil/`~~ | **Fait** — `cards/{lang}/{set}/{card}/` + `foil/` rendu + `catalog.sqlite` + `cards-index.json` v1 + URL `/assets/<pack>/…` + `staging/`. Voir [data-layout.md](data-layout.md). |
| **P3** | **Hygiène `data/` — contrats layout + purge** | Audit packs vs [data-layout.md](data-layout.md) : `cards/{lang}/{set}/{card}/`, `products/{slug}/{lang}/`, `documents/{lang}/{kind}/`. Tout fichier hors contrat → rehome (staging ou chemin canonique). **Dossiers vides** (y compris après move) → purge — **2026-11-06** : 1ʳᵉ passe purge bottom-up **12 551** dossiers (hors `.git`, 0 vide restant hors clones). Reste : inventaire fichiers hors contrat + variantes legacy (ex. Pokémon `cards/{set}/{lang}`). **Mythos** : writers official + LorenZone passés sur `packCardDir` (plus de `cards/{set}/{lang}/` ni face EN rangée sous `fr/` via URL `-en-`) ; disque Mythos aujourd’hui lang-first pur. Sync ne doit plus créer d’arbres orphelins. |
| P3 | Audit mécanismes temporaires oubliés | Passer code + docs + routes data (hors `docs/archive/`) à la recherche de shims / dual-path / « transition » / « legacy » / « compat » / « temporaire ». Ex. déjà retiré : fallback `/foil/` `.webp`↔`.png`. Pour chaque hit restant : **supprimer**, ou **documenter comme contrat permanent**. Dette déjà notée ailleurs : `croppedImageUrl`. |
| ~~P2~~ | Sync catalogue TCG local (fraîcheur) | **Fait** — sync auto `foilCatalogSync` (staleness) + manuel admin/CLI ; indexes data-only ; gaps admin foil-status (`computeFoilGaps`) ; APK vs réseau : [foil_apk_sources.md](foil_apk_sources.md). |
| P3 | ~~Foil CSS fallback (Simey / Pokebox)~~ | **Livré**, refait le 2026-12-17 (ADR-055). Contrat packs : [foil_effects.md](foil_effects.md). |

### Restes des audits versés (2026-08-24)

Items issus de `archive/autonomy_audit.md` et
`archive/tcg_pack_architecture_audit.md` — **tous livrés** dans le programme
de réorganisation :

- ~~**Softban persistant à généraliser**~~ — **livré** sur le chemin scrape commun (`circuitBreaker` → `data/http/circuits/`). Ledgers pack (`softban.ts`) conservés pour les CLI CDN.
- ~~**18 `fetch()` nus à reprendre**~~ — **presque livré** : ESLint + garde de test ; seule exception documentée `pokemontcglive/cdn.ts` (CDN UnityFS séquentiel).
- ~~**Granularité de `refresh`**~~ — **livré** (ADR-018) : `only` / `skip` / `langs` / `limit` via corpora admin + `catalogProviderSync`.
- ~~**Checkpoint de reprise à l'étape**~~ — **livré** (ADR-017) : `payload.completedSteps` + `── checkpoint` / `--skip` sur packs à pipeline (DBS, Naruto Carddass).
- ~~**Fusion des jumeaux dbscg/dbsfw**~~ — **couche copier-coller livrée** (`createDbsCatalogModule`, `cardCatalogueHooks`, `createFactsStore`, `bandaiCollector`, curatedAssets) ; le bas du tableau (fetchFaces / scrapeCardlist) reste légitimement distinct.
- ~~**Staging 疾風伝 hors de `carddass/staging/`**~~ — **livré** : `promoteShippudenDiskAssetsFromCarddass` copie faces (`shi/mju/msa/gaku`) + staging `nikita-nrt` / `nikita-backs` vers `data/naruto/shippuden/` (scellé `carddas-jp` déjà local).
- ~~**Densité narutocarddass (phase 6.1)**~~ — **livré partiel** : `sources/` pour collecteurs externes ; parse/scrape/harvest/install déjà en place ; voir `src/providers/naruto/narutocarddass/README.md`.

### P3 — Faces Bandai de Dragon Ball Masters réencodées avec perte (2026-12-25) — livré

Dette restée jusqu'ici dans la seule archive
([card_pack_contract.md](archive/card_pack_contract.md), § 4). Avant le
15 août 2026, la récolte réencodait le PNG de la cardlist Bandai en WebP
qualité 92, avec perte. Depuis, les octets sont écrits tels qu'ils arrivent
(`art.bandai.png`), mais les fichiers d'avant n'ont jamais été repris.

- **Mesuré le 25 décembre** dans `data/dragonball/cg` : 7 983
  `art.bandai.webp`, tous datés des 14 et 15 août, dans des dossiers de carte
  qui n'ont aucun `art.bandai.png` (l'archive en comptait 7 637) ; 8 116
  cartes ont déjà le PNG d'origine.
- **Ce que le code fait aujourd'hui** (lu le 25 décembre dans
  `src/providers/dragonball/dbscg/disk/fetchFaces.ts`) : sans forçage, la
  passe saute une source dès qu'un fichier de cette source existe, donc ces
  WebP ne seront jamais repris ; `--force` vaut pour toutes les sources à la
  fois (dbscards et Deckplanet seraient redemandés aussi, avec le risque de
  refroidissement de dbscards) ; et le PNG s'écrirait à côté de l'ancien WebP
  sans le retirer.
- **Codé le 25 décembre, pas encore passé en vrai.** La passe `faces` reprend
  maintenant une face tenue dans un format qu'aucune adresse de sa source ne
  nomme (`isNotWhatTheSourceServes` : l'adresse Bandai finit en `.png`, le
  fichier tenu en `.webp`), et retire l'ancien fichier une fois le nouveau
  écrit. Si Bandai ne répond plus pour une carte, l'ancien fichier reste. La
  règle se lit sur les adresses, pas sur un nom de source. Relevé sur disque :
  seuls les 7 983 `art.bandai.webp` sont dans ce cas, aucune face dbscards ni
  Deckplanet.
- **Passé en vrai le 25 décembre.** La « Sync tout » lancée de l'admin à
  13 h 39 UTC a porté le job `dbscg`, fini à 19 h 13 UTC après huit départs
  (les workers ont redémarré sept fois, la passe sautant chaque fois les faces
  déjà reprises). Compté ensuite dans `data/dragonball/cg` : 0
  `art.bandai.webp`, 16 099 `art.bandai.png` (8 116 + 7 983), aucun PNG vide.
  Bandai a servi toutes les cartes : aucune ne reste à redemander.
- **Pourquoi P3** : cette face est un repli rarement affiché, Bandai
  (260×363) perd le classement face à dbscards (400×560).
- **Fusion World n'est pas concerné** : ses 3 735 `art.bandai.webp` datent de
  novembre et décembre, après le correctif, et sa récolte écrit les octets
  tels que Bandai les sert (du WebP), sans réencodage.

### P3 — Liens et foils Pokémon : ce qui reste (2026-12-28)

- **Kits du dresseur** : 13 holos sur 20 gardent leur scan (Lucario DP, NB, XY,
  SL), aucune source ne nomme leur motif. Il faut une photo inclinée d'une vraie
  carte :
  [2026-12-26-masques-foil-automatiques.md](backlog/2026-12-26-masques-foil-automatiques.md).
- **Pokémon visibles sans être nommés** : la liste s'arrête à Crown Zenith
  (janvier 2023). Le tableur cité dans
  [2026-12-26-sources-liens-cartes.md](backlog/2026-12-26-sources-liens-cartes.md)
  irait peut-être plus loin ; ses onglets n'ont pas été lus.

### P2 — Faces Pokémon anglaises rangées en français (2026-12-26) — fait

444 faces, dont `ex7`, `ecard3` et `base4` en entier. TCGdex sert ces scans sous
`/fr/`. La Sync du 27 décembre les a écartées ; la suivante rend DP55 au
français et retire 92 faces McDonald's françaises du dossier anglais. Cause, compte par série et
contrôles : [2026-12-26-faces-fr-anglaises.md](backlog/2026-12-26-faces-fr-anglaises.md).

### P1 — Naruto Carddass : faux numéros et images en série 1 (2026-12-28) — code livré, Sync en file

narutocards.ca ne donne pas les numéros imprimés des séries 16 à 28, et les
images Goat et Vintage étaient posées sans leur série, donc en série 1. Essai
sur une copie des vraies données : 12 614 tirages → 8 644, aucun vrai tirage ne
perd sa dernière image, aucune carte possédée n'est touchée.

- [ ] Contrôler la Sync **Naruto Carddass** (en file, accord du propriétaire le
      28 décembre pour les 3 970) : elle range les images, retélécharge environ
      600 faces et refait le catalogue. Attendu : 3 970 tirages en moins, aucune
      carte possédée touchée.
- Retour en arrière, sans Sync `narutocarddass` en cours : annuler d'abord la
  correction dans `src/providers/naruto/narutocarddass/`, puis **remplacer**
  (sans fusionner) `cards/`, `staging/goat-en-ccg` et
  `staging/vintage-naruto-ccg` par ceux de la copie, et remettre
  `catalog.sqlite` en écartant ses `-wal` et `-shm`.
- [ ] 152 tirages des séries 17 à 26 à reclasser, surtout vers les Tournament
      Packs et les promos (un seul n'est attesté nulle part).
- [ ] Même contrôle pour les images japonaises rangées en série 1 (Suruga,
      Nikita, Fril), non traitées ici.

Preuves et mesures :
[sources-liens-cartes](backlog/2026-12-26-sources-liens-cartes.md).

### P2 — Sync Naruto Carddass relancée six fois pour dix PDF d'un domaine mort (2026-12-26) — livré

- **Constaté** dans la « Sync tout » du 25 décembre : le job
  `narutocarddass` a épuisé ses six reprises automatiques, chacune pour le
  seul hôte `www.carddass.fr`, qui ne résout plus en DNS.
- **Cause** : dix PDF de `curated/documents.json` portaient une adresse
  `…/naruto/pdf/<nom>.pdf` qui n'a jamais existé (nom du fichier de staging
  recollé sur le domaine), sans `waybackUrl`. Le staging
  `staging/carddass-fr/pdf/` ayant disparu de `data/`, la passe `documents`
  demandait ces adresses en direct à chaque Sync ; les fichiers avaient
  disparu de `documents/fr/` aussi.
- **Corrigé le 26 décembre** : chaque entrée porte l'adresse d'origine
  réelle, relevée dans le CDX (`/naruto/images/…`,
  `/naruto/images/packshots/checklists_N/…`, `/dl/…`), et sa capture Wayback.
  Les dix captures ont été téléchargées et comparées : même SHA-256 et même
  taille que les empreintes restées dans `documents/index.json`. Les
  identifiants de documents ne changent pas. La citation « Checklist Série
  5 » des scellés pointait la même fausse adresse : elle ouvre maintenant la
  capture.
- **Passé en vrai** : la Sync lancée de l'admin le 26 décembre a remis les
  dix PDF sous `documents/fr/` (SHA-256 identiques à l'index) ; la Sync
  suivante, finie le 27 à 1 h 47 UTC, ne compte plus `www.carddass.fr` parmi
  ses sources.
- **Reste, non traité** :
  - une étape qui échoue sur un hôte coupé fait rejouer toute la Sync hors
    ligne du pack, faute de `withSyncStep` (seul Pokémon Live l'emploie) ;
  - quand une entrée a un `waybackUrl`, une page HTML rendue à la place du
    PDF serait gardée avec un simple avertissement
    (`harvestPackDocuments.ts`) ;
  - aucun garde commun ne vérifie qu'une adresse de document curé a existé :
    les autres packs sont à relire de la même façon ;
  - `www.pricecharting.com` a ouvert son disjoncteur 224 fois
    (`data/http/circuits/`), relevé le 26 décembre sans en chercher la cause.

### Foil via TCG Live

**Sync produit :** Catalogue Extract (admin / worker in-process). Audits
locaux optionnels via `tsx src/providers/pokemon/live/audit*.ts`.

**Infrastructure (extrait / pack) — largement en place ; intégration rendu = ouverte.**

| #   | Tâche                                          | Note                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0   | ~~Matrice sources~~                            | `pokemontcglive/sources` (via Catalogue Extract)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 1   | Catalogue sans device                          | Config-cache local ; **Malie** `databases`/`export` (amorce multi-lang) ; API op-core **TBD**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 2   | ~~Update CDN~~                                 | Catalogue Extract Pokémon (admin / worker)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 3   | **WebGL — parité Live**                        | **À terminer.** Dump + `paperMaterial` branchés ≠ fidèle. Comparer Unity (app Mac / playroom) vs canvas Placarr leaf par leaf : drivers tilt (`_LightDirection` / camera / TBN), `_Time` idle, CastAndCure, masks WP. Corriger frags/binds/mats quand le Comparer diverge.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 4   | ~~Audit store~~                                | `tsx src/providers/pokemon/live/extract/audit_store.ts` — shaders / masques / `cards.json`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 5   | ~~CSS — adaptation Live (+ Simey analyse)~~    | Remplacé le 2026-12-17 par les feuilles de Simey (ADR-055)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 6   | ~~Rainbow — re-vérification playroom~~         | Sans objet : style supprimé (ADR-055)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 7   | ~~Rainbow — 2 color-dodge enchaînés~~          | Sans objet : style supprimé (ADR-055)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 8   | Nav Frida — tour exhaustif                     | Optionnel (moins critique grâce à `openFast`) : `tour` série→sets pool→open via `ShiftCarouselToTargetSet` + catalogue `listExpansions`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 9   | Nav Frida — JumpToDataIndex grille             | Fallback seulement, si `openFast` / `InvokeClickDelegateWithBoundArchetypeStack` ne suffisent plus.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 10  | Nav Frida — vérif cardTex                      | Screenshot ↔ `cardTex` (`liveCardVerify.ts`) : seuil / crop à calibrer.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 11  | Live — re-sniff tokens PTCS                    | Refresh `ory_rt_*` single-use, brûlés pendant les essais → `tokens.json` frais (ne pas brûler le refresh en double), puis sync owned (local / admin).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 12  | Live — crafts manquants                        | Quand Trade ≥ 600 : un craft **par** effet (RadiantHolo / Squares / SwSecret, puis 25thConfetti / SolidColor / SvUltraGoldRainbow / SvUltraScodix) — **une** clé d'idempotence, stop au premier `PAID`. Stamped : **aucune** offre catalogue (pas craftable API) — autre voie (pack / event) si jamais craftable.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 13  | Live — script craft-missing                    | Optionnel : `foil:pokemon:craft-missing` (plan cheapest + dry-run + `--effect` / plafond Trade) pour ne plus probe à la main.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 14  | **Dette — liste des buckets CDN authentifiée** | **Noté 2026-11-23.** La liste exacte des dossiers de contenu (`asset-bundle-manifest_0.0` → `directories[]`) n'est **pas publique** : config-document servi par `POST api.studio-prod…/config/v1/external/configdocument/getMultiple`, jeton PTCS requis (jeton invité → `10102 User access denied`, ptcgl.dev `DESIGN.md`) ; vérifié 403 sur le CDN (racine contenu, GameSettings, ConfigDocuments). Avant : pull ADB du `config-cache`, perdu. **Aujourd'hui** (sans compte) : sonde `manifest_en_<YYYYMMDD_1700>` 60 j (365 j au premier passage) + mémoire `logs/cdn-content-dirs.json`, puis manifests publics par bucket. **Piste** : OAuth PKCE PTC fait par l'utilisateur (Omukade `AccessHelper`) → refresh token single-use en rotation, stocké hors git → `getMultiple` dans l'étape client de la Sync. À arbitrer : dépendance de la Sync au compte, stockage du token. |

**Scrape intelligent (anti soft-ban) — règles figées :**

1. **Inventaire union** — APK/config (`card-database` + setnums) ∪ Malie DBs → `scrape-inventory.txt`. Malie-miss → `logs/malie-unavailable-stems.txt` ; CDN-miss → `logs/cdn-unavailable-stems.txt` (+ `scrape-availability.json`). **2026-11-23** : la Sync charge les `manifest_{lang}_{bucket}` de chaque dossier connu → dossier exact par bundle (`bucketOf`), absent de tous les manifests = miss sans HEAD.
2. **Langues** — la Sync passe les langues catalogue du pack (`en,fr`, `defaultLangs`) ; `--langs` pour en forcer d'autres.
3. **Un seul process** — jamais 2 `update.ts` en parallèle.
4. **Dossiers** — primaire `10101_0000` + buckets datés `YYYYMMDD_1700` découverts par sonde (mémoire `logs/cdn-content-dirs.json`) ; les manifests donnent le dossier de chaque bundle (plus de sondage par bundle).
5. **Content base** — `GameSettings.json` → `android_contentpath` (host non stable) ; fallback synthétique.
6. **Cadence** — défaut `workers=1` / `delay=0` (séquentiel RTT-paced, comme ptcgl.dev) ; HTML `Request blocked…` = pause + cooldown persisté ; XML `AccessDenied` = miss honnête.
7. **Skip existing** — reprise gratuite ; ne pas re-HEAD le catalogue déjà sur disque.

```sh
Catalogue Sync Pokémon (admin) — langs fr puis en après soft-ban
# Admin Extract Pokémon = inventory APK∪Malie → CDN (misses logged)
```

**Dépendance :** foil runtime = CDN ; catalogue Malie et/ou `card-database-*` → `catalog.sqlite`.

### Recadrage manuel — livré (2026-07-26)

Le recadrage automatique est **retiré** : il réécrivait l'URL stockée vers un
fichier dérivé `_crop`, ce qui détachait la couverture de son attachment (perte
de la source et de la région, cf. [cover-crop-breaks-provenance]) et ne laissait
aucun retour en arrière. Il se trompait aussi souvent : logos dont la marge est
voulue, visuels de cartes déjà bord à bord.

Retiré aux 4 endroits qui l'appliquaient sans qu'on le demande :
`POST /api/items` (création + édition), `resolveMetadataCoverHero`, et le défaut
`trim` de `POST /api/upload` (devenu opt-in). La géométrie est conservée sous
forme de **suggestion** : `suggestCropBox()` renvoie un rectangle, `applyCropBox()`
l'applique — rien ne recadre sans qu'on le lui dise.

L'outil manuel est en place (`ImageCropModal`, `react-image-crop` v11, ISC,
115 Ko, aucune dépendance runtime) : un bouton sur **chaque image de la
galerie**, au-dessus de l'agrandissement, visible d'emblée au tactile via
`@media (hover: hover)`.

Ce qui rend le recadrage réversible :

- Le rectangle appliqué est mémorisé dans un sidecar `_crop.json`, à côté du
  fichier produit — pas en base, parce que le même éditeur sert les objets, les
  étagères et les avatars. Rouvrir affiche le cadrage **en cours**.
- L'éditeur repart toujours du fichier d'origine, jamais d'un recadrage
  précédent : réajuster dix fois ne dégrade rien.
- « Auto » repropose la suggestion de `suggestCropBox()`, « Rétablir
  l'original » revient à l'image entière.
- Une réécriture porte le même nom de fichier, donc l'URL affichée reçoit un
  `?v=` (affichage seul, la valeur stockée reste propre) — sans quoi la vignette
  ne se rafraîchissait qu'au rechargement de la page.

Reste ouvert :

- ~~**Dette liée**~~ (renommé `localCoverUrl` le 19 décembre, 37822e8f) : `croppedImageUrl` traversait ~30 sites de
  `storage.ts` / `croppedCoverSync.ts` / `syncItemAfterMetadataStore.ts` alors
  qu'il ne transporte plus qu'une couverture non recadrée. Renommage à faire
  avec le mode libre, pas avant — c'est une couche peu couverte.
- **Sidecars orphelins** : supprimer un `_crop.jpg` laisse son `_crop.json`.
  Inoffensif, à balayer si le dossier `uploads` est un jour nettoyé.

### Recadrage libre à quatre coins (redressement de perspective)

**Livré 2026-10-23.** Mode « Libre » dans `ImageCropModal` (4 coins indépendants) ;
homographie JS dans `imageHomography.ts` (`sharp().raw()` + bilinéaire) ;
sidecar `_crop.json` `kind:"quad"`. Rectangle (react-image-crop) et Libre
partagent le même POST `/api/images/crop`. Sharp n’a pas de perspective native
— d’où le path maison plutôt qu’OpenCV / ImageMagick.

### TCG — reconnaissance carte via caméra (noté 2026-10-23)

**Contexte produit.** Les cartes n’ont pas d’EAN ; ADR / [tcg_support.md](tcg_support.md)
§1 : l’identité = `printKey`, parcours actuel = recherche / set+numéro. La
caméra (`ScanFAB`, `BarcodeScanCapture`) ne lit que des barcodes. Aucun
chemin photo → identité n’est planifié ailleurs dans le backlog avant cette
entrée.

**Ce qu’on a déjà (références images, mesuré 2026-10-23).**

| Pack            | Galerie locale                                                    | MVP matcher ?                                                                 |
| --------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Naruto Carddass | FR ~99 % faces, EN large, JA fort ; ~29k `art.*`                  | **Oui** (FR/EN d’abord ; IT faible pour match locale-fidèle)                  |
| Ninja Ranks     | ~100 prints, FR/EN/IT quasi complets                              | **Oui** (petit set ; `borrowFaceAcrossLocales` = bruit)                       |
| Lorcana         | FR/EN ~100 % `print_assets` + disk                                | **Oui**                                                                       |
| Pokémon         | ~15k Live EN sur disque ; presque **0** face papier FR lang-first | **Non** sans harvest papier (ou CDN + index) — Live digital ≠ photo carton FR |

Sealed packshots ≠ faces de singles ; barcode reste le bon outil pour le
scellé.

**Ce qui manque (stack).**

1. **Index visuel** des faces catalogue (embeddings type CLIP, ou phash /
   dHash indexé — aujourd’hui `perceptualHashForAsset` ne sert qu’à la dédup
   de covers d’attachments).
2. **Pipeline photo → candidats** : capture → (idéalement) redressement 4
   coins → requêtes k-NN / vote → confirmation utilisateur → mint item /
   coche checklist.
3. **Corpus Pokémon papier** avant un MVP caméra FR (harvest
   `paperFacesHarvest` / TCGdex papier, pas seulement Live).
4. **Règles anti-faux positifs** : denylist emprunt de locale
   (`localeSpecificFaces`) ; refuser d’identifier sur un dos de manchette
   partagé ; ne pas confondre foil render et scan papier.

**Chemin MVP suggéré (sans bloquer le foil / l’autonomie catalogue).**

1. ~~Homographie 4 coins~~ — **fait**.
2. ~~Index offline des faces au Sync~~ — **fait** pour **tous** les dataPacks
   TCG : rebuild après Extract / `catalog.refresh` via
   `runDataPackCardVisualIndex` (ledger d’abord, walk disque en secours).
3. ~~UI scan « carte »~~ — **fait** (top-k + confirm).
4. Densifier / re-hasher quand les faces manquent encore ; anti-FP dos / locale.
5. **Hors cartes** (même pipeline confirm) : packshots scellés, jaquettes jeux,
   dès que le catalogue porte une image d’identité stable.

**Hors scope au démarrage.** OCR live des titres. Auto-accept confiant.
Match cross-catalogue silencieux sans confirm.

#### Formes d’objets hors TCG — à généraliser quand le premier catalogue

#### non-carte arrive (noté 2026-11-01)

Le scan live est aujourd’hui géométrique et agnostique **sauf** en trois
points, où la proportion d’une carte 63×88 est écrite en dur. Audit fait au
moment d’ajouter les cartes couchées (Lorcana « Lieu ») :

| Point                            | Fichier                                                                                                                                                                                                   | Ce qui est figé                                        | Effet hors TCG                                                                                                                                                                                    |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Proportions acceptées            | `lib/shared/vision/cardQuadClassical.ts` (`aspectOk`, `MAX_FILLED_ASPECT`), `lib/client/scan/isUsableSubject.ts` (`minSideRatio`/`maxSideRatio`), `lib/client/scan/cardQuadOnnx.ts` (`quadLooksLikeCard`) | bande `0.45–0.95` / `1.05–2.2`, **trou autour de 1.0** | DVD 0.71, Switch 0.62, boîtier PS5 0.79, boîtier CD 1.14 passent ; **le carré (vinyle, digipak) est refusé**. `MAX_FILLED_ASPECT` 1.6 refuse aussi un coffret très allongé sur le chemin de repli |
| Cadrage de la signature visuelle | `core/identify/embedMath.ts` (`CARD_ART_BAND` 8 / 12 / 84 × 48 %)                                                                                                                                         | la bande illustration d’une carte TCG                  | une pochette de CD doit être encodée **entière** ; point le plus spécifique de la pile                                                                                                            |
| Arbitre du texte lu              | `core/identify/collectorNumberHint.ts`                                                                                                                                                                    | « ressemble à un numéro de collection TCG »            | pour un disque ce serait un numéro de catalogue label / SKU imprimé                                                                                                                               |

Le reste est générique et n’a pas besoin d’être touché : détection de
rectangle (Sobel → trous bouchés → érosion → support d’arêtes → span),
isolement d’un objet parmi plusieurs, redressement par homographie, lecture
des deux extrémités arbitrée par la valeur lue, relecture de la signature à
l’envers, résidence mémoire f16 + cache chaud.

**Direction.** Ces trois points deviennent des **propriétés de module**
portées par le registry (le type d’objet existe déjà :
`BarcodeLookupType` = `games` / `musics` / `movies` / `boardgames` / …), pas
des littéraux dans la vision — conforme à « aucun literal hors `providers/` ».
Le détecteur acceptera « une des formes déclarées par les catalogues actifs »,
ce qui rouvre le carré sans cas particulier.

**Pourquoi pas maintenant.** Aucun second type d’objet pour valider
l’abstraction : on devinerait la forme de l’API. Trois constantes localisées
coûtent moins qu’une mauvaise abstraction. À faire en une passe le jour où un
catalogue CD / jeu porte une image d’identité stable (point 5 ci-dessus).

#### Scan live — reporté (plan détection 2026-11-01)

Chantier en cours : frame-driven + multi-contours + identify sérialisé, **sans**
doubler ORT ni changer de modèle. À reprendre seulement si le ressenti iPhone
le demande encore après ça :

| Priorité | Item                                     | Détail                                                                                                                                                                                                                                                                                                                                                                                       |
| -------- | ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **P3**   | **2e session ORT (inférence parallèle)** | Aujourd’hui DocAligner / PP-OCR / DINOv2 partagent **une** file (`maxInferInFlight: 1` + `runOrtExclusive`) — contrainte Safari Asyncify / Jetsam. Une 2e session permettrait refine + OCR/embed en parallèle (ou N DocAligner). **Risque** : freeze / kill mémoire iOS. Critère : mesurer d’abord le gain après frame-driven ; n’ouvrir que si le tracking reste saturé par la file unique. |
| **P3**   | **Nouveau détecteur d’objet**            | Remplacer ou dual-path Sobel + DocAligner par un autre réseau (YOLO / équivalent mobile). Poids, quantiz, self-host `/models`, eval anti-FP, perf téléphone. **Pas** nécessaire pour exposer les multi-blobs déjà calculés côté classique. Reconsidérer si le classique + DocAligner plafonnent sur tables denses / sujets hors carte.                                                       |
| **P4**   | **Identify batch parallèle**             | Identifier plusieurs cartes du frame en même temps — dépend d’une 2e capacité ORT / mémoire ; sinon rester sur queue sérialisée + focus qui enchaîne.                                                                                                                                                                                                                                        |

### Uniformité TCG — audit 2026-10-23

**Déjà aligné.** `LocalTcgLine` / `createEmptyLocalTcgProvider` +
`runLocalTcgPipeline` pour la majorité des lignes ; tables communes
(`prints` / `print_titles` / `products` / `print_sets` /
`locale_specific_faces`) ; hub admin `catalog.effectPack` ; effects en
`defineCatalogueOnlyPack` sauf Pokémon / Lorcana (vrais shaders) ; checklist /
buy advice / `~`prix génériques `shelfType === "tcg"`.

**Écarts restants (ordre).**

| #   | Écart                             | Preuve                                            | Suite                                                                                                                                                                                                                                                                                                                                                                                      |
| --- | --------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A   | ~~Pokémon sans `print_assets`~~   | ~~`prints.image_base_url` seul~~                  | **Fait 2026-10-23** — table `print_assets` + join search ; `source_url` = CDN ; `art` = basename disque (`syncTcgdexPrintAssetsFromDisk`). **Local-first 2026-11-06** — Sync `paper-faces` densifie TCGdex CDN → `art.tcgdex.*` par défaut ; grille / picker = disque only (`existsSync`, purge fantômes `a.art`) comme Lorcana / MTG / Carddass ; CDN = input Sync, plus `artUrl` runtime |
| B   | ~~Dual owners Lorcana / Pokémon~~ | ~~API + dataPack~~                                | **Fait 2026-10-23** — `lorcanatcg` / `pokemontcglive` seuls owners ; API = enrich (+ harvest/prix Pokémon)                                                                                                                                                                                                                                                                                 |
| C   | ~~Carddass index custom~~         | ~~`writeNarutoCcgIndex` hors `LocalPrintsIndex`~~ | **Accepté** — membership FR/JA dense ; migrer plus tard                                                                                                                                                                                                                                                                                                                                    |
| D   | ~~Foil réel vs stub~~             | ~~Seuls Pokémon + Lorcana ont CSS/WebGL~~         | **Accepté** — volontaire ; ne pas inventer de shaders                                                                                                                                                                                                                                                                                                                                      |
| E   | ~~`products.sqlite` vides~~       | ~~stubs Carddass/Lorcana~~                        | **Fait** — plus de fichiers ; aucun code ne référence le path                                                                                                                                                                                                                                                                                                                              |
| F   | ~~STEPS / `--only`~~              | ~~Seeds empty lines~~                             | **Fait 2026-10-23** — empty lines + Data/JCC ; `--only`/`--skip`/`--offline`                                                                                                                                                                                                                                                                                                               |

**Faux amis.** Dossier `foil/` ≠ rendu foil ; table `products` ≠ compositions
buy-plan ; `finished` ≠ plus de Sync (index-only / densif manuelle OK).

### Variantes par exemplaire — livré (2026-07-27)

`Item.variant` porte la finition de l'exemplaire. Le sélecteur de tirages la
demande à l'ajout quand le tirage existe en plusieurs finitions — une seule
finition n'est pas un choix, elle est appliquée sans demander — et le formulaire
d'objet permet de la corriger après coup, re-cliquer l'option active l'efface.

**Les options ne sont pas persistées** : elles sont demandées au provider par
clé de tirage (`lookupPrint`). Première tentative, abandonnée : les publier
comme faits structurés. `Metadata.facts` est reconstruit depuis les
`FieldEvidence` après chaque stockage, donc un `kind` maison devait survivre à
**deux** listes blanches distinctes pour arriver au client — et n'aurait été
qu'une copie qui dérive quand un set est corrigé. Ce qu'un tirage _est_
appartient au provider.

La demande se généralise au-delà des cartes — une PS3 a ses modèles (Phat,
Slim, Super Slim), un jeu ses éditions (Standard, GOTY, Collector) — et le
mécanisme est déjà là : `searchPrints` n'a rien de spécifique aux TCG, c'est
« choisir quelle variante exacte on possède ». Étendre aux consoles = un
provider qui renvoie des candidats de modèle, rien à changer dans le core ni
dans le sélecteur.

**La distinction à ne pas perdre**, et c'est elle qui porte tout le reste :

|                                | Nature                                                                  | Où ça vit                                            |
| ------------------------------ | ----------------------------------------------------------------------- | ---------------------------------------------------- |
| Modèle / édition / tirage      | un **autre objet** : métadonnées, photos, prix distincts                | identité — `Metadata` + `printKey`, choisi à l'ajout |
| Finition (foil, reverse, holo) | **le même objet imprimé autrement** — même carte, même numéro, même set | l'**exemplaire** — `Item`                            |

Confondre les deux est le piège. Si le foil devenait une entrée de métadonnées
séparée, on aurait deux fiches « Elsa 42/204 » et chaque comptage, prix et
galerie doublerait.

Reste à faire :

1. Le **regroupement des doublons** s'appuie dessus : c'est ce qui fait marcher
   « Elsa foil ×3 » sans mélanger le foil et le classique.
2. Faire migrer `Condition.loose` sur cet axe (voir ci-dessous) — le champ est
   générique exprès, ce n'est pas une colonne TCG.
3. Étendre aux **consoles** : un provider qui renvoie des candidats de modèle.
   Rien à changer dans le core ni dans le sélecteur.

Réserve pour le **matériel** : l'axe variante d'une console est surtout le
_modèle_, donc de l'identité, pas de la finition. Les consoles ont besoin de
meilleurs candidats `searchPrints`, pas d'une finition par exemplaire. Besoin
différent, même mécanisme.

### `Condition.loose` est de la variante déguisée en état

`new` / `used` / `damaged` décrivent la **santé** d'un exemplaire ; `loose`
décrit **ce qu'on possède** (cartouche seule vs boîte complète) et pilote une
gamme de prix distincte. Les deux axes cohabitent dans la même enum.

Conséquence pratique : le regroupement des doublons (P2) inclut l'état **et**
la variante dans sa clé — tant que `loose` vit dans `Condition`, un jeu loose
et le même jeu complet restent des groupes distincts (voulu). Le jour où
`loose` migre sur l'axe variante, la clé reste cohérente. À traiter quand
l'axe variante existera (chantier TCG), pas avant : la migration touche des
données réelles.

### Vue 3D retournable — nice to have

Le plein écran des **cartes** aura un onglet dos + un retournement 3D
(voir [tcg_support.md](tcg_support.md)). L'idée vaut au-delà : une jaquette de
jeu a un dos, un livre a une quatrième de couverture. On a déjà les galeries
par provider avec des rôles d'attachment (`cover_back` existe dans la
taxonomie d'observations), donc la donnée est en partie là.

À faire seulement après les cartes, et sans généraliser à l'aveugle : tous les
objets n'ont pas de dos exploitable, et une boîte de jeu de société se
photographie sous six faces, pas deux.

| Priorité | Item                        | Détail                                                                                                          |
| -------- | --------------------------- | --------------------------------------------------------------------------------------------------------------- |
| P1       | Build Docker jamais vérifié | 4 causes de casse corrigées à l'aveugle, **aucun build complet n'a abouti**. Voir ci-dessous avant de déployer. |

### Build Docker — corrigé sans preuve

Découvert 2026-07-26 en durcissant l'image : `docker build` échouait, et pas à
moitié. Quatre causes indépendantes, révélées une par build (~8 min chacun) :

1. `postinstall: prisma generate` sans le schéma dans le stage `deps`
   (introduit par le commit Prisma 7 de cette branche) ;
2. `next.config.js` importe un `.ts` — illisible par le Node 22.16 de l'image
   alors que l'hôte tourne en 26 (ancien, commit `feat(media)`) ;
3. Node 26 ne fournit plus `corepack`, donc `pnpm` introuvable (conséquence
   du correctif 2) ;
4. `next build` charge `auth/config.ts`, qui **throw** sans `NEXTAUTH_SECRET`.

Les quatre sont corrigées, et un build lancé côté utilisateur le 2026-07-26 a
confirmé qu'il n'y a **pas de cinquième cause** : `pnpm run build` passe (402 s)
et le stage runner se déroule jusqu'au bout. Il a buté sur un défaut de mon
propre durcissement, corrigé depuis :

- `RUN chown -R node:node /app` recursait sur `node_modules` (~900 paquets) —
  55 s et une couche entière réécrite. L'appartenance est désormais posée par
  le `COPY --chown`, gratuitement, et le `chown` explicite ne touche que les
  points de montage (vides à ce stade).
- l'avertissement `SecretsUsedInArgOrEnv` a disparu : le placeholder de build
  est passé en ligne au `RUN` au lieu d'un `ENV`, donc il ne rentre plus dans
  les métadonnées de l'image. `docker build --check` ne renvoie plus rien.

**Reste à vérifier** : un build complet après ces deux correctifs (le stage
`builder` sera réinvalidé, ~7 min), puis que le conteneur démarre bien en
`node` et non en root.

**Leçon de méthode** : lancer `docker build` _avant_ de toucher à l'image. Un
seul build aurait montré que la chaîne était déjà morte, au lieu d'un build par
couche découverte.

| Priorité | Item                                     | Détail                                                                                                     |
| -------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| ~~P2~~   | `GameLookupInputs` : buckets marketplace | **Fait le 2026-12-15** : titre de repli par accord des annonces, plus d'ordre de sources. Voir ci-dessous. |

### `BarcodeLookupPayload` — fait 2026-07-25

Les 10 slots nommés par provider ont quitté le core. Chaque module déclare
désormais **son type** (`declare module` sur `BarcodeLookupSlots`) et **sa
valeur vide** (`barcodeLookupSlots`), côte à côte dans le même fichier.

Le point qui avait fait échouer la première tentative est réglé :
`createEmptyBarcodeLookupPayload()` **exige** les défauts en paramètre, fournis
par `barcodeLookupSlotDefaults()` — le seul module qui importe le registre.
Construire un payload sans eux est une erreur de compilation, au lieu d'un
`undefined` silencieux derrière un type qui promettait une valeur.

Deux garde-fous, tous deux vérifiés par mutation :

- `barcodeLookupSlots.test.ts` apparie, dans la source de chaque provider, les
  slots **typés** et les slots **enregistrés** — l'augmentation étant effacée à
  la compilation, aucun contrôle runtime ne peut voir un slot typé mais absent ;
- le même fichier vérifie qu'aucun slot n'est `undefined` et que les slots
  tableau ne sont pas partagés entre deux payloads.

**Reste** : les slots à clé abrégée (`ss`, `pc`, `sd`, `ice`, `mb`, `ol`,
`amc`, `leDenicheur`) appartiennent chacun à un provider mais leur clé ne
ressemble pas à son id — le guard ne les voit pas. Même mécanisme applicable,
sans urgence. Les six `cal*` sont un cas à part : une seule tâche provider que
le core éclate par type de média.

### `GameLookupInputs` — fait le 2026-12-15

Les deux buckets nommés et l'ordre de préférence ont quitté le core.
`GameLookupInputs` porte des `listingGroups` anonymes (un groupe par slot
d'annonces du payload, reconnu à sa forme par `namedListingGroups`), chaque
groupe pèse le même poids dans le choix de plateforme, et le titre de repli
est celui que les annonces corroborent (`selectConsensusTitle`). Mesuré sur
les 763 recherches gardées en base : le repli ne joue que 8 fois, 6 titres
inchangés, 2 changés et plus propres (« Anastasia » au lieu de « Anastasia
Don Bluth • ») ; aucun écart de plateforme sur 290 jeux. Cache `canonical-v89`.
`ALLOWED_PROVIDER_KEYS` est vide. Fait le 15 décembre : `mapBarcodeLookups` et le signal de type ne nomment
plus de slot d'annonces de provider, ils les lisent par leur forme
(`lookup/listingSlots.ts`, garde dans `lookups.test.ts`). Fait le 16 décembre : les slots
de métadonnées non plus (`philibert`, `okkazeo`, `espritjeu`, `playin`,
`myludo`, `discogs`, `deezer`, et `tmdb` rempli après coup). Un slot de
provider dont la valeur vide est `null` n'accepte qu'un objet titré ; la source
qui cherche un film par titre déclare son slot (`movieByTitleSlot`), et celle
dont le titre vaut une annonce pour le signal de type le déclare
(`barcodeListingNames`). Le garde couvre tous les slots de provider dans
`src/core/identify`. Aucun résultat changé, cache inchangé.

### Scan d'un livre : Google Books et numéro de tome — fait le 2026-12-16

La réponse de Google Books au scan était jetée, faute de slot, depuis l'ajout du
provider (2026-06-19). Le déclarer seul faisait perdre le numéro de tome à 16
livres sur 101 : Google titre souvent un tome par son sous-titre (« Le jour du
départ!! » pour Naruto 27) ou par la série seule (« Soul eater »).

Réglé pour toutes les sources dans `identify/evidence/volumeTitles.ts` : quand
une source donne un numéro de tome, une référence qui n'en donne aucun ne vote
plus pour le titre ; si un titre numéroté la contient, elle confirme ce tome, et
si elle n'a aucun mot en commun avec lui, elle est écartée (observation gardée).
Des numéros contradictoires ne concluent rien. Deux titres du même tome, avec ou
sans sous-titre, font un seul candidat. Hors jeux et matériel, dont les numéros
de suite ont leurs règles d'édition. Cache `canonical-v90`.

Mesuré sur 733 scans gardés en base, sources reprises des observations : la
règle seule ne change aucun titre. Avec Google Books, 24 titres de livres
changent, aucun tome perdu, aucune confiance en baisse. Reste : Google écrit
parfois le titre en capitales (« THE PROMISED NEVERLAND 02 ») ou sans l'édition
(« Naruto 25 » pour l'édition catalane), et quatre livres gardent un second
candidat (« Band 12 » n'est pas lu comme un tome). Le corpus de régression n'a
toujours aucun tome enregistré.

Historique de la question :

`gameLookup.ts` nomme deux buckets marketplace (`ebay`, `freakxy`), et
`pickMovieTitleFromListings` encode une **préférence de provider** : eBay avant
AchatMoinsCher avant ChasseAuxLivres. C'est du biais de classement dans le
core, pas seulement un nom en dur.

**Tentative du 2026-07-26 — annulée.** Le design semblait évident : chaque
source déclare `info.listingTitleQuality`, le core trie dessus. Il bute sur
ceci : pour lire le poids d'un provider, le core doit le **nommer**, et les
trois buckets ne se déduisent pas de leur slot (`amc` ≠ achatmoinscher,
`calDvd` ≠ chasseauxlivres). Le prototype a introduit trois
`listingTitleQualityForProvider("ebay")` dans `lookups.ts` — que
`blindnessGuard` a immédiatement rejetés, à raison. On échangeait un ordre
documenté contre trois ids quotés dans le core.

**Ce qui débloquerait** : le même chantier que le payload. Une fois les slots
possédés par les providers (`barcodeLookupSlots`), le registre sait quel
provider remplit quel bucket, et le poids se lit sans jamais nommer personne.
Faire les deux ensemble, pas l'un sans l'autre.

**Piège relevé au passage, à ne pas retenter** : `sourceWeight` semble être le
poids tout trouvé, mais il classe ces trois sources dans **l'ordre inverse**
(chasseauxlivres 0.16 > achatmoinscher 0.12 > ebay 0.10). Il note la fiabilité
d'une source comme _preuve d'identité_, pas la qualité de ses titres bruts : un
comparateur de livres est une meilleure preuve et un bien plus mauvais nom de
DVD. Deux concepts, deux traits — s'en servir aurait inversé le comportement en
silence.

Les deux fichiers restent sur `ALLOWED_PROVIDER_KEYS` dans
[`blindnessGuard.test.ts`](../src/core/catalog/blindnessGuard.test.ts).

Le reste du fichier = journal / historique.

| Priorité   | Item                                         | Détail                                                                                                                                                                                                                                                                                                                                        |
| ---------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ~~**P0**~~ | ~~SSOT identité / covers / liens~~           | **Fait 2026-07-24** — étapes 1–7 + dead hardware titleMatch + present purge unique.                                                                                                                                                                                                                                                           |
| ~~**P1**~~ | ~~List present sans `priceOffers.rawValue`~~ | **Fait 2026-07-24** — covers persistées à l’écriture prix ; `itemListMetadataInclude` sans priceOffers.                                                                                                                                                                                                                                       |
| ~~**P2**~~ | ~~Word-lists → consensus / IDF~~             | **Fait 2026-07-24**: DRY → `IDENTITY_*` ; IDF MVP + offline DF + boot/cron ; GENERIC fully listing/IDENTITY-derived.                                                                                                                                                                                                                          |
| ~~**P2**~~ | ~~Scrape-yield / call efficiency~~           | **Fait 2026-07-24** — SearchYield durable + LaunchBox FTS measure + No-Intro dump path. Voir [archive/scrape_yield.md](archive/scrape_yield.md).                                                                                                                                                                                              |
| ~~**P2**~~ | ~~FlareSolverr vs workers~~                  | **Fait 2026-07-24** — cap concurrency ≤3 si `FLARESOLVERR_URL` ; logs outcomes Flare ; `WORKER_CONCURRENCY_FORCE` pour override.                                                                                                                                                                                                              |
| ~~**P3**~~ | ~~Découpe god files~~                        | **Fait 2026-07-24**.                                                                                                                                                                                                                                                                                                                          |
| ~~**P3**~~ | ~~Local full-set / dump sync~~               | **First cut 2026-07-24** — iCollect + LaunchBox. **No-Intro Tier0 + checksum path + DAT sync + enrich wire + client dump hash 2026-07-24**.                                                                                                                                                                                                   |
| ~~**P3**~~ | ~~LaunchBox / dumps~~                        | **LB prebuild 2026-07-24** ; **No-Intro multi-DAT Tier0 2026-07-24** ; **FTS measure 2026-07-24** (`pnpm launchbox:bench-fts`).                                                                                                                                                                                                               |
| ~~**P4**~~ | ~~Table GS1 audio~~                          | **Différé 2026-07-24** — GS1 n’a pas de plage type « Bookland » pour la musique (seulement des company prefixes). Les heuristiques audio ont été **supprimées** (2026-07-05) ; le typage musique = spécialistes Discogs/MusicBrainz/Deezer. Réouvrir seulement avec une allowlist prouvée + goldens untyped (pas une table GS1 « complète »). |
| ~~**P4**~~ | ~~Server dump hashing~~                      | **Différé 2026-07-24** ; **bouton client « Identifier depuis un dump » retiré 2026-11-29** (pas utilisé). Le chemin No-Intro par checksum reste côté serveur (faits des sources).                                                                                                                                                             |

**Ne plus rouvrir sans raison** : blindness allowlist vide, merge dé-biaisé, workers hors Next, URL-first prix + external-links, corpus barcode 21/21, debias covers traits, cluster confidence + platform pick decide-late, GENERIC→IDENTITY, title-IDF offline index, No-Intro dump path, AUDIO-1/GS1, server dump hashing.

---

## Campagne catalogues → 0 sans image (+ Magic) — 2026-11-08

Voir [catalogue_sources_underexploited.md](catalogue_sources_underexploited.md) § Campagne faces → 0.

| Levier                            | Résultat                                                                                                                  |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Magic browse SQL-only             | Contrat + index ; densify Scryfall faces = suite Sync                                                                     |
| Pokémon paper-faces               | Sync en cours ; disque mid FR **10** / EN **0** / JA dirs **0** (était 69/23/1202) ; Trainers/Limitless JA en fin de Sync |
| YGO FR ScanFlip + ygoresources    | Branché ; 181 tirages FR sans image au 28/12                                                                              |
| Disney26 eBay                     | **132/132**                                                                                                               |
| naruto-card.jp                    | Blobs Chrome + install JA/疾風伝/Data                                                                                     |
| Carddass EN re-promote            | Vintage + Goat ; Drive Flare à rejouer                                                                                    |
| Carddass FR S6 + Ninja IT ns-0003 | `printed=0` / face AnimeCollection                                                                                        |

## État actuel (snapshot)

| Métrique                  | Valeur                                                              |
| ------------------------- | ------------------------------------------------------------------- |
| Providers audités         | **46**                                                              |
| Mapping `ok`              | **45** · `empty` 1 · `partial` 1 · `blocked` 1 · `error` 0          |
| Observations `enabled`    | **42** · `legacy` 0 · `unknown` 3 (adapter metadata)                |
| Health-check              | **38** modules · **0 down**                                         |
| Tests                     | **1722** passent (1726 total, 4 skipped)                            |
| Corpus barcode régression | **21** cas (jeux + livre + musique + film + JdS dont Mille Sabords) |
| Fixtures replay barcode   | **21/21**                                                           |

**Queue migration metadata** (adapter + `observationMode = unknown`) :

1. ~~`picclick` — probe listing souvent `empty` (timeout scrape)~~ **hint `blocked` + retry** (`runMappingProbe`)
2. ~~`screenscraper` — probe `empty` si quota API dépassé~~ **hint `blocked` quota/credentials** (`runMappingProbe`)
3. ~~`thegamesdb` — probe `error` sans `THEGAMESDB_API_KEY` ou quota dépassé~~ **hint `blocked` clé/quota** (`runMappingProbe`)
4. ~~`chasseauxlivres` — `obs:unknown` / `map:partial`~~ **fait** — metadata adapter + observations (`map:ok`), gate EAN page vs slug `/prix/` interne, hint FlareSolverr
5. `apriloshop` — **à rechecker via Byparr** — search PrestaShop bloquée en direct ; un 403/challenge seul ne justifie pas son retrait. Jeux vidéo couverts par Tokyo Game Story / NetGamesRetro (Chipweld retiré le 2026-12-04, hébergement suspendu).

**Hors scope adapter metadata** (probe custom seulement — normal) :
`freakxy`, `ledenicheur`, `scandex`, `smartoys`

**Providers avec adapter + observations** : inclut `chasseauxlivres`
(`obs:enabled`, `map:ok` au audit mapping), `bedetheque`, `booknode`,
tous les PrestaShop/Shopify, etc.

Commandes utiles :

```bash
pnpm providers:audit:mapping   # mapping + observation mode
pnpm providers:health          # health-check rapide
pnpm providers:runtime         # smoke fetch par provider
pnpm providers:live-audit      # audit live comparateurs
pnpm providers:boardgame-live  # smoke jeux de société
pnpm backfill:slugs            # slugs items (volumes sans zéros dans l'URL)
```

---

## Roadmap (prochaines étapes)

Items **déjà tentés** ou **bloqués** — à ne pas perdre entre les sessions.

| Priorité   | Item                                                       | État                              | Prochaine action                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ---------- | ---------------------------------------------------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ~~**P2**~~ | ~~Cluster confidence `sourceScore` + tier observations~~   | **Fait 2026-06-29**               | `barcodeClusterObservationContribution` (= `barcodeEvidenceTier × CLUSTER_CONFIDENCE.observationTierScale` + `barcodeEvidenceObservationSourceWeight`) branché dans le base score de `scoreEvidenceCluster` ; `observationTierScale: 0.01`. Leaders/platformKeys **inchangés**, seules les 6 valeurs `compile.confidenceLock.test.ts` montent (+0.06 sur cas ancrés : Ghost Recon 0.55→0.61 / 0.45→0.53 / 0.47→0.53, TMNT II Arcade 0.51→0.57 ; deux cas plafond 0.98 stables). Suite complète verte (1217). Cap `listingOnlyCap` intact (clusters listing-only restent ≤ 0.45).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ~~**P2**~~ | ~~`pickPlatformKey` tier-dominant~~                        | **Fait 2026-07-05**               | Decide-late en 2 passes (`platformPick.ts`) : pass 1 tier-agnostic (`barcodeEvidencePlatformAmbiguityWeight`) → `null` si scores proches ; pass 2 petit nudge tier (`observationTierScale: 0.05` + bonus canonique `0.22`) seulement si pass 1 tranche. Ghost Recon Classics / Island Thunder / PC consensus verrouillés dans `compile.confidenceLock.test.ts` + `platformPick.test.ts` + `observations.test.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| **P5**     | Fixtures golden-master barcode (`tests/fixtures/barcode/`) | **Fait 2026-07-02**               | **21/21** enregistrées + REPLAY déterministe (slim, PC 429 retry, iCollect platform guard, HttpReplay brotli).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| **P3**     | PicClick → eBay Browse API                                 | **Fait 2026-07-02**               | Module `ebay/` (OAuth, Browse + Catalog API, barcode multi-types) ; PicClick retiré. Sans clés eBay → no-op gracieux.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **P2**     | External-link systématique + refresh prix URL-first        | **Fait 2026-07-05**               | À chaque hit provider : `external-link` persisté (merge + write-back prix). Refresh réutilise `providerProductUrlsFromMetadataFacts` avant seek. Gate EAN retailers (Philibert/PrestaShop/Shopify/Okkazeo/CAL). Doc : [provider_external_links.md](provider_external_links.md).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| **P2**     | Titres multilingues + région utilisateur                   | **Fait 2026-06-30**               | `regionOrderForUiLocale` / `languageOrderForUiLocale` dans `preference.ts` ; cookie `preferred-locale` sync client→API ; `withRequestUiLocale` sur routes items/shelves/explore/loans ; couverture read-time via `getCoverImage(item, locale)`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| **P4**     | Wikidata / Google Books champs ciblés                      | **Fait 2026-07-02**               | Wikidata : P136/P178/P123/P856 mappés (`resolver.ts` + tests). Google Books : champs étendus (`resolver.ts` + tests). Relancer `pnpm providers:audit:mapping` après cooldown quota TheGamesDB.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| **P4**     | Provider **TricTrac** (`trictrac.net`)                     | **Abandonné 2026-07-05**          | Base FR intéressante mais **inaccessible sans auth CNRL** (toutes les routes `/api/*` → `login-silent`). Pas d’API publique, scrape déconseillé. **MyLudo** couvre le besoin metadata FR ; réouvrir seulement si TricTrac/CNRL propose un accès read-only officiel.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| **P4**     | Provider **MyLudo** (`myludo.fr`)                          | **Fait 2026-07-05 (partiel)**     | Module `boardgames` metadata : recherche titre + détail jeu (`fetch.ts`, `resolver.ts`), `external-link`, observations joueurs/durée/âge/note, `trustedRetailer`. **Barcode** : endpoint mobile existant mais résultats incohérents sans session → pas d’ancrage scan fiable ; reste metadata-only. Contact éditeur pour API officielle si besoin EAN.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| **P4**     | Provider **SensCritique** (`senscritique.com`)             | **Fait 2026-07-19 (multi-types)** | Module `senscritique/` : GraphQL GET `gql.senscritique.com`, `searchResult` + `product(id)`. Apports : note FR + votes, synopsis FR, genres FR, covers `/0/`. `requiresTitleAlignment` + guard catalogue. **Types** : games + books/comics + movies/TV + musics (`SENSCRITIQUE_UNIVERSES_BY_TYPE`). Pas d'EAN — name-search uniquement. `artists` souvent null (skip conscient).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| **P4**     | Provider **LDDb** (`lddb.com`)                             | **Fait 2026-10-05**               | Module `lddb/` : catalogues **LaserDisc / VHD / CED / D-VHS / HD-DVD** (face/dos `/cover/{prefix}/…`). UPC/EAN tente tous les catalogues ; title-search limité à l'étagère du format. Magazines = archive PDF (`magazines.lddb.com`), hors metadata titres. Anubis → FlareSolverr. Movies only, `isRealBoxCover`, `requiresTitleAlignment`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| **P4**     | Provider **CDandLP** (`cdandlp.com`)                       | **Fait 2026-10-07**               | Module `cdandlp/` : marketplace vinyl/CD + **LaserDisc**. Barcode-first (`/en/search/?q=`), jaquette vendeur `img.cdandlp.com/.../imgL/`, prix EUR, JSON-LD Product. Types `movies` (path `laser-disc` only) + `musics` (hors LD). `isRealBoxCover`, `requiresTitleAlignment`, FlareSolverr.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| **P3**     | Tranches et disques DVD / Blu-ray / livres                 | **Ouvert (partiel 2026-12-03)**   | CaseBox3D exige front+back+**spine** honnêtes ; les disques ont aussi besoin de leur face imprimée. Jeux = ScreenScraper/LaunchBox/PC. CD = MusicBrainz + Cover Art Archive (**fait 2026-10-05**) : images typées Front/Back/Spine/Medium selon chaque release ; « Back + Spine » reste un dos, seule une Spine dédiée remplit la tranche. Discogs expose une galerie non typée : primaire = face, première secondaire = dos, suivantes = galerie générique. DVDfr : recherche EAN (ou, sans EAN, titre exact au support de l'étagère, infos du film seulement) et fiche vérifiée par `gtin13`, Byparr sur blocage ; seule la face avant du boîtier est attestée. Blu-ray.com : recherche par titre via POST en lecture seule (fallback Byparr opt-in), face avant et dos quand la fiche les expose ; pas d'EAN, la première édition alignée est retenue. **Spines DVD/Blu-ray et faces de disque toujours manquantes**. Fanart.tv expose un type API `moviedisc`, mais ses conditions réservent les droits aux ayants droit et demandent leur autorisation avant réutilisation : pas d'intégration sans licence. LDDb = LaserDisc face/dos. Livres : retailers = face seule. **Ne pas** inventer une tranche synthétique. |
| **P4**     | Provider **Full Set** (`full-set.net`)                     | **Fait 2026-07-10**               | Module `fullset/` : scraping `recherche.php?q=` + fiche item (⚠️ attributs HTML sur lignes séparées). Facts : **cote médiane FR** (kind `price`, « 15,00 € (177 annonces) »), **indice de rareté** (kind `rarity` inédit, « 18/100 »), genre/année/dev/éditeur. Gate plateforme strict (`fullSetHitMatchesPlatform` via `detectPlatformKey` sur le label console — un shelf console n'adopte jamais la cote d'un autre support, plateforme irrésolue = rejet) + gate catégorie « Jeux » + title alignment. ⚠️ **Pas de jaquettes** (correction vs évaluation) : la galerie fiche contient des photos d'annonces eBay, parfois d'un autre jeu ; elles ne sont pas assez fiables pour devenir des attachments, donc facts uniquement. ⚠️ **429 agressif** sur requêtes rapprochées (ban long) → `rateLimited: true` + `mappingProbeRetry: true`.                                                                                                                                                                                                                                                                                                                                                                             |
| **P4**     | Providers livres / BD-manga FR (nationaux)                 | **Fait 2026-07-17**               | File close — ~~Decitre~~ → ~~BD Fugue~~ → ~~Babelio~~ → ~~Planète BD~~ → ~~Vivlio~~ → ~~Izneo~~ → ~~Gibert~~ → ~~Canal BD~~ → ~~Furet~~. ~~Momie~~ / ~~Eurolivre~~ abandonnés (search cassé / 429). Exclus : AbeBooks (déjà), Indigo.ca, Walt’s, Hizuku, ActuaBD, boutiques locales. Détail : [§ Providers livres FR](#providers-livres--bd-manga-fr-2026-07-16).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ~~**P1**~~ | ~~Golden-master « vide honnête »~~                         | **Fait 2026-06-29**               | `compile.honestEmpty.test.ts` : marketplace-only sans ancre + DB miss (`confrontWithDatabase` mocké `null`) ⇒ `compileResultForType` renvoie `null`, même sur consensus de 3 marketplaces (majority noise). Encode la moitié manquante de la règle produit (l'autre moitié = `confidenceLock`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

**Séries & franchises 2026-06-29** (display / recherche / regroupement) :

Deux concepts **distincts**, sourcés différemment :

- **Série** = ordinal serré, _dérivable du titre + consensus_ (≥ 2 frères même base + volumes distincts).
- **Franchise** = regroupement large type-agnostique, _jamais deviné du titre_ → **observation provider** uniquement.

| Priorité   | Item                                                        | État                          | Détail / prochaine action                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ---------- | ----------------------------------------------------------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ~~**P2**~~ | ~~Padding dynamique des volumes (affichage)~~               | **Fait 2026-06-29**           | `src/lib/title/series.ts` (`seriesDisplayTitles`, gate `MIN_SERIES_VOLUMES = 2`) câblé dans `formatShelfWithItemPrices` (route shelves) : numéros alignés sur le volume le plus large de la série (`01…10` → `001…100`), aligné-au-plus-large sans plancher. Projection **affichage** : slugs/navigation dépaddent (`slugifyItemName`), rien de stocké. `Mighty No. 9` (numéro = nom propre, pas de frère) reste intact. Tests : `series.test.ts` (stress Final Fantasy), `route.test.ts`.                                    |
| ~~**P2**~~ | ~~Recherche indifférente au marqueur/padding~~              | **Fait 2026-06-29**           | `stripVolumeMarkersKeepingNumber` (`volumeNumber.ts`) + variantes de padding numérique dans `buildTokenVariants` : `n° / # / vol. / Volume / Tome / Numéro` et `1 / 01 / 001` interchangeables, côté serveur (`buildItemSearchConditions`) **et** client (`itemMatchesSearchQuery`). Accents/casse préservés (pas de régression). Tests : `search.test.ts`, `volumeNumber.test.ts`.                                                                                                                                           |
| ~~**P3**~~ | ~~Franchise = fact typé, sourcé provider~~                  | **Fait 2026-06-29**           | `buildFranchiseFact` (`src/lib/metadata/facts/franchiseFact.ts`, `kind: "franchise"` stable, `label` localisable plus tard ; **pas** « collection » = réservé à la bibliothèque utilisateur). Sourcé IGDB (`collections`/`franchise`/`franchises`) + TMDB (`belongs_to_collection`). Rendu avec icône/teinte dédiées sur la page détail. Tests : `franchiseFact.test.ts`.                                                                                                                                                     |
| ~~**P4**~~ | ~~Franchise — autres sources~~                              | **Fait 2026-06-29 (partiel)** | **BGG** : famille préfixée `Game:` (taxonomie BGG propre, ≠ fact « Familles » hétérogène) → `buildFranchiseFact(…, "BGG")`. **Wikidata** : P179 _part of the series_ (réutilise `extractWikidataEntityIds` + `resolveWikidataLabels`) → `buildFranchiseFact(…, "wikidata")`. **Google Books reporté** : l'API n'expose pas le _nom_ de série (`seriesInfo` ne donne que `seriesId` + `bookDisplayNumber`). Tests resolver BGG + Wikidata étendus.                                                                             |
| ~~**P4**~~ | ~~Découverte « autres volumes / plus de cette franchise »~~ | **Fait 2026-06-29**           | Page détail (`[shelfId]/[itemId]`) : deux carrousels au-dessus de « Autres objets ». `seriesVolumes` = `seriesSiblings` sur les items du shelf (gate consensus, `seriesBaseKey` aligne noms paddés/dépaddés) ; `franchiseItems` = items partageant la même valeur de fact `franchise` (jamais d'heuristique titre). Items dédupliqués (chaque frère dans sa section la plus spécifique ; `otherItems` exclut les deux). Helper `RelatedItemsRow` (anti copier-coller). i18n `items.otherVolumes` / `items.moreFromFranchise`. |

**Audit principes 2026-06-29** (`go` autopilot) — constats restants à traiter :

| Priorité | Item                                          | État                | Prochaine action                                                                                                                                                                                                                                |
| -------- | --------------------------------------------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **P2**   | Dé-biaiser le merge d'enrichissement          | **Fait 2026-06-30** | `merge.ts` : `orderResultsByObservationStrength` remplace le tri `PROVIDER_METADATA_EXTENSIONS.weight` ; tie-break `pickBestRegionalTitle` via `scoreMetadataDisplayTitle` quand les rangs région sont égaux.                                   |
| **P3**   | Rétention des observations rejetées (barcode) | **Fait 2026-06-30** | `compile.ts` : listings bruit / contexte non-canonique / hors-ancre émis en observations `evidence: "reject"` + `retainForReprojection: true` via `rejectedObservationsFromProductEvidence`.                                                    |
| **P3**   | Décision cap canonique seul / DB-fallback     | **Documenté**       | Un barcode confirmé par une source canonique (ou DB-fallback honnête) est une ancre légitime — le plafond `listingOnlyCap` ne s'applique pas. Comportement voulu, encodé dans `compile.confidenceLock.test.ts` + `compile.honestEmpty.test.ts`. |

> **Provider-blindness : migration TERMINÉE** — allowlist du guard `src/core/catalog/blindnessGuard.test.ts` **vide** (0 littéral provider hors `providers/` ; liste des ids **dérivée du registry**). Docs `archive/hardcoding_audit.md` / `archive/provider_agnostic_architecture.md` / `archive/unbiased_ranking.md` rebannerisées (tableaux = historique).

**P1 providers / probes** : file migration metadata **vide** (PicClick→eBay, ScreenScraper, TheGamesDB, Apriloshop IQIT — faits). **TheGamesDB** : si audit `map:blocked`, quota API épuisé (12–20 min cooldown) — pas une régression code ; probe classée `blocked` sur message quota.

**Couvertures placeholder (2026-07-02)** : `coverPlaceholder.ts` — détection agnostique (entropie pixel + URL) ; filtrée dans `item/media.ts` et `metadata/storage.ts`.

**Hygiène 2026-07-02** (lint réparé + replay déterministe) :

| Priorité   | Item                                                 | État                | Détail / prochaine action                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ---------- | ---------------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **P1**     | Rejeu barcode : intercepteur partagé                 | **Fait 2026-07-02** | Un cycle apply/dispose `@mswjs/interceptors` par cas rendait le patch suivant silencieusement inopérant : le cas suivant partait sur le **vrai réseau** (fantastic-mr-fox échouait sur un vrai 503 Google). Un seul intercepteur par process, jamais disposé ; requête hors session → 504 déterministe. REPLAY 21 cas ≈ 0,8 s (vs ~110 s).                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| **P1**     | `pnpm lint` réparé (Next 16)                         | **Fait 2026-07-02** | `next lint` supprimé par Next 16 → `eslint .` + flat config native (`eslint-config-next/*`, plus de FlatCompat). Prettier repassé sur tout le repo ; `pnpm-lock.yaml`, `tests/fixtures` (générées) et `scratch/` exclus.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ~~**P3**~~ | ~~`no-explicit-any` sweep~~                          | **Fait 2026-07-02** | Les 129 `any` typés (payloads providers structurellement typés : SSGame, RAWG, TMDB, OMDb, JSON-LD `Record<string, unknown>` ; catches narrowés `instanceof Error` / `isAxiosError` ; nouveaux types `ExploreItem`/`ExplorePublicShelf`/`LoanRequestEntry`). Règle **repassée en `error`**. Au passage : `cardFormat` manquant du select `/api/explore` (aspect des covers silencieusement cassé), lecture morte `payload.item.metadata.id` (RefreshPanel), `ShelfWithItemCount._count` sur-promettait `user`.                                                                                                                                                                                                                                                                                                      |
| ~~**P3**~~ | ~~`no-unused-vars` sweep~~                           | **Fait 2026-07-03** | 69 imports/variables morts purgés (dont fonctions/aliases morts : `pickBestSearchHit`, `readAllTags`, `SuggestionWithPriority`, doublons omdb) ; règle en **`error`** avec conventions standard (`_`-préfixe, rest-siblings). Les 2 `<img>` délibérés (blob/zoom) documentés par disable ciblé. Restent **35 warnings react-hooks** (sweep React Compiler).                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ~~**P3**~~ | ~~React Compiler rules sweep~~                       | **Fait 2026-07-03** | 35 warnings `react-hooks` → **0** ; règles au niveau preset (`error`). Patterns appliqués : maps d'icônes statiques inline, `SortIndicator` hissé, resets « adjust state during render » (pages URL-sync, modals, image fit, caméra), tenue de livre en refs (`initializedItemId`…), Embla via `useSyncExternalStore` (dots + canScroll, fuite de listener corrigée au passage), `Date.now` sorti du memo (échéance calculée, temps évalué en effect), `form.watch` → `useWatch`/`getValues` (ItemModal, ShelfModal), deps élargies aux objets inférés. **2 disables documentés** restants : les effects d'orchestration d'ItemModal (fetches posant leur état de chargement en synchrone) — chantier « ItemModal orchestration → react-query ». Smoke UI authentifié : explore/items/shelf/détail 200 sans erreur. |
| ~~**P3**~~ | ~~ItemModal orchestration → react-query~~            | **Fait 2026-07-05** | `useItemModalMetadataMutations` pour preview/suggestions ; init par `sessionKey` (remount logique) — **0 disable `set-state-in-effect`**.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ~~**P1**~~ | ~~Double « durée » d'une même source~~               | **Fait 2026-07-03** | IGDB émettait ses durées avec `source: "How Long to Beat"` **codé en dur** (187 h ≠ vrais chiffres HLTB) : attribution corrigée (`IGDB`), arbitrage merge trait-driven (`timeToBeatSource` autoritaire écarte les durées des autres sources — l'ancien filtre par `kind` gardait la mauvaise génération), et **dédup par créneau sémantique** (principal/complétion, priorité max) dans `normalizeMetadataFacts` → les items déjà pollués s'auto-réparent à la lecture (vérifié sur 7 Days to Die : 4 facts → 2). Test : `facts.timeSlots.test.ts`.                                                                                                                                                                                                                                                                 |
| ~~**P1**~~ | ~~Scan : possédé sans code-barres invisible~~        | **Fait 2026-07-03** | `QuickScanModal` ne cherchait l'existant que par `barcodeExact` — la branche « match par titre » était **morte** (le pool ne contenait que des items à code-barres). Second pool par titre résolu (`/api/items?q=` : nom+aliases+titre metadata), fusion des candidats sans code-barres, alignement `isMetadataTitleAligned` (≥0.58) au lieu d'égalité stricte ; « Compléter » pose le code-barres scanné sur l'item existant. Vérifié : « 7 Days to Die » (sans code-barres) remonte sur le scan 711719268369.                                                                                                                                                                                                                                                                                                     |
| ~~**P1**~~ | ~~Serveur injoignable pendant les refreshs massifs~~ | **Fait 2026-07-18** | Next n’exécute plus l’enrichissement : stamp + enqueue `BackgroundWorkJob`, process dédié `pnpm worker` (`scripts/backgroundWorker.ts`, SKIP LOCKED). Compose `worker` (dev + prod). Cancel / orphan guard tiennent compte des jobs DB. Ancienne file in-process (`backgroundWorkQueue`) reste pour I/O CPU local (covers) et icollect.                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ~~**P2**~~ | ~~Priorité providers dynamique + progressive store~~ | **Fait 2026-07-19** | `providerRuntimeStats` (EMA latence / hit / cover) + cold-start via traits registry (`bookCoverPriority`, `slowScanScrape`…) ; soft timeout par provider ; merge progressif mid-batch quand cover/titre s’améliore. **Pas** d’early-stop ni blacklist. Concurrency worker défaut 4 (`WORKER_CONCURRENCY`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ~~**P1**~~ | ~~Mesure durée jobs (`lockedAt`)~~                   | **Fait 2026-07-19** | `completeBackgroundWorkJob` / fail terminal gardent `lockedAt` (clear `lockedBy` seul) → durée locked→finished mesurable.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| **P1**     | Garde-fou taille fixtures                            | **Fait 2026-07-02** | Une capture de sitemap non tronquée (362 Mo) dans un commit local bloquait le push (limite GitHub 100 Mo). Historique local **non publié** réécrit (blob purgé, arbre final identique), poussé en fast-forward ; `tests/fixtureSize.test.ts` verrouille < 25 Mo par fixture.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| **P1**     | Persistance données Docker                           | **Fait 2026-07-02** | Les uploads (`/app/public/uploads`) n'étaient montés sur aucun volume → perdus à chaque recréation du conteneur. Volumes nommés `placarr-uploads` + `placarr-cache` (index SQLite providers) ; `outputFileTracingExcludes` sort uploads/cache du standalone (cause de l'ENOSPC) ; `.dockerignore` exclut données runtime **et `.env`** (secrets hors layers). Migration : `docker cp` des uploads existants avant recréation.                                                                                                                                                                                                                                                                                                                                                                                       |

**Audit principes 2026-07-02** (revue complète du core vs `.cursor/rules/placarr-principles.mdc`) — conformes : blindness guard allowlist vide, merge d'enrichissement dé-biaisé (`orderResultsByObservationStrength`), `selectConsensusTitle` câblé dans `compile.ts`, dédup région garde la meilleure région (2 sites), édition préservée (v40), honest-empty encodé. Écarts restants :

| Priorité   | Item                                            | État                 | Détail / prochaine action                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------- | ----------------------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ~~**P2**~~ | ~~`tokenEquivalents.ts` par-produit~~           | **Fait 2026-07-02**  | Entrées par-produit supprimées ; listes réduites au dictionnaire (couleurs, `legende/legend`…). Orthographe structurelle (`normalizeEquivalentToken` : accents + consonnes doublées) ; variante sans-accents générique dans `searchVariants`. **Alignement data-driven** : `metadataTitleMatchScore` crédite tous les noms déclarés par le provider (titre + aliases + regionalTitles) — c'était le trou que la map compensait. Tests ré-encodés (Destiny via regionalTitles, honest non-match sans données). Cache **v41**. |
| ~~**P2**~~ | ~~Boosts FR résiduels `title/displayScore.ts`~~ | **Fait 2026-07-02**  | `titleLanguagePreference()` dans le module locale pilote tous les boosts depuis `languageOrder` (défaut config, locale UI au read-time via `pickBestRegionalTitle`). Plus aucun littéral de langue dans le scorer (y c. `localeCompare`, gate CJK par script, `orderFallbackNamesForLocale` qui re-hardcodait fr). Arithmétique par défaut inchangée (déterminisme barcode/storage) ; tests encodent l'inversion en locale en.                                                                                               |
| ~~**P4**~~ | ~~`ProviderInfo.weight` résiduel~~              | **Fait 2026-07-02**  | Knob **supprimé** (champ + ~34 entrées d'extensions). Iso-comportement vérifié : books n'était pas un tie (openlibrary 0.85 + canonical + première au registry — les 3 règles concordent). `nameDatabaseProviderForType` trie par `canonical`, sélections épinglées (`nameDatabaseProvider.test.ts`) ; `primaryGameCoverSource` = premier `canonical && isRealBoxCover` (ScreenScraper).                                                                                                                                     |
| ~~**P4**~~ | ~~Bump cache non fait (calibration 06-29/30)~~  | **Réglé 2026-07-02** | Le dé-hardcodage de l'équivalence de titres a déclenché le bump **v41** — couvre aussi la calibration 06-29/30 restée sans bump.                                                                                                                                                                                                                                                                                                                                                                                             |
| ~~**P3**~~ | ~~`ItemWithMetadata.metadata` type ≠ runtime~~  | **Fait 2026-07-02**  | Retypé en `MetadataResult` \| `null` (= ce que l'API sert via `presentItemFromStorage`) ; narrow `presentedMetadata` supprimé ; `AssociationModal` (mort, lisait des champs non exposés au client) retiré. tsc/build/tests verts sans autre retouche.                                                                                                                                                                                                                                                                        |

---

Règles persistantes (ex-`.cursor/rules/placarr-principles.mdc` + `placarr-testing.mdc`, perdues car non synchronisées) : reprises dans [`CLAUDE.md`](../CLAUDE.md) § Working rules — providers plug-and-play, **aucun hardcode**, data-first, KISS ; **TDD / zéro régression**, guards, `pnpm test`.

---

## Priorités ouvertes (ordre suggéré)

> **2026-07-24** — la file active est en tête du fichier
> ([§ Ouverts](#ouverts)). Les tableaux ci-dessous sont
> surtout **historique** (beaucoup de ~~Fait~~) ; ne pas les traiter comme TODO.

### P1 — Match prix / metadata (qualité continue)

| Item                                                     | État                | Détail                                                                                                                                                                                                                                                                                                           |
| -------------------------------------------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **PriceCharting MatchContext** (aliases + stem + accept) | **Fait 2026-07-19** | Sac titres partagé ; stems franchise génériques (`lookupTitles`) ; accept `allowFranchiseStem` après hit search (sous-titre régional FR/EN vs titre court PC) ; filtre guides ; cas Spider-Man 2 FR, Baten Kaitos, Pokémon Yellow.                                                                               |
| **RAWG plateforme shelf + facts**                        | **Fait 2026-07-19** | `pickRawgSearchMatch` refuse Web-only ; sanitize plateformes (drop Web si consoles), stores (drop itch.io sur cartouche), tags fangame/GameMaker sur étagère console.                                                                                                                                            |
| **PriceCharting PAL sans cote → NTSC**                   | **Fait 2026-07-19** | Pages `pal-atari-2600/…` souvent à `-` ; si `isPal` et table vide, retry NTSC (Millipede, Jr Pac-Man, Galaxian, Joust, Football…).                                                                                                                                                                               |
| **PriceCharting productName / URL**                      | **Fait 2026-07-19** | Offres PC stampent le titre fiche ; à la lecture, `sourceUrl` → titre (slug) pour filtrer une mauvaise page (ex. FIFA 2002 → `…/fifa-2002-road-to-fifa-world-cup`).                                                                                                                                              |
| **Loose sans cote cartouche**                            | **Fait 2026-07-19** | Match Atari (n° console) ; faux amis FIFA World Cup / Bond ; « Loose » dans le titre → bucket loose ; CIB en ~estimate si pas de loose observé.                                                                                                                                                                  |
| ~~ChocoBonPlan / retailers titre faible~~                | **Fait 2026-07-19** | `listingLooksLikeMerchAccessory` étendu (coque/ipod + kits `lego`/`playmobil`/`funko`/`nendoroid`) ; gate dans `isMetadataTitleAligned`, attachments, et `priceListingSharesItemIdentity`. LEGO Minecraft ne matche plus un item « Minecraft » (seuil Choco 0.42 inclus) ; un vrai set LEGO shelf reste accepté. |

### P1 — Providers / scrape

| Item                                      | Action                                                                                                        | Doc                        |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------- | -------------------------- |
| ~~**Apriloshop IQIT**~~                   | **fait** — `searchStrategy: iqit`, parse `product-miniature`, `id_product` extrait                            | `prestashop/parse.ts`      |
| ~~**Chasse aux Livres probe `empty`**~~   | **fait** — fallback FlareSolverr + hint probe                                                                 | `chasseauxlivres/fetch.ts` |
| ~~**PicClick probe timeout**~~            | **fait** — retry probe + `blocked` sur timeout scrape                                                         | `picclick/index.ts`        |
| ~~**ScreenScraper probe quota**~~         | **fait** — `blocked` si quota/credentials ; timeout 15s + retry search ; health via `jeuRecherche`            | `screenscraper/`           |
| ~~**TheGamesDB audit**~~                  | **fait** — `blocked` clé absente ou quota + `mappingProbeConfigHint`                                          | `thegamesdb/index.ts`      |
| ~~**Chasse aux Livres probe `partial`**~~ | **fait** — metadata adapter `map:ok`, observations typées ; gate EAN page vs slug interne ; hint FlareSolverr | `chasseauxlivres/`         |
| **Apriloshop**                            | **à rechecker via Byparr** — search/controller 403 côté boutique ; challenge seul ne justifie pas le retrait  | —                          |

### Naruto CCG : figer la base curée et la publier — objectif long terme

Noté le 2026-08-19, à faire **bien plus tard**, quand le catalogue sera jugé
complet. L'idée : une base Naruto CCG « finie » — tous les tirages, leurs
titres dans chaque langue, leurs données, leurs images — condensée en **un
fichier unique très compressé**, et éventuellement déposée sur **Internet
Archive**.

Ce qui la distingue du pack actuel : le pack est un état de travail qui se
reconstruit à chaque passage de scraper. Là il s'agirait d'un **instantané
curé et figé**, avec sa provenance, qui ne dépend plus d'aucun site vivant —
la moitié des sources Naruto sont des places de marché et des miroirs qui
disparaissent.

À trancher le moment venu : le format (SQLite compressé ? archive d'images
dédupliquées + index ?), ce qu'on inclut des images (originaux vs dérivés),
la licence et l'attribution des scans, et le seuil à partir duquel on décide
que « c'est complet » — aujourd'hui JA 55 %, IT 28 % en faces.

Publier sur Internet Archive est une **mise en ligne publique** : à ne lancer
que sur décision explicite, pas au fil d'un run.

### Repassage des packs de cartes — livré (2026-08-19)

Consigne : le catalogue doit être complet sur les **titres, numéros, images et
détails**, avec tout ce que chaque source donne. Trois packs repassés.

| Pack        | Ce qui manquait                                                         | Ce qui est acquis                                                                   |
| ----------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| **dbsfw**   | zéro rareté sur 3 962 tirages ; ni type, ni coût, ni texte              | `facts.json` — 1 919 fiches, nouvelle étape `--only details`, incrémentale          |
| **dbscg**   | texte des cartes, traits, ère, coûts, verso, statut tournoi, errata     | `facts.json` — 8 963 fiches bâties depuis le dépôt Masters déjà en staging          |
| **lorcana** | lore, force, volonté, encrier, taille de set, sous-types lus puis jetés | 5 colonnes `prints` + 1 `print_titles` ; encrier sur 3 241/3 241, sous-types 10 052 |

Les faits sont affichés : `dbsFwPrintFacts` et `dbsCgPrintFacts` portent
maintenant rareté, type, couleur, coûts, puissance, traits, texte, verso,
bannissement et errata. Détail des mesures, des pièges et des champs écartés
dans `archive/card_pack_contract.md`.

**Scellé japonais — fait le 2026-08-19.** Les trente sorties de
`cardcheckbox-jp.json` sont au catalogue : **41 → 70 SKU**, JA **2 → 31**. Le
blocage n'était pas la connaissance mais le visuel — l'ingest sautait tout SKU
sans packshot. Le drapeau `attested` laisse entrer une sortie attestée par un
relevé curé, sans image ; **3** restent dans ce cas (絵巻 弐, ラムネ菓子,
スペシャルファイリングシート Vジャンプ), toutes avec leur date de sortie.

**Le dos des scellés — fait le 2026-08-19.** `imageBack` sur le modèle produit,
rôle `back` promu comme `art` et `logo`. Un seul SKU en porte un : les boutiques
ne photographient que la face avant.

**Reste ouvert** : (1) joindre `facts-ja.json` aux fiches Naruto ; (2) rafraîchir
le dépôt Masters, arrêté avant BT30 — 403 tirages sans faits ; (3) packshots pour
les 3 sorties JP attestées sans visuel (inserts / confiserie — pas inventer).

### Providers livres / BD-manga FR (2026-07-16)

Critère : **catalogue national / large**, pas une boutique de quartier. Déjà en place : Booknode, Bedetheque, BDovore, BDphile, Chasse aux livres, Google Books, OpenLibrary, AbeBooks.

| Ordre | Provider          | Site              | Rôle attendu                                                                                                                                                                                                                        | État                                                                                                                                                                                                                                                                                      |
| ----- | ----------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | **Decitre**       | `decitre.fr`      | Retailer national — ISBN → résumé, auteurs, éditeur, pages, couverture, prix                                                                                                                                                        | **Fait 2026-07-16** — module `decitre/` (JSON-LD Book + attributs, FlareSolverr)                                                                                                                                                                                                          |
| 2     | **BD Fugue**      | `bdfugue.com`     | Spécialiste BD/manga national — ISBN, stock, prix                                                                                                                                                                                   | **Fait 2026-07-16** — module `bdfugue/` (Magento JSON-LD + attributs, FlareSolverr)                                                                                                                                                                                                       |
| 3     | **Babelio**       | `babelio.com`     | Catalogue social FR — notes, tags, résumé, covers (scrape anti-bot / cookie)                                                                                                                                                        | **Fait 2026-07-17** — module `babelio/` (AJAX `/aj_recherche.php` + fiche ; ISBN = evidence only). **Refonte du site constatée le 2026-12-18** : fiche en JSON-LD `Book` + tableau `biblio-table`, recherche en grille `.lv-item` ; lecteur réparé, ancienne mise en page gardée en repli |
| 4     | **Planète BD**    | `planetebd.com`   | Critiques / notes BD-manga (pas un stock magasin)                                                                                                                                                                                   | **Fait 2026-07-17** — module `planetebd/` (mot-clef + fiche album). **Refonte du site (Nuxt) constatée le 2026-12-18** : recherche sur `/recherche.html`, fiche en JSON-LD `Book` ; lecteur réparé, ancienne mise en page gardée en repli                                                 |
| 5     | **Vivlio**        | `shop.vivlio.com` | Boutique ebook FR — JSON-LD Product/Book riche (ISBN, auteur, éditeur, série/collection, cover `cdn.vivlio.com`), **sans Cloudflare** sur le shop. ⚠️ Éditions **numériques** : l’ISBN ebook peut différer du print scanné en rayon | **Fait 2026-07-17** — module `vivlio/` (`?search=` + JSON-LD ; ISBN evidence only)                                                                                                                                                                                                        |
| 6     | **Izneo**         | `izneo.com`       | Plateforme BD/manga numérique — titres, séries, covers                                                                                                                                                                              | **Fait 2026-07-17** — module `izneo/` (API web search/v2 + volumes + album)                                                                                                                                                                                                               |
| 7     | **Gibert**        | `gibert.com`      | Chaîne livres nationale neuf/occasion — ISBN + prix                                                                                                                                                                                 | **Fait 2026-07-17** — module `gibert/` (Magento + FlareSolverr)                                                                                                                                                                                                                           |
| 8     | **Canal BD**      | `canalbd.net`     | Portail réseau librairies BD — ISBN BD, série, offres multi-librairies                                                                                                                                                              | **Fait 2026-07-17** — module `canalbd/` (recherche + fiche + HTMX offers)                                                                                                                                                                                                                 |
| 9     | **Furet du Nord** | `furet.com`       | Chaîne livres Nord (stack Decitre / di-static) — ISBN + prix                                                                                                                                                                        | **Fait 2026-07-17** — module `furet/` (`/rechercher/result` + FlareSolverr)                                                                                                                                                                                                               |

**Secondaire abandonné** (2026-07-17) :

- **Momie** (`momie.fr`) — BD/manga niche ; recherche serveur cassée (POST `/transformsearch` → homepage) ; slug requis pour `/product/show/{isbn}/{slug}` → pas de découverte ISBN.
- **Eurolivre** (`eurolivre.fr`) — méta-recherche ISBN qui chevauche CAL/AbeBooks ; **HTTP 429** dès la première fiche, payload vide.

**Exclus** : librairies locales (Comptoir du rêve, Garganmots, Mouette à la page, Carnet à spirales, Tours & Détours, Gérard…), Hizuku (Réunion), Walt’s Comic Shop (US), Indigo.ca, ActuaBD (média), AbeBooks (déjà intégré).

Chaque entrée = module `providers/<id>/` + registry + tests + `pnpm providers:audit:mapping` (checklist [provider_integration_checklist.md](provider_integration_checklist.md)).

### P2 — Ranking sans biais (gros chantier)

Voir [archive/unbiased_ranking.md](archive/unbiased_ranking.md) et [archive/word_list_audit.md](archive/word_list_audit.md).

1. Modèle d'observations complet (déjà amorcé — généraliser ranking images + facts)
2. Migrer le **chemin barcode** (`compile.ts`) vers observations — **fait** (2026-07-05) : observations persistées + `selectConsensusTitle` ; ranks titre/image ; cluster `sourceScore` + tier (`observationTierScale: 0.01`) ; platform pick decide-late 2 passes (tier nudge pass 2 only).
3. Dé-bias attachment : `isRealBoxCoverSource` via flags stampés server-side — **fait** ; spec historique dans [debias_attachment_display_score.md](archive/debias_attachment_display_score.md)
4. Titres multilingues + ordre région = préférence utilisateur — **fait 2026-06-30** ([§ D](#d-display-language-region-order))

### P3 — Provider-blind core

Guard : `src/core/catalog/blindnessGuard.test.ts` — **allowlist vide** ; `PROVIDER_TERMS` sync registry (`src/` + `scripts/`).

Prochaines cibles optionnelles :

- P1 ~~**Apriloshop IQIT**~~ — fait
- P2 barcode observations (`compile.ts`) — cluster confidence `sourceScore` + tier ([Roadmap](#roadmap-prochaines-étapes))

### P4 — Exploitation champs provider _(clos 2026-07-05 — maintenance opportuniste)_

Champs ciblés livrés (Wikidata, Google Books, RAWG clips, MyLudo). Ne pas chasser le compte `unused` brut.

| Provider    | unused | Piste                                                      |
| ----------- | ------ | ---------------------------------------------------------- |
| wikidata    | ~11    | Champs ciblés **faits** ; reste = variantes langue (bruit) |
| googlebooks | 9      | Repasser mapping si régression suspectée (optionnel)       |
| rawg        | ~7     | ~~`clip` gameplay~~ **fait 2026-07-05** ; reste bruit      |

**Providers communautaires FR** :

| Provider     | Type visé                                          | Statut                                                                                      |
| ------------ | -------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| trictrac     | metadata FR (rating, EAN, avis)                    | **Abandonné** — auth CNRL obligatoire ; MyLudo suffit pour metadata FR                      |
| myludo       | metadata FR (+ barcode si API OK)                  | **Fait partiel** — module metadata titre ; barcode non fiable sans session API              |
| senscritique | metadata FR multi-types (note, titre FR, synopsis) | **Fait 2026-07-19** — games + books + movies + musics                                       |
| full-set     | rareté + cote médiane FR (jeux rétro)              | **Fait 2026-07-10** — facts only (pas de jaquette exploitable), rate-limited (voir Roadmap) |

Ne pas chasser le compte `unused` brut — voir note audit 2026-06-23 dans l'historique.

#### P2-audit — Couplage nommage locale _(fait 2026-07-05)_

- `BGG_LANGUAGE_ROLE_MAP` / `mapBggLanguageToAttachmentRole` → `LANGUAGE_NAME_TO_ATTACHMENT_ROLE` / `mapLanguageNameToAttachmentRole` (`preference.ts`) — logique générique langue → rôle attachment, plus de nom provider dans le core.

### P5 — Qualité / tests

- ~~**Corpus barcode multi-types**~~ — **fait** : livre `9780140328721`, musique `0724384960650`, film `7321906123457`, JdS `3558380126133` + `3421272109517` (Mille Sabords, scan sans type)
- ~~**Fixtures replay** (`resolver.fresh.test.ts`)~~ — **fait 2026-07-02** : **21/21** enregistrées (`pnpm test:record:all`, un process par cas) ; rejeu déterministe via intercepteur partagé (`tests/helpers/httpReplay.ts`).
- ~~**Pricing manga** — lots/bundles filtrés ; mauvais volume PicClick quand seules annonces hors-sujet~~ **fait** (`priceListingVolumeConflictsWithItem`)

### P6 — Architecture core _(fait 2026-07-05)_

Réorganisation **`src/core/`** en 5 piliers (`identify`, `enrich`, `collect`, `commerce`, `catalog`) + coalescing modules couplés. Voir [core_architecture.md](core_architecture.md). Scripts de migration one-shot supprimés.

| Priorité   | Item                                        | État                          | Détail                                                                                 |
| ---------- | ------------------------------------------- | ----------------------------- | -------------------------------------------------------------------------------------- |
| ~~**P3**~~ | ~~Découper `enrich/storage.ts`~~            | **Fait 2026-07-24**           | Orchestrateur + leaves media (gallery / cover-hero / item sync) ; re-exports inchangés |
| ~~**P3**~~ | ~~DRY titres identify ↔ enrich~~            | **Fait 2026-07-19 (partiel)** | `normalizeForTokens` → `enrich/titles/normalize.ts` ; matchers volontairement séparés. |
| ~~**P4**~~ | ~~`platformSources.ts` → data file~~        | **Fait 2026-07-19**           | Snapshots SS/LB → `platforms/data/*.json`.                                             |
| ~~**P2**~~ | ~~Imports core → `@/providers/icollect/*`~~ | **Fait 2026-07-19**           | Traits stampés ; allowlist blindness vide.                                             |

~~Réorganiser `src/lib/` en sous-dossiers thématiques~~ **fait 2026-06-28** puis **big-bang → core** 2026-07-05.

### Audit fonctionnement _(clos 2026-07-05 — maintenance opportuniste)_

Numérotation = celle de [audit_fonctionnement.md](archive/audit_fonctionnement.md) (≠ P1–P6 ci-dessus). Vérif standard pour chaque : `pnpm test` vert + `pnpm build` vert + `pnpm exec eslint <fichiers>`.

#### KISS-1 — Découper `storage.ts` _(fait 2026-07-24 — orchestrateur ~412 L)_

- Extractions historiques (2026-07-04) : `imageAssets` / `imageUrls` / `dbMapping` / `imageDownload`.
- Extractions SSOT (2026-07-24) : `croppedCoverSync`, `attachmentLocalization`, `metadataCoverBootstrap`, puis stages `storeMetadata` → `prepareMetadataGallery` / `resolveMetadataCoverHero` / `syncItemAfterMetadataStore`.
- `storage.ts` reste la façade publique (re-exports) + orchestration persist / evidence / deferred localize.

#### KISS-2 — Alléger `fetch.ts` _(partiel — coalesce 2026-07-05 → ~2300 L dans `enrich/fetch.ts`)_

- **État 2026-07-04** : le constat « 2 couches / import circulaire » a été résolu par une solution **plus simple** que le plan gating+gameStrategy : comme **aucun** helper n'appelle `fetchMetadata`, tous les helpers de gating/shaping (les 28 + le cap concurrence) partent dans **un seul** `services/metadata/metadataFetchGating.ts`, sans cycle. `fetch.ts` ne garde que l'orchestrateur `fetchMetadata`/`fetchMetadataByType` (importe les 21 helpers qu'il utilise ; les 9 autres restent internes au module). Imports orphelins élagués des deux côtés. Comportement inchangé (`63a4a74`). 1555 tests ✅ · build ✅.

#### KISS-3 — Alléger `merge.ts` _(fusionné dans `enrich/fetch.ts` — 2026-07-05)_

- **État 2026-07-04** : le cluster de ranking par observations (meilleur titre/facts/cover depuis les observations typées) + le type `ProviderMetadataInput` partent dans `services/metadata/mergeObservationRanking.ts` (aucun appel retour à `mergeMetadata` → pas de cycle). `merge.ts` importe les 6 symboles utilisés + re-exporte l'ancienne surface publique. Comportement inchangé (`7428e93`). 1555 tests ✅ · build ✅.
- **Reste** : `merge.ts` (455 l.) = `mergeMetadata` orchestrateur + helpers cover/book — cohérent, à laisser.

#### ~~AUDIO-1~~ — Détection audio GS1 _(différé 2026-07-24)_

- **État 2026-07-05** : préfixes audio heuristiques (`602`, `498`, `45`…) **supprimés** — pas fiables. Seul **Bookland 978/979** conservé (`BOOK_BARCODE_PREFIX`, test `scoring.prefix.test.ts`). Typage musique = **signal spécialiste registry** (Discogs/MusicBrainz/Deezer) + `compile.typeSelection.test.ts`.
- **Pourquoi pas de « table GS1 audio »** : Bookland est une plage GS1 produit pour les livres ; la musique utilise des _company prefixes_ ordinaires. Une table serait une allowlist label/distributeur (recherche + risque FP), pas un standard type-range.
- **Différé** : ne pas réintroduire de regex prefix sans allowlist prouvée (ex. Universal `602…` / Daft Punk `0724…` hit ; Nintendo / Ghost Recon miss) + goldens untyped + bump cache si sélection change.

#### ~~WORDLIST-1~~ — Sous-titres produit dans `tokenEquivalents` _(fait 2026-07-05)_

- **Fait** : groupes AC III (`birth of a new world`) et Star Wars (`the american saga`) retirés de `TITLE_PHRASE_EQUIVALENT_GROUPS` ; seul `movie video game` (descripteur catégorie) reste.
- **Cross-langue** : `regionalTitles` / aliases providers via `metadataTitleMatchScore` + fragments structurels (`buildSeparatorTitleVariants`) — tests `titleMatching.test.ts`, `searchVariants.test.ts`.
- **Providers** : ScreenScraper mappe tous les `noms` régionaux ; même modèle que le cas Destiny déjà encodé.

#### ~~POLL-1~~ — Poll idle de `BackgroundJobsMenu` _(nit perf mineur)_

- **Fait 2026-07-05** : `refetchInterval` = `false` quand `count === 0` (plus de poll 10 s au repos). Poll 2,5 s uniquement pendant des jobs actifs. Invalidation existante depuis la page item (`shelves/.../[itemId]/page.tsx`) suffit pour afficher le menu au démarrage d'un refresh.

#### CONFIG-1 — Self-declaration providers _(fait 2026-07-05)_

- **`registry.ts`** = manifeste seul (import + ligne dans `PROVIDER_MODULES`) — **seul fichier à éditer pour ajouter un provider**.
- **`catalog.ts`** = découverte générique (`discoverProviderModules`, `providersForType`, `capabilityCoverage`, …) ; le core importe `@/core/catalog/catalog`.
- Chaque module auto-déclare `info` (types, capabilities, traits metadata).

---

## Terminé / vérifié (ne pas rouvrir sans raison)

- **Observation migration metadata** : 36/38 adapters en `enabled` (schema `metadata-observations/v1`)
- **Factory PrestaShop/Shopify** : `scrapeCatalogModuleFactory` partagé
- **Apriloshop** : migré vers config PrestaShop (connecteur bespoke supprimé) — search toujours vide
- **Game lookup timeout** : ScreenScraper / PC gated sans signal plateforme (2026-06-22)
- **`confrontWithDatabase`** : provider-blind via trait `nameDatabase` (2026-06-23)
- **Merge covers** : traits `digitalStorefrontArt` / `canonicalCover` (steam/discogs)
- **`providerRegistry.isProviderConfigured`** : special-cases retirés
- **Multi-sample mapping probe** : `additionalSamples` + union clés (2026-06-23)
- **Provider health** : `pnpm providers:health` + scripts runtime/live documentés (2026-06-27)
- **Ludifolie observations** : sample Mille Sabords ajouté → `obs:enabled` (2026-06-27)
- **Metadata adapters** : `metadataResolvers.ts` supprimé — map unique dans `providerBootstrap.ts` (**fait 2026-06-27**)
- **Game barcode enrich** : `contributeGameBarcodeEnrichment` (**fait 2026-06-27**)
- **Lib/services split** : domain modules `lib/*`, `services/provider|metadata|pricing|barcode` (**fait 2026-06-28**)
- **Pricing card ↔ fiche** : `resolveItemDisplayPrices` / `summarizeShelfItemPrices` unifiés, filtres lots manga, sync cache étagère (**fait 2026-06-28**)
- **Barcode consensus title** : colonne structurée + compile observations (**fait 2026-06-28**)
- **Retailer barcode guards** : Philibert trust EAN confirmé ; PrestaShop exige alignement titre ; couvertures retail filtrées par plateforme/suite (**fait 2026-06-28**)
- **Booknode covers** : téléchargement `/full/` JPEG + préférence merge sur OpenLibrary (**fait 2026-06-28**)
- **Client bundle** : `item/media` ne tire plus la registry providers (`node:sqlite` webpack) (**fait 2026-06-29**)
- **Apriloshop IQIT** : `searchStrategy: iqit` + parse miniatures + `id_product` (**fait 2026-06-29**)
- **Corpus barcode multi-types** : 22 cas dont Mille Sabords scan sans type (**fait 2026-06-29**)
- **Chasse aux Livres FlareSolverr** : fallback scrape + hint probe (**fait 2026-06-29**)
- **Pricing volume mismatch** : rejette agrégats PicClick n°183 sur item n°07 (**fait 2026-06-29**)
- **PicClick / ScreenScraper probes** : hints `blocked` actionnables (timeout, quota, credentials) (**fait 2026-06-29**)
- **TheGamesDB probe quota** : `blocked` si cooldown quota actif (**fait 2026-06-29**)
- **ScreenScraper resilience** : timeout 15s, retry search foreground, health `jeuRecherche` (**fait 2026-06-29**)
- **Barcode platform pick** : `pickPlatformKeyFromEvidence` via `barcodeEvidenceObservationSourceWeight` (**fait 2026-06-29**)

### Audit fonctionnement (2026-07-04) — voir [audit_fonctionnement.md](archive/audit_fonctionnement.md)

- **Cartographie + audit complet** : `docs/archive/audit_fonctionnement.md` (diagramme Mermaid 2 plans identification/enrichissement, 5 logiques uniques vérifiées provider-blind, constats classés P1–P6) (**fait 2026-07-04**)
- **Dead code sweep** : 27 fichiers morts supprimés — 3 composants (`ItemCarousel`, `ShelfBadge`, `BulkSeriesModal`), `lib/api/user.ts`, **16 barrels `index.ts` jamais importés en dossier**, 7 primitives UI shadcn (`alert-dialog`/`breadcrumb`/`pagination`/`popover`/`scroll-area`/`separator`/`table`) + 2 fns `@deprecated`. Vérifié par scan d'imports repo-wide (alias+relatif+dynamique+JSX) (**fait 2026-07-04**, `8b02366`)
- **Build préexistant réparé** : la branche était **déjà rouge** avant le nettoyage — 3 erreurs de type sans lien (`attachmentDisplayScore` trait `isGameMediaGallerySource` absent du type ; `coverPlaceholder.server` namespace `sharp` ; `metadataPriceFallback` champs `BarcodePricesResult` manquants) corrigées (**fait 2026-07-04**, `8b02366`)
- **Music word-list → signal registry** : helper `detectBoardGameSpecialistSignal` généralisé en `detectSpecialistSignal(result, labels)` (partagé board-game + musique) ; `TYPE_SCORE.musicSpecialistSignal { musics:+0.35, games:-0.3 }` ; word-list `orchestra|soundtrack|ost|album|cd` **supprimée** ; test `compile.typeSelection` ; `BARCODE_CACHE_VERSION` v42 (**fait 2026-07-04**, `3b83e6a`)
- **`detectVideoGameSignal` câblé** (vrai bug) : signal défini + testé au niveau `scoreTypeCandidate` (régression Ghost Recon) mais **jamais passé** par `resolveBarcode` → fix jeu-vidéo→pas-musique **inactif en prod**. Câblé ; cache v43 (**fait 2026-07-04**, `92f61a6`)
- **Préfixes audio co-localisés** : les 2 regex divergents (`scoring.AUDIO_BARCODE_PREFIX` vs local resolver) réunis dans `evidence/scoring.ts` (`AUDIO_BARCODE_PREFIX` + `AUDIO_LIKE_GAME_SUPPRESSION_PREFIX`), divergence documentée comme intentionnelle (buts opposés). 0 changement de comportement (**fait 2026-07-04**, `d9bdddc`)
- **Literals/dedup core** : préfixe audio dupliqué → 1 const ; `steamdb`/`pcgamingwiki` label repliés sur `PC_SPECIFIC_FACT_SOURCE_KEYS` ; literal mort `"BGG (Bayes)"` supprimé (aucun fact ne le porte — BGG émet `label:"BoardGameGeek"`) ; ligne « FIXED » inexacte de `word_list_audit.md` corrigée (**fait 2026-07-04**, `8825672` + `c8c6cd5`)

---

## Références détaillées (historique)

Les sections ci-dessous gardent le contexte des décisions. Pour le travail du jour, utiliser **Priorités ouvertes** + **État actuel** ci-dessus.

### Unbiased, data-first field ranking

Date: 2026-06-22 · Design : [unbiased_ranking.md](archive/unbiased_ranking.md)

Proof-of-concept fait : signal type dérivé, Okkazeo, ancre marketplace, ranking titres par observations dans `metadataMerge.ts`.

### Provider migration factory

Boucle : resolver observations → tests contrat → `pnpm providers:audit:mapping` → health → checklist.

Waves A–D : largement couvertes ; ajouts récents `bedetheque`, `booknode` hors liste d'origine.

### Provider-blind core

[provider_agnostic_architecture.md](archive/provider_agnostic_architecture.md) §0 · Guard `src/core/catalog/blindnessGuard.test.ts`.

### Observation migration & exploitation

Dashboard : `pnpm providers:audit:mapping`.

État 2026-06-27 : voir tableau **État actuel**. Consommation observations : titres en merge ; barcode encore `sourceWeight` legacy.

### Apriloshop

Site sur **IQIT Search** ; AJAX PrestaShop natif renvoie `products: 0`.

**Fait** : config PrestaShop, factory agnostique, `collectRetailerBarcodeHits` générique.

**Reste** : ~~`searchStrategy: iqit`~~ fait ; vérifier index barcode IQIT en prod si résolution EAN échoue encore (enrichissement page produit).

Pas d'autre boutique PrestaShop IQIT à migrer ; Apriloshop reste à rechecker via Byparr (search 403 en direct). Chipweld était la référence IQIT jeux (retiré le 2026-12-04, hébergement suspendu) ; la stratégie `iqit` reste couverte par `prestashop/fetch.test.ts`.

### Open studies

#### A. Two-phase vs decide-late

**Décision : keep decide-late** pour le scan barcode sans type.

#### B. Game-DB fan-out

**Fait 2026-06-22** — `gameLookup.ts` gated.

#### C. confrontWithDatabase echo

**Fait 2026-06-22/23** — `null` on miss ; provider-blind `nameDatabase`.

#### D. Display-language region order

`LOCALE_REGION_ORDER` est dérivé de la préférence UI (`fr` → PAL-first, `en` → US-first) via `regionOrderForUiLocale` ; cookie `preferred-locale` + `Accept-Language` côté API.

#### E. Provider health script

**Fait 2026-06-27** — `pnpm providers:health` dans `package.json`. BGG token lu lazily au `run()`.

#### F. Multi-type barcode regression corpus

**Fait 2026-06-29** — `DEFAULT_BARCODE_REGRESSION_CASES` couvre jeux (Wii/Xbox), livre, musique, film, JdS (Catan + Mille Sabords sans type). Voir `TESTING.md` pour `pnpm test:record` / `test:record:all`.

**Fixtures HTTP replay** : **21/21** enregistrées au 2026-07-02 (`pnpm test:record:all`, un process vitest par cas). Rejeu déterministe via intercepteur partagé (`tests/helpers/httpReplay.ts`).

#### I. Cluster confidence calibration (barcode P2)

**Fait** (voir Roadmap « Cluster confidence `sourceScore` + tier ») —
`barcodeClusterObservationContribution` + `observationTierScale: 0.01` dans
`scoring.ts` / `compile.ts`. Ne pas rouvrir sans recalibrer `compile.confidenceLock.test.ts`.

#### G. Observation contract TypeScript

Amorcé : `MetadataObservation`, Okkazeo premier émetteur ; généralisé depuis à la plupart des adapters.

#### H. Video-game platform catalog DRY

**Fait** — `videoGamePlatformSources.ts` + `videoGamePlatforms.ts`, pas d'appel live au scan.

### LaunchBox

Garder seulement si index local prébuild ; pas de download/extract au scan. **Fait 2026-07-24** — admin Local indexes / worker catalog ; scan ouvre SQLite existant seulement. **FTS measure 2026-07-24** — `tsx src/providers/launchbox/benchFts.ts` (p50/p95 ; soft keep si p95 ≤ 100ms) + budget unit `LAUNCHBOX_FTS_MATCH_PLAN_BUDGET`.

---

## Scellés — recherche intensive (2026-09-20)

### Spike PokéCardex prix

**Verdict : pas dumpable** pour un provider de cotes. Les fiches `/carte/{id}`
embarquent `window.__INITIAL_DATA_ENCRYPTED__` (AES-CBC côté client) ; pas d’API
JSON publique ; Cloudflare sur `/api/*`. PokéCardex reste **faces only**
(`art.pokecardex.jpg`, McDo). Prix Pokémon = **TCGdex** (Cardmarket EUR +
TCGPlayer). BetterPokecardex : aucune trace dans le repo.

Option ultérieure (hors spike) : module `pkmmarket` depuis le dump liste
`data/pokemon/pkmcards-fr.json` (~90 % tuiles déjà `price`) — même schéma que
`opemarket` / `dbsmarket`. **Ne pas** scraper PokéCardex pour les cotes.

### Couverture dumps *cards.fr (mesure tile.price)

| Dump           | Module     | ~% prix                    |
| -------------- | ---------- | -------------------------- |
| opecards-fr    | opemarket  | ~96 %                      |
| ygocards-fr    | ygomarket  | ~98 %                      |
| dbscards-fr/en | dbsmarket  | ~89–91 %                   |
| mtgcards-fr    | mtgmarket  | ~73 %                      |
| pkmcards-fr    | faces only | ~90 % (pas de module prix) |

### Packs sans `products-index`

| Pack                   | Verdict                                                                                      |
| ---------------------- | -------------------------------------------------------------------------------------------- |
| `dragonball/heroes`    | **Ingesté** (EBP1–4 + Selection + BOX + Namek) via `dbh/sealed.ts`                           |
| `naruto/data-carddass` | Arcade only — pas de retail scellé attesté ; UI `hasSealedProducts: false`                   |
| `leclerc/*`            | Album + pochette (+ display stub) seedés ; `hasSealedProducts: true` — Sync étape `products` |

## Liens

- [provider_integration_checklist.md](provider_integration_checklist.md)
- [provider_agnostic_architecture.md](archive/provider_agnostic_architecture.md)
- [barcode_consensus_refactor.md](archive/barcode_consensus_refactor.md)
- [archive/hardcoding_audit.md](archive/hardcoding_audit.md)
- [card_pack_contract.md](archive/card_pack_contract.md)
- [structure_vs_tako.md](archive/structure_vs_tako.md)
- [autonomy_audit.md](archive/autonomy_audit.md)
- [collection_checklist.md](collection_checklist.md)
- [sealed_product_contents.md](sealed_product_contents.md)
