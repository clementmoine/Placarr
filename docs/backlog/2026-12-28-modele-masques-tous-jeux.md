# Un modèle de masques pour tous les jeux (2026-12-28)

But, demandé par le propriétaire : **un modèle qui sait refaire les masques connus, en créer pour
des cartes qui n'en ont pas, et pour des jeux qui n'en ont jamais eu** (Leclerc, Naruto CCG et
Carddass, Lamincards, Mickey de Lorcana…), avec **toutes les couches** nécessaires pour poser un
foil. Suite de [2026-12-26-masques-foil-automatiques.md](2026-12-26-masques-foil-automatiques.md).

## Règle : la carte entière (28 décembre)

Demande du propriétaire : **le modèle reçoit la carte entière et rend le masque de la carte entière.
Un modèle qui ne traite que l'illustration n'a pas d'intérêt** et ne sera pas publié.

Jusque-là, la silhouette s'apprenait sur la seule fenêtre de l'illustration, et l'entraînement à sept
couches gardait ces morceaux pour un tiers de ses exemples, puis recoupait au hasard les cartes
entières. Il est abandonné. Son épreuve du jeu caché était mauvaise : sur Fusion World, jamais montré,
texte 8 %, cadre 0,5 %, dessin 56 %.

Nouvel entraînement, **un seul modèle et quatorze plaques** rendues ensemble (`train8.py`, 8 000 étapes, environ 11 h ;
`train7.py`, sans les aides décrites plus bas, arrêté à 200 étapes). Une carte enseigne d'un coup toutes les plaques que sa source atteste, et rien sur les
autres. Les plaques rares sont tirées plus souvent que leur nombre.

| Plaque                       | Jeu qui l'enseigne, en cartes entières                                |
| ---------------------------- | --------------------------------------------------------------------- |
| Masque principal, dosé       | Pokémon 15 263, Lorcana 7 206, Magic 4 004, Fusion World 391          |
| Reverse à motif              | Pokémon 18 507 (`mask-ph`)                                            |
| Reverse unie                 | Pokémon 520 (`mask-sph`, identique à `mask-mph`)                      |
| Relief                       | Pokémon 6 180 (`etch`)                                                |
| Texte, cadre, dessin         | Fusion World 4 784, cartes fabriquées ; dessin seul : Yu-Gi-Oh! 3 459 |
| Personnage détouré           | Pokémon 7 204, Lorcana 897, Fusion World 292 (`mask-field`)           |
| Vernis                       | Lorcana 720 (canal bleu de `varnish_mask`)                            |
| Lignes de foil, trois canaux | Fusion World 1 227 (`mask-foil`)                                      |
| Contour lumineux             | Fusion World 318 (`mask-alpha`)                                       |
| Filigrane (« SAMPLE »)       | faux filigranes posés sur les cartes d'entraînement                   |

**Pas appris, et pourquoi** :

- Second vernis Lorcana : deux cartes seulement (`13-244`, `13-245`).
- `mask-ef-00` à `04` de Fusion World : ce sont des cartes de mouvement pour les animations. Un même numéro
  porte un contour sur une carte, des bulles ou un dégradé sur une autre : l'image ne permet pas de les deviner.
- Yu-Gi-Oh! : aucun masque d'éditeur. Seule la fenêtre d'illustration est apprise : nos cadres tombent à
  0,7 point près sur ceux de Master Duel. Les zones de foil restent calculées par rareté.
- Dragon Ball Masters, Bleach, Naruto, Kayou, Leclerc, Lamincards : aucun masque officiel. Le modèle doit
  s'en sortir avec ce que les autres jeux lui ont appris.

- Rien n'est coupé : une carte sur quatre reçoit un petit bord, comme un scan mal cadré.
- La note compare le masque entier, dosage compris. Repère à battre : le masque moyen du jeu, obtenu
  sans regarder la carte (Pokémon 43 %, reverse 68 %, relief 54 %, Lorcana 43 %, Magic 60 %).
- **Jamais montrés, pour juger** : les 117 DON!! de One Piece (12 notées à chaque contrôle), les couples Heroes
  et Mythos, les 10 vitrines Magic mesurées.
- La zone du vernis suffit : son relief se recalcule depuis le bord de la zone.

## Un traitement par cas (étude du 28 décembre)

Une carte isolée d'un jeu inconnu est difficile à lire. Comparée aux autres cartes du même jeu, son cadre
ressort presque seul. Le modèle reçoit donc la carte entière **et ce qu'on sait déjà de son jeu**, par deux aides
facultatives :

- **le gabarit** : la carte médiane d'une même mise en page, et ce qui varie d'une carte à l'autre. Aucun masque
  n'est nécessaire, donc c'est possible pour tout jeu dont on a au moins six cartes semblables ;
- **un exemple** : une autre carte du jeu avec ses plaques connues.

À l'entraînement, le gabarit est caché trois fois sur dix, l'exemple six fois sur dix et le nom du jeu près
d'une fois sur deux, pour que le modèle sache aussi s'en passer.

| Cas                                   | Ce qu'on fait                                        | Mesuré                                                                                                         |
| ------------------------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Le masque officiel existe             | On le garde, le modèle n'intervient pas              | –                                                                                                              |
| Même illustration sur une autre carte | Reprendre la plaque officielle de cette illustration | Accord médian : Pokémon 100 % (293 paires), Fusion World 100 (47), Lorcana 98,4 (12) ; au pire 85,7 en Pokémon |
| Image inconnue, jeu connu             | Carte, gabarit, exemple du même jeu                  | À mesurer                                                                                                      |
| Jeu inconnu, quelques masques         | Pareil : ces masques servent d'exemples              | À mesurer sur les 12 DON!! de contrôle                                                                         |
| Jeu inconnu, aucun masque             | Carte et gabarit                                     | Gabarit seul : cadre de Fusion World juste à 76 % en moyenne ; ancien modèle : 0,5 %                           |
| Jeu inconnu, une seule carte          | Carte seule, style « inconnu »                       | À mesurer, le cas le plus dur                                                                                  |

La reprise ne vaut que pour une image presque identique (écart d'empreinte 0 à 12). Entre 41 et 55, l'accord
tombe à 84 %, et 67,6 au pire : ce n'est plus la même illustration. Elle reprend la zone, pas le texte, qui
change avec la langue. **Elle n'est pas encore écrite dans le projet.**

**Gabarits calculés : 565.** Part des cartes qui en ont un : Yu-Gi-Oh! 89 à 99 %, Magic 82, Pokémon 71, Fusion
World 52 à 57, Lorcana 35 à 38, DON!! 26. Les autres cartes n'ont pas assez de voisines semblables, souvent parce
que l'illustration couvre toute la carte.

**À l'œil, sur les jeux sans masque**, le cadre trouvé par comparaison est net sur Yu-Gi-Oh! et Carddass français,
bon sur Mythos, One Piece et Ninja Ranks, partiel sur Bleach, faible sur Dragon Ball Masters (pleine illustration).
Un « SAMPLE » présent sur toutes les cartes passe pour du cadre : d'où la plaque « filigrane ».

**Notes à chaque contrôle** : une par plaque et par jeu, dans trois situations : carte seule, avec gabarit (DON!!
seulement), avec gabarit et exemple. Une moyenne générale cacherait un échec. Limite : peu de cartes de contrôle
Fusion World (10 %) et Lorcana (28 %) ont un gabarit.

### Contrôles (sur 8 000 étapes ; carte seule / avec gabarit et exemple)

| Plaque                      | Étape 400   | Étape 800   | Étape 1 600 | Étape 2 400 | Étape 7 200 |
| --------------------------- | ----------- | ----------- | ----------- | ----------- | ----------- |
| Pokémon masque              | 46,4 / 51,9 | 53,5 / 58,0 | 66,2 / 66,4 | 69,5 / 70,2 | 76,0 / 76,4 |
| Pokémon personnage          | 73,3 / 74,6 | 76,6 / 80,0 | 82,6 / 82,9 | 85,0 / 84,4 | 87,4 / 87,5 |
| Pokémon reverse             | 58,3 / 72,4 | 67,9 / 72,1 | 71,0 / 73,7 | 73,0 / 76,0 | 75,7 / 80,0 |
| Pokémon relief              | 55,7 / 56,5 | 54,5 / 55,7 | 56,6 / 57,8 | 57,1 / 57,9 | 59,9 / 60,3 |
| Lorcana masque              | 48,6 / 50,9 | 47,2 / 51,4 | 49,0 / 51,3 | 50,5 / 52,5 | 72,1 / 72,4 |
| Lorcana vernis              | 48,0 / 46,8 | 46,8 / 49,0 | 53,9 / 55,4 | 55,9 / 56,7 | 56,8 / 56,0 |
| Magic masque                | 61,3 / 60,3 | 66,4 / 68,6 | 68,1 / 71,2 | 69,5 / 72,0 | 73,5 / 75,3 |
| Fusion World texte          | 12,0 / 34,0 | 31,0 / 43,1 | 60,8 / 60,5 | 65,3 / 65,4 | 70,5 / 70,7 |
| Fusion World cadre          | 49,2 / 49,5 | 55,9 / 53,3 | 74,3 / 69,1 | 80,5 / 79,4 | 86,1 / 86,0 |
| Yu-Gi-Oh! dessin            | 78,9 / 97,8 | 86,8 / 98,9 | 96,7 / 99,2 | 97,4 / 99,3 | 98,0 / 99,5 |
| DON!! masque, jamais appris | 33,9 / 35,5 | 38,0 / 42,6 | 39,9 / 42,1 | 41,6 / 43,3 | 39,4 / 44,6 |

- **Défaut vu à l'étape 400** : avec un exemple, le modèle recopiait des morceaux de l'autre carte (nom, texte,
  dessin). Depuis, la sortie reçoit aussi la carte, sa ressemblance avec l'exemple, et les plaques de l'exemple là où
  les deux cartes se ressemblent. À l'étape 800, les noms étrangers ne se lisent presque plus, mais des formes
  étrangères restent dans le dessin (Lorcana, DON!!). Ne garder que les parties semblables, sans réentraîner, faisait
  perdre 1,5 à 12,5 points : l'exemple entier reste donc fourni.
- **À surveiller** : le relief Pokémon ne progresse pas et ne dépasse guère le masque moyen (54) ; les lignes de foil
  et le contour de Fusion World restent presque nuls (5 à 10 %), sauf le canal bleu (48).

**Essai sur Naruto JCC français** (étape 1 450, six cartes au hasard parmi celles qui ont un gabarit, jeu jamais montré,
à l'œil car aucun masque officiel) : fenêtre du dessin et cadre nets sur les cartes Tactique ; personnage bien détouré
sur cinq cartes, y compris quand il déborde du cadre. Défauts : jambes perdues sous le texte transparent, kunai pris
pour le personnage, gros plan (`ta0152`) raté, texte lu en bandes plutôt qu'en lettres, « www.carddass.fr » vu à
travers.

**Les six mêmes cartes à la fin (étape 8 000)** : `ta0152` est juste, le personnage est bien détouré sur les six, et le
nom et les lignes de texte se lisent mieux. Restent le kunai des cartes Ninja pris pour le personnage, les jambes
perdues sous le texte, le bord extérieur du cadre troué, et une plaque « masque » trop grise.

Poids, scripts et planches copiés hors du dossier temporaire :
`~/Placarr-sauvegardes/2026-12-28-modele-masques/` (174 Mo).

## Revue des données avant Kaggle (28 décembre, soir)

Objectif recentré par le propriétaire : un masque simple, comme Pokémon et
Lorcana (ce qui brille, ce qui reste mat, et à quel point). Relief, lignes de
foil et contours ne servent qu'à quelques finitions et pèsent maintenant moins
de 5 % du tirage.

Contrôle automatique des 51 685 cartes (illisibles, vides, décalées, floues,
en double), puis regard sur les cas suspects :

- **Aucune image illisible, aucun masque vide**, pas de décalage confirmé. Les
  masques « sans lien » avec la carte sont, sur les 36 regardés, de vrais
  masques officiels (motifs de reverse, relief).
- **393 masques Pokémon étaient des motifs de reverse** (fenêtre noire, corps
  allumé : promos Ligue `xyalt`, `smalt`, `bwalt`…). Rien sur la carte ne permet
  de les deviner : ils passent avec la plaque « reverse ».
- **8 faces Fusion World floues** (images de 16 px, `*-para-bst2`) retirées.
- **15 cartes jumelles** (même image, autre numéro) de cartes de contrôle
  retirées de l'apprentissage : 9 Pokémon, 6 Yu-Gi-Oh!. Trois contrôles étaient
  touchés, donc un peu trop flatteurs jusqu'ici.
- **Fusion World refait en 736 × 1024** : 5 945 faces, dont 166 éveillées et
  995 sans cadre, contre 4 784 en plus petit.
- Le calque `middle` de Fusion World (1 846 cartes) n'est pas un personnage seul
  mais un personnage avec ses effets (accord médian de 80 % avec le masque
  officiel du personnage) : pas appris.
- Cadres retrouvés sans masque dans les jeux qui n'en ont pas : justes à 91 %,
  mesuré sur Fusion World. Pas assez propre pour enseigner, gardé en réserve.

**Un juge neutre : Naruto Ninja Cards.** 21 cartes avec leur masque officiel
(personnage mat, décor brillant), jeu jamais appris. À l'étape 1 600 sur 8 000,
carte seule : personnage juste à 54,8 % en moyenne (de 31 à 74). Les silhouettes
nettes passent ; les gros plans et les zones claires sont mal remplis.

**À la fin (8 000 étapes, 28 décembre, 23 h 52)** : 73,5 % en moyenne (de 58 à 89).
Regardées une à une, les silhouettes suivent le masque officiel sur presque
toutes les cartes ; restent des décors sombres laissés mats (`S1_042`, `S1_043`),
une épée à moitié perdue (`S1_047`) et des fonds grisés. La plaque « masque » de
la même carte reste trop grise. Ce qui plafonne : le relief Pokémon (60), le vernis
Lorcana (56), DON!! (39 à 45), et les fines lignes de foil Fusion World (4 à 14).

> **Correction (29 décembre)** : sur 9 à 12 des 21 cartes Ninja Cards, l'image était décalée de son masque
> (découpe par contour transparent, trompée par des pixels parasites). Toutes les notes Ninja Cards
> ci-dessus et dans le tableau Kaggle qui suit sont donc **trop basses** ; elles restent comparables entre
> elles. Avec une fenêtre fixe (133, 72, 380, 427), le modèle du Mac fait 78,6 et 82,4 une fois les bords
> durcis. Contrôle des cinq jeux appris, jusqu'à 45 cartes par plaque : décalage médian de 0 ou 1 px.

**Deux entraînements à comparer sur Kaggle**, partis du même modèle public :
Pokémon et Lorcana seuls (idée du propriétaire), ou tous les jeux. On garde
celui qui fait le mieux sur Ninja Cards et DON!!, que ni l'un ni l'autre
n'apprend. Le gagnant est ensuite prolongé.

**Résultat (29 décembre, 1 h 30)**, 16 000 cartes chacun, carte seule. Le modèle du
Mac (32 000 cartes, parti de nos poids d'avant et non du modèle public) est passé
par le même contrôle, sur les mêmes cartes :

| Plaque                     | Deux jeux | Tous les jeux | Mac  |
| -------------------------- | --------- | ------------- | ---- |
| Ninja Cards, jamais appris | 50,6      | 50,5          | 71,8 |
| DON!!, jamais appris       | 40,0      | 40,5          | 38,0 |
| Pokémon masque             | 72,3      | 65,8          | 74,9 |
| Pokémon personnage         | 84,1      | 73,0          | 86,1 |
| Lorcana masque             | 69,0      | 50,5          | 72,6 |
| Lorcana vernis             | 48,7      | 38,8          | 55,7 |
| Magic masque               | 39,8      | 68,4          | 73,8 |
| Fusion World cadre         | 14,8      | 61,8          | 71,0 |
| Yu-Gi-Oh! dessin           | 20,2      | 95,6          | 97,8 |

- N'apprendre que Pokémon et Lorcana n'aide pas sur un jeu inconnu : égalité. Cela
  va plus vite sur ces deux jeux, mais perd les autres.
- À nombre de cartes égal, le choix des jeux compte moins que le point de départ et
  la durée : le Mac garde 21 points d'avance sur Ninja Cards. Les deux causes ne
  sont pas séparées par cet essai.
- **Suite** : repartir du modèle du Mac, avec tous les jeux, et non de l'un des deux
  essais. Fait sur le Mac dans la nuit du 28 au 29 : 5 000 étapes sur des cartes en
  736×1024 au lieu de 576×800, pour les bords et les petits détails (kunai, texte).
  À battre dans cette taille, avant entraînement : Ninja Cards 69,5, Pokémon masque
  73,8, Lorcana masque 57,2, Magic 72,9.
- **Kaggle en pause** (voir le bilan du 29) : prolonger demanderait que le propriétaire dépose lui-même le fichier de
  poids (178 Mo, `~/Placarr-kaggle/a-deposer/`) : le navigateur de session n'envoie
  pas plus de 10 Mo.
- **DON!!**, regardé carte par carte (12 cartes) : la plaque « masque » sort grise,
  ni oui ni non. En choisissant le meilleur seuil pour chaque carte, la note passerait
  de 39,9 à 62,6, mais tout marquer brillant donne déjà 55,3. Les masques officiels
  changent de logique d'une carte à l'autre (fond, lettres, contour). Le dessin seul
  ne dit pas lequel l'éditeur a choisi : plus de durée n'y changera rien.

**Bilan de la nuit (29 décembre, 8 h 30)**, carte seule, même juge et mêmes cartes :

| Plaque                     | Hier (576×800) | Cette nuit (736×1024) | Verdict à l'œil                              |
| -------------------------- | -------------- | --------------------- | -------------------------------------------- |
| Pokémon personnage         | 86,1           | 88,3                  | bon                                          |
| Yu-Gi-Oh! dessin           | 97,8           | 97,3                  | bon (simple rectangle)                       |
| Fusion World dessin        | 88,9           | 90,4                  | bon                                          |
| Lorcana personnage         | 86,4           | 84,0                  | silhouette bonne, déborde sous le texte      |
| Ninja Cards, jamais appris | 78,6 (corrigé) | 78,3 (corrigé)        | silhouette bonne, accessoires et eau manqués |
| Fusion World personnage    | 72,8           | 73,7                  | bon devant, faux sous le texte               |
| Pokémon masque             | 74,9           | 77,9                  | zones justes, gris flous, contours absents   |
| Lorcana masque             | 72,6           | 74,1                  | zones justes, gris approximatifs             |
| Magic masque               | 73,8           | 74,5                  | gris moyens                                  |
| Pokémon reverse            | 75,8           | 76,3                  | motif absent                                 |
| Fusion World texte         | 69,8           | 72,0                  | blocs justes, lettres floues                 |
| Fusion World cadre         | 71,0           | 70,3                  | juste le plus souvent, parfois nul           |
| Pokémon relief             | 61,9           | 61,8                  | motif absent                                 |
| Fusion World masque        | 57,5           | 59,4                  | pas bon                                      |
| Lorcana vernis             | 55,7           | 55,4                  | pas bon : décor souvent oublié               |
| DON!!, jamais appris       | 38,0           | 44,1                  | pas bon                                      |

- **Le modèle plafonne** : entre l'étape 4 000 et la 5 000, aucune plaque ne bouge de plus d'un point.
  Prolonger le même entraînement, ici ou chez Kaggle, n'apporterait presque rien.
- **Ce qui manque n'est pas la silhouette mais le dosage.** Durcir la plaque « personnage » (contraste × 3)
  gagne de 1 à 1,5 point sur Pokémon, Lorcana et Ninja Cards ; durcir la plaque « masque » en fait perdre
  jusqu'à 30. Recaler les plaques sur les traits de la carte (filtre guidé) ne gagne rien.
- **Masque composé, essayé sur six cartes Naruto JCC** : fenêtre du dessin, moins le personnage, moins ce qui
  est identique sur toutes les cartes du gabarit. Net et sans gris devinés. Le kunai pris pour un personnage
  disparaît presque ; restent les chiffres posés dessus, les bords du titre et les jambes sous le texte.
  Jugé à l'œil seulement : aucun masque officiel n'existe pour ce jeu.
- **Suite proposée** : composer au lieu de deviner. Le modèle donne les silhouettes ; le gabarit du jeu donne
  les zones fixes ; les motifs officiels sont posés tels quels ; la règle de brillance est écrite par finition.
  À mesurer contre les masques officiels de Lorcana, Pokémon et Ninja Cards avant de brancher quoi que ce soit.
- Poids, planches et scripts : `~/Placarr-sauvegardes/2026-12-28-modele-masques/` (`grand1-5000.pt`, `bilan-29/`, `compose-29/`).

**Masque composé, mesuré (29 décembre, matin)**, modèle seul → composé avec les cartes sœurs dont le masque
suit la même logique : Magic 74,6 → 81,4 ; Pokémon 77,8 → 79,1 ; Lorcana 73,6 → 74,1 ; Fusion World
59,3 → 60,8 ; DON!! 44,0 → 47,6. Mélanger deux logiques (dessin seul, carte entière) fait perdre 17 points
sur Lorcana : ne garder que les sœurs de même logique. Ne sert que dans un jeu qui a déjà des masques.

**Duel avec le détourage de l'app** (SAM 3 et `card-silhouettes-1`), silhouette du personnage :

| Jeu                        | App  | Nouveau modèle | Le meilleur des deux, point par point |
| -------------------------- | ---- | -------------- | ------------------------------------- |
| Ninja Cards, jamais appris | 84,7 | 81,0           | 88,8                                  |
| Lorcana                    | 90,5 | 84,7           | 92,9                                  |
| Fusion World               | 71,4 | 73,3           | 79,6                                  |
| Pokémon                    | 86,6 | 89,6           | 92,1                                  |

Égalité en moyenne : le nouveau modèle n'est pas branché. Mais ils ne se trompent pas aux mêmes endroits, et
quand ils sont d'accord la note est bonne (corrélation de 0,75 à 0,98 hors Pokémon). Miroir et double taille
n'apportent qu'un à trois points selon le jeu. `card-silhouettes-1` a pu voir certaines cartes du contrôle.

**Piste en cours (29 décembre)** : le même modèle reçoit la silhouette de l'app et apprend à la corriger ; les
cartes de neuf jeux sans masque servent d'exemples, seulement là où les deux méthodes sont d'accord.

**Cadre mesuré, dans le banc d'essai** : `measuredLayout` lit la fenêtre du dessin sur les cartes de la même
série, `printedShape` la forme exacte de ce qui est imprimé dessus (titre, pastille, cadre courbe), sans rien
déclarer par jeu. Juste sur Naruto JCC et CCG, Yu-Gi-Oh!, Lorcana et Magic ;
s'abstient sur les pleines illustrations (Mythos, Kayou, Bleach, Masters, la plupart des One Piece).

Défaut trouvé en route, dans notre catalogue : 98 faces éveillées Fusion World
sur 166 (`back.client.webp`) sont assemblées sans leur dessin, sur fond blanc.

## Règle : l'officiel passe toujours avant

- Une carte qui a son masque officiel ne reçoit **jamais** de masque calculé. S'il arrive plus
  tard, il prend la place du calculé.
- Sur ces cartes, le modèle sert seulement à apprendre et à se noter. Rien n'est enregistré.
- État le 28 décembre : la règle est dans le code Pokémon (`toPrintCandidate` dans
  `src/providers/pokemon/tcgdex/index.ts` ne lit les index calculés que sans entrée TCG Live).
  Yu-Gi-Oh! n'a que des masques calculés. **Aucun test commun ne l'impose à tous les jeux** :
  c'est le premier point à écrire.

## Ce que le modèle actuel ne fait pas

Il donne une seule couche, la silhouette du personnage. Un foil demande plus :

| Couche          | À quoi elle sert                                | Où l'apprendre, en officiel                                |
| --------------- | ----------------------------------------------- | ---------------------------------------------------------- |
| Personnage      | mat ou brillant selon la finition               | Pokémon, Fusion World                                      |
| Illustration    | séparer le dessin du reste                      | Fusion World (`layer.picture`, `layer.middle`)             |
| Cadre et bord   | reverse, bord argenté                           | Fusion World (`layer.frame`, `frameTop`), reverses Pokémon |
| Texte, symboles | rester mat, ou être seul à briller              | Fusion World (`layer.text`, `badge`, `costRing`)           |
| Brillance dosée | dégradé de clair à foncé, pas un simple oui/non | Lorcana (`mask`), Magic (underprint)                       |
| Relief, vernis  | gravure et vernis par-dessus                    | Pokémon (`etch`), Lorcana (`varnish_mask`)                 |

## Données officielles déjà sur le disque

Comptées le 28 décembre, en fichiers.

| Jeu          | Français                                                                            | Anglais                                     | Japonais                                 | Autres         |
| ------------ | ----------------------------------------------------------------------------------- | ------------------------------------------- | ---------------------------------------- | -------------- |
| Pokémon      | 7 082 `mask`, 7 524 `mask-ph`, 2 563 `etch`                                         | 6 101 `mask`, 7 228 `mask-ph`, 2 565 `etch` | aucun                                    | —              |
| Lorcana      | 3 425 `mask`, 355 vernis                                                            | 3 433 `mask`, 355 vernis                    | —                                        | IT 204, DE 126 |
| Fusion World | —                                                                                   | 2 894 cartes en calques, 618 `mask-foil`    | 2 893 cartes en calques, 619 `mask-foil` | —              |
| Magic        | 10 masques d'essai ; 3 984 après la Sync complète, valables pour toutes les langues |                                             |                                          |                |
| Yu-Gi-Oh!    | aucun officiel (34 547 calculés par zones : à ne pas apprendre)                     |                                             |                                          |                |

- Les comptes Pokémon comprennent quelques masques calculés ou refaits : à trier par leur source.
- **Trouvaille** : les calques de Fusion World sont une vérité exacte pour toutes les couches de
  mise en page, en anglais et en japonais. Ils ne servaient pas à l'entraînement.
- **Étiquettes prêtes à extraire** : texte et symboles, cadre, dessin visible, calculés dans l'ordre
  d'empilement du client. Regardées sur huit cartes, anglaises et japonaises : justes, y compris les
  personnages qui débordent du cadre. Sur les parallèles, le trait doré du personnage compte comme texte.
- `layer.picture` et `layer.middle` ne séparent pas toujours le personnage : sur certaines
  parallèles l'effet est avec lui, sur les cartes de base c'est toute l'illustration. À trier.
- Pas utilisés : les découpes débordantes de Master Duel (auras et éclairs mêlés).
- À essayer : 533 monstres animés de Master Duel, en pièces séparées et sans décor
  ([note](2026-12-27-app-yugioh.md)).

## Les langues

Le modèle publié a appris Pokémon sur 3 763 cartes **toutes anglaises**. Même carte, masque officiel
français contre anglais, cinq cartes par série sur quatorze séries (Lorcana : quatre par série) :

| Masque            | Accord moyen | Où est l'écart                           |
| ----------------- | ------------ | ---------------------------------------- |
| Pokémon `mask`    | 93,7 %       | 70 % en bas de carte, 18 % sur le dessin |
| Pokémon `mask-ph` | 95,6 %       | 81 % en bas, 5 % sur le dessin           |
| Pokémon `etch`    | 76,8 %       | 52 % en bas, 37 % sur le dessin          |
| Lorcana `mask`    | 89,2 %       | en bas, dans le texte                    |

Conclusion : **la silhouette ne dépend presque pas de la langue, le texte si.** Donc :

1. le personnage se calcule une fois par illustration et sert à toutes les langues ;
2. le texte et les symboles se lisent sur la face de chaque langue ;
3. l'entraînement prend le français et l'anglais (Pokémon, Lorcana), le japonais (Fusion World) ;
4. le japonais, le français et l'italien ont chacun leur note : une moyenne cacherait un échec.

## Premier essai à l'aveugle : Mickey `36/P2`

Ce tirage n'avait aucun masque en août ; un masque a donc été fait à la main dans Figma. L'éditeur en
publie un depuis, sous `lorcana:1-36-p2`, et la carte n'est pas dans l'entraînement : c'est une épreuve
honnête. Silhouette du personnage, comparée à l'officielle (hors pastille du coût) :

| Masque                    | Accord |
| ------------------------- | ------ |
| Fait à la main dans Figma | 93,7 % |
| Modèle publié             | 97,0 % |
| Entraînement en cours     | 96,7 % |

Une seule carte, au dessin très net : encourageant, pas une preuve générale. Le masque Figma se trompe
surtout sur la **brillance** du décor, plus claire que l'officielle.

**La brillance suit souvent l'image** : sur 70 cartes Lorcana, la clarté de la carte et celle du masque,
dans la zone allumée, ont une corrélation médiane de 0,75 (32 cartes au-dessus de 0,8, 14 sous 0,3). Le
plus dur est donc de trouver les zones ; le dosage part de l'image et le modèle n'apprend que l'écart.

## Méthode retenue

**Deux étages.** Le premier lit la carte et rend les couches ; il ne connaît aucun jeu. Le second
compose le foil : quelles couches brillent, et à quel point. Cette recette vient d'une source quand il
y en a une (rareté, époque, photo). Une image seule ne dit pas toujours ce qui brille sur la carte
imprimée. Sans source, le modèle propose la zone la plus courante, et le masque porte la mention
« Placarr, zone déduite », jamais « officiel ».

1. **Chaque jeu n'enseigne que ce qu'il sait.** L'erreur n'est comptée que sur les couches qu'un
   masque officiel atteste. Pokémon n'apprend donc rien de faux sur le texte.
2. **Cartes fabriquées** : recombiner les calques de Fusion World et des gabarits Naruto
   (`Custom Card Creator`, neuf PSD) avec d'autres dessins, d'autres cadres, du texte français,
   anglais, italien et japonais. Leurs couches sont exactes par construction, et le modèle voit des
   mises en page qu'aucun jeu n'a.
3. **Équilibre entre jeux** : Pokémon a 8 à 34 fois plus d'exemples que les autres ; on tire les jeux, puis les
   cartes.
4. **Style par jeu, plus un style « inconnu »** appris en cachant le nom du jeu une fois sur trois.
   C'est ce style qui sert sur un jeu jamais vu.
5. **Départ** : la meilleure version de l'entraînement en cours, pour ne pas réapprendre la silhouette.

## Comment on saura qu'il est bon

- **Jeu caché** : entraîner sans Fusion World, puis noter sur Fusion World ; recommencer en cachant
  Lorcana, puis Magic. C'est la seule vraie mesure pour « un jeu qu'il ne connaît pas ».
- **Cartes mises de côté par dessin**, toutes langues ensemble, pour ne pas noter une carte déjà vue.
- **Une note par couche et par langue** : surface commune, précision du bord, écart de brillance.
- **Le foil affiché** : même carte rendue avec le masque officiel et avec le nôtre. C'est ce que le
  propriétaire voit.
- **À l'œil**, dix cartes par jeu sans masque : Naruto Carddass, CCG, Kayou, Leclerc, Lamincards,
  Dragon Ball Masters, One Piece, Yu-Gi-Oh!, et les cartes Lorcana
  sans masque (Quêtes, Coconut).
- **Plafond** : deux masques officiels Pokémon d'une même illustration s'accordent à 95 %. Viser ce
  niveau ; au-delà, on apprendrait les hésitations des dessinateurs.

Contrôle de plus, jamais montré à l'entraînement : les 28 couples de Dragon Ball Heroes et les 2 de
Naruto Mythos ([détail](2026-12-28-sources-foil-autres-jeux.md)). Ceux de Heroes sont petits
(172 × 250 px) : ils jugent la zone, pas la finesse. Ceux de Mythos sont en grande taille.

## Recette Naruto Mythos : communes et peu communes en holo

Lue sur les deux couples du guide officiel, Naruto 009 et Tsunade 004, qui suivent la même règle :

| Brille                                                      | Reste mat                                                                          |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| décor, fond du titre et du cadre de texte, étoile, rouleaux | personnage, nuage du coût, rond du chiffre, bandeaux de groupe, bande du bas, noms |

- La mise en page est commune : pour les 101 autres communes et peu communes de la série 1, il ne reste
  que **le personnage à détourer** par carte. Il passe devant le cadre de texte et les bandeaux.
- Le guide dit que les communes et peu communes existent sans foil et en holo.
- Les deux cartes du guide servent d'épreuve : ne pas les montrer à l'entraînement, ni leur 2e édition au
  même dessin (`mythos:ks1-0009`, `ks1-0004`, `ks1e2-0009`, `ks1e2-0004`). Garder leur masque mesuré
  plutôt que celui du modèle.
- **Limites** : deux exemples, série 1 seulement. La série 2 a d'autres mises en page (objets, lieux en
  largeur). Rares, spéciales, chibi, POP et secrètes ont un autre foil : cette recette ne vaut pas pour elles.

## Ordre de travail

1. ~~Étiquettes de couches, gabarits, modèle à deux aides~~ : fait le 28 décembre.
2. Entraînement de nuit (28 au 29 décembre), puis planche carte / officiel / modèle, par cas.
3. Épreuve du jeu caché : Magic, puis Fusion World, jamais montrés. C'est elle qui juge « un jeu inconnu ».
4. Notes sur les cartes jamais apprises : Heroes, Mythos, 10 vitrines Magic, DON!!.
5. À l'œil sur les jeux sans masque : Carddass, CCG, Bleach, Kayou, Leclerc, Lamincards, Masters.
6. Écrire la reprise du masque quand l'illustration est connue.
7. Publier seulement si c'est mieux partout, dans le banc d'essai de l'admin, puis dans la Sync.
8. Ajouter les 533 monstres de Master Duel, en ignorant queues et cheveux dont la pose diffère.
9. Mettre à l'abri les scripts d'entraînement, qui ne sont que dans un dossier temporaire.

## Lectures

- [INSID3](https://arxiv.org/abs/2603.28480) (CVPR 2026) : segmente à partir d'une carte et de son masque en
  exemple, sans entraînement. Ses auteurs notent que réentraîner un modèle améliore le domaine connu et dégrade
  l'inconnu : c'est pourquoi l'épreuve du jeu caché décide. Licence et finesse des bords non vérifiées.
- [Qwen-Image-Layered](https://github.com/QwenLM/Qwen-Image-Layered) (Apache 2.0) : découpe une image en calques
  transparents. Non téléchargé.
- [LayerD](https://arxiv.org/html/2509.25134v1) (ICCV 2025) : découpe une affiche en couches, du
  dessus vers le dessous, avec le même type de modèle que le nôtre, réentraîné sur 19 478 designs.
  Échoue sur les petits objets. Pas de note chiffrée sur des designs d'un autre genre.
- [BiRefNet-V2](https://arxiv.org/abs/2611.11272) (novembre 2026) : la suite du modèle que nous
  réentraînons, 0,896 → 0,936 sur sa mesure de référence, en figeant presque tout le tronc. 312 M de
  paramètres, donc lourd pour ce Mac ; licence des poids à vérifier. À essayer si le nôtre plafonne.
- [SINE](https://arxiv.org/html/2410.04842v2) : reçoit une carte et son masque en exemple, puis refait
  la même chose sur une autre. Intéressant pour un jeu dont une seule carte a un masque. Adresse des
  poids non trouvée.

**Modèle qui corrige, essais courts (29 décembre, midi)**, 1 600 cartes chacun, silhouette du personnage :

| Jeu                        | App  | Modèle d'avant | Corrige, avec cartes sans masque | Corrige, sans elles (à 1 200 cartes) |
| -------------------------- | ---- | -------------- | -------------------------------- | ------------------------------------ |
| Ninja Cards, jamais appris | 84,7 | 81,0           | 84,0                             | 82,7                                 |
| Lorcana                    | 90,2 | 84,7           | 91,3                             | 86,3                                 |
| Fusion World               | 64,7 | 73,3           | 74,6                             | 73,5                                 |
| Pokémon                    | 90,5 | 89,6           | 91,4                             | 91,6                                 |

- **Étiquette des cartes sans masque** : l'avis de l'app, sauf là où notre modèle le contredit franchement.
- **Greffe, en essai** : l'illustration d'une carte à masque officiel est posée dans le cadre d'une carte Naruto,
  Yu-Gi-Oh! ou Magic, avec son masque. Cadre inconnu, réponse exacte. Cadres One Piece et Kayou exclus (pleine carte).
- **Fusion, en essai** : moyenne des réglages de plusieurs modèles partis du même départ
  ([Model soups](https://arxiv.org/abs/2203.05482)). Attesté en classification, pas sur des masques : à mesurer.
- **Partage des machines** : Kaggle fait les longs entraînements (deux recettes à la fois), le Mac prépare les
  cartes restantes puis essaie d'autres recettes. Dépôt du paquet par le propriétaire (navigateur limité à 10 Mo).

## Bilan du long entraînement Kaggle (30 décembre)

Terminé sans erreur en 4 h 44 (deux recettes, 14 000 cartes chacune). Silhouette du personnage, modèle qui
corrige, avec le juge d'alors :

| Jeu                        | App  | Départ | `greffe` | `greffe-net` |
| -------------------------- | ---- | ------ | -------- | ------------ |
| Ninja Cards, jamais appris | 84,7 | 84,3   | 83,0     | 82,7         |
| Lorcana                    | 90,2 | 90,1   | 88,1     | 88,4         |
| Fusion World               | 64,7 | 74,7   | 75,5     | 75,9         |
| Pokémon                    | 90,5 | 91,5   | 91,5     | 91,5         |

- **La durée n'apporte rien de mesurable** : ne pas prolonger cette recette. Le départ (`essais/fusion-depart.pt`,
  moyenne de `complet` et `greffe`) est déjà sur le Mac. Les deux modèles
  de Kaggle, téléchargés et notés sur le juge corrigé, restent derrière lui (Ninja 89,2 et 88,8 contre 90,2).
- **Le juge Ninja Cards était faux** : le masque officiel allume aussi le bord de la carte. Sans 5 % du pourtour,
  l'app passe de 84,6 à 90,6 et le départ de 84,3 à 90,3. Corrigé dans `code/corrige2.py` (`sans_lisere`) ;
  `a-deposer/masques-corrige.zip` contient encore l'ancien code, à refaire avant tout nouvel envoi.
- **Ce juge ne départage pas les méthodes** : 21 cartes, écart modèle − app de − 0,3 (de − 2,4 à + 1,5, à 90 %).
  Ses images n'ont ni texte ni cadre, alors que c'est là que les méthodes diffèrent.
- **Combiner app et modèle ne gagne rien** : huit règles essayées (moyennes, union, intersection, vote), aucune
  ne bat l'app sur Ninja Cards.
- **Sur les neuf jeux sans masque**, 14 cartes au hasard par jeu : là où les deux se contredisent le plus, l'app
  déborde souvent dans le texte et le cadre (Bleach, CCG, JCC, One Piece, Masters), le modèle presque pas.
  Jugé à l'œil sur 27 cartes, sans masque officiel. Les deux échouent sur les cartes sans personnage (Magic).

Scripts et planches : `~/Placarr-sauvegardes/2026-12-28-modele-masques/juge-30/`.

### Juge avec texte et cadre, et recette `cadre`

59 dessins à masque officiel, jamais appris, posés dans de vrais cadres Yu-Gi-Oh!, Magic et Naruto JCC
(`code/juge_cadre.py`). La recette `corrige3.py` apprend en plus que texte et cadre ne sont pas le personnage ;
avant, cette zone était « inconnue ». 1 200 étapes sur le Mac, 1 h 35.

| Méthode                       | Fenêtre du dessin inconnue | Fenêtre connue |
| ----------------------------- | -------------------------- | -------------- |
| App                           | 32,9                       | **90,6**       |
| Notre modèle, avant           | 82,9                       | 88,5           |
| Notre modèle, recette `cadre` | **88,0**                   | 89,0           |

Fenêtre connue : l'app ne reçoit que le dessin, notre modèle reçoit son résultat et il est recoupé à la fenêtre.

- **Fenêtre connue (Yu-Gi-Oh!, Magic) : garder l'app.** Notre modèle y fait 1,5 point de moins (− 3,1 à − 0,2, à 90 %).
- **Fenêtre inconnue : notre modèle, là où la carte a un cadre et un pavé de texte** (Bleach, CCG, JCC à l'œil). Le
  juge n'a que des cadres fermés : il ne prouve rien pour les dessins pleine carte. Sur Kayou, l'app paraît aussi
  bonne ou meilleure ; sur Masters et Mythos, les deux se valent.
- Prix de la recette : Ninja Cards 90,3 → 89,7, masques Pokémon 81,1 → 80,0 ; gain sur Lorcana 90,1 → 91,3.
- Défauts restants, à l'œil : symboles des coins (CCG, Mythos), pavés de texte de Mythos, une partie des titres
  (Masters).

**Recette `habille` (`corrige4.py`), non retenue** : symboles, pavés opaques et lettres posés sur les cartes pendant
l'entraînement. Sur les 21 cartes Ninja ainsi habillées : app 79,6, `cadre` 86,7, `habille` 87,2 ; mais Ninja Cards
recule de 89,7 à 89,0 et, à l'œil, une carte JCC gagne une grande tache dans le texte. Les moyennes avec le départ
n'apportent rien de mieux.

**Modèle retenu : `essais/cadre.pt`**, publié le 30 décembre sous
[`card-silhouettes-2`](https://github.com/clementmoine/Placarr/releases/tag/card-silhouettes-2)
(128 024 200 octets ; chemins locaux retirés du fichier avant publication). Dans onnxruntime-node, au moins 99,96 %
d'accord avec l'original sur une carte de chacun des neuf jeux ; 0,5 s par carte (webgpu), 2 s (cpu), en plus du
détourage de l'app qui lui sert d'indice.

**Au banc d'essai** (`cardCorrector.ts`, réglage « Détourage ») : le modèle relit le détourage de l'app sur la carte
entière, puis `subjectShape` et `dropEdgeCrumbs` retirent les petites taches isolées près du bord. Mesuré dans
Node : test habillé 86,7 → 87,2, cadres 87,6 → 87,5, Ninja inchangé. Un réglage plus fort (10 %, 20 % du bord)
donne 88,0 sur le test habillé, mais 86,9 sur les cadres. La Sync ne s'en sert pas encore.

**Comparer à la série** (`printedShape`) nettoie très bien les cartes à cadre commun (CCG « The Blank Page »). Sur Bleach,
Mythos, Masters et Kayou, `sameFrame` ne trouve pas assez de cartes au même cadre.

**Pistes trouvées sur le net** (30 décembre ; les deux premières sont téléchargées dans `~/Placarr-kaggle/telecharges/`) :

- [ToonOut](https://huggingface.co/datasets/joelseytre/toonout) : 1 228 personnages d'anime détourés, 2,3 Go, CC-BY 4.0.
- [anime-segmentation](https://huggingface.co/datasets/skytnt/anime-segmentation) : personnages transparents et images
  réelles avec masque, 17,5 Go en paquets séparés, 1,7 Go pris. CC0 selon sa fiche, mais les personnages
  viennent de Danbooru : usage privé, redemander avant de publier un modèle qui en a appris.
- [AnimeInstanceSegmentation](https://huggingface.co/datasets/dreMaz/AnimeInstanceSegmentationDataset) : sans licence
  indiquée, à écarter pour l'instant.
- [comic-text-detector](https://github.com/dmMaze/comic-text-detector) : repère le texte au point près, mais GPL-3.0.
- [BiRefNet-V2](https://arxiv.org/abs/2611.11272) : article de novembre 2026, poids non vérifiés.

- [x] Réentraîner avec ToonOut et une part d'anime-segmentation (`corrige5.py`, `essais/anime.pt`).
- [x] Repérer les symboles fixes d'une série même quand le cadre est transparent (`imprime.py`, `habits.py`).
- [ ] Brancher dans la Sync, d'abord pour Bleach et CCG, là où la fenêtre du dessin est inconnue ou fausse.

### Juges sur vraies cartes, et recettes `imprime` puis `effets` (30 décembre, soir)

Les juges d'avant étaient fabriqués. Deux nouveaux, avec des repères posés à la main avant de voir les résultats
(personnage / autre chose) ; note = moyenne de « personnage trouvé » et « décor évité » :

- `juge_reel.py` : 39 cartes de six jeux dont le modèle apprend les cadres, mais jamais ces cartes ;
- `juge_neuf.py` : 23 cartes de six séries absentes de tout entraînement.

| Vraies cartes       | App  | `cadre` (publié) | `anime` | `imprime` | `effets` |
| ------------------- | ---- | ---------------- | ------- | --------- | -------- |
| **Jeux appris**     | 80,6 | 89,4             | 91,0    | 96,2      | **97,5** |
| Kayou               | 78,9 | 77,0             | 78,1    | 96,2      | 97,0     |
| Mythos              | 77,2 | 89,6             | 87,4    | 97,8      | 99,3     |
| Masters             | 89,1 | 97,2             | 96,2    | 98,4      | 98,5     |
| Bleach              | 84,0 | 94,4             | 94,4    | 94,7      | 96,2     |
| Naruto JCC          | 74,9 | 92,0             | 98,0    | 89,8      | 94,0     |
| Naruto CCG          | 78,7 | 89,1             | 96,1    | 99,1      | 99,1     |
| **Jeux jamais vus** | 74,1 | 84,0             | 83,8    | 90,2      | **90,8** |
| Dragon Ball JCC     | 80,1 | 96,6             | 95,8    | 95,8      | 97,2     |
| Lamincards          | 65,1 | 89,4             | 91,2    | 91,2      | 91,2     |
| Ninja Ranks         | 80,3 | 80,2             | 80,2    | 86,9      | 88,4     |
| Ultra Challenge     | 65,4 | 77,0             | 73,7    | 78,6      | 79,0     |
| Naruto Shippuden    | 70,3 | 78,7             | 78,8    | 94,7      | 94,4     |
| Data Carddass       | 84,9 | 81,2             | 81,9    | 93,3      | 93,8     |

- **La cause des fautes** : pour les jeux sans masque officiel, l'étiquette recopiait l'avis de l'app, donc ses erreurs.
  `imprime.py` la remplace : les pixels identiques sur plusieurs cartes d'un jeu sont imprimés, donc jamais le
  personnage (792 vraies cartes ; celles du juge exclues). C'est ce qui rapporte l'essentiel du gain.
- `effets` (`corrige7.py`) ajoute des traînées d'énergie et des personnages minuscules. Gain faible devant `imprime` :
  il vient surtout d'une seule carte JCC, à moitié retrouvée.
- **Anciens juges, `cadre` → `effets`** : Pokémon 91,6 → 93,1, Lorcana 91,3 → 91,1, pleine illustration 89,6 → 95,7,
  cadres 88,0 → 88,4, habillé 86,7 → 86,5, Ninja Cards 89,7 → 88,1, Fusion World 74,9 → 73,7. Deux petits reculs.
- **Sans la silhouette de l'app**, `effets` fait 92,5 sur les jeux jamais vus (90,8 avec), mais 96,7 sur les jeux appris
  (97,5 avec). À étudier : ne la donner que pour certains jeux.
- **Écartés** : ToonOut tel quel (55,5, prend la carte entière), moyennes de poids (`anime` + `imprime` 94,4 ;
  `imprime` + `effets` 96,6).
- **Limites** : peu de cartes par jeu (3 à 8), repères posés par Claude, zones discutables sans repère, et les 39 cartes ont
  servi à choisir la recette. Le second juge est le plus neutre.
- **Restent ratés** : bas rouge d'Ultra Challenge, traînées d'énergie de Kayou, grands décors pris pour un personnage.
- **Mémoire** : lancer avec `LOT=1` (18 Go au lieu de 47 ; même calcul, le modèle est figé en mode évaluation).
  Le premier essai a saturé le Mac et s'est bloqué trois heures.
- **Publié** le 30 décembre sous [`card-silhouettes-3`](https://github.com/clementmoine/Placarr/releases/tag/card-silhouettes-3)
  (`effets.pt`, 128 024 200 octets, aucun chemin local dans le fichier). Dans onnxruntime-node, au moins 99,94 % d'accord avec
  l'original sur une carte de chacun des neuf jeux. ToonOut (CC-BY 4.0) est crédité dans la fiche ; elle dit aussi
  qu'une partie des personnages vient de Danbooru, publication acceptée par le propriétaire.

### Recette `panneaux` : écartée (31 décembre)

Départ `effets`, 900 étapes, grands panneaux opaques collés en bas de carte et davantage d'effets (`corrige8.py`) ;
`mi8` = moyenne des poids `effets` et `panneaux`. La version 3 reste en place.

| Juge            | `effets` (publié) | `panneaux` | `mi8` |
| --------------- | ----------------- | ---------- | ----- |
| Jeux appris     | **97,5**          | 96,9       | 97,2  |
| Jeux jamais vus | 90,8              | **91,7**   | 91,3  |
| Ultra Challenge | 79,0              | 76,8       | 78,1  |
| Naruto JCC      | **94,0**          | 89,8       | 92,4  |
| Pokémon         | **93,1**          | 91,8       | 92,0  |

- Les défauts visés (bas rouge d'Ultra Challenge, traînées de Kayou, petits personnages) restent visibles à l'œil.
  Les écarts entre recettes sont trop petits, avec si peu de cartes, pour en choisir une.
- **Conclusion** : les défauts fabriqués semblent plafonner. Piste suivante : corriger à la main les masques de vraies
  cartes ratées, hors cartes des juges, et les apprendre.

## Deux masques, un mélange par jeu (31 décembre)

But retenu avec le propriétaire : le modèle rend **deux masques**, le personnage et les effets de lumière. Le
masque de brillance se compose ensuite, avec une intensité par partie (personnage, décor, effets) réglable par jeu
ou par finition, sans réentraîner. Utile aux jeux sans masque officiel ; un masque officiel reste prioritaire.

- [ ] Personnage : entraînement avec les calques Dokkan (décor, personnage, effets séparés ; accord de DokkanInfo
      transmis le 31 décembre, images effacées après l'entraînement, jamais republiées).
- [ ] Effets : seconde sortie du même modèle, apprise sur Dokkan, puis contrôlée sur de vraies cartes Naruto,
      Bleach, One Piece et Dragon Ball Masters. Aucun autre jeu ne fournit les effets à part.
- [ ] Fusion World : voir sur combien de cartes le calque `middle` moins le personnage donne les effets.
- [ ] Mélange : essai à l'œil fait sur six cartes Dokkan (façon Pokémon, façon Lorcana) ; intensités à caler sur
      les vrais masques, cadre et texte à ajouter par-dessus.

## Données d'entraînement : règles, tri et réparations (31 décembre)

### Ce qui compte comme personnage (règles du propriétaire)

- Personnage : ailes, armes tenues, accessoires portés (sacoche, seau et son anse), jarre de Gaara dans tous les cas.
- Pas personnage : perles, éclats et traits imprimés, énergie, traits de vitesse, nuages du cadre, décor visible entre
  les mèches, les doigts ou les jambes. Un effet qui passe devant le personnage est retiré de lui.
- Un texte ou un filigrane posé sur le personnage : zone ignorée, jamais un rectangle grossier appris comme décor.

### Tri des masques automatiques

1 142 masques fabriqués par nos modèles regardés un par un sur vignettes : 699 gardés, 443 écartés.

| Jeu                 | Gardés | Écartés |
| ------------------- | ------ | ------- |
| Kayou               | 74     | 101     |
| Dragon Ball Masters | 84     | 48      |
| Naruto JCC          | 117    | 44      |
| Naruto CCG          | 139    | 42      |
| Mythos              | 91     | 16      |
| Bleach              | 15     | 10      |
| One Piece           | 85     | 47      |
| Yu-Gi-Oh!           | 94     | 45      |
| Magic               | 0      | 90      |

- Causes : décor pris pour le personnage ; zone « imprimée » mal détectée qui effaçait cheveux noirs et vêtements ;
  19 des 27 cartes corrigées à la main encore présentes avec leur ancien masque.
- Limite : un tri sur vignettes laisse passer les petits défauts de bord.
- Réparés : 22 (morceaux effacés rendus), puis 41 retouchés à la main (24 Masters, 10 JCC, 7 Bleach).
- Masques officiels Pokémon : vignette d'évolution, bandeau du haut et logo des 30 ans ignorés.
- Un masque officiel dit ce que l'éditeur ne fait pas briller, pas ce qu'est le personnage : Lorcana garde des objets,
  Fusion World des éclairs et des bulles. Non corrigé.

### Objectif fixé par le propriétaire (31 décembre)

Un seul modèle, hors ligne, qui prend n'importe quelle carte, même inconnue, et rend à la volée des masques propres, plus
ou moins sophistiqués. Les réglages portent sur des **caractéristiques**, jamais sur un nom de jeu : personnage mat ou
non, force des effets, luminosité du décor, finesse des détails, bordure et texte inclus ou non, relief. Les masques
Pokémon, Lorcana, Magic et Fusion World ne servent que d'exemples.

État : l'entrée « style » du modèle est encore un numéro de jeu. À remplacer par ces caractéristiques, mesurées sur chaque
masque officiel. Ordre prévu : personnage (en cours), sortie « effets » (calques Dokkan, puis zones claires de Magic),
caractéristiques en entrée, relief. Test final : cartes inconnues, une planche par caractéristique.

### Essais

- `tri` (`corrige9.py`) : départ `effets.pt` (version 3), masques triés, 22 réparés et 27 cartes corrigées. **Meilleur
  modèle à ce jour**, gardé sur le Mac, ni publié ni branché.

| Juge (avec la silhouette de l'app)        | `effets` (version 3) | `tri` |
| ----------------------------------------- | -------------------- | ----- |
| Jeux appris, 39 vraies cartes             | 97,5                 | 98,3  |
| dont Naruto JCC                           | 94,0                 | 98,0  |
| Séries jamais apprises, 19 cartes         | 93,2                 | 93,8  |
| Ultra Challenge, 4 cartes (série apprise) | 79,0                 | 97,9  |
| Pokémon officiel                          | 93,1                 | 93,8  |
| Lorcana officiel                          | 91,1                 | 90,7  |
| Fusion World officiel                     | 73,7                 | 73,1  |
| Ninja Cards                               | 88,1                 | 85,6  |
| Habillages fabriqués                      | 86,5                 | 84,6  |

Un écart de moins d'un point ne prouve rien. À l'œil, moins de décor, de texte et d'énergie sur les vraies cartes.

- `calques` (`corrige10.py`, lancé le 31 décembre, départ `tri`) : 41 masques retouchés, 824 cartes Dokkan et 157 BanG
  Dream relues à l'œil (26 et 8 écartées : nuage, rocher, énergie ou meuble collé au personnage), 35 vraies cartes Bleach
  corrigées. À comparer à `tri` ; surveiller Ninja Cards et les habillages fabriqués, en recul avec `tri`.
- Masques Magic : souvent personnage sombre, décor moyen, effets clairs, mais la règle change d'une carte à l'autre.
  Sur les 6 cartes jamais apprises, la version 3 rend bien le personnage et le décor, mal ce qui brille fort (lames,
  glace, rubans). Piste : en tirer des exemples de personnage et d'effets en style peint, après contrôle à l'œil.
- Les notes « jamais vus » se lisent sans Ultra Challenge, désormais appris. Garder seulement ce qui bat la version 3.

### Sources cherchées hors de l'app

| Source                                                                    | Contenu                                                          | État                                                                                   |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| [DokkanInfo](https://dokkaninfo.com)                                      | décor, personnage, effets ; 426 × 568 ; 2 876 numéros            | accord transmis le 31 décembre ; téléchargement en cours                               |
| [Naruto Blazing](https://naruto-blazing.fandom.com)                       | 1 377 portraits 1000 × 1000                                      | vu : image finie, aucune transparence, donc pas de masque ; utile comme test difficile |
| [Bestdori](https://bestdori.com) (BanG Dream)                             | carte et personnage, au plus 4 382 paires                        | conditions non trouvées ; recalage à faire                                             |
| [sekai.best](https://sekai.best) (Project Sekai)                          | carte et détourage, 1 499 cartes                                 | `robots.txt` refuse l'entraînement ; écarté                                            |
| [See-through](https://github.com/shitagaki-lab/see-through)               | outil : parties du personnage et profondeur                      | code Apache-2.0 ; licence des poids non indiquée, pas de jeu                           |
| [Bleach Brave Souls](https://bleach-bravesouls.fandom.com)                | 1 029 images 2664 × 1223 d'un même format                        | une vue : personnage sur fond gris clair, pas de masque                                |
| [One Piece Treasure Cruise](https://github.com/optc-db/optc-db.github.io) | images 640 × 512                                                 | la transparence garde décor et effets : pas un masque de personnage                    |
| [Dragon Ball Legends](https://github.com/GodkuHacking/DBLA-official)      | environ 55 personnages détourés, jusqu'à 2048 × 2048, sans décor | extraction de fans : la licence du dépôt ne couvre pas les dessins                     |

- [ ] Environ 270 masques écartés restent à reprendre à la main, hors Magic.
- [ ] Profondeur : après le personnage et les effets, essayer See-through comme professeur, résultats à contrôler.

Fichiers hors dépôt, dans `~/Placarr-kaggle/` : `code/corrige9.py`, `code/corrige10.py`, `code/dokkan.py`,
`code/retouches.txt`, `silhouettes/controle/` (tri et masques réparés), `silhouettes/vraies/` (27 cartes corrigées).
