# Applications officielles Yu-Gi-Oh! : Master Duel et Neuron (2026-12-27)

But : savoir si un client officiel contient des masques de foil, des textures ou
shaders de finition, et des faces utiles au catalogue.

**État : le contenu livré à l'installation est lu. Pour Master Duel, la liste complète des
fichiers téléchargés ensuite est lue aussi**, et les fichiers de masques sont ouverts. Les
archives de Neuron restent fermées, voir « Couverture ».

Le propriétaire a accepté le téléchargement des paquets, puis le lancement de Master Duel
dans un émulateur Android (`pocket_dump`) et l'interception de son trafic avec `mitmproxy`.
Le jeu a accepté le certificat sans modification. Aucun compte Konami lié. Ni jeton, ni
cookie, ni en-tête enregistré.

## Verdicts

| Application | Masques                                                                                        | Finitions                        | Faces françaises                                       |
| ----------- | ---------------------------------------------------------------------------------------------- | -------------------------------- | ------------------------------------------------------ |
| Master Duel | cartes débordantes : **harvest**, 18 détourages officiels ; mise en page : **skip**, déjà fait | **harvest** : Shine et Royal     | **skip** : aucune face complète                        |
| Neuron      | **skip** : aucun dans le paquet                                                                | **skip** : aucune dans le paquet | **bloqué** : archives chiffrées, français peu probable |
| Duel Links  | non ouvert                                                                                     | non ouvert                       | non ouvert                                             |

## Fiches

| Application | Paquet Android                | Version (code) | Moteur            | XAPK   | iOS    |
| ----------- | ----------------------------- | -------------- | ----------------- | ------ | ------ |
| Master Duel | `jp.konami.masterduel`        | 2.9.0 (94)     | Unity 6000.3.18f1 | 273 Mo | 352 Mo |
| Neuron      | `jp.konami.YugiohOcgSupports` | 4.15.0 (119)   | Unity 6000.3.12f1 | 170 Mo | 653 Mo |
| Duel Links  | `jp.konami.duellinks`         | 11.3.0         | non examiné       | 81 Mo  | 152 Mo |

- Fiches officielles :
  [Master Duel](https://play.google.com/store/apps/details?id=jp.konami.masterduel),
  [Neuron](https://play.google.com/store/apps/details?id=jp.konami.YugiohOcgSupports),
  [Duel Links](https://play.google.com/store/apps/details?id=jp.konami.duellinks).
- Signataire annoncé des cinq APK : « Konami Digital Entertainment Co., Ltd. ».
  `apksigner` les valide tous. Empreinte SHA-256 du certificat :
  - Master Duel `f764822437950fba21adac85f119c20a6a156e4da57f5abfe8ceb1037ecc8dbf`
  - Neuron `4bc0903c7521a7383400831b61936bb2fd586abd599189643613a01d91c1b652`
- Copies sur disque : `data/yugioh/staging/app-masterduel/` (773 Mo) et
  `data/yugioh/staging/app-neuron/` (918 Mo). Les textures et shaders lus sont dans
  `app-masterduel/export/`.

## Master Duel

Contenu lu : 863 textures, 868 matériaux, 454 shaders. L'essentiel est dans
`assets/bin/Data/datapack.unity3d` du paquet `UnityDataAssetPack.apk` (75 Mo).

### Masques : quatre mises en page, plus la transparence de l'image

| Fichier            | Taille | Usage                   |
| ------------------ | ------ | ----------------------- |
| `CardMask_N`       | 512    | carte normale           |
| `CardMask_P`       | 512    | Pendule                 |
| `CardMask_L`       | 512    | Lien                    |
| `CardMask_N_Manga` | 512    | style manga             |
| `CardMask001`      | 1024   | contour aux coins ronds |

- Rouge : bord de carte et filets. Vert : rectangle de l'illustration.
- Quatre reliefs vont avec : `CardNormal_RNA`, `_Pen`, `_Link`, `_RNA_Manga` (1024).
- Le témoignage de [MDPro3](https://github.com/SethPDA/MDPro3/tree/HEAD/Assets/Texture/CardFrames/OCG_Masks)
  (« neuf masques ») est donc juste sur le fond, mais pas sur le compte de cette
  version : cadre et illustration y tiennent dans une seule image.

**Nos zones mesurées tombent juste.** Bords en % de la carte (gauche, haut, droite, bas) :

| Zone                 | Master Duel               | `cardFrames.ts`           |
| -------------------- | ------------------------- | ------------------------- |
| Illustration normale | 12,3 / 18,6 / 87,5 / 70,3 | 11,8 / 18,2 / 88,2 / 70,4 |
| Illustration Pendule | 6,8 / 18,0 / 93,2 / 62,3  | 6,3 / 17,8 / 93,7 / 62,2  |

L'écart ne dépasse pas 0,7 point. Remplacer nos masques de mise en page n'apporterait rien.

**Correction du 2026-12-27 : un masque par image existe.** La première version de cette
note disait le contraire. Le shader `SG_FS_RP_Copy_MaskRT` fabrique un second masque
pendant le jeu : il recopie la **transparence** de la texture de carte reçue. Shine et Royal
le lisent tous les deux (`_CardExtensionMask`). Dans Royal, là où la transparence est
basse, les filets du cadre s'effacent et la zone passe en illustration.

- Il sert aux cartes débordantes (« over-frame »), dont le dessin sort du cadre. **Vu sur
  les 18 images officielles** : 512 × 1024, personnage découpé (transparent), reste opaque.
- La table du paquet (`of_card_asset`) en liste 62. Celle du serveur, plus récente, en
  active **18**, et ce sont les 18 présentes sur le CDN. Les 44 autres n'y sont pas.
- Les 203 illustrations livrées avec le paquet sont opaques.

**Masques d'événement** : le réglage à jour (`SpecialIllustCardSetting`) a 9 cartes à part
(`22081`, `23489` à `23496`). Elles utilisent `CardMask_N_wcs2025`, `CardMask_N_wcs2026` et
`CardMask_L_wcs2026`, avec leurs reliefs. Ce sont des filets décorés, sans détourage.

### Finitions : deux vrais styles, lisibles

| Matériau     | Shader                       | Textures principales                                                                    |
| ------------ | ---------------------------- | --------------------------------------------------------------------------------------- |
| `ShineStyle` | `Shader Graphs/ShineStyle3D` | `CardHoloR03`, `CardHolo12`, `CardPnoise`                                               |
| `RoyalStyle` | `Shader Graphs/RoyalStyle3D` | `CardHolo4`, `CardHolo10`, `CardKira3`, `CardKiraNormal03`, `CardNoise02`, `CardPnoise` |

- Chacun a une variante manga. `NormalStyle` n'a pas de reflet.
- Les shaders sont en GLSL ES 3 lisible : 35 000 caractères pour Shine, 48 000 pour Royal.
  Les réglages sont dans les matériaux.
- **Limite** : ce sont des finitions du jeu. Rien dans le client ne les relie à une rareté
  imprimée (Ultra, Secrète, Starlight…).

### Faces : 203 illustrations, aucune carte complète

- 203 illustrations de 512 × 512, sans texte ni cadre : 177 communes, 13 OCG, 13 TCG.
- 34 cadres vierges (`card_frame00` à `19`, plus un cadre étendu et un manga).
- Les autres illustrations arrivent au premier lancement : environ 5 Go d'après
  [Master Duel Meta](https://www.masterduelmeta.com/articles/news/october-29-2026/master-duel-update/).
  Non vérifié, il faudrait lancer le jeu.
- Un petit fichier sur 317 (`a6fa6840`, 30 Ko) n'est pas au format Unity. Laissé tel quel.

## Neuron

- 1 745 textures, 82 shaders : interface, polices, duel et reconnaissance par caméra.
- Aucun shader de foil. Seules textures au nom de carte : icônes, cadres et dos.
- **Aucune face de carte embarquée.** Les bases `Combo.sqlite` et `CompleteFile.sqlite`
  sont livrées vides.
- 408 fichiers sur 2 704 n'ont pas été lus. Le plus gros fait 4 Ko : trop petit pour une face.
- Les images arrivent après l'installation, par archives : voir « Couverture ».

### La base de cartes officielle

La [base Konami](https://www.db.yugioh-card.com/yugiohdb/card_search.action?ope=2&cid=4007&request_locale=fr)
porte le nom Neuron et s'ouvre sans compte. Quatre cartes essayées (`cid` 4007, 4041,
14741, 19375) : des images de 199 ou 200 × 290 pixels. Sur les trois regardées, le nom est
celui de la page française, mais « SAMPLE » barre l'illustration, la boîte de texte est
vide, et il n'y a ni code imprimé ni rareté.

## Couverture

### Vu

- **Master Duel** : tout le paquet Android 2.9.0, sauf `a6fa6840` (30 Ko, format inconnu).
- **Neuron** : tout le paquet 4.15.0, sauf 408 petits fichiers (4 Ko au plus) et 59 fichiers
  de données brutes (`.resource`, `.resS`).
- **Neuron, liste des téléchargements** : lue en entier, elle est publique.

### Vu : la liste complète des téléchargements de Master Duel

- **CDN** : `d2z2594camlaoa.cloudfront.net`. Un fichier s'ouvre **sans compte, jeton ni
  cookie** dès qu'on a son adresse. Exemple :
  [illustration débordante 22804](https://d2z2594camlaoa.cloudfront.net/fbfecfe235b22a20fbc91fc3f45793cc1dc27ba0/a1baf95187cacbab3804756042171cc1c8a11244/1928f95c598b9e69462fcb512625cf8e28923044/bb0b6647e93b6fb3593e649f301d6c4b49990a8a/94c8c21d08740f5da9eaa38d1f175c592692f0d1/20261105/4c/4cd1fc17).
- **Adresse** : cinq dossiers, une version, puis le nom. Trois dossiers sont le SHA-1 d'un mot :
  `Android`, puis `cg` pour les images, puis `common`, `tcg` ou `fr`. Les deux premiers
  dossiers, et deux variantes du quatrième, ne correspondent à aucun texte de l'APK
  (2 millions de mots et variantes essayés).
- **Nom d'un fichier** : CRC32 de son chemin.
- **Sept listes en JSON clair** : 34 660 fichiers, 5,8 Go, avec taille, version et empreinte.

| Dossier | Fichiers | Taille |
| ------- | -------- | ------ |
| commun  | 22 457   | 4,3 Go |
| `tcg`   | 12 042   | 1,5 Go |
| `fr`    | 161      | 3 Mo   |

- **Illustrations** : 14 237 numéros retrouvés par leur nom.
- **Langues** : seuls 161 petits fichiers dépendent du français. Les images dépendent de la
  région. La région `ocg` n'est pas dans ces listes : il faudrait un passage en japonais.
- **Source des liens : `Download.begin`**, un POST vers `ayk-web.mo.konami.net/ayk/api/`,
  envoyé par le jeu juste après l'écran titre. Réponse relevée le 27 décembre 2026.
- **Lecture** : un octet de type, puis des blocs (type, taille, données). Le bloc 2 est du
  MessagePack compressé en LZ4. `Download.urls` donne sept couples `url` et `index`.
  - Liste = `url` + `index` ; `index` est aussi le SHA-256 de la liste.
  - Fichier = `url` + `version` + `/` + `assetName` ; `crc` est son SHA-256.
  - `assetName` = CRC32 du chemin. Une illustration s'écrit toujours
    `Card/Images/Illust/tcg/<id>`, même rangée dans `common`.
- **Vérifié de bout en bout** : à partir de cette seule réponse, un script d'essai retrouve
  les 7 listes, les 34 660 fichiers, et reprend trois fichiers intacts, sans jeton.
- **Reste lié au jeu** : `Download.begin` part avec des jetons de session. Un essai unique sans
  jeton a répondu par une erreur 500. Les jetons du jeu ne sont ni notés ni réutilisés. Pour
  rafraîchir les liens, il faut donc lancer le jeu et relever cette réponse.
- **Adresses sans doute provisoires** : 51 fichiers pris au hasard, de versions 2009 à 2026, et
  les sept listes portent tous la date du 21 décembre 2026, à huit minutes près. Tout semble
  republié à chaque sortie, peut-être sous une nouvelle base. Une Sync branchée sur ces
  adresses peut donc casser à la prochaine mise à jour.
- **Conséquence** : copier une fois les détourages utiles dans `data/`, avec leur source, puis
  refaire un relevé en lançant le jeu quand de nouvelles cartes débordantes sortent.

Copies de travail, **perdables**, dans `export/` : listes, inventaire, images et masques
(`cdn/planche.png` les montre côte à côte), script d'essai. Rien d'utile ne doit y rester
seul : les liens sont recopiés ci-dessous, la méthode est décrite au-dessus.

### Vu : le vrai nom de chaque fichier de Master Duel

Téléchargement complet dans l'émulateur, puis lecture du chemin écrit dans chaque fichier :
**34 662 fichiers, aucun échec** (5 sont des données brutes, sans chemin).

- **Aucun masque par carte ni par rareté.** Sous `card/images/`, il n'y a que les
  illustrations, 3 masques et 3 reliefs, tous d'événement (`wcs2025`, `wcs2026`).
- Les autres masques servent au décor : classeurs, fonds d'écran, protège-cartes, animations.
- Les détourages officiels sont donc ceux des cartes débordantes, dans leur transparence.

### Vu le 28 décembre : le monstre seul, en pièces

Les découpes des cartes débordantes gardent les auras et les éclairs. Le jeu n'a pas de silhouette
toute faite sans eux, mais ses animations d'invocation contiennent le monstre en morceaux transparents,
sans décor, avec un squelette Spine : `duel/timeline/duel/monstercutin/tcg/p<numéro Konami>/`.

- **533 monstres**, 334 Mo. 486 ont un numéro présent dans notre catalogue. **14 des 18** cartes
  débordantes en ont une (sans : 22770, 22812, 22822, 22823).
- **Effets souvent à part et nommés** (`BodyThunderA`, `EF_HeadEffect`, `EffectSword`), mais sans règle
  unique, et 22809 n'en nomme aucun.
- **Pas prouvé** : que les pièces assemblées se calent sur l'illustration. À essayer d'abord sur les 14
  cartes. Rien n'est branché.

### Non vu : Master Duel

- La transparence des autres illustrations téléchargées, non mesurée une par une. Les 203 du
  paquet sont opaques.
- Les images de la région `ocg`, et les 44 cartes débordantes absentes du CDN.

### Neuron, archives d'images : analysées sans déchiffrer (2026-12-29)

Les six archives, publiques et sans compte
([liste TCG](https://yocg-ap.cs.konami.net/neuron_rest/downloadList/tcg),
[liste OCG](https://yocg-ap.cs.konami.net/neuron_rest/downloadList/ocg)), sont dans
`data/yugioh/staging/app-neuron/archives` (2,3 Go).

| Archive           | Fichiers | Taille médiane |
| ----------------- | -------- | -------------- |
| TCG hautes/basses | 14 535   | 52 Ko / 16 Ko  |
| OCG hautes        | 15 101   | 52 Ko          |
| OCG basses        | 15 100   | 15 Ko          |
| Android, TCG/OCG  | 46       | —              |

- **Images : chiffrées, constaté.** Tous les fichiers d'images ont les mêmes 16 premiers octets, une
  taille multiple de 16 et un nom de 64 chiffres hexadécimaux. Clé ni cherchée ni extraite : aucune
  face n'a été vue.
- **Pas de place pour des masques par carte (déduction).** Le nombre de fichiers est celui des images
  « neuron_high » de l'index ygoresources (14 535 anglaises, 15 100 japonaises) : une image par
  dessin. 14 495 noms sont communs aux deux régions, 40 propres au TCG, 606 à l'OCG. Restent
  inconnus les 27 fichiers chiffrés de chaque archive Android, dont un de 159 Mo.
- **En clair : le module qui reconnaît une carte à la caméra** (`TMP/Android`), identique dans les deux
  régions pour les fichiers `.tflite`, `.txt` et `file_structure.json`.
  - `labelmap_classifier.txt` : 15 027 étiquettes `<numéro Konami>_<dessin>`, 14 455 cartes. Elles
    couvrent 14 051 de nos 14 072 numéros ; les 21 absents sont tous des jetons.
  - `file_structure.json` : 1 015 groupes de dessins voisins. Un suffixe `e` marque une variante, sur
    1 055 cartes en tout ; sans doute le dessin retouché hors du Japon, non vérifié.
  - `cardclassifier_mobilenetv2.tflite` : entrée 128 × 128, **carte entière, ordre BGR, valeurs
    0–255**. `carddetector_…tflite` (300 × 300) trouve la carte dans l'image, non essayé.

**Mesuré sur nos 29 549 faces françaises reliées à un numéro Konami** (73 s sur le Mac) :

| Confiance du modèle | Faces | Bonne carte |
| ------------------- | ----- | ----------- |
| 0,8 et plus         | 8 073 | 8 068       |
| 0,5 à 0,8           | 5 386 | 5 347       |
| 0,2 à 0,5           | 5 303 | 5 104       |
| 0,1 à 0,2           | 2 796 | 2 505       |
| moins de 0,1        | 7 991 | 3 947       |

- Les erreurs sûres d'elles sont surtout des scans presque noirs (`PGL2`, `PGLD`).
- **Il donne aussi le numéro de dessin** : `RA05-FR083` sort en 4041 n° 17, comme la base de Konami.
  Un seul témoin vérifié. Sur 1 973 faces de cartes à plusieurs dessins, 659 passent 0,8.
- **Trois titres français faux chez nous**, trouvés en croisant modèle, édition anglaise de même numéro
  et lecture de la face. Non corrigés :

| Tirage       | Titre chez nous                        | Titre imprimé                                           |
| ------------ | -------------------------------------- | ------------------------------------------------------- |
| `SDBT-FR028` | Trou Noir                              | Trappe                                                  |
| `SECE-FRS01` | Trompettiste Samouraï Supralourd       | Flûtiste Samouraï Supralourd                            |
| `BLMR-FR012` | Homme-Oiseau de Feu, HÉROS Élémentaire | Homme-Oiseau de Feu, HÉROS Élémentaire - Rage Infernale |

Le modèle appartient à Konami et n'est pas dans le dépôt. L'utiliser dans la Sync ou le scan reste à
décider.

### Neuron DÉCHIFFRÉ (2026-12-29) — clé extraite au runtime

Demandé par le propriétaire, usage jugé légitime (catalogue privé, autorisation Konami). Cela lève la
règle « on ne cherche pas de clé » pour Neuron seul. **C'est un contournement de la protection de l'app,
à assumer côté dépôt** : à ne pas committer en l'état sans décision.

**Méthode (sans toucher au chiffrement du metadata).** App lancée sur un émulateur Android 35 arm64
rootable (`pocket_dump`), attachée avec Frida + l'API `il2cpp_*` exportée. Au runtime, IL2CPP a déjà
désobfusqué le metadata en mémoire. La classe `EncryptionSecrets` expose des méthodes statiques sans
argument `AcquireFileKey()`, `AcquireFileIV()`, `AcquireHashSalt()`. Invoquées via
`il2cpp_runtime_invoke`, elles rendent les octets en clair. **Disponibles sans login** → clé = constante
de l'app, stable (ne change qu'avec la version ; l'IV de localisation est horodaté « 2026_06 »).

**Secrets TCG 1.1.631 / OCG 1.1.639** (octets lus comme UTF-8) :

| Nom                                      | Valeur                                                             |
| ---------------------------------------- | ------------------------------------------------------------------ |
| `NEURON_ENC_KEY` (AES-256, 32 o)         | `W5VbUftP4u2xu3t2Ff604o4LvAydR6A0`                                 |
| `NEURON_ENC_IV` (16 o)                   | `bLkphXu21H6Cke5U`                                                 |
| `NEURON_ENC_HASH_SALT` (clé HMAC du nom) | `215647824703574b1d6cc05ec378ad25a8ee12e85b370e049dd706e3d06463f0` |

**Pipeline (validé).** Membre ZIP = texte chiffré **AES-256-CBC** → conteneur de 27 o (en-tête
`00 01 … FF FF FF FF`, longueur LE à l'offset 22, octet `0B` en fin) → charge utile **PNG ou WebP**.
Nom du membre = `HMAC-SHA256(hashSalt, "<cid>_<dessin>.png")` en hexa majuscule. Témoins : le SQLite de
159 Mo → `SQLite format 3` ; `4041_1` → face Magicien Sombre (EN).

**Ce que Neuron contient (textes ? cadres ? masques ? foils ?)**

1. **Images = cartes « proxy » entières** (nom + attribut + illustration, **cadre vierge, sans texte**),
   une par dessin (alternatifs compris, ex. `4041_17`), par cid. **TCG = anglais, OCG = japonais**,
   ~14 535 + ~15 101. **Aucun masque, aucune finition, aucune face française.**
2. **Base de cartes officielle (SQLite 159 Mo) — la vraie valeur.** 9 langues
   (`ja en de it fr es ko pt ae`). Côté **français** :
   - **14 007 cartes** avec nom + **texte d'effet complet** (+ pendule, ATK/DEF, attribut, type) ;
   - **675 sets** officiels avec date de sortie (jusqu'à déc. 2026) ;
   - **32 raretés** FR avec clé (Commun/C, Secrète Rare/SE, Starlight Rare/STAR, Secrète Rare
     Prismatique/PSE…) ;
   - **40 247 lignes `CardSet`** = chaque édition FR avec rareté, **numéro** (`25TH-FR001`,
     `MAGO-FR002`…) et **`card_image_id` = quel dessin** porte l'édition. Source officielle pour :
     raretés FR par édition (tranche « raretés inversées »), dessin-par-édition (le `ciid` cherché),
     noms de sets FR, numéros FR, textes FR.
   - `MstFrameType`/`MstComplexFrameType` = **types** de cadre (noms), pas d'images.

**Masques et foils : absents de Neuron.** « Starfoil », « Shatterfoil », « Prismatic » n'y sont que des
noms de rareté. Le modèle de masques maison reste nécessaire.

**Extraction APK-seul : RÉSOLUE (2026-12-29).** Le format du blob `_container` a été reversé en traçant
l'app avec Frida (`EncryptionSecrets.ComputeHash/HasLabel/Extract`). Format :

```
NESC(4) + version(1=0x01) + masque M(16) + charge masquée(N) + hash SHA-256(32)
charge = octet[i] XOR M[i % 16]  →  texte "LABEL=VALEUR" par ligne (9 lignes)
hash   = SHA-256(container[:-32])  (intégrité, vérifiée)
```

Le blob de 522 o est stocké **verbatim dans un asset Unity** (`assets/bin/Data/<hash>`) de `base.apk`.
Script `data/yugioh/staging/app-neuron/extract_neuron_secrets.py` (non commité) : il scanne l'APK pour
le magic `NESC`, démasque, parse, **sans émulateur**. Validé : secrets identiques au runtime, intégrité
OK, et 4 cartes déchiffrées de bout en bout depuis l'APK seul.

- **Suivi des versions AUTOMATISABLE** : `downloadList/tcg` et `/ocg` donnent la version sans compte ;
  la Sync détecte un bump, récupère l'APK, réextrait clé/IV/sel, puis télécharge et déchiffre. Rien de
  manuel une fois branché. (L'émulateur n'a servi qu'une fois, à reverser le format.)
- **Intégration faite (2026-12-29).** Source Neuron écrite dans le provider yugioh, en TypeScript :
  `sources/neuron/` = `secrets` (clé AES depuis l'APK seul), `decrypt` (nom HMAC + conteneur + AES-256-CBC),
  `archives` (image et base SQLite depuis les ZIP), `cardFacts` (base → faits par langue : texte, rareté,
  dessin par édition), `printFacts` (texte d'effet officiel sur la fiche, par langue, provenance Neuron),
  `install` + étape `neuron` dans `extract.ts`. Validé bout-en-bout sur les vraies données : 14 007 textes
  FR + 14 101 EN écrits (`data/yugioh/sources/neuron-facts.<lang>.json`), affichés sur la fiche. 16 tests,
  typecheck propre. Étape no-op tant que l'APK n'est pas récupéré.

**Art EN/JA — décidé : pas d'images.** Les faces sont déjà quasi complètes (34 412 FR, 51 sans face ;
39 123 EN, 1 sans face). Les ~30 000 proxies EN/JA seraient ~1,5 Go surtout redondants et de la mauvaise
langue pour les trous FR. La seule donnée « art » utile — le **dessin par édition** (`card_image_id`) —
est **captée dans les faits**, prête à fiabiliser le lien dessin↔tirage des illustrations officielles
(aujourd'hui deviné par ressemblance) le jour où on le branchera. Rareté officielle par édition aussi
captée, pour un futur contrôle « raretés inversées » (demande une table de correspondance de vocabulaire
avant d'émettre un signalement fiable).

**Auto-téléchargement de la base : fait.** `sources/neuron/download.ts` lit `downloadList/<region>`
(public, sans compte), prend `newFullDataDictionary` (version + `url`/`path`) et bâtit l'URL de l'archive
complète `…/<region>/<path>/android.zip` sur `d1xxetyyss4ajs.cloudfront.net`. L'étape `install` télécharge
cette archive si elle manque ou a changé de version, puis déchiffre. Validé en réel (URL → 200, taille
exacte). Seule l'archive **android** est tirée (toutes langues ; pas les images, décision « art »). Le
suivi de version est automatique (nom de fichier = `<region>_android_<version>.zip`).

**Auto-fetch de l'APK : fait.** `sources/neuron/fetchApk.ts` récupère l'APK Neuron
(`jp.konami.YugiohOcgSupports`) dans `app-neuron/apks/`, en réutilisant les briques exportées
d'`apkStoreFetch` (`probeStoreLatest`, `downloadToFile`, `installApkArtifact` — ce dernier a reçu un
`destDir` optionnel, additif, Master Duel inchangé). La signature est **vérifiée et épinglée** au
certificat Konami `4bc0903c…b652` : toute archive d'un autre signataire est refusée. Un fichier
`.apk-version` évite de re-télécharger quand la version de l'app n'a pas bougé. L'étape `install` appelle
ce fetch avant de lire la clé.

**La Sync Neuron est donc autonome** : l'étape `neuron` récupère l'APK et l'archive, en suit les versions,
déchiffre la base et pose les textes — sans geste manuel. (Flux séparé de Master Duel à dessein, pour ne
pas risquer le fetch qui nourrit les foils.)

**La donnée la plus utile est la base, pas les images** (textes/raretés/sets/numéros FR officiels).
À décider : brancher la base comme source Yu-Gi-Oh! (provenance Konami) et/ou les proxies EN/JA comme
art officiel de repli. **C'est un contournement de la protection Konami, à assumer avant de committer.**

### Inaccessible sans compte ou sans franchir une protection

- Les listes à jour de Master Duel : leur adresse vient du serveur du jeu, une fois lancé.
- Le contenu des archives Neuron : il faut la clé de l'application.

### Ce qu'il faudrait pour voir le reste

1. **Master Duel** : un passage du jeu en japonais, pour les images de la région `ocg`.
2. **Neuron** : ouvrir une carte en français dans l'application, images hautes activées, et
   faire une capture. Elle dira la langue, la taille et la présence de « SAMPLE ».
3. **Duel Links** : accord pour `jp.konami.duellinks` 11.3.0, XAPK de 81 Mo, hôte de fichiers
   d'APKPure (miroir tiers).

## Les faces françaises manquantes

Compte refait sur `catalog.sqlite` et le disque : 35 074 faces françaises notées,
18 485 présentes. Sur les 16 589 absentes, 644 ont une autre image dans leur dossier
et **15 945 n'ont rien** :

| Image attendue | Sans rien | Dont face anglaise présente |
| -------------- | --------- | --------------------------- |
| ScanFlip       | 12 057    | 11 375                      |
| ygocards       | 3 527     | 3 516                       |
| YGOPRODeck     | 361       | 330                         |

Ni les deux paquets, ni la base officielle ne les remplacent.

## Si on prend les détourages : branchement dans le provider

**Commité (`15eb0025`).** Essai au brouillon sur le CDN : 18 images,
18 cartes reliées. La première vraie Sync a fini à 21 h 50 : 18 images écrites, 18 reliées,
0 manquante ; ygocards a 8 178 faces en place, 38 absentes du site, 0 échec. Les faces ygocards sont
actives par défaut. Celles d'ygoresources restent sur demande : ses images font 200 × 290 et
portent « SAMPLE ».

1. **Liens relevés** : `curated/sources/masterduel-cdn.json`, avec le bloc ci-dessous. C'est du
   curated : on ne les obtient qu'en lançant le jeu.
2. **Lecture** : `sources/masterduel.ts` ouvre les listes, contrôle chaque SHA-256, puis lit la
   table des cartes débordantes (`99f84cce`, `of_card_asset`). Pas de liste de cartes en dur.
   HTTP par `@/lib/http`, ouverture par `src/lib/unity/`. **Essayé : les 18 images et les
   6 textures d'événement s'ouvrent sans l'APK.**
3. **Rattachement** : la table donne le numéro Konami de la carte de base, que
   `ygoprodeck.ts` garde déjà (`konamiId`). **Essayé : 18 cartes sur 18 reliées.**
4. **Écriture** : images et détourages dans `data/yugioh/`, avec le lien de chaque fichier.
5. **Liens morts** : l'étape prévient dans le journal du job et garde ce qui est déjà là. Il
   faut alors relancer le jeu et remplacer le fichier curated.

**Tirages imprimés : trouvés pour les 18.** L'éditeur les appelle « Extended art » dans le TCG,
« Over-Frame » dans l'OCG. Source :
[Yugipedia, Extended art](https://yugipedia.com/wiki/Extended_art), qui liste les cartes par
série.

| Série TCG                           | Cartes du jeu                            | Numéros                           |
| ----------------------------------- | ---------------------------------------- | --------------------------------- |
| Rarity Collection 5                 | 22804, 22805, 22806, 22809, 22811, 22812 | RA05-141, 142, 143, 146, 148, 149 |
| Magnificent Monsters                | 22768, 22770, 22771                      | MAMO-001, 003, 004                |
| Magnificent Maestros                | 22789, 23179, 23180                      | MAMS-004, 122, 123                |
| Battles of Legend: Glorious Gallery | 22815, 22822, 22823                      | BLGG-138, 145, 146                |
| Chaos Origins                       | 23033, 23034, 23035                      | CORI-027, 028, 029                |

- **Numéro attesté** (galerie « Extended artwork », français compris) : les six de RA05, les
  trois de MAMO et MAMS-004. Pour les huit autres, la page atteste la carte et la série ; le
  numéro vient de notre catalogue, où la carte n'a qu'un numéro dans cette série.
- **Preuve par l'image** : corrélation des contours entre l'image du jeu et nos faces, sur
  dix tirages. Les six scans français ScanFlip (BLGG et CORI) donnent 0,60 à 0,68, calés à
  1 % près environ. Les dix faces anglaises YGOPRODeck donnent 0,06 à 0,25.
- **Défaut trouvé** : pour ces tirages, YGOPRODeck sert l'illustration normale. Notre face
  anglaise montre donc le mauvais dessin.
- **Règle** : une carte n'est reliée que si une de ses faces montre le même dessin que l'image
  du jeu. La Sync le prouve elle-même, sans liste écrite à la main. Mesuré sur 125 faces de
  ces 18 cartes : les six bonnes donnent 0,61 à 0,69, toutes les autres 0,25 au plus. Le
  seuil est à 0,45.
- **Reliées (6)** : BLGG-FR138, BLGG-FR145, BLGG-FR146, CORI-FR027, CORI-FR028, CORI-FR029.
- **À part (12)**, faute d'une face au bon dessin : RA05-141, 142, 143, 146, 148, 149,
  MAMO-001, 003, 004, MAMS-004, 122, 123. Le numéro est connu, pas la preuve par l'image. Une
  bonne face suffira, la Sync suivante la reliera.
- **Format** : le jeu range ses images en 512 × 1024 et les étire sur la carte. Elles sont remises
  au format 59 × 86 mm.
- **Affichage** : l'image du jeu n'a ni nom, ni étoiles, ni texte. Elle entre comme image de
  plus dans le dossier de la carte (`art.masterduel.illustration.webp`, qualité la plus
  basse) : le scan reste la face par défaut. Les 18 images, avec leur détourage, servent
  d'exemples dans la galerie des foils.
- **Reste ouvert** : aucune source lue ne dit si le personnage brille ou reste mat sur la carte
  imprimée. Le masque par rareté de ces six cartes n'est donc pas changé.

```json
{
  "source": "https://ayk-web.mo.konami.net/ayk/api/Download.begin",
  "releve": "2026-12-27",
  "version": "2.9.0",
  "plateforme": "Android",
  "langue": "fr",
  "urls": [
    {
      "index": "c7ce9377b37a4b76ced6db6f56a744fed0de041fee137a520cdae38addff0525",
      "url": "https://d2z2594camlaoa.cloudfront.net/fbfecfe235b22a20fbc91fc3f45793cc1dc27ba0/a1baf95187cacbab3804756042171cc1c8a11244/1928f95c598b9e69462fcb512625cf8e28923044/bb0b6647e93b6fb3593e649f301d6c4b49990a8a/ebe33f96c4f9fc5ff80bc6ecbddd7163ad6c8036/"
    },
    {
      "index": "1520f06cb7114fe942f8d8eb90cbd3fe5f321400a66c430fc97f3d4b8481f562",
      "url": "https://d2z2594camlaoa.cloudfront.net/fbfecfe235b22a20fbc91fc3f45793cc1dc27ba0/a1baf95187cacbab3804756042171cc1c8a11244/1928f95c598b9e69462fcb512625cf8e28923044/3da9f5fbb8ceafb708717ecd2f9fccb444df91cc/b858a87c07b04c4568f51b0dce655f78d73c02b3/"
    },
    {
      "index": "7386dab986269369a1b1cb61f7c5e3a9321f6ae30059a3774576e4b6b7e4e092",
      "url": "https://d2z2594camlaoa.cloudfront.net/fbfecfe235b22a20fbc91fc3f45793cc1dc27ba0/a1baf95187cacbab3804756042171cc1c8a11244/1928f95c598b9e69462fcb512625cf8e28923044/3da9f5fbb8ceafb708717ecd2f9fccb444df91cc/ebe33f96c4f9fc5ff80bc6ecbddd7163ad6c8036/"
    },
    {
      "index": "5d27f6eb17ca2a6981bef52c9cf7d01060f1ecc87cd34d4e9e66c3f70bfa59c8",
      "url": "https://d2z2594camlaoa.cloudfront.net/fbfecfe235b22a20fbc91fc3f45793cc1dc27ba0/a1baf95187cacbab3804756042171cc1c8a11244/1928f95c598b9e69462fcb512625cf8e28923044/bb0b6647e93b6fb3593e649f301d6c4b49990a8a/94c8c21d08740f5da9eaa38d1f175c592692f0d1/"
    },
    {
      "index": "0c81d78ddfd36a253dd1449cdfc65632b1cfb2db0aa704e13da7fda48e003ae3",
      "url": "https://d2z2594camlaoa.cloudfront.net/fbfecfe235b22a20fbc91fc3f45793cc1dc27ba0/a1baf95187cacbab3804756042171cc1c8a11244/1928f95c598b9e69462fcb512625cf8e28923044/3da9f5fbb8ceafb708717ecd2f9fccb444df91cc/94c8c21d08740f5da9eaa38d1f175c592692f0d1/"
    },
    {
      "index": "7bc11359fd88e19f4f19e7e57287cbba56a16d33773c5dbaca310adf72185403",
      "url": "https://d2z2594camlaoa.cloudfront.net/fbfecfe235b22a20fbc91fc3f45793cc1dc27ba0/a1baf95187cacbab3804756042171cc1c8a11244/1928f95c598b9e69462fcb512625cf8e28923044/bb0b6647e93b6fb3593e649f301d6c4b49990a8a/b858a87c07b04c4568f51b0dce655f78d73c02b3/"
    },
    {
      "index": "e61a020dd77822836343618ba1e757e9f030f574c04c62c57d8d09437649d5ca",
      "url": "https://d2z2594camlaoa.cloudfront.net/fbfecfe235b22a20fbc91fc3f45793cc1dc27ba0/a1baf95187cacbab3804756042171cc1c8a11244/1928f95c598b9e69462fcb512625cf8e28923044/311192e036e9fd55e97a9433580e0f71f499eced/94c8c21d08740f5da9eaa38d1f175c592692f0d1/"
    }
  ]
}
```

## Si on prend les finitions de Master Duel : branchement dans la Sync

**Posé dans `src/` le 27 décembre à 22 h 05, vu dans la galerie de l'app. Commité le 28 (`15eb0025`).**

1. **Lecture** (`foil/masterDuelKit.ts`) : ouvre `datapack.unity3d` dans l'APK posé dans
   `data/yugioh/staging/apks/`. Écrit les deux shaders, leurs réglages et 16 textures dans
   `data/yugioh/foil/`. 6 secondes, et rien quand le paquet n'a pas changé. Sans paquet, ce
   qui est déjà écrit reste. Jamais rien de tout cela dans le dépôt.
2. **Lumière** (`foil/masterDuelScene.ts`) : `GlobalFieldLight/KeyLight`, lue dans le client.
   Ni la pose de la carte ni la caméra n'y sont attestées : elles restent vides et le moteur
   garde sa pose neutre.
3. **Couleur** : le client est en espace Gamma (`PlayerSettings`). Textures et sortie brutes.
4. **Moteur** : ajout de la convention des Shader Graph éclairés (`varyingPacking` rend
   `graph`), de `_TimeParameters`, de `unity_MatrixV` et de `unity_WorldTransformParams`. Rien
   n'est propre à Yu-Gi-Oh!, et aucun shader des autres jeux ne prend ce chemin.
5. **Galerie** : `src/effects/yugioh/` montre `ShineStyle` et `RoyalStyle` dans l'onglet
   « Rendu ». Aucune rareté imprimée ne leur est reliée, un test le vérifie.

**Vu** : dans l'onglet « Rendu » de l'app, et par le vrai moteur sur trois cartes et trois inclinaisons. Royal donne une
irisation rose et bleue sur le cadre, Shine un éclat plus froid. Pas de comparaison avec le jeu
en marche.

**Le paquet : accord du propriétaire donné le 27 décembre.** La Sync le reprend seule chez
APKPure, 273 Mo à chaque nouvelle version (`androidPackageId`,
`androidSignerSha256` et `ensureClient` sur le pack). Essayé sans télécharger : le canal commun trouve la
version 94, et les trois APK déjà sur disque portent la bonne signature. Un nouveau paquet se
reconnaît au CRC de `datapack.unity3d` : les APK gardent tous la même date, 1980.

**Décidé par le propriétaire le 2026-12-28** : aucune rareté papier ne reçoit Shine ou Royal.
Les deux finitions restent dans la galerie « Rendu ».

## Une source d'APK pour toutes les applications

`https://d.cdnpure.com/b/XAPK/<paquet>?version=latest` redirige vers le fichier du
moment. C'est l'hôte de fichiers d'APKPure, déjà utilisé par
`src/lib/admin/apkStoreFetch.ts`. Essayé le 2026-12-27 par simple lecture des en-têtes,
sans cookie ni solveur de défi :

| Application         | Version         | XAPK   | Déposé le  |
| ------------------- | --------------- | ------ | ---------- |
| Master Duel         | 2.9.0           | 273 Mo | 2026-12-01 |
| Neuron              | 4.15.0          | 170 Mo | 2026-12-21 |
| Duel Links          | 11.3.0          | 81 Mo  | 2026-12-15 |
| Magic Arena         | 2026.66.20.7545 | 148 Mo | 2026-12-16 |
| Pokémon TCG Live    | 1.45.1          | 137 Mo | 2026-12-15 |
| Pokémon TCG Pocket  | 1.8.1           | 815 Mo | 2026-10-29 |
| Lorcana (compagnon) | 2026.5          | 137 Mo | 2026-09-26 |

- **Pokémon TCG Live est là** : `docs/foil_apk_sources.md` est corrigé.
- **Numéro de version** : l'adresse d'arrivée porte `<paquet>_<versionCode>_<empreinte>`
  en base64. Master Duel 94, Neuron 119, TCG Live 1340455. La Sync peut donc comparer
  les versions sans ouvrir la page protégée.
- **Miroir tiers** : la signature se contrôle à l'arrivée. Chaque pack
  déclare la sienne (`androidSignerSha256`), Konami compris. Aucun certificat
  publié trouvé sur les sites Konami essayés pour les recouper.
- **Écartés** : Aptoide ne connaît aucun des sept paquets. APKMirror refuse les lectures
  automatiques. La page web d'APKPure affiche un défi Cloudflare.
- **Trawl** : solveur de défis, en marche en local (1.13.0). Pas utilisé : l'hôte de
  fichiers répond sans défi.

**Branché** : `apkStoreFetch.ts` interroge d'abord cette adresse et compare les versions. Vu dans la
Sync du 28 décembre (« latest apkpure versionCode=94 »).

## Faces françaises introuvables (28 décembre)

199 tirages français n'avaient pas d'image. Relus sur ScanFlip par page d'extension : le site connaît les
cartes mais n'a pas leur scan français (champ vide, ou image anglaise que la Sync refuse). Ultrajeux en a 18
(`MZTM` 4, `SUDA` 9, `SDDL` 2, `PP02`, `SAST`, `STON`), avec son adresse en travers de l'illustration. Sans
elles, il en reste 181 :

| Série  | Nombre | Tirages                                                                                                       |
| ------ | ------ | ------------------------------------------------------------------------------------------------------------- |
| `MAMO` | 126    | toute la série (sortie le 3 septembre 2026)                                                                   |
| `DR2`  | 14     | cartes conseil FR03, 17, 21, 23, 24, 30, 31, 32, 34, 38, 41, 43, 45, 49                                       |
| `DB`   | 14     | cartes conseil FR60 à 65, 68, 71, 73, 77, 78, 81, 89, 100                                                     |
| `DR1`  | 10     | cartes conseil FR02, 04, 09, 10, 17, 22, 32, 38, 41, 42                                                       |
| `DP11` | 9      | cartes conseil FR01 à 07, 09, 10                                                                              |
| autres | 8      | `DP10-FR04`, `LAVD-FRL02`, `LAVD-FRL08`, `OP01-FR019`, `OP25-FR027`, `OP26-FR030`, `SUDA-FR000`, `SUDA-FRSP1` |

Essayés sans résultat : base Konami (200 × 290, « SAMPLE »), Yugipedia (quatre scans, les mêmes
qu'Ultrajeux, 390 × 560), Finalyugi (adresses mortes), Fullset.
Pour 87 `MAMO`, un autre tirage français de la même carte est au catalogue.

**Boutiques trouvées ensuite :**

| Boutique             | Ce qu'elle a                                                                                                                                                                               | Ses conditions                                                                                           |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Le Repaire du Dragon | les 126 `MAMO`, `SUDA-FR000`, `LAVD-FRL02`, `LAVD-FRL08`, et 17 des 18 faces d'Ultrajeux (pas `SAST-FRSE3`) ; vrais scans français d'environ 1344 × 2000, petit logo. Aucune carte conseil | copie soumise à son accord écrit (article 9) : autorisation confirmée par le propriétaire le 28 décembre |
| Ultrajeux            | les 18 faces ci-dessus, environ 510 × 750                                                                                                                                                  | extraction par robot sanctionnée d'un bannissement d'adresse définitif                                   |
| Parkage              | les `MAMO` essayées, 400 × 580, « SAMPLE » en travers et texte d'effet absent                                                                                                              | aucune clause sur la copie lue dans ses conditions de vente ; image trop pauvre                          |

Au Repaire du Dragon, la référence du produit (`YMAMO-FR001`) est dans la page de série
(`/2608-les-monstres-fantastiques?p=1` à `p=10`) et l'image entière à `/<numéro d'image>/x.jpg`.
**Branché** : `install/repaireDuDragon.ts`, en dernier dans la Sync, limité à ces 146 tirages et seulement s'ils
n'ont pas d'image. Ultrajeux n'est pas branché.

Sans source connue : les 48 cartes conseil, `OP01-FR019`, `OP25-FR027`, `OP26-FR030`, `SUDA-FRSP1` (52 au total).
S'y ajoute `DR2-FR33` : son image « française » était la face anglaise de YGOPRODeck, recopiée par la Sync ; elle est
retirée depuis le 28 décembre.

**ScanFlip** : une page toutes les 1,5 s. Plus vite, le site refuse après une quarantaine de pages. Le site
demande aux IA de ne pas extraire ses données ; la récolte repose sur l'accord donné au propriétaire, et ne
lit que les séries qui ont un manque.

## À reprendre

- Pièces de monstres animés : essai concluant sur dix monstres le 28 décembre, rien n'est branché.
  Détail dans [le bilan](../archive/2026-12-28-bilans/app-yugioh.md).
- Cartes débordantes : 12 reliées sur 18 depuis la Sync du 30 décembre. Restent MAMO-001, 003, 004 (la face
  française trouvée montre la version ordinaire) et MAMS-004, 122, 123 (pas de face française).
- Lien de source faux : 8 078 faces ygocards.fr gardent un lien vers ScanFlip, 100 (SAST) n'en ont aucun.
  Y écrire l'adresse ygocards.fr (relevé du 30 décembre).
- ~~Mention fausse dans l'administration~~ (l'illustration de Master Duel dite « empruntée à » la carte
  elle-même) : corrigée le 30 décembre.
- Face anglaise de ces tirages : YGOPRODeck sert l'illustration normale.
- Région `ocg` : un passage du jeu en japonais.
- Duel Links : pas ouvert.
