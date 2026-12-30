# Inventaire reverse des autres apps TCG (2026-12-29)

Suite du travail sur Neuron/Kayou/Ninja Cards : état des autres applications de collection
sous `data/*/staging/`. Toutes Unity sauf indication. Objet : dire ce qui est chiffré, ce
qui est déjà décodé, et s'il y a du foil à prendre.

## Tableau d'ensemble

| App                           | Paquet                                  | Moteur                                        | Décodé         | Foil / masques                              |
| ----------------------------- | --------------------------------------- | --------------------------------------------- | -------------- | ------------------------------------------- |
| One Piece _teaching_ JP 1.5.0 | `com.bandai.onepiece.card.gameteaching` | Unity IL2CPP                                  | 268 PNG        | aucun masque foil vu                        |
| One Piece _teaching_ FR 1.3.2 | idem (FR)                               | Unity IL2CPP                                  | 150 PNG        | aucun masque foil vu                        |
| Dragon Ball _tutorial_ 2.4.1  | Bandai (Unity)                          | Unity IL2CPP                                  | 128 PNG        | masques génériques (`Card_mask3`, `UIMask`) |
| Dragon Ball _tcgplus_ 2.72.1  | `com.bandai.bandaitcgplus`              | **non-Unity** (natif mince, crashlytics only) | 0              | n/a                                         |
| Lorcana (compagnon)           | Unity                                   | Unity                                         | 0 (pas décodé) | inconnu                                     |

Rappel : Yu-Gi-Oh (Master Duel/Neuron) est traité à part
(`2026-12-27-app-yugioh.md`) et par la session principale — non repris ici.

## One Piece « teaching » (JP 1.5.0 + FR 1.3.2) — Bandai, Unity IL2CPP

- Faces déjà décodées : `decoded/` JP = 268 PNG, FR = 150 PNG, nommées par **vrai code de
  carte** (`OP05-097`, `OP13-083`, `ST1-016`, `OP17-056`…) avec suffixes `__1/__2/__3` =
  plusieurs versions/arts par carte. Plus les dos et accessoires : `don`, `donback`,
  `charaback`, `don_mem_e/p`, `PromoPackCP_*`.
- **Pas de masque de foil** : aucun nom `mask/holo/shader/parallel/rainbow` dans le décodé.
  Les parallèles/foils de One Piece sont rendus par l'image elle-même, pas par un masque.
- Extraction : APK seul (AssetBundles livrés), méthode Unity identique à Ninja Cards.
- Intérêt : source de **faces One Piece** (JP + FR), pas de foil. À confronter à ce que le
  provider One Piece a déjà.

## Dragon Ball « tutorial » 2.4.1 — Bandai, Unity IL2CPP

- 128 PNG décodés, codes `BT1-001F` (recto / front) et `BT1-001B` (verso / back) → faces +
  dos par carte.
- **Masques présents mais génériques** : `Card_mask3__1/2/3`, `UIMask`. Ce sont des masques
  de mise en page / coins, pas des masques de foil par carte comme Ninja. À vérifier si
  `Card_mask3` sert à un effet brillant générique (non ouvert ici).
- Extraction APK seul, méthode Unity.

## Dragon Ball « tcgplus » 2.72.1 — PAS Unity

- `com.bandai.bandaitcgplus`, base APK 24 Mo, **aucune lib de moteur** (seulement
  `libcrashlytics*.so`). App native mince / web, pas de contenu de carte extractible.
  Rien décodé, rien à prendre. Probable app de deckbuilding/compagnon.

## Lorcana (compagnon) — Unity, non décodé

- `data/lorcana/staging/apks/` (base + `split_UnityDataAssetPack.apk`) + `unity-data/`,
  mais `decoded/` vide. **Gap** : app Unity jamais passée dans l'extraction. À faire si on
  veut des faces/masques Lorcana (le provider Lorcana existe déjà, à confronter d'abord).

## Méthode commune (Unity IL2CPP, APK seul)

Toutes ces apps (sauf tcgplus) suivent le même schéma que Ninja Cards : AssetBundles Unity
dans `…/assets/bin/Data/*` de `UnityDataAssetPack.apk`, lisibles **sans émulateur** avec
UnityPy (ou AssetRipper/AssetStudio pour le GLSL des shaders). Le contenu _livré_ est APK
seul ; le contenu _téléchargé_ (Addressables) exige le CDN de l'app.

## Reste ouvert

- Lorcana : lancer l'extraction Unity (gap).
- One Piece : comparer les faces JP/FR décodées à la couverture du provider One Piece.
- Dragon Ball tutorial : ouvrir `Card_mask3` pour trancher s'il y a un foil générique.
- Toutes : aucune ne demande de déchiffrement façon Neuron (clés NESC) ni façon Kayou
  (clé native NESEC). Le seul vrai foil reste celui de Ninja Cards.
