# Kayou, Neuron et le reste à intégrer : faces, dessins, masques, foils (29 décembre 2026)

Synthèse demandée par le propriétaire. Rassemble, pour Kayou (Naruto) et Konami (Yu-Gi-Oh!),
ce qui est **déjà dans la Sync**, ce qui **reste à intégrer**, et ce qui est **bloqué** — pour les
quatre données : **face** (image de la carte), **dessin seul** (sans cadre), **masque** (zone qui
brille) et **foil** (finition). Une dernière table étend le « pas encore dans une Sync » à tous les
jeux.

Sources : [bilan Kayou/Neuron/Master Duel](2026-12-29-kayou-neuron-master-duel.md),
[apps Kayou et Bandai](2026-12-27-app-kayou-bandai.md),
[apps Yu-Gi-Oh!](2026-12-27-app-yugioh.md),
[bilan apps Kayou/Bandai](../archive/2026-12-28-bilans/app-kayou-bandai.md),
[récolte officielle par jeu](backlog.md#p1--finir-la-récolte-officielle-jeu-par-jeu).

> **Règle qui tient partout.** Aucun des deux éditeurs ne publie de masque de foil : le modèle de
> masques reste nécessaire. On ne déchiffre rien, on ne cherche ni n'extrait de clé, on ne contourne
> ni authentification ni protection, on n'intercepte pas de trafic chiffré. Une valeur non attestée
> reste vide. Chaque donnée garde sa source, sa date et un lien qui s'ouvre.

---

## 1. Vue d'ensemble

| Source                              | Face                               | Dessin seul                               | Masque                                                | Foil                                          |
| ----------------------------------- | ---------------------------------- | ----------------------------------------- | ----------------------------------------------------- | --------------------------------------------- |
| **Kayou**, site officiel            | ✅ 1 159 + 216 à la prochaine Sync | ❌ aucun                                  | ❌ aucun                                              | finitions par rareté attestées, non branchées |
| **Kayou**, appli / site mobile      | 🔒 compte + chiffré                | 🔒                                        | 🔒 aucun champ visible                                | 🔒                                            |
| **Ninja Cards** (cartes numériques) | hors catalogue                     | —                                         | ✅ 100 masques trouvés, **non branchés**              | effets holo/dorure, non branchés              |
| **Konami**, pages produit           | —                                  | ✅ 63 (1 024 px), **codé**                | —                                                     | —                                             |
| **Konami**, Master Duel             | ❌ aucune carte entière            | ✅ 14 237 (déjà sur le Mac), **à ranger** | 5 par gabarit (inutiles) ; **aucun par carte/rareté** | ✅ Shine + Royal branchés                     |
| **Konami**, base officielle         | SAMPLE 200×290                     | —                                         | —                                                     | — (dit la rareté et le dessin par édition)    |
| **Konami**, Neuron                  | 🔒 archives chiffrées              | 🔒                                        | 🔒 aucun dans le lisible                              | 🔒 aucun dans le lisible                      |

✅ en place ou prêt · ❌ n'existe pas / pas trouvé · 🔒 bloqué (compte ou chiffrement)

---

## 2. Kayou (Naruto)

### Déjà dans la Sync

- **1 159 faces officielles** de kayouofficial.com (sur 1 188 cartes du relevé américain).
- **3 791 tirages** au catalogue, 4 071 dossiers d'images toutes sources.
- **Foil** : effet **lenticulaire maison** (fait par Placarr, pas officiel).

### Prêt, à la prochaine Sync Kayou (accord du propriétaire donné le 29 décembre)

216 images, 328 Mo, toutes répondent :

| Quoi                                         | Nombre |
| -------------------------------------------- | ------ |
| Édition asiatique `NRV01` (recto + verso)    | 158    |
| Cartes Ninja Age absentes du catalogue       | 9      |
| UR `NRSA01` au numéro mal écrit, corrigées   | 15     |
| Faces republiées par Kayou (`NRSA04` AR, BP) | 13     |
| Face mal attribuée corrigée (`NRZ08-UR-001`) | 1      |
| Dos `NRV01` (un par rareté) + boîte          | 11     |

Plus : **noms officiels des raretés** relevés pour 1 188 cartes (`rarityFull`) — **l'app ne les
affiche pas encore**.

### Foil : finitions attestées par rareté (non branchées)

| Rareté                 | Finition                                       | Nature          |
| ---------------------- | ---------------------------------------------- | --------------- |
| HR                     | « Holo Rare », lenticulaire (光栅)             | officiel        |
| PTR                    | couche brillante sous film (Heaven Scroll)     | officiel        |
| SP                     | « vivid 3D effect », gravure lumière (光刻)    | officiel relayé |
| SP/SE                  | sérigraphie dorée, foil holo, anticontrefaçon  | palier ambigu   |
| TR, TGR, CP, SV, R, AR | transparent / doré / argenté / mat vs brillant | communauté      |

**Aucune source ne dit où le foil est posé** sur la carte.

### Bloqué

- **Appli Kayou** (`data/naruto/kayou/staging/app-kayou-1.54.0`) : 24 modules JS lisibles (un écran 3D
  WebGL sans lumière ni masque), mais le **code Java est protégé** (`libnesec`). Aucun champ de masque
  dans le lisible. Aucun mot chinois de procédé d'impression (镭射, 烫金, 浮雕, 工艺).
- **Site mobile** (`miniapp.superiorkayou.com`) : **compte exigé**, **réponses chiffrées**. Les adresses
  des habillages (ZIP) arrivent dans ces réponses.
- **Récupérer ces données = franchir compte + chiffrement : non fait.**

### Ninja Cards — modèle, pas carte papier

`gg.sekai.nnc`, jeu **numérique** d'un autre éditeur (Sekai). **100 vrais masques holo** et leur
formule, code des effets lisible. **Ne vont sur aucune carte papier Kayou** → non branchés, gardés
comme modèle. Chemins : `data/naruto/kayou/staging/app-ninja-cards-1.2.29/masques-rare` (113 Mo) et
`.../decoded/shaders` (180 Ko).

---

## 3. Konami (Yu-Gi-Oh!)

### 3.1 Pages produit (yugioh-card.com) — **codé**

- **63 illustrations** sans cadre, 1 024 px, nommées par numéro Konami.
- `src/providers/yugioh/sources/konamiArt.ts` (lecture) + `install/konamiIllustrations.ts` (pose).
- Sync du 29 décembre : **54 posées chez 74 tirages** ; **45 tirages FR de plus à la prochaine Sync**
  (correctif « tirages sans date » posé après).
- Rôle **illustration** (`art.konami.illustration.webp`), **jamais face**.

### 3.2 Master Duel — dessins **à ranger**

- **14 237 dessins** du jeu, région TCG + commune. **Déjà sur le Mac** (copie du jeu du 27 déc),
  dossier temporaire `/private/tmp/claude-1750933457/s/605973380777/scratchpad/cache`, format UnityFS
  (1,65 Go). **Couvre 13 669 cartes sur 14 072**, soit 33 112 tirages FR sur 34 712.
- **18 illustrations débordantes** déjà branchées ; **finitions Shine et Royal** branchées (galerie).
- **5 masques de gabarit** (normal, Pendule, Lien, manga) : inutiles, nos zones tombent à 0,7 pt près.
- **Aucune carte entière, aucun masque par carte ni par rareté.**
- **533 monstres animés** en pièces détourées (334 Mo), 486 reliables : silhouettes possibles, à trier.
- ⚠️ dossier temporaire, un redémarrage du Mac le vide : à ranger avant.

### 3.3 Base officielle (db.yugioh-card.com) — référence, pas image

- Images **200 × 290 barrées « SAMPLE »**, agrandies comprises : bonnes pour reconnaître, pas pour afficher.
- **Dit quel dessin (`ciid`) et quelle rareté porte chaque édition française.** Utile pour poser le bon
  dessin (une carte peut en avoir plusieurs) et pour **repérer les raretés inversées** — constaté sur
  `AST-FR012` et `AST-FR014` (vs Konami et YGOPRODeck). **Raretés FR : aucune ne manque** (34 412, 0 vide).

### 3.4 Neuron — bloqué

- **Appli installée lue** (`data/yugioh/staging/app-neuron`) : cadres, dos, icônes. **Aucune face,
  aucun foil.** Bases `Combo.sqlite` et `CompleteFile.sqlite` **livrées vides**.
- **Archives d'images téléchargées** aujourd'hui (publiques, sans compte) dans
  `data/yugioh/staging/app-neuron/archives`, **2,3 Go** :

  | Archive                   | Taille |
  | ------------------------- | ------ |
  | `tcg_high_1.1.631.zip`    | 762 Mo |
  | `tcg_low_1.1.631.zip`     | 230 Mo |
  | `tcg_android_1.1.631.zip` | 236 Mo |
  | `ocg_high_1.1.639.zip`    | 786 Mo |
  | `ocg_low_1.1.639.zip`     | 235 Mo |
  | `ocg_android_1.1.639.zip` | 239 Mo |

- **Analysées le 29 décembre, sans déchiffrer.** Images chiffrées, constaté ; une image par dessin,
  donc sans doute aucun masque. Elles attendent la clé que le propriétaire obtiendrait de Konami.
- **En clair dedans : le modèle qui reconnaît une carte et son numéro de dessin.** Juste sur 8 068 de
  nos 8 073 faces françaises où il est sûr de lui ; il a fait trouver 3 titres français faux. Détail
  dans [la note des apps](2026-12-27-app-yugioh.md#neuron-archives-dimages--analysées-sans-déchiffrer-2026-12-29).
- **Français peu probable** : l'index d'un tiers (ygoresources, 17 755 cartes) n'a « neuron_high »
  qu'en anglais et japonais ; le français n'y vient que de la base officielle (SAMPLE).

### 3.5 Faces françaises manquantes

- **≈ 54 tirages** au dernier recompte (51 au bilan précédent) ; une table plus ancienne dit « 181 ».
  5 sans fichier (`DR2-FR33`, `OP01-FR019`, `OP25-FR027`, `SAST-FRSE3`, `SUDA-FRSP1`), 49 sans ligne
  d'image (dont 48 cartes conseil). **Les pages produit n'en montrent aucune.**

---

## 4. Ce qui n'est dans aucune Sync (récap actionnable)

| #   | Source         | Donnée                                 | Action                                            |
| --- | -------------- | -------------------------------------- | ------------------------------------------------- |
| 1   | Master Duel    | 14 237 dessins (déjà sur le Mac)       | ranger par la Sync, rôle illustration             |
| 2   | Base Konami    | dessin + rareté par édition FR         | relier le bon dessin ; signaler raretés inversées |
| 3   | YGOPRODeck     | `cards_cropped`, cartes sans dessin MD | compléter, source citée                           |
| 4   | Pages produit  | 45 tirages FR (illustrations 63)       | prochaine Sync Yu-Gi-Oh!                          |
| 5   | Kayou officiel | 216 images (`NRV01`, Ninja Age…)       | prochaine Sync Kayou (accord donné)               |
| 6   | Kayou          | `rarityFull` (noms de raretés)         | afficher le champ dans l'app                      |
| 7   | Kayou          | finitions attestées par rareté         | brancher dans `finishes.ts`                       |
| 8   | Master Duel    | 533 monstres animés en pièces          | silhouettes, après tri (essai de calage)          |

### Au-delà de Kayou et Konami (table P1 du backlog)

| Jeu                                             | Masques                        | Foils                 | Faces          | Reste                                              |
| ----------------------------------------------- | ------------------------------ | --------------------- | -------------- | -------------------------------------------------- |
| Pokémon                                         | branchés (FR/EN)               | branchés              | FR/EN/JA       | ≥ 3 786 tirages sans masque officiel à calculer    |
| Lorcana                                         | branchés                       | branchés              | complètes      | DE + IT (LorcanaJSON) ; 19 promos (accord)         |
| Fusion World                                    | branchés (1 055/langue)        | branchés              | EN/JA          | une Sync : 1 852 parallèles + Leaders              |
| Magic                                           | branchés (4 004)               | reflet maison         | complètes      | 1 289 tirages au cadre non géré (414 arts étendus) |
| One Piece                                       | aucun ; 117 DON!! mesurées     | reflet maison (DON!!) | FR/EN/JA       | une Sync Teaching + TCG+                           |
| Dragon Ball Heroes                              | aucun                          | aucun                 | JA             | Sync : +6 682 cartes                               |
| Naruto Mythos                                   | 2 couples normale/holo (guide) | par rareté (guide)    | FR 395, EN 251 | brancher les 2 couples                             |
| Bleach, Carddass, CCG, Leclerc, Lamincards, JCC | aucun                          | finitions par rareté  | branchées      | Bleach : finition 80 cartes FR ; reste au modèle   |

---

## 5. Bloqué : comment avancer

| Quoi                     | Pourquoi bloqué             | À obtenir de l'éditeur                         |
| ------------------------ | --------------------------- | ---------------------------------------------- |
| Neuron, images de cartes | archives chiffrées (AES)    | clé de lecture **ou** images non chiffrées     |
| Neuron, masques/raretés  | inconnu                     | où sont les masques de foil, si fournis        |
| Kayou, fiches serveur    | compte + réponses chiffrées | recto/verso, rareté, épaisseur ; ou export     |
| Konami, visuels FR       | base en SAMPLE              | images FR sans « SAMPLE »                      |
| Konami/Kayou, foils      | aucun masque publié         | fichiers de foil (zones brillantes par rareté) |

**Le plus utile à demander** : les **fichiers de foil** des deux éditeurs — la seule voie vers de vrais
masques. Tout le reste (faces, dessins) se fait sans eux.

### La voie propre, par source

**Neuron (archives déjà sur le disque, chiffrées).**

1. Obtenir de Konami, au choix : la **clé**, les **images déjà déchiffrées**, ou la confirmation que
   **l'appli exporte** elle-même.
2. Rapporter **un seul fichier déchiffré** en exemple.
3. Placarr code alors la lecture complète et la Sync branche le lot. Les archives sont déjà là
   (`data/yugioh/staging/app-neuron/archives`), rien d'autre à télécharger.

> Valeur attendue faible : « neuron_high » n'existe qu'en anglais et japonais (nos faces anglaises sont
> déjà complètes). À demander, mais pas prioritaire.

**Kayou (compte + réponses chiffrées).**

1. Demander à Kayou les **fichiers de foil** (zone brillante par rareté), ou à défaut un **export** des
   fiches (rareté, épaisseur, recto/verso).
2. Vérification possible toi-même, sans rien extraire : ouvrir une carte brillante dans l'appli **avec
   ton compte** et regarder si le reflet **bouge** à l'inclinaison — ça dit si le foil est un vrai calque
   ou une photo. C'est de l'observation, pas de la récupération.
3. Un export ou des fichiers fournis par Kayou → branchés dans `finishes.ts` et le catalogue.

**Konami, visuels FR sans SAMPLE / masques.** À demander à Konami ; rien à faire d'autre côté Placarr
tant qu'ils ne sont pas fournis.

### Ce que ce projet ne fait pas pour débloquer

La récupération **par émulateur Android, interception du trafic, extraction de clé ou déchiffrement** des
données Neuron et Kayou n'est **pas documentée ni codée ici** : elle contournerait le chiffrement ou le
compte des éditeurs. La voie retenue est l'obtention d'une clé, d'un export ou de fichiers lisibles
**fournis par l'éditeur** ; un artefact déjà lisible, apporté par le propriétaire, est alors branché.
Seule exception, déjà en place : les sources **publiques et non chiffrées** (listes du CDN Master Duel,
archives Neuron téléchargées telles quelles), lues sans franchir aucune protection.

---

## 6. Où sont les fichiers

### Kayou (Naruto)

| Quoi                     | Chemin                                                             | Poids  |
| ------------------------ | ------------------------------------------------------------------ | ------ |
| Appli Kayou 1.54.0 (apk) | `data/naruto/kayou/staging/app-kayou-1.54.0/kayou.apk`             | 141 Mo |
| Appli dépaquetée         | `data/naruto/kayou/staging/app-kayou-1.54.0/unpacked`              | —      |
| Ninja Cards (appli)      | `data/naruto/kayou/staging/app-ninja-cards-1.2.29`                 | 3,6 Go |
| Ninja Cards, 100 masques | `data/naruto/kayou/staging/app-ninja-cards-1.2.29/masques-rare`    | 113 Mo |
| Ninja Cards, shaders     | `data/naruto/kayou/staging/app-ninja-cards-1.2.29/decoded/shaders` | 180 Ko |
| Images cartes Kayou      | `data/naruto/kayou/cards`                                          | 3 Go   |
| Index catalogue Kayou    | `data/naruto/kayou/catalog.sqlite`                                 | —      |

### Konami (Yu-Gi-Oh!)

| Quoi                             | Chemin                                                                    | Poids   |
| -------------------------------- | ------------------------------------------------------------------------- | ------- |
| Neuron (appli, Unity lu)         | `data/yugioh/staging/app-neuron`                                          | 903 Mo  |
| **Neuron (archives chiffrées)**  | `data/yugioh/staging/app-neuron/archives` (6 zip, voir §3.4)              | 2,3 Go  |
| Master Duel (appli)              | `data/yugioh/staging/app-masterduel`                                      | 793 Mo  |
| **Master Duel (14 237 dessins)** | `/private/tmp/…/s/605973380777/scratchpad/cache` (hors dépôt, temporaire) | 1,65 Go |
| 63 illustrations Konami (1024px) | `data/yugioh/sources/konami-art`                                          | 19 Mo   |
| Relevé des 63 (lien + date)      | `data/yugioh/sources/konami-art.json`                                     | —       |
| Illustrations débordantes MD     | `data/yugioh/foil/overframe`                                              | —       |
| Index catalogue Yu-Gi-Oh!        | `data/yugioh/catalog.sqlite`                                              | —       |

**Dessins Master Duel — repère.** Fichiers nommés par CRC32 du chemin interne
`Card/Images/Illust/tcg/<numéro Konami>`, format UnityFS (lisible par `src/lib/unity/loadUnityFs` +
`decodeTexturesFromUnityFs`). Non chiffrés. À ranger avant qu'un redémarrage ne vide le dossier
temporaire.

> `data/` est ignoré par git : ces fichiers ne partent pas dans un commit, mais ne sont pas sauvegardés
> non plus. Les deux `.sqlite` sont les bases réelles du catalogue (à ne jamais éditer à la main).

---

_Le rangement des dessins Master Duel est confié à la session « Illustrations Yu-Gi-Oh! dans Placarr »._
