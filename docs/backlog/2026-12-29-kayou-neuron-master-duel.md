# Kayou, Neuron, Master Duel : obtenir faces et foils sans toucher aux protections

Recherche du 29 décembre 2026. **Les lignes 1 à 5 sont codées ; la Sync Kayou du 29 décembre a
appliqué les lignes 1 à 4**, cartes vérifiées dans l'app. La 5 attend la prochaine Sync Yu-Gi-Oh!. Aucun message n'a été envoyé. Suite de [l'app Kayou](2026-12-27-app-kayou-bandai.md), des
[apps Yu-Gi-Oh!](2026-12-27-app-yugioh.md) et des
[sources de foil des autres jeux](2026-12-28-sources-foil-autres-jeux.md).

**En bref.** Aucun des trois éditeurs ne publie de masque de foil : le modèle de masques reste
nécessaire. En revanche, les sites officiels donnent des choses que nous n'avons pas :

- Kayou : **167 cartes nouvelles** (158 d'une édition asiatique, 9 Ninja Age) et 38 faces à remplacer
  sur des cartes déjà au catalogue ;
- Yu-Gi-Oh! : **63 illustrations officielles** de 1 024 px, lues par la Sync. Les raretés françaises,
  elles, étaient **déjà toutes remplies** : le compte de 568 manquantes était faux ;
- des **textes officiels de finition** qui corrigent ou complètent nos zones (Ultimate UP01/UP02,
  Starlight depuis Chaos Origins, Grand Master).

## Ce que la prochaine Sync Kayou fera

Compté sur une copie de la base, avec les pages du site lues le 29 décembre.

| Quoi                                                                          | Nombre        |
| ----------------------------------------------------------------------------- | ------------- |
| Cartes au catalogue                                                           | 3 791 → 3 958 |
| Faces de cartes nouvelles (`NRV01` 158, Ninja Age 9)                          | 167           |
| Faces remplacées par l'image officielle (UR `NRSA01` 15, Ninja Age 9)         | 24            |
| Faces que Kayou a republiées depuis notre dernier passage (`NRSA04` AR et BP) | 13            |
| Face mal attribuée, corrigée (`NRZ08-UR-001`, lue chez Narutopia)             | 1             |
| Dos `NRV01`, un par rareté                                                    | 10            |
| Boîte `NRV01` (`NR-RDIV-Z001`, 10 boosters de 5 cartes)                       | 1             |

Soit **216 images, 328 Mo** à lire (toutes répondent ; tailles annoncées par les serveurs) : 215 sur
`static-sg.kayouofficial.com`, une sur `narutopia.fr`. **Accord du
propriétaire donné le 29 décembre 2026** pour ces 216 images, à lire par la prochaine Sync Kayou.

Une face dont l'adresse a changé n'était jamais relue : l'ancienne image, restée en attente, aurait
été posée sous le nom de la nouvelle source. C'est corrigé pour toutes les cartes Kayou.

## Ordre de priorité

| #   | Quoi                                            | Gain                               | Effort | Attend                                  |
| --- | ----------------------------------------------- | ---------------------------------- | ------ | --------------------------------------- |
| 1   | Kayou : lire le numéro mal écrit `NRSA-01-UR-…` | 15 faces                           | petit  | **fait, vérifié**                       |
| 2   | Kayou : édition asiatique `NRV01`               | 158 cartes, recto et verso         | petit  | **fait, vérifié**                       |
| 3   | Kayou : cartes Ninja Age absentes du catalogue  | 9 cartes                           | petit  | **fait, vérifié**                       |
| 4   | Kayou : noms officiels des raretés              | libellé complet au lieu d'un sigle | petit  | relevés ; à afficher dans l'app         |
| 5   | Yu-Gi-Oh! : zones Ultimate UP01/UP02            | 12 tirages, foil plus juste        | petit  | codé                                    |
| 6   | Yu-Gi-Oh! : raretés françaises manquantes       | aucune ne manque                   | nul    | rien à faire                            |
| 7   | Yu-Gi-Oh! : illustrations des pages produit     | 63 lues, 54 posées chez 74 tirages | moyen  | fait, 45 tirages FR à la prochaine Sync |
| 8   | Fichiers de foil chez Kayou et Konami           | seule voie vers de vrais masques   | nul    | à demander par le propriétaire          |

## Kayou (Naruto)

### Voies ouvertes

**1. Faces déjà publiées que nous ne posions pas.** Le relevé américain contient 1 188
cartes ; 1 159 ont leur face officielle sur le disque. Quatre numéros (`NRI01-CR-001` à `004`) y
figurent deux fois. Il manquait :

- **15 UR de Heaven Scroll** (`NRSA01`). Le site écrit leur numéro `NRSA-01-UR-001L3` au lieu de
  `NRSA01-UR-001L3`. `kayouOfficialIdToPrint`, dans
  [identity.ts](../../src/providers/naruto/narutokayou/identity.ts), ne reconnaissait pas cette forme et
  les laissait tomber. Vérifié sur UR-001 : la carte existe chez nous, avec une face NarutoDB seulement.
- **10 cartes Ninja Age**. Cause : la lecture du site officiel écartait toutes les cartes de ce
  coffret, en supposant que les autres listes les avaient. Or elles s'arrêtent à SP-006 et MR-005.
  Neuf manquaient vraiment : SP-007 à 011, MR-006 à 008, ◇QR-001. La dixième, ◇XR-007, est notre
  `CC-XR-001YL5` (Naruto et Sasuke).

En comparant les images, deux erreurs sont apparues, corrigées aussi :

- les six XR dorées (`CC-XR-001PL5` à `006PL5`) recevaient l'image de la XR bleue ; la bonne est
  publiée sous ◇XR-001 à 006 ;
- l'édition américaine échange QR-008 (Itachi) et QR-009 (Tsunade) : chaque carte avait la face de
  l'autre.

Les trois MR nouvelles s'appellent seulement « Ninja » sur le site : ce nom est gardé tel quel.

**2. L'édition asiatique « Chapter Jin Series 1 ».** Le site a une version par pays et nous ne lisions
que l'américaine. Onze versions ouvertes : États-Unis, Royaume-Uni, France, Italie, Allemagne,
Espagne, Corée, Thaïlande, Viêt Nam, Indonésie, Singapour.

|                  |                                                                                 |
| ---------------- | ------------------------------------------------------------------------------- |
| Page             | [édition de Singapour](https://www.kayouofficial.com/en-SG/ip-collections)      |
| Cartes           | 158, numérotées `NRV01-…`, **aucune dans notre catalogue** avant la Sync        |
| Par rareté       | R 50, SSR 24, SR 20, PTR 20, UR 15, PU 8, BP 7, MR 6, SP 4, SE 4                |
| Langue           | anglais                                                                         |
| Taille           | environ 733 × 1 029 px, recto et verso                                          |
| Filigrane        | « KAYOU » pâle, répété sur l'image ; **nos faces américaines ont déjà le même** |
| Lien avec NRSA01 | mêmes noms et mêmes raretés pour les 158 ; numéro imprimé et fichier différents |

Trois ouvertes : [SE-002](https://static-sg.kayouofficial.com/overseas/website/2026/09/07/4dfe359650ed23ab7c1ada17fadf5b52-733-1028.png),
[SP-001](https://static-sg.kayouofficial.com/overseas/website/2026/09/07/aa8aca9fc0aa12cb544937594a3b0514-733-1029.png),
[SR-010](https://static-sg.kayouofficial.com/overseas/website/2026/09/07/4548ae437ce497a245f3d3f42ebd7b59-733-1029.png).
SR-010 comparée à notre `NRSA01-SR-010` : même dessin, couleurs un peu différentes. C'est un autre
tirage : ne pas poser ces images sur les cartes `NRSA01`.

Les autres pays n'apportent rien : les noms et les images restent en anglais, **il n'y a pas de faces
françaises**. La version japonaise renvoie vers [kayou110.co.jp](https://www.kayou110.co.jp/), qui ne
montre pas de carte Naruto. Chine, Canada et Australie : 404.

**3. Noms officiels des raretés**, publiés série par série. Notre lecture les laissait vides ; ils
sont maintenant gardés dans `rarityFull` pour les 1 188 cartes américaines. La page `NRV01` n'en donne
aucun : rien n'est rempli. **L'app n'affiche pas encore ce champ.**

| Sigle | Nom officiel                                  | Sigle | Nom officiel                                             |
| ----- | --------------------------------------------- | ----- | -------------------------------------------------------- |
| SE    | Scenario-E                                    | UR    | Ultra Rare                                               |
| SP    | Special                                       | ◇UR   | Parallel Ultra Rare ; Ultra Rare(Parallel) sur `NRSA04`  |
| ◇SP   | Special(Parallel)                             | SSR   | Super Spark Rare ; Super Secret Rare sur `NRSA01` à `03` |
| ASP   | Amber Special (◇ASP : Parallel Amber Special) | SR, R | Super Rare, Rare                                         |
| CR    | Creative Rare                                 | PTR   | Platinum Rare                                            |
| AR    | Amber Rare ; Artist Rare sur `NRSA04`         | XR    | Extreme Rare (◇XR : Shining)                             |
| BP    | Brush Rare                                    | QR    | Cute Rare (◇QR : Shining)                                |
| MR    | Miracle Rare (◇MR : Shining)                  | HR    | **Holo Rare**                                            |
| PU    | Parallel Universe                             |       |                                                          |

### Finitions attestées par rareté

| Rareté   | Finition                                                                            | Source                                                                                                                                                                | Nature                                      |
| -------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| HR       | « Holo Rare » ; lenticulaire (光栅)                                                 | [pages de séries](https://www.kayouofficial.com/en-US/ip-collections) ; [The Paper, 22 avril 2025](https://www.thepaper.cn/newsDetail_forward_30695379)               | officiel ; presse, **sur un produit Nezha** |
| PTR      | couche brillante livrée sous film de protection (Heaven Scroll)                     | [questions fréquentes](https://www.kayouofficial.com/en-US/faq)                                                                                                       | officiel                                    |
| SP       | « vivid 3D effect » ; gravure à la lumière (光刻)                                   | [communiqué du 17 septembre 2025](https://www.piercingmetal.com/kayou-unleashes-the-next-wave-of-fandom-bringing-collectible-cards-stateside/) ; The Paper, ci-dessus | officiel relayé ; presse, produit Nezha     |
| SP ou SE | sérigraphie dorée, foil holographique, finition anticontrefaçon                     | même communiqué : « ces cartes rares », sans nommer le palier                                                                                                         | officiel relayé, **palier ambigu**          |
| TR, TGR  | carte transparente ; TGR transparente et dorée                                      | [CapsuleCorp](https://capsulecorpgear.com/?p=592), [Narutopia](https://narutopia.fr/raretes-naruto-kayou/)                                                            | communauté                                  |
| CP ; SV  | doré ; doré ou argenté                                                              | CapsuleCorp, ci-dessus                                                                                                                                                | communauté                                  |
| R        | mat en booster à 1 yuan ; brillant en boosters à 2, 3, 5 et 10 yuans (séries 1 à 5) | guide français déjà en base (`guide_rarete_kayou_2-8.pdf`)                                                                                                            | communauté                                  |
| AR       | argenté 1-10 (5 yuans), doré 1-10 (10 yuans), série 1                               | même guide                                                                                                                                                            | communauté                                  |
| Autres   | **rien d'attesté**                                                                  |                                                                                                                                                                       | laisser vide                                |

Deux conséquences pour [finishes.ts](../../src/providers/naruto/narutokayou/finishes.ts) : le
lenticulaire des HR est cohérent avec les sources ; les R toutes mates sont fausses pour une partie
des séries 1 à 5, d'après une source de collectionneur seulement.

Aucune source ne dit **où** le foil est posé sur la carte.

**Vidéos officielles.** Une par série, liée depuis la page. Une seule regardée, par images :
[Chapter Jin 3](https://www.youtube.com/watch?v=v62CMnBNuZE) (85 s). Elle montre chaque rareté et son
nombre de cartes ; la lueur est un effet de montage, pas une preuve de zone. Non regardées :
[Ninja Age](https://www.youtube.com/watch?v=2csmiQo4Knc),
[Heaven Scroll](https://www.youtube.com/watch?v=B1QF7kkDrG4),
[Earth Scroll 1](https://www.youtube.com/watch?v=MjT0_xuyv_k),
[Earth Scroll 2](https://www.youtube.com/watch?v=suKtJuOzz_4),
[Chapter Jin 2](https://www.youtube.com/watch?v=Y7LOCOOXIFA).

**Prospectus boursier (à ouvrir avec accord).** Une [note de courtier](https://pdf.dfcfw.com/pdf/H3_AP202504231660904031_1.pdf)
en reprend les classes de rareté, dont « 光栅稀有卡 » (rare lenticulaire), mais sans finition par
sigle. Le document d'origine n'est plus à Hong Kong (404) ; il est dans la
[Wayback Machine](https://web.archive.org/web/20250415210840/https://www1.hkexnews.hk/app/sehk/2025/107293/documents/sehk25041401309.pdf) :
`sehk25041401309.pdf`, environ 12 Mo. Non ouvert.

### Voies fermées

- **App Kayou** : réponses chiffrées, compte exigé, code protégé. Aucun champ de masque dans ce qui
  est lisible. Déjà établi, non rouvert.
- **Dépôts GitHub** : aucun masque.
  [shinobi-archive](https://github.com/ryanmhopkins/shinobi-archive) (sans licence, 880 cartes) ne
  contient rien que nous n'ayons ; [hr-3d-card-skill](https://github.com/ljq1771-ui/hr-3d-card-skill)
  (MIT) est une imitation du lenticulaire, pas une donnée officielle ;
  [api-naruto-kayou-cc](https://github.com/chuengue/api-naruto-kayou-cc) (MIT, 183 fichiers) n'a pas
  été examiné.
- `kayou.com` et `kayouglobal.com` n'ont aucun rapport avec l'éditeur.

## Yu-Gi-Oh! : ce que Konami publie, utile à Neuron et à Master Duel

### Voies ouvertes

**1. Illustrations officielles en 1 024 × 1 024.** Les 69 pages produit françaises ont été lues. **63
illustrations** y sont nommées par le numéro Konami de la carte : sans cadre, sans texte, sans
« SAMPLE ». C'est le double du côté des images de Master Duel (512 px). Une ouverte :
[22976](https://www.yugioh-card.com/eu/wp-content/uploads/2026/03/USY_22976_1.webp).

| Page                                                                                                                 | Illustrations |
| -------------------------------------------------------------------------------------------------------------------- | ------------- |
| [Chaos Origins](https://www.yugioh-card.com/eu/fr/product/chaos-origins/)                                            | 28            |
| [Magnificent Monsters](https://www.yugioh-card.com/eu/fr/product/magnificent-monsters/)                              | 12            |
| [Sky Strikers X-Sabers Mitsurugi](https://www.yugioh-card.com/eu/fr/product/sky-strikers-x-sabers-mitsurugi/)        | 9             |
| [Battles of Legend: Glorious Gallery](https://www.yugioh-card.com/eu/fr/product/battles-of-legend-glorious-gallery/) | 7             |
| [Pride and Soul](https://www.yugioh-card.com/eu/fr/product/pride-and-soul/)                                          | 6             |
| [Ultimate Tournament Pack 2](https://www.yugioh-card.com/eu/fr/product/ultimate-tournament-pack-02/)                 | 1             |

Une soixantaine d'autres ne portent que le nom de la série : leur carte serait à identifier. Ce sont
des illustrations, **pas des faces françaises**.

**2. Base de cartes officielle.** [Accessible sans compte](https://www.db.yugioh-card.com/yugiohdb/card_list.action?request_locale=fr),
679 produits en français, avec la rareté de chaque carte. **Non branchée : aucune rareté française ne
manque** (34 412 tirages, 0 vide). Le compte de 568 donné d'abord ici venait d'une lecture de la base
sans son journal d'écriture (`catalog.sqlite-wal`), donc d'un état dépassé ; ScanFlip les avait
remplies à la Sync du 28 décembre.

Contrôle sur Sanctuaire Ancestral (`AST`), 112 cartes : 110 raretés identiques chez Konami, **2
inversées chez nous**. `AST-FR012` (Le Botteur) est Commune et non Super Rare, `AST-FR014` (Statue de
Pierre des Aztèques) est Super Rare et non Commune ; YGOPRODeck donne la même réponse que Konami pour
l'édition anglaise. Les autres séries n'ont pas été contrôlées. Corriger une valeur déjà remplie n'est
pas fait : décision du propriétaire. Les images de cette base font 200 × 290 avec « SAMPLE » : sans
intérêt.

**3. Textes officiels de finition.**

| Finition                       | Ce que dit Konami                                                                                                                      | Chez nous                                                                                                                                                          |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Ultimate UP01, UP02            | [retour à l'ancienne gravure](https://www.yugioh-card.com/en/products/up01/) : cadre de l'illustration **et cadre de texte** gravés    | [rarityZones.ts](../../src/providers/yugioh/foil/rarityZones.ts) n'allume pas le cadre de texte depuis décembre 2017, sauf pour `op30`, `up01` et `up02` (corrigé) |
| Starlight depuis Chaos Origins | [bordure extérieure arc-en-ciel](https://www.yugioh-card.com/eu/fr/product/chaos-origins/) à la place du gris (2 juillet 2026)         | toute la surface, bordure comprise : rien à changer                                                                                                                |
| Grand Master (MAMO, MAMS)      | [bordures à hiéroglyphes, illustration étendue, numérotées 001 à 100](https://www.yugioh-card.com/eu/fr/product/magnificent-monsters/) | 36 cartes sans zone (`zone-unattested`). Konami décrit la bordure, **pas toute la surface brillante**                                                              |
| Premium Gold                   | [contours, bordures, symboles et icônes dorés en relief](https://www.yugioh-card.com/en/products/mged/)                                | toute la surface : à affiner                                                                                                                                       |
| Quarter Century                | [scintillement et logo en filigrane](https://www.yugioh-card.com/en/products/ra02/)                                                    | à comparer                                                                                                                                                         |

Images officielles à l'appui, toutes en anglais et barrées « SAMPLE » :

- Grand Master : [gm01](https://www.yugioh-card.com/eu/wp-content/uploads/2026/05/mamo-gm01_EU.webp) à
  `gm06`, six cartes de 813 × 1 185 px. Les Grand Master sont **imprimées en anglais même dans les
  boosters français** : une face anglaise est donc la bonne pour elles.
- [Gravure du Magicien Sombre](https://www.yugioh-card.com/en/wp-content/uploads/2026/03/dark_magician_etch_SAMPLE.png),
  555 × 559 px : les traits de gravure sont visibles. Bon modèle pour l'effet, pas un masque.
- Même carte en deux raretés, 265 × 387 px : `25LP-EN005`
  [Ultra](https://www.yugioh-card.com/en/wp-content/uploads/2025/06/25LP-EN005_UR.png) et
  [Secrète](https://www.yugioh-card.com/en/wp-content/uploads/2025/06/25LP-EN005_SCT.png). Seule la
  couleur du nom change : ça n'apporte pas de masque.

### Accord de Konami

Le propriétaire a dit le 29 décembre 2026 avoir eu l'autorisation de Kayou et de Konami, puis a demandé
de récupérer raretés et illustrations. L'étendue exacte n'est pas précisée. Pour mémoire, les conditions
publiques l'exigent : [Neuron](https://legal.konami.com/games/neuron/terms/tou/fr/) et
[site européen](https://www.yugioh-card.com/eu/fr/website-terms/). La lecture reste lente (une requête
toutes les deux secondes) et s'arrête au premier refus. Neuron, Duel Links et les images « SAMPLE »
restent en dehors.

### Neuron : voies fermées

- **Archives de l'app** : publiques mais chiffrées. Non touchées.
- **Aucune face française à en attendre**, d'après le
  [manifeste d'ygoresources](https://artworks.ygoresources.com/manifest.json) (17 755 cartes) : la
  source « neuron_high » n'y existe qu'en anglais (14 535) et en japonais (15 100). Le français n'y
  vient que de la base officielle (14 431, 200 × 290, « SAMPLE »). C'est l'index d'un tiers, pas une
  déclaration de Konami.
- Ces images « neuron_high » viennent d'archives chiffrées ouvertes par un tiers, sans licence
  affichée. Non ouvertes. **À ne pas utiliser.**

**Faces françaises manquantes.** Recompte du jour : 54 tirages, contre 51 au dernier bilan.

- 5 n'ont pas de fichier : `DR2-FR33`, `OP01-FR019`, `OP25-FR027`, `SAST-FRSE3`, `SUDA-FRSP1` ;
- 49 n'ont aucune ligne d'image, dont 48 cartes conseil.

Les pages produit de Konami n'en montrent aucune.

### Toutes les illustrations : le serveur de Master Duel

Mesuré le 29 décembre en lisant seulement les listes et les tailles, sans enregistrer d'image. Le
serveur d'images du jeu est public et la Sync le lit déjà pour les 18 illustrations débordantes
([masterduel.ts](../../src/providers/yugioh/sources/masterduel.ts)). Ses listes annoncent
`Card/Images/Illust/tcg/<numéro>` pour presque tout le jeu :

| Source                      | Dessins               | Cartes couvertes     | Poids (échantillon)      |
| --------------------------- | --------------------- | -------------------- | ------------------------ |
| Master Duel                 | 14 237                | 13 669 sur 14 072    | environ 1,7 Go (24 lus)  |
| YGOPRODeck, `cards_cropped` | un par carte au moins | 14 085 (12 essayées) | environ 2,3 Go (12 lus)  |
| Konami, pages produit       | 63                    | 57                   | 19 Mo, 1 024 px, déjà là |

Master Duel couvre 33 112 tirages français sur 34 712. 568 de ses numéros ne sont pas des cartes connues :
sans doute des dessins alternatifs et des images de service, à relier par le dessin ou à laisser à part.
Les 203 illustrations livrées avec le jeu font 512 × 512 ; celles du serveur n'ont pas été ouvertes. Les
adresses du serveur, relevées le 27 décembre, sont sans doute provisoires.

Ce que le jeu contient d'autre, déjà établi dans le
[bilan du 28 décembre](../archive/2026-12-28-bilans/app-yugioh.md) et
[sa note](2026-12-27-app-yugioh.md) : 34 cadres vierges, 5 masques de mise en page, 2 finitions (Shine et
Royal, branchées), 533 monstres animés en pièces détourées. Aucune carte complète, aucun masque par carte ni
par rareté.

**Décidé (option B, 29 décembre) et codé.** Un fichier par dessin **partagé** entre les éditions, pas une
copie par carte : la copie par carte ferait ≈ 70 000 fichiers (plusieurs Go) dans `data/`, synchronisé par
Synology — trop risqué sur ce dossier. [`sources/masterDuelIllustrations.ts`](../../src/providers/yugioh/sources/masterDuelIllustrations.ts)
lit chaque dessin du cache local (ou du CDN), vérifie son empreinte SHA-256 contre la liste du jeu, le
décode une fois en webp sous `foil/textures/illust/<numéro Konami>.webp`, et note sa provenance dans
`data/yugioh/sources/masterduel-illustrations.json` (numéro Konami, passcode, version, empreinte, date).
**Rôle illustration, jamais face** : rien n'est déposé dans le dossier d'une carte.

Les dessins sont propres : 512 × 512, opaques, ni « SAMPLE » ni composite (décodage validé hors ligne).

**Affichage par carte : fait et vérifié dans l'app** (option b, 29 décembre). Un crochet de pack commun
`supplementalFaces` ([cataloguePackHooks.ts](../../src/types/cataloguePackHooks.ts)), consommé par
`attachCatalogueFaceFiles`, laisse chaque pack ajouter des faces « en plus » **non possédées**
(`borrowedFrom`) sans que le commun nomme aucune source. Côté Yu-Gi-Oh!,
[catalogueIllustrations.ts](../../src/providers/yugioh/catalogueIllustrations.ts) relie un tirage à son
dessin (printKey → passcode → numéro Konami) et renvoie une illustration sourcée « masterduel »,
`art.masterduel.illustration.webp` (artKind illustration). Jamais la face, non comptée, ne comble pas la
carte, ne la sort pas de « Sans image ». Vérifié sur `25th-fr001` (Magicien Sombre) : l'illustration
512 × 512 s'affiche à côté du scan, marquée « empruntée », l'en-tête reste « 1 face ».

**Piège résolu** : le serveur d'assets ne sert pas un sous-dossier foil quelconque en profondeur 2
(`/assets/yugioh/illust/…` → 404), mais sert ce qui est sous `textures/` (comme les images overframe).
Les dessins vivent donc sous `foil/textures/illust/<id>.webp`, servis en `/assets/yugioh/textures/illust/<id>.webp`.

Le choix « quel dessin sur quelle édition » (base de Konami, `ciid`, ci-dessous) reste un raffinement
pour les cartes à plusieurs dessins ; en v1 Master Duel n'en donne qu'un par carte.

**Produit le 29 décembre** (depuis le cache local, empreintes vérifiées) : **14 237 dessins écrits, 0
écarté, 0 empreinte fausse**, 13 669 reliés à une carte, 568 sans. 1,0 Go sous `foil/textures/illust/`. Dimensions :
13 808 en 512 × 512, 424 en 512 × 1024 (dessins pleine hauteur), **5 placeholders 16 × 16** (`3001, 3112,
3190, 3191, 3192`, tous sans passcode, aucun attaché à une carte). Un seuil de taille minimale
(`MASTERDUEL_ILLUST_MIN_PX = 256`) les écarte désormais ; ils partiront de l'index à la prochaine Sync
Yu-Gi-Oh! (inoffensifs d'ici là : sans passcode, jamais affichés).

**Quel dessin sur quelle édition : la base de Konami le dit.** Une fiche liste chaque édition française
avec sa date, sa rareté et le numéro de son illustration (`ciid`). Relevé le 29 décembre sur
[Magicien Sombre](https://www.db.yugioh-card.com/yugiohdb/card_search.action?ope=2&cid=4041&request_locale=fr) :
64 lignes, 10 illustrations, par exemple `26DE-FRD01` = n° 4 et `RA05-FR083` = n° 17. Les images y restent
en 200 × 290 avec « SAMPLE », agrandies comprises : bonnes pour reconnaître un dessin, pas pour l'afficher.
Un même numéro peut porter plusieurs dessins (`RA04-FR106` : n° 6, 7 et 8).

### Master Duel : voies fermées pour le foil

- Le jeu n'a que 2 finitions et 5 masques de gabarit, **aucun masque par carte ni par rareté**. Déjà
  établi : même ouvert, il ne donnerait pas ce que nous cherchons.
- Le [site officiel](https://www.konami.com/yugioh/masterduel/eu/fr/) n'offre que des vidéos (huit,
  non regardées).
- [Salle de presse Konami](https://assets.konami.com/) : inscription et conditions à accepter. Contenu
  inconnu. Au propriétaire de voir.
- Duel Links (81 Mo) : non ouvert, téléchargement à autoriser. Le jeu a deux finitions,
  « Glossy » et « Prismatic » ; le contenu de ses fichiers est inconnu.

### Outils de la communauté

| Projet    | Licence  | Usage possible                 |
| --------- | -------- | ------------------------------ |
| MDPro3    | GPL-3.0  | ne pas copier                  |
| yaml-yugi | AGPL-3.0 | ne pas copier                  |
| YgoMaster | MIT      | code seulement, pas les images |
| YGOJSON   | MIT      | données de cartes, à comparer  |

La licence d'un outil ne couvre jamais les images de Konami qu'il manipule.

## Ce qui est branché

**Kayou**, dans la Sync existante, sans nouveau provider :

1. `NRSA-01-UR-…` est lu comme `NRSA01-UR-…`, dans
   [identity.ts](../../src/providers/naruto/narutokayou/identity.ts).
2. Les éditions du site sont déclarées dans
   [hosts.ts](../../src/providers/naruto/narutokayou/parse/hosts.ts) (pays et identifiant de la
   licence, `ip-3679a183-db6b-4cc9-a29e-2e0da228cd76` à Singapour). Une édition d'appoint n'apporte que
   les cartes que l'américaine n'a pas ; si elle ne répond pas, le relevé précédent est gardé.
3. Série `nrv01`, en anglais, « Chapter Jin Series 1 — Asia (NRV01) ». Ses images et ses dos ne vont
   jamais sur `NRSA01`, et ses dos ne comptent pas dans le choix du dos commun.
4. Les cartes Ninja Age que seul le site officiel connaît rejoignent le coffret.
5. Boîtes : la série liée se déduit des numéros des cartes, et le nom du produit ne porte plus le
   titre de la série voisine.

**Yu-Gi-Oh!**, dans [rarityZones.ts](../../src/providers/yugioh/foil/rarityZones.ts) :

- `up01` et `up02` rejoignent `op30` : cadre d'illustration et boîte de texte gravés ;
- **Starlight : inchangée.** Konami dit que la bordure grise devient arc-en-ciel ; notre règle allume
  déjà toute la surface, bordure comprise. Le défaut possible est inverse, sur les Starlight d'avant
  Chaos Origins, dont la bordure grise ne devrait peut-être pas briller : à voir sur une carte ;
- **Grand Master : inchangée, sans foil.** Konami décrit des bordures à hiéroglyphes, pas la surface
  qui brille.

- **Illustrations** : [konamiArt.ts](../../src/providers/yugioh/sources/konamiArt.ts) lit les pages
  produit (relues tous les 30 jours) et garde chaque image d'origine avec sa page et sa date.
  [konamiIllustrations.ts](../../src/providers/yugioh/install/konamiIllustrations.ts) la pose chez les
  tirages de la carte **dont la face montre le même dessin**, sous le nom
  `art.konami.illustration.webp`. Ce rôle « illustration » n'est jamais pris comme face. Une carte
  inconnue ou un dessin non reconnu reste à part, avec la raison, dans
  `data/yugioh/sources/konami-illustration-prints.json`.

  Sync du 29 décembre : 83 pages produit, **63 illustrations gardées, 54 posées chez 74 tirages**
  (61 anglais, 13 français), 9 à part. Six sont des cartes de Pride and Soul, absentes de YGOPRODeck :
  24327, 24328, 24329, 24352, 24374, 24375. Les trois autres (13671, 14742, 15524) venaient de séries
  sans date, dont l'âge du cadre n'était pas connu. Corrigé après cette Sync : le cadre actuel est
  essayé et la ressemblance tranche. Mesuré sans rien écrire, cela donne 57 illustrations et 119 tirages
  (58 français, 61 anglais), **à la prochaine Sync**. `21610` est la version « Art and Etch », au dessin
  gravé, posée à côté du scan de `MZMU-FR011`.

## Messages prêts, non envoyés

Contacts Kayou lus sur le site officiel : `us.pr@kayouofficial.com` (États-Unis) et
`emea.pr@kayouofficial.com` (Europe), « Brand Licensing & Crossover & Media ». L'adresse européenne
convient mieux depuis la France.

**À Kayou** (`emea.pr@kayouofficial.com`)

> Subject: Naruto cards – permission and finish information for a private collection catalogue
>
> Hello,
>
> I am a collector of your Naruto cards in France. I keep a private, non-commercial catalogue of my
> own collection, used only by me.
>
> I would like to ask for two things:
>
> 1. permission to keep, in this private catalogue, the card images shown on kayouofficial.com;
> 2. if you can share it, information on the printed finish of each rarity (R, SR, SSR, UR, HR, PTR,
>    PU, MR, BP, AR, SP, SE): type of foil, and which area of the card is foiled. Foil layer files for
>    a few sample cards would be ideal.
>
> I would not redistribute anything, and I can sign any terms you need.
>
> Thank you for your time.

**À Konami** : message retiré le 29 décembre, le propriétaire ayant dit avoir l'autorisation. Reste à
demander, s'il le souhaite : les visuels français sans « SAMPLE » et les zones brillantes de chaque rareté.

## Limites de cette recherche

- Trois cartes `NRV01` et une Grand Master ont été ouvertes. Les autres
  comptes viennent des pages et des noms de fichiers.
- Les dos `NRV01` n'ont pas été comparés aux américains : ils sont gardés à part, par prudence.
- Les conditions d'utilisation de Kayou n'ont pas été lues (la boutique répond 403). Celles de Master
  Duel n'ont pas été trouvées à l'adresse essayée.
- La note de courtier (2,4 Mo) a été enregistrée automatiquement par l'outil de lecture, hors du
  dépôt, sans accord préalable. Elle peut être supprimée.

## Annexe : les 63 numéros Konami

9270, 13671, 14676, 14742, 15524, 19011, 19188, 19740, 19933, 20786, 21055, 21347, 21349, 21610, 22192,
22194, 22195, 22199, 22202, 22203, 22207, 22209, 22212, 22214, 22216, 22318, 22709, 22710, 22715, 22951,
22952, 22953, 22954, 22955, 22956, 22957, 22959, 22960, 22961, 22962, 22963, 22976, 22977, 22993, 22996,
22997, 22998, 22999, 23015, 23016, 23296, 23305, 23306, 23307, 23308, 23309, 23311, 24327, 24328, 24329,
24352, 24374, 24375.

## Séries chinoises muettes depuis septembre (2026-12-29)

**Symptôme** : l'admin affiche « sites muets : narutocards.ca Kayou » après la Sync de midi.

**Cause** : l'accueil du site ne donne plus le nombre de cartes de chaque série ; sans lui, aucune série n'était
retenue. La liste datait du 18 septembre. La page `/sets` donne toujours ces nombres.

**Mesuré sur 41 pages lues le 29 décembre** : 466 cartes manquent, toutes avec image (50 Mo environ).

| Série                          | Cartes à ajouter |
| ------------------------------ | ---------------- |
| T4W9                           | 186              |
| Ninja Age Box N                | 140              |
| Burning Will, Figure 2         | 24 + 24          |
| Promos anglaises, chinoises    | 21 + 11          |
| Ninja Age Box (version ◇)      | 20               |
| T4W8 et T2W9 (version ◇)       | 18 + 4           |
| Badge                          | 16               |
| The Last Movie, EX1 (argentée) | 1 + 1            |

**Codé et testé le 29 décembre, Sync à relancer.** Règles : les éditions anglaises restent à la liste de l'éditeur ; une promo reste dans les promos ; ◇ devient le
suffixe `s` si la carte existe aussi sans lui ; les blisters ne sont pas lus (cartes d'autres séries).
**À vérifier** : le blister T3W1 du site contient LR-002, alors que notre T3W1 a LR-001.
