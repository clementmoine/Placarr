# Un modèle de masques pour tous les jeux (2026-12-28)

But, demandé par le propriétaire : **un modèle qui sait refaire les masques connus, en créer pour
des cartes qui n'en ont pas, et pour des jeux qui n'en ont jamais eu** (Leclerc, Naruto CCG et
Carddass, Lamincards, Mickey de Lorcana…), avec **toutes les couches** nécessaires pour poser un
foil. Suite de [2026-12-26-masques-foil-automatiques.md](2026-12-26-masques-foil-automatiques.md).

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
Naruto Mythos ([détail](2026-12-28-sources-foil-autres-jeux.md)). Petits, ils jugent la zone, pas la finesse.

## Ordre de travail

1. Test commun « l'officiel passe avant », pour tous les jeux.
2. Finir l'entraînement long en cours (silhouette) et le comparer à la version publiée.
3. ~~Préparer les étiquettes de couches~~ : fait le 28 décembre. Fusion World 4 784 cartes (anglais et
   japonais), Lorcana 6 858, relief Pokémon 6 180, zone des reverses Pokémon 18 507 (français et anglais).
4. Premier entraînement à sept couches (personnage, texte, cadre, dessin, brillance, relief, reverse),
   programmé après l'entraînement en cours : d'abord l'épreuve du jeu caché (1 200 étapes, Fusion World
   jamais montré), puis 8 000 étapes sur tout. L'épreuve ne juge que texte, cadre et dessin : le point
   de départ a déjà vu la silhouette de cartes Fusion World.
5. Sync Magic complète (lancée le 28 décembre), puis ajouter ses masques et ses illustrations seules.
   Ajouter aussi les 533 monstres de Master Duel : dix essayés, dix bien calés, mais une queue ou des
   cheveux n'ont pas toujours la pose du dessin ; ces zones sont à ignorer à l'entraînement.
6. Essais des cartes fabriquées (générateur écrit : quatre langues, cadres jamais vus), puis essais à l'œil sur les jeux sans masque.
7. Publier une version seulement si elle fait mieux partout ; brancher les couches dans la Sync et
   le banc d'essai de l'admin.
8. Mettre à l'abri les scripts d'entraînement, qui ne sont que dans un dossier temporaire.

## Lectures

- [LayerD](https://arxiv.org/html/2509.25134v1) (ICCV 2025) : découpe une affiche en couches, du
  dessus vers le dessous, avec le même type de modèle que le nôtre, réentraîné sur 19 478 designs.
  Échoue sur les petits objets. Pas de note chiffrée sur des designs d'un autre genre.
- [BiRefNet-V2](https://arxiv.org/abs/2611.11272) (novembre 2026) : la suite du modèle que nous
  réentraînons, 0,896 → 0,936 sur sa mesure de référence, en figeant presque tout le tronc. 312 M de
  paramètres, donc lourd pour ce Mac ; licence des poids à vérifier. À essayer si le nôtre plafonne.
- [SINE](https://arxiv.org/html/2410.04842v2) : reçoit une carte et son masque en exemple, puis refait
  la même chose sur une autre. Intéressant pour un jeu dont une seule carte a un masque. Adresse des
  poids non trouvée.
