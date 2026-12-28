# Bilan : app-kayou-bandai (28 décembre 2026, 10 h 50)

Session `local_5581e4da-9bfa-4077-9252-25d89afd3f55`. Le détail complet est dans
`docs/backlog/2026-12-27-app-kayou-bandai.md`. Les nombres ci-dessous ont été relus sur le disque
entre 10 h 45 et 10 h 51, pendant qu'une Sync Masters repartait : ils peuvent encore bouger.

## 1. Demandé

- Ouvrir les applications Kayou et Bandai, comme Pokémon TCG Live et Lorcana : masques de foil,
  effets de finition, faces de cartes ?
- Accords donnés par le propriétaire : les cinq premières applications (« Oui, les cinq »), Ninja
  Cards (1 021,9 Mo), ses 100 masques « rare » (11,2 Mo), puis le téléchargement par la Sync de
  Masters Tutorial et ONE PIECE Teaching (« Oui, branche »).
- Demandes venues des autres sessions : Leaders Masters inversés, faces d'un autre tirage, listes et
  produits vidés par une coupure réseau, étape `arena`, images deckplanet, comptages.
- Suppression des quatre vieilles copies du dépôt Arena : accord « Oui, supprime », donné dans la
  session d'audit.

## 2. Fait et vérifié

**Commité, pas poussé** (`876f3400`, 63 fichiers, avec d'autres travaux Bandai) :

- BANDAI TCG+ lu par la Sync (Masters FR et EN, promos One Piece).
- Masters Tutorial et ONE PIECE Teaching téléchargées et lues par la Sync, signature contrôlée.
- Leaders Masters et Fusion World remis à l'endroit ; face d'un autre tirage mise de côté.
- Listes et produits dbscards : une lecture coupée garde ce qui est connu.

**Non commité**, posé dans le projet à 10 h 39 par « Backlog reprise », 11 fichiers :

- `src/providers/dragonball/dbscg/extract.ts`
- `src/providers/dragonball/dbscg/harvest/buildMastersFacts.ts`
- `src/providers/dragonball/dbscg/install/arena.ts`, `arena.test.ts`, `syncArena.test.ts` (nouveau)
- `src/providers/dragonball/dbscg/disk/fetchFaces.ts`, `fetchFaces.test.ts`
- `src/providers/dragonball/dbsfw/disk/fetchFaces.ts`, `otherPrintFaces.test.ts`
- `src/providers/shared/softban.ts`, `softban.test.ts`

Ils évitent de recloner le dépôt Arena (968 Mo), retirent les clones interrompus et lisent le 403
d'une image absente de deckplanet comme une absence. Chaque correctif a passé ses tests seul. **Les trois réunis
n'ont pas de résultat de test** : lancement arrêté, Mac saturé. La session d'audit s'en charge.

**Sync Masters** : un tour complet s'est terminé à 10 h 40 (`last-run.json`), avec l'ancien code.

| Mesure                         | Avant | À 10 h 50 |        Attendu |
| ------------------------------ | ----: | --------: | -------------: |
| Produits                       |   133 |       371 |            371 |
| Contenus de produits           |     0 |     2 495 | 4 013 au moins |
| Liste dbscards FR              | 5 457 |     5 457 |  environ 7 765 |
| Liste dbscards EN              | 3 834 |     3 834 |          3 834 |
| Images Masters Tutorial posées |     0 |       115 |            115 |
| Vieilles copies Arena          |     4 |         4 |              0 |

« Attendu » pour les contenus et la liste FR : l'état du 27 décembre à 21 h 47, avant la coupure.
J'avais annoncé 183 produits à la fin de ce tour : c'était faux, il y en a 371.

## 3. Commencé, pas fini

- **Sync Masters relancée** après 10 h 40, puis remise en attente (7e essai) par le redémarrage du
  worker. Ce tour-là doit relire la liste FR et les produits, compléter les contenus, retirer les
  quatre copies et redemander deckplanet. Suivi par la session d'audit. Prochain geste : relire le
  tableau ci-dessus à la fin.
- **Images deckplanet** : 1 127 dossiers EN sur 9 868 n'en ont pas. Le gain n'est pas connu ; sur 24
  tirées au hasard par « Backlog reprise », 10 existaient chez eux.
- **One Piece** : Teaching et TCG+ sont branchés, mais aucune Sync One Piece n'a tourné depuis (la
  dernière est du 26 décembre). 0 image de ces deux sources sur le disque.
- **Fusion World** : dernière Sync le 26 décembre, donc avant les corrections. Les 1 852 parallèles
  qui montrent un autre tirage (1 805 EN, 47 JA) et les Leaders inversés attendent la prochaine.
- **Fiches produit Pokémon** : 1 seule relue sur 420 le 27 décembre à cause de la coupure. À recompter
  après une Sync Pokémon lancée le 28 décembre après 17 h 20.
- **Leaders Masters inversés** (331 FR, 186 EN le 27 décembre) : l'étape des faces est passée depuis,
  mais je n'ai pas recompté. Script : `leaders.mts` (partie 7).

## 4. Pas commencé ou signalé en route

- `apksigner` manque dans l'image Docker : sur le NAS, la lecture des deux applications sera
  refusée et signalée.
- `P-069` et `P-069` PR EN : dbscards ne publie que la face éveillée, le recto reste faux.
- `BT1-080` PR EN : le tampon « Judge » n'est pas sur l'image de l'application.
- TCG+ Masters : 185 images écartées faute de preuve (55 FR, 130 EN).
- Fusion World : 85 parallèles sans adresse exacte chez dbscards (10 EN, 75 JA).
- 627 numéros Masters sans texte de carte : le dépôt Arena ne les connaît pas.
- One Piece `ST01-007` et `ST01-008` : autre cadrage dans l'application, laissées dehors.
- Unity 6000.7 (lots au format 9) : `unityfs-js` ne les lit pas. À prévoir si Pokémon ou Lorcana y
  passe.
- 352 images d'aide du site One Piece et environ 150 fichiers fixes Kayou jamais ouverts. Intérêt
  faible.
- **`docs/one_piece_tcg.md`** : réglé sur le fond, l'application a été ouverte et la partie 4c le
  raconte. Il reste à corriger le tableau de la partie 2, qui dit seulement « Non » sans renvoyer à
  4c. La conclusion ne change pas : aucun masque de foil. Les faces, elles, sont utiles.

## 5. Décisions du propriétaire

1. Ajouter `apksigner` à l'image Docker ? **Oui**, sinon le NAS ne lira pas ces deux applications.
2. Ouvrir BANDAI データカードパス (142,7 Mo) ? **Non** : boutiques, missions et points.
3. Montrer dans Kayou, avec ton compte, la fiche d'une carte brillante ? **Facultatif** : rien dans
   le code lisible n'annonce un masque.
4. Installer Combat Navigator (468 Mo, iPhone, App Store japonais) ? **Non** : le client Fusion World
   donne déjà mieux que ce qu'on peut en attendre.
5. Créer un effet or ou holo « inspiré » de Ninja Cards pour Kayou ? **Plus tard**, et marqué comme
   inspiré, jamais comme officiel.
6. Supprimer les fichiers de travail des applications (environ 5,6 Go, partie 7) ? **Oui, sauf** les
   shaders et les masques de Ninja Cards (113 Mo).

## 6. Données officielles, par jeu

« Dossiers » = cartes ayant au moins un recto sur le disque, toutes sources confondues. Un dossier
n'est pas un tirage : il y en a parfois plus que de tirages au catalogue.

### Dragon Ball Masters (8 698 tirages)

| Donnée           | Source                   | État                                   | Nombre                                  |
| ---------------- | ------------------------ | -------------------------------------- | --------------------------------------- |
| Faces            | toutes                   | branché dans la Sync                   | FR 7 434 dossiers, EN 9 868             |
| dont Bandai      | site officiel, SAMPLE    | branché                                | FR 7 429, EN 8 670                      |
| dont TCG+        | API publique, SAMPLE     | branché, passé le 28 décembre          | rectos FR 410, EN 694 ; versos 22 et 58 |
| dont Tutorial    | application, sans SAMPLE | branché, passé le 28 décembre          | EN 106 rectos et 9 versos ; pas de FR   |
| Masques          | Tutorial, TCG+           | cherché : il n'y en a pas              | 0                                       |
| Foils, finitions | Tutorial, TCG+           | cherché : dorures peintes dans l'image | 0                                       |

Sources non officielles déjà branchées : dbscards (FR 6 920, EN 3 293), deckplanet (EN 8 741).

### Dragon Ball Fusion World (4 835 tirages)

| Donnée             | Source               | État                                   | Nombre                              |
| ------------------ | -------------------- | -------------------------------------- | ----------------------------------- |
| Faces              | toutes               | branché dans la Sync                   | EN 8 408 dossiers, JA 4 263         |
| dont client du jeu | Fusion World Digital | branché (travail antérieur)            | EN 2 894, JA 2 893                  |
| dont Bandai        | site officiel        | branché                                | EN 939, JA 3 232                    |
| Masques            | Fusion World Digital | branché (travail antérieur)            | 1 055 cartes dans chaque langue     |
| Foils, finitions   | Fusion World Digital | branché (shaders, textures, matériaux) | voir `docs/fusion_world_digital.md` |
| TCG+               | API publique, SAMPLE | trouvé, pas branché : aucun gain       | 4 459 entrées EN, 3 327 JA          |
| Combat Navigator   | iPhone seul          | jamais ouvert                          | —                                   |

### One Piece (5 993 tirages)

| Donnée           | Source                   | État                             | Nombre                                        |
| ---------------- | ------------------------ | -------------------------------- | --------------------------------------------- |
| Faces            | toutes                   | branché dans la Sync             | FR 3 810 dossiers, EN 5 465, JA 5 620         |
| dont Bandai      | site officiel, SAMPLE    | branché                          | FR 3 218, EN 5 203, JA 5 358                  |
| dont Teaching    | application, sans SAMPLE | branché, attend sa première Sync | 0 posée ; 62 EN et 62 JA attendues, pas de FR |
| dont TCG+        | API publique, SAMPLE     | branché, attend sa première Sync | 0 posée ; promos : 24 EN, 3 JA, 2 FR          |
| Masques          | les deux Teaching, TCG+  | cherché : il n'y en a pas        | 0                                             |
| Foils, finitions | les deux Teaching, TCG+  | cherché : il n'y en a pas        | 0                                             |

`OP01` à `OP08`, `ST01` à `ST14` et `EB01` n'ont pas d'image française chez Bandai : leur catalogue
français les montre en anglais.

### Naruto Kayou (3 791 tirages, une seule langue au catalogue)

| Donnée            | Source                     | État                                                            | Nombre         |
| ----------------- | -------------------------- | --------------------------------------------------------------- | -------------- |
| Faces             | toutes                     | branché dans la Sync                                            | 4 071 dossiers |
| dont officielles  | kayouofficial.com          | branché (travail antérieur)                                     | 1 159          |
| Masques           | application et site mobile | aucun dans la partie lisible                                    | 0              |
| Foils, finitions  | application et site mobile | aucun dans la partie lisible ; le reflet est déjà dans la photo | 0              |
| Fiches du serveur | application                | protégé, on n'insiste pas (compte, réponses chiffrées)          | inconnu        |
| Code Java         | application                | protégé, on n'insiste pas                                       | inconnu        |

Les effets lenticulaires affichés pour Kayou sont faits par Placarr, pas officiels.
NARUTO: Ninja Cards (cartes numériques) : 100 vrais masques holo et leur formule, trouvés, pas
branchés, car ils ne vont sur aucune carte papier.

### Naruto Mythos (648 tirages)

| Donnée           | Source                                  | État                                  | Nombre                  |
| ---------------- | --------------------------------------- | ------------------------------------- | ----------------------- |
| Faces            | toutes                                  | branché dans la Sync                  | FR 548 dossiers, EN 448 |
| dont officielles | cards.narutotcgmythos.com               | branché (travail antérieur)           | FR 395, EN 251          |
| Application      | recherchée le 27 décembre               | aucune trouvée                        | 0                       |
| Masques          | —                                       | aucun trouvé                          | 0                       |
| Foils, finitions | guide officiel (paires normale et holo) | vu par une autre session, pas branché | non compté              |

### Naruto Carddass (12 189 tirages)

Hors de ma demande : je n'ai fait que compter.

| Donnée           | Source               | État                                                                           | Nombre                                        |
| ---------------- | -------------------- | ------------------------------------------------------------------------------ | --------------------------------------------- |
| Faces            | toutes               | branché dans la Sync                                                           | EN 9 538 dossiers, JA 2 540, FR 1 195, IT 267 |
| dont officielles | carddas.com (Bandai) | branché (travail antérieur)                                                    | JA 42                                         |
| Application      | —                    | jamais cherché par moi ; le doc du jeu dit qu'il n'existe pas de client Bandai | 0                                             |
| Masques, foils   | —                    | jamais cherché par moi ; le doc du jeu dit qu'il n'y en a pas                  | 0                                             |

## 7. À garder avant archivage

- `bilans/pieces-app-kayou-bandai/` (13 scripts, moins de 100 Ko) : lecture des lots Unity 6000.7 et
  des shaders de Ninja Cards, comptage des Leaders, comptage de ce bilan. Copiés depuis le
  dossier temporaire, qui s'efface.
- `lot-bandai/listes-dbscards-21h47/` (5,6 Mo) : listes dbscards d'avant la coupure. **À garder tant
  que la liste FR n'est pas revenue à environ 7 765.**
- `lot-bandai/*.patch` : tout est posé, plus utile une fois les 11 fichiers commités.
- Fichiers de travail, hors dépôt, dans `data/` :

| Dossier                                       |  Poids | Utile ?                                                        |
| --------------------------------------------- | -----: | -------------------------------------------------------------- |
| `naruto/kayou/staging/app-ninja-cards-1.2.29` | 3,6 Go | garder `masques-rare/` (113 Mo) et `decoded/shaders/` (180 Ko) |
| `naruto/kayou/staging/app-kayou-1.54.0`       | 141 Mo | preuve seulement                                               |
| `onepiece/staging/app-teaching-jp-1.5.0`      | 712 Mo | la Sync reprend sa propre copie                                |
| `onepiece/staging/app-teaching-f-1.3.2`       | 577 Mo | doublon de la version japonaise                                |
| `dragonball/cg/staging/app-tutorial-2.4.1`    | 531 Mo | la Sync a sa propre copie                                      |
| `dragonball/cg/staging/app-tcgplus-2.72.1`    |  70 Mo | preuve seulement                                               |
| `dragonball/cg/staging/controle-leaders`      |   1 Mo | planche avant correction                                       |
| `dragonball/cg/staging/apks`                  |  97 Mo | **garder** : c'est la copie de la Sync                         |

Rien n'a été effacé. Le dossier temporaire de la session (5,9 Go) ne contient plus rien d'utile.

## 8. Archivable ?

**Oui, après deux choses** : le résultat des tests des 11 fichiers (session d'audit), puis leur commit sur
demande du propriétaire. Le suivi de la Sync Masters est à la session d'audit. Le reste est écrit ici et dans
`docs/backlog/2026-12-27-app-kayou-bandai.md`.
