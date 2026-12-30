# Bilan : applications officielles Yu-Gi-Oh! (28 décembre 2026)

Note détaillée : `docs/backlog/2026-12-27-app-yugioh.md`. Preuves : `app-yugioh-preuves/`, à côté de ce fichier.

## 1. Demandé

- Chercher dans Master Duel et Neuron des masques de foil, des finitions et des faces.
- Trouver une source d'APK qui serve à toutes les applications, sans téléphone.
- Trouver les liens du CDN de Master Duel, si possible depuis l'APK, et savoir les lire.
- Brancher la récolte dans la Sync du provider : rien d'irremplaçable dans `data/`.
- Relier les 18 cartes débordantes à leur tirage imprimé, et lister celles sans preuve.
- Mettre Shine et Royal dans la galerie des foils, sans les relier à une rareté sans preuve.
- Au passage : récupérer les autres langues, profiter de Trawl, télécharger Master Duel tout seul à
  chaque version, lancer la Sync Yu-Gi-Oh!, commiter et pousser la note.

## 2. Fait et vérifié

- **Lot Yu-Gi-Oh!** : commit `15eb0025`, poussé. Décision sur les raretés : `8f1dab37`, poussé.
  - Images débordantes : 18 écrites, 18 reliées à une carte, **6 à un tirage prouvé**
    (BLGG-FR138, 145, 146 et CORI-FR027, 028, 029).
  - Finitions : `ShineStyle` et `RoyalStyle`, 2 shaders et 16 textures. Vues dans l'onglet « Rendu ».
  - BLGG-FR138 regardée dans l'app : le scan reste la face principale, l'image du jeu s'ajoute.
  - Faces ygocards actives par défaut : 8 178 sur disque, 38 absentes du site.
- **Tests** : suite complète avec ce lot, 12 413 passés, 2 échecs, aucun dû à ce code d'après la
  session d'audit qui l'a lancée.
- **Première Sync** avec les images débordantes : finie le 27 à 21 h 50. Sites muets :
  `product-images.tcgplayer.com` ; partiels : `static.ygocards.fr`, `www.scanflip.fr`.
- **Non commité** : `docs/foil_apk_sources.md` (TCG Live est bien sur APKPure) et
  `docs/backlog/2026-12-27-app-yugioh.md` (animations de monstres, points périmés).

## 3. Commencé, pas fini

- **Sync `cmy72vj6z00001putqbn2xn1g`**, lancée le 28 à 10 h 31. C'est le premier vrai passage du
  téléchargement automatique (273 Mo).
  - Version 94 trouvée seule, téléchargement commencé vers 10 h 32.
  - **Coupée** : les workers ont redémarré à 10 h 44 et 10 h 45. Dernier signe de vie de la tâche à
    10 h 40.
  - À 10 h 51, elle est toujours notée « en cours » au nom du worker disparu, et n'avance pas.
  - Le code la rend à la file après 30 minutes de silence, soit vers 11 h 11. Le téléchargement
    repartira de zéro : le fichier partiel est dans un dossier temporaire, sans reprise.
  - **Résultat final** : voir la fin de ce fichier.

## 4. Pas commencé ou signalé en route

- **Pièces de monstres animés** (nouveau, voir partie 6) : rien n'est branché.
- **6 cartes débordantes sans tirage prouvé** : MAMO-001, 003, 004 ; MAMS-004, 122, 123. Il manque une
  face au bon dessin ; la Sync les reliera alors seule. Les six de RA05 sont prouvées (voir plus bas).
- **Défaut** : YGOPRODeck sert l'illustration normale pour ces tirages. Notre face anglaise montre
  donc le mauvais dessin.
- **Liens du CDN** : relevés le 27 décembre, sans doute provisoires. S'ils meurent, la Sync le dit et
  garde les images en place ; il faut alors relancer le jeu et refaire
  `curated/sources/masterduel-cdn.json`. L'adresse ne se déduit pas de l'APK.
- **Région japonaise (`ocg`)** : ni listes ni images. Il faut un passage du jeu en japonais.
- **44 cartes débordantes** connues de la table du jeu, absentes du CDN.
- **Neuron** : archives d'images publiques mais chiffrées. Non téléchargées, non déchiffrées.
- **Duel Links** : pas ouvert (81 Mo, accord nécessaire).
- « 5 noms illisibles » dans l'étape des masques : antérieur à ce travail, non traité.
- Le contrôle de signature des APK est sauté si `apksigner` manque, ce qui est le cas de l'image
  Docker (déjà écrit dans `docs/foil_apk_sources.md`).

## 5. Décisions du propriétaire

- **Prise** : aucune rareté papier ne reçoit Shine ou Royal.
- **Fait** : les 11 593 faces françaises de ScanFlip sont reprises (voir plus bas).
- **Fait** : l'essai des pièces de monstres, concluant (voir plus bas).
- **À prendre** : effacer la copie de travail du jeu et la capture réseau (partie 7) ?
  Recommandation : décider des pièces de monstres d'abord, puis effacer.
- **À prendre** : ouvrir Duel Links (81 Mo) ? Recommandation : plus tard, rien n'indique un gain.

## 6. Données officielles

| Donnée                        | Source                | Dans la Sync | Nombre                                  |
| ----------------------------- | --------------------- | ------------ | --------------------------------------- |
| Images débordantes, détourées | CDN Master Duel       | oui          | 18, dont 6 reliées à un tirage français |
| Finitions Shine et Royal      | APK Master Duel       | oui          | 2                                       |
| Masques de mise en page       | APK Master Duel       | non, inutile | 5 ; nos zones tombent à 0,7 point près  |
| Masque par carte ou rareté    | Master Duel           | n'existe pas | 0                                       |
| Monstres animés, en pièces    | téléchargement du jeu | **non**      | 533, dont 486 reliables à nos cartes    |
| Illustrations sans cadre      | téléchargement du jeu | **non**      | 14 237 numéros, région TCG et commune   |

**Faces par langue** (compté sur disque le 28 décembre ; aucune ne vient de Master Duel, qui n'a pas de
carte complète) :

| Langue   | Tirages | Avec image | Sans image |
| -------- | ------- | ---------- | ---------- |
| français | 35 074  | 22 656     | 12 418     |
| anglais  | 39 116  | 39 116     | 0          |

Les 12 418 manquantes : 12 057 attendues de ScanFlip, 361 de YGOPRODeck. Les images du jeu ne portent
pas de texte : elles ne changent pas selon la langue.

### Le jeu a-t-il une silhouette du monstre seul ?

**Pas toute faite, mais oui en pièces détachées.** Les animations d'invocation
(`duel/timeline/duel/monstercutin/tcg/p<numéro Konami>/`) contiennent le monstre découpé en morceaux
transparents, sans décor, avec un squelette d'animation Spine.

- **533 monstres**, 334 Mo pour les images et les squelettes. **486** ont un numéro présent dans notre
  catalogue YGOPRODeck. Les 47 autres ne sont pas reliés, cause non cherchée.
- **14 des 18 cartes débordantes** en ont une. Sans : 22770, 22812, 22822, 22823.
- **Les effets sont souvent à part et nommés** : `BodyThunderA`, `EF_HeadEffect` (22815), `Thunder_01`
  (22768), `EffectSword`, `EffectLight_01` (23034). Pas toujours : 22809 n'a aucune pièce au nom
  d'effet, et les noms ne suivent pas une règle unique.
- **Vu** sur 22815, 23034 et 22804 : le style et les détails des pièces sont ceux de la carte.
  Voir `app-yugioh-preuves/decoupe-et-pieces-du-monstre.png`.
- **Pas prouvé** : que les pièces assemblées se posent exactement sur l'illustration. La pose du
  squelette peut différer. Il faut un essai : assembler, puis caler sur l'image.
- **Attention aux droits d'usage** : lire le format Spine avec son lecteur officiel demande une licence.
  Lire soi-même les positions du fichier JSON l'évite.

## 7. À garder avant archivage

Rien n'est effacé.

| Quoi                                                                           | Taille        | Garder ?                                                             |
| ------------------------------------------------------------------------------ | ------------- | -------------------------------------------------------------------- |
| `app-yugioh-preuves/` : noms des 34 662 fichiers, monstres, scripts            | 2,5 Mo        | oui                                                                  |
| `yugioh-*.patch`, `.tgz`, `.png` dans le dossier de notes                      | 5 Mo          | non, tout est commité ; les deux planches aident                     |
| Copie du jeu, `/private/tmp/claude-1750933457/s/605973380777/scratchpad/cache` | 5,5 Go        | jusqu'à la décision sur les pièces de monstres                       |
| `data/yugioh/staging/app-masterduel/`                                          | 793 Mo        | non, la Sync retélécharge le paquet                                  |
| `data/yugioh/staging/app-neuron/`                                              | 903 Mo        | non, sauf reprise de Neuron                                          |
| Capture réseau : `scratchpad/mitm/` et `scratchpad/cap.pcap`                   | 15 Mo et plus | **non, à effacer** : peut contenir des jetons du jeu. Non copiée ici |

`/private/tmp` peut être vidé par un redémarrage du Mac : la copie du jeu serait alors à
retélécharger en relançant le jeu dans l'émulateur.

## Ajout du 28 décembre, 11 h : les faces ScanFlip absentes

**Cause prouvée : les images ont existé, puis ont été effacées du disque, et la Sync ne sait plus
les refaire.**

1. **Effacées.** Depuis la première version du code, l'index ne note une face qu'après l'avoir écrite.
   245 séries manquent en entier, dossier compris, presque toutes de L5DD à la fin de l'alphabet ;
   229 sont complètes, 13 à moitié. Les fichiers restants datent presque tous du 16 septembre 2026.
   La date de l'effacement n'est pas prouvée ; l'incident Synology de novembre est le suspect
   naturel.
2. **Pas refaites.** ScanFlip a changé de site. L'ancien point d'accès répond 400, et la page de
   secours annonce 500 cartes mais n'en affiche que 20. La moisson s'arrête à la première page
   incomplète : **79 cartes lues sur 42 740**. Ces 79 ont remplacé la liste complète. La dernière Sync
   n'a donc demandé aucune image au CDN.
3. **Les adresses marchent encore** : 6 essayées sur 6 répondent, avec la bonne taille d'image.

**Compte exact** sur les 12 057 : **11 593 sont françaises et refaisables**, 149 sont des images anglaises
notées sur un tirage français, 315 n'ont pas de titre français (portugais, anglais, espagnol surtout).
Le dossier écrit dans l'adresse dit la langue.

**Patch** : `pose-2026-12-28/yugioh-scanflip.patch`, `install/scanflip.ts` et son test (nouveau). Présent
dans `src/` depuis 11 h 41, pas encore commité.

- Une moisson partielle complète la liste connue, elle ne la remplace plus.
- Une face notée dont le fichier a disparu est reprise à son adresse, si l'image est française.
- 3 tests passent, types et ESLint propres. Essai à blanc sur une copie du vrai index : 11 593
  demandées, sans téléchargement. À la première Sync : environ 1 Go et une à deux heures (estimation, à
  0,3 s et 90 Ko par image).

**À savoir**

- **Accord** : ScanFlip a donné son accord au propriétaire, d'après la session « Backlog reprise ».
  L'historique du NAS n'a pas de copie des images, d'après elle aussi.
- **Adresses** : 34 712 dans `catalog.sqlite`, toujours présentes à 11 h 42. Le site ne les redonne plus.
  Copie complète dans `app-yugioh-preuves/adresses-scanflip.tsv.gz`.
- **Trouvaille** : l'index contient l'adresse des images « extended art » de Magnificent Monsters
  (`MAMO-EN001` à `EN018`, suffixe `EA`), rangées à tort en français. MAMO-001, 003 et 004 font partie des
  cartes débordantes sans preuve : ces images pourraient la donner. Elles sont **anglaises**, et l'accord
  noté porte sur les faces françaises : non téléchargées.

### Reprise faite, de 11 h 18 à 11 h 44

- **11 593 images écrites sur 11 593, aucun échec**, 786 Mo. Lancée depuis une copie du code corrigé,
  sans toucher à la base ni à `src/`.
- Contrôle : 11 593 fichiers WebP entiers, 12 tirés au hasard regardés (tous nets et français), 3 servis
  par l'application.
- **Tirages français avec image : 34 249 sur 35 074** (22 656 avant).
- Il en manque 825 : 464 dont l'adresse ScanFlip n'est pas une image française ou dont le titre français
  manque, et 361 d'YGOPRODeck.
- 3 620 autres scans français manquent, mais ces tirages affichent déjà une face ygocards.fr.
- **Six cartes débordantes de plus sont prouvées** par ces scans, avec la mesure du code en place :
  RA05-FR141 (0,68), 142 (0,60), 143 (0,61), 146 (0,65), 148 (0,65) et 149 (0,68). Les 31 autres tirages
  comparés donnent 0,22 au plus, pour un seuil à 0,45. Paires regardées : même dessin
  (`app-yugioh-preuves/six-debordantes-ra05.png`). La prochaine Sync les reliera seule : 12 sur 18.

## Ajout du 28 décembre, 11 h 45 : la Sync Yu-Gi-Oh! n'a pas fini

`cmy72vj6z00001putqbn2xn1g` a été **annulée à 11 h 41**, avec celles de Masters et de Magic. Je n'ai pas
trouvé qui l'a demandé. Elle n'avançait plus depuis 11 h 18 : le worker qui la portait a donné son
dernier signe à 11 h 19 min 58, et un autre a démarré vers 11 h 20 min 43. **La cause de cet arrêt n'est
pas prouvée** ; aucun fichier de `src/` daté de ce moment-là. ygocards.fr répondait bien à 11 h 43.

- **Fait** : Master Duel version 94 téléchargé et installé seul, signature vérifiée, à 11 h 12.
- **Pas fait** : la liste ygocards.fr (page 100 passée), puis toute la suite, dont les finitions et les
  cartes débordantes. Celles en place datent de la Sync du 27 décembre : 2 finitions, 18 images.
- **Avant de la relancer** : figer `src/` et `scripts/`. Vu à 12 h 14, chaque écriture relance le worker,
  aussitôt s'il est libre (11:52:43 → 11:52:50, 11:58:44 → 11:58:56), au bout de 10 minutes au plus s'il
  porte une Sync. Trente fichiers écrits entre 11 h 52 et 12 h 14 : aucune Sync ne peut finir ainsi.
- **À contrôler après la prochaine Sync** : 12 cartes débordantes reliées sur 18 ; la lecture des finitions depuis la version 94, les sites
  muets ou partiels, et les adresses ScanFlip.

## Ajout du 28 décembre, 11 h : les monstres animés comme silhouettes

**Oui, ils peuvent servir de silhouettes, avec un tri.** Dix monstres assemblés depuis la copie locale, par
un petit programme écrit d'après les seules données JSON (os, maillages, atlas), sans le lecteur Spine.
Les pièces au nom d'effet sont retirées. Calage automatique : échelle et position.

Sur l'illustration normale, les dix tombent au bon endroit :

| Monstre | Accord des couleurs | Pixels fidèles | Part du monstre dans l'image |
| ------- | ------------------- | -------------- | ---------------------------- |
| 22977   | 0,84                | 85 %           | 75 %                         |
| 8258    | 0,83                | 87 %           | 92 %                         |
| 10534   | 0,82                | 81 %           | 97 %                         |
| 22690   | 0,71                | 75 %           | 73 %                         |
| 22976   | 0,70                | 66 %           | 50 %                         |
| 13418   | 0,67                | 74 %           | 95 %                         |
| 22693   | 0,67                | 74 %           | 62 %                         |
| 18510   | 0,66                | 70 %           | 50 %                         |
| 14952   | 0,55                | 72 %           | 87 %                         |
| 13358   | 0,48                | 73 %           | 88 %                         |

Accord : corrélation des couleurs sous le monstre. Pixel fidèle : écart moyen sous 45 sur 255.

Sur les sept cartes débordantes, contre la découpe officielle :

| Image | Silhouette dans la découpe | Découpe couverte |
| ----- | -------------------------- | ---------------- |
| 22768 | 99 %                       | 61 %             |
| 23034 | 98 %                       | 79 %             |
| 22771 | 97 %                       | 63 %             |
| 23033 | 96 %                       | 68 %             |
| 22809 | 95 %                       | 79 %             |
| 22815 | 93 %                       | 76 %             |
| 22804 | 89 %                       | 83 %             |

- **Lecture** : ce que l'assemblage dit « monstre » l'est presque toujours. La découpe officielle est plus
  large, surtout à cause des auras : c'est ce que ces silhouettes retirent.
- **Limite** : la pose de repos n'est pas toujours celle du dessin. Queue et jambes de 14952, cheveux de
  22976, queue de 13358 : le bras ou la queue tombe à côté. Le contour n'est donc pas exact au pixel.
- **Effets** : reconnus à leur nom. La sphère de 22976, nommée « Sphere », reste dans la silhouette.
- **Usage conseillé** : garder les monstres dont l'accord dépasse un seuil, et ignorer à l'entraînement les
  zones où les couleurs ne concordent pas. Le seuil se fixe en regardant une centaine de cas.
- **Coût** : environ 7 secondes par monstre, soit une heure pour les 533. Rien à télécharger.
- **Refaisable par la Sync** : oui, les adresses du CDN sont dans les listes déjà lues. Pas branché.

Planches, programme et réglages : `app-yugioh-preuves/monstres/`.

## Ajout du 30 décembre : la Sync Yu-Gi-Oh! finie et contrôlée

Quatre Sync Yu-Gi-Oh! se sont terminées depuis (deux le 28, une le 29, une le 30). La dernière,
`cmy9ay5fh001jnyutivz2374k`, a fini le 30 à 2 h 28, en une heure environ. Contrôle fait sur les fichiers, l'index
et le journal. RA05-FR141 regardée ensuite dans l'administration : le scan reste la face affichée, l'image du
jeu s'ajoute.

- **Cartes débordantes : 12 reliées sur 18**, comme prévu. Les six de RA05 ont leur image du jeu.
- **Les six autres ne sont pas une panne.** MAMO-001, 003 et 004 ont une face française depuis le 28
  (Le Repaire du Dragon), mais elle montre la version ordinaire, dessin dans son cadre. Paires regardées ;
  0,07 pour MAMO-001. Aucune face française de MAMS au catalogue.
- **Master Duel** : version 94 reconnue à jour, sans nouveau téléchargement. Finitions en place, à jour.
- **Images** : 34 394 lignes sur 35 074 rangées en français ont leur fichier. Les 680 autres sont surtout des
  codes portugais (559) ou anglais. Les vrais tirages français sans image sont 51 (relevé du 29 décembre).
- **Adresses ScanFlip : 34 466 dans `catalog.sqlite`**, contre 34 712 dans la copie. Les 246 de moins :
  146 remplacées par l'adresse du Repaire du Dragon, avec sa face ; 100 de la série SAST vidées, car ces
  tirages affichent la face ygocards.fr et une face n'hérite plus du lien d'une autre. Les adresses SAST
  restent dans `logs/scanflip/cards-fr.json`. Cinquante autres pointent vers un autre scan français. Rien de perdu.
- **Sites** : `product-images.tcgplayer.com` muet (1 demande, 404) ; `static.ygocards.fr` partiel (18 images
  absentes du site sur 19) ; les autres répondent.

**Reste** : 8 078 faces ygocards.fr gardent dans l'index un lien vers ScanFlip, écrit avant cette règle. Le lien
ne montre donc pas l'image affichée. Et les 100 de SAST n'ont aucun lien. Il faudrait y écrire l'adresse ygocards.fr.

**Mention « empruntée à »** : l'illustration de Master Duel était dite empruntée à la carte affichée elle-même.
Corrigé le 30 décembre (`supplemental` au lieu de `borrowedFrom`), 21 tests passent.

## 8. Archivable ?

**Oui** pour le contrôle de la Sync. Les restes sont dans `docs/backlog/2026-12-27-app-yugioh.md`.
