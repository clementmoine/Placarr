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
- **12 cartes débordantes sans tirage prouvé** : RA05-141, 142, 143, 146, 148, 149 ; MAMO-001, 003,
  004 ; MAMS-004, 122, 123. Il manque une face au bon dessin ; la Sync les reliera alors seule.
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
- **À prendre** : refaire les 11 593 faces françaises depuis ScanFlip, malgré ses conditions
  d'utilisation ? Recommandation : chercher d'abord les fichiers dans l'historique du NAS.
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

**Patch** : `pose-2026-12-28/yugioh-scanflip.patch`, `install/scanflip.ts` et son test (nouveau). Non posé.

- Une moisson partielle complète la liste connue, elle ne la remplace plus.
- Une face notée dont le fichier a disparu est reprise à son adresse, si l'image est française.
- 3 tests passent, types et ESLint propres. Essai à blanc sur une copie du vrai index : 11 593
  demandées, sans téléchargement. À la première Sync : environ 1 Go et une à deux heures (estimation, à
  0,3 s et 90 Ko par image).

**À savoir avant de lancer**

- **Conditions du site** : la page de ScanFlip dit que l'aspiration de ses données est contraire à ses
  conditions d'utilisation, et le dit aussi aux IA. C'est au propriétaire de décider. **Réponse du 28 décembre : ScanFlip a donné
  son accord au propriétaire.**
- **Sans rien télécharger** : l'historique de Synology Drive ou la corbeille du NAS a peut-être encore
  `data/yugioh/cards/fr/`. À regarder d'abord.
- **Adresses fragiles** : elles ne sont plus que dans `catalog.sqlite`, et le site ne les redonne plus.
  Copie des 26 534 dans `app-yugioh-preuves/adresses-scanflip.tsv.gz`.
- **Trouvaille** : l'index contient l'adresse des images « extended art » de Magnificent Monsters
  (`MAMO-EN001` à `EN018`, suffixe `EA`), rangées à tort en français. MAMO-001, 003 et 004 font partie des
  12 cartes débordantes sans preuve : ces images pourraient la donner.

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

## 8. Archivable ?

**Pas encore** : il manque la fin de la Sync.
