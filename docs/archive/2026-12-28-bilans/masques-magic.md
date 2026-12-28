# Bilan : masques de foil officiels de Magic (28 décembre 2026)

Le détail (preuves, adresses, comptes par extension) est dans
`docs/backlog/2026-12-27-masques-magic.md`, « la note » ci-dessous.

## 1. Demandé

- 27/12, tâche transmise par « Backlog reprise » : brancher les masques de foil officiels de
  Magic Online (MTGO) dans la Sync du pack Magic et les faire utiliser par le rendu.
  - Prouver la polarité et la place du masque ; sans preuve, ne rien appliquer.
  - Étape de Sync, tests d'abord : `frame.db`, jointure, téléchargement incrémental, reprise,
    provenance.
  - Foil traditionnel seulement ; surge = toute la carte ; textured et etched seulement si une
    source dit la zone ; aucun masque inventé.
  - Essai sur dix cartes au plus, vu dans l'app. Comptes, taille et bouton de l'admin dans la note.
  - Ne pas lancer la Sync complète. Ni commit ni push.
- 28/12, « continue » dans la conversation : suite proposée (art étendu, autres sans-bordure).
- 28/12, « Backlog reprise » : appliquer la règle de `frame.db` aux 414 arts étendus ; demande
  remplacée peu après par ce bilan, puis arrêt.

## 2. Fait et vérifié

**Commité** dans `595a9772` par une autre session : l'étape `foil-masks`, le service des masques
et la première version de la note.

- Clair = brillant : prouvé par deux articles MTGO et par le client.
- Dix masques posés dans `data/` par le code de la Sync, alignés sur les scans ; la relance n'en
  redemande aucun. Rendu vu dans l'app : le reflet suit le masque, la surge couvre toute la carte,
  une carte sans masque reste plate.
- `tsc`, ESLint, Prettier et les tests Magic étaient propres le 27/12.

**Non commité** : sept cadres « vitrines » de plus, soit **291 tirages** (3 693 → 3 984). Fichiers :

- `src/providers/mtg/underprint/cardData.ts`
- `src/providers/mtg/underprint/composeMask.ts`
- `src/providers/mtg/underprint/frameCatalogue.ts`
- `src/providers/mtg/underprint/maskPlan.ts`
- `src/providers/mtg/underprint/maskPlan.test.ts`
- `src/providers/mtg/underprint/mtgoClient.test.ts`
- `src/providers/mtg/underprint/syncUnderprints.ts`
- `docs/backlog/2026-12-27-masques-magic.md`

Copie : `masques-magic-preuves/masques-magic-vitrines.patch`, identique au disque.

État des sept fichiers de `src/` :

| Contrôle                                                  | Résultat                           |
| --------------------------------------------------------- | ---------------------------------- |
| Tests de `mtg/underprint`, sur le code final              | 23 sur 23                          |
| ESLint et Prettier sur `src/providers/mtg`                | propres                            |
| Vrai client MTGO : les 3 693 masques d'avant              | aucun ne change                    |
| Vitrines comparées au scan, deux par cadre                | 14 alignées sur 14                 |
| **`tsc`**                                                 | **pas passé** : arrêté, Mac saturé |
| Tests `finishes`, `extract` et gardes après ce changement | **pas relancés**                   |
| Vitrines dans l'app                                       | pas regardées                      |

Les fichiers forment un tout : à commiter ensemble, après `tsc`.

## 3. Commencé, pas fini

- **Vitrines** : le code est complet. Prochain geste, Syncs finies :
  `pnpm exec tsc --noEmit`, puis
  `pnpm vitest run src/providers/mtg src/effects/blindnessGuard.test.ts --maxWorkers=1`.
- **Sync Magic complète** : jamais lancée. Admin → Catalogue → Cartes → « Magic: The Gathering » →
  Sync. Environ 940 Mo pour les masques et 50 minutes, plus environ 400 Mo pour le fichier Scryfall,
  relu parce que `scryfall-foils.json` n'existe pas encore.

## 4. Pas commencé ou signalé en route

- **Art étendu, 414 tirages : la règle de `frame.db` n'en fait gagner aucun.** Les codes 66 et 143
  ne sont pas décrits : le client les montre dans le cadre ordinaire, illustration recadrée. Le
  masque ne couvre pas les côtés imprimés. 35 tirages ont un fichier `_m15_extended_art.jpg`, sans
  place connue. Ils restent donc sans masque.
- Mises en page à part, pas étudiées : planeswalkers (16 tirages avec masque d'illustration),
  terrains pleine illustration (30), classes (10), recto verso et réversibles (17), leçons (3),
  terrains de base d'EOE (5).
- Filigranes de guilde et de faction : MTGO a leurs masques, pas repris.
- Reflet : look maison `flare`, pas l'arc-en-ciel de MTGO.
- `Card_Art/` donne l'illustration seule, au même nom que `Card_Art_WUP/` : des couples prêts pour
  l'entraînement du modèle.
- Vu le 27/12, hors sujet : `untrackedSourceGuard` et `envExampleGuard` échouaient à cause de
  `src/providers/nescartdb/` et de `subjectMasks.ts` ; état actuel non revérifié.

## 5. Décisions du propriétaire

1. Lancer la Sync Magic complète (environ 1,3 Go, 50 minutes ou plus) ? Recommandation : oui, une fois
   les autres Syncs finies et les vitrines commitées, pour ne la lancer qu'une fois.
2. Garder la surge « toute la carte », attestée par deux sources de la communauté et par aucun article
   officiel ? Recommandation : oui.

## 6. Données officielles

Source : client Magic Online 3.4.161.4724, lu le 27/12, sans compte ni clé. Un masque vaut pour toutes
les langues d'un tirage : les comptes sont en tirages, pas par langue.

| Tirages papier foil                | Nombre              |
| ---------------------------------- | ------------------- |
| Tous                               | 65 271              |
| Foil traditionnel présent sur MTGO | 41 195              |
| dont **avec masque applicable**    | 3 984               |
| dont sans masque applicable        | 37 211              |
| Surge, toute la carte (à part)     | 2 906               |
| **Déjà dans `data/`**              | 10 masques, 1 surge |

**Avec masque, par cadre**

| Cadre                     | Tirages | État        |
| ------------------------- | ------- | ----------- |
| `M15_Standard`            | 3 320   | commité     |
| `Borderless_Favorite`     | 373     | commité     |
| `CanvasOutlineText`       | 61      | non commité |
| `ECLBedtimeStoryShowcase` | 50      | non commité |
| `Borderless_Scene`        | 46      | non commité |
| `EOEShadowLand`           | 45      | non commité |
| `EOEStarfieldLand`        | 45      | non commité |
| `TMTSewerShowcase`        | 30      | non commité |
| `TLAElementalShowcase`    | 14      | non commité |

**Sans masque**

- 35 866 : MTGO ne publie aucun masque d'illustration pour elles.
- 1 289 : l'illustration a un masque, mais la carte est refusée :

| Raison                                                                    | Tirages |
| ------------------------------------------------------------------------- | ------- |
| Cadre ordinaire du client, mais imprimé autrement (dont 414 arts étendus) | 509     |
| Univers infinis : aucun masque de cadre                                   | 271     |
| Cadres de 1997 et 2003 : aucun masque de cadre                            | 347     |
| Mises en page et autres cadres                                            | 89      |
| Effet premium spécial                                                     | 36      |
| Sans bordure, ciel étoilé ou miracle : calque absent                      | 23      |
| Sans bordure, masque d'un autre format                                    | 14      |

- 56 : numéro MTGO introuvable dans les fiches.

**Règle de `frame.db`** (`AssetVariant` et `AssetLayers`) : +291 tirages, déjà dans le code non commité.
+0 sur l'art étendu.

**Reste à récolter** : 3 974 masques et 2 905 surge, par la Sync complète.

## 7. À garder avant archivage

Dans `bilans/masques-magic-preuves/` :

- `masques-magic-vitrines.patch` : le travail non commité ;
- `dix-cartes-essai.png`, `vitrines-quatorze-cartes.png`, `art-etendu-et-vitrines-bruts.png` ;
- `scryfall-foils-2026-12-27.json`, `plans-3984.json` : relevé et décision pour chaque tirage ;
- `scripts/` : scripts d'essai et de comptage. Ils pointent vers le dossier temporaire.

Dans `data/mtg/` : `sources/mtgo-cards.json` (5,9 Mo), `sources/mtgo-underprints.json`,
`foil/textures/underprint/` (10 masques), `staging/mtgo/frame.db` (1,2 Mo).

Reste dans `/private/tmp/claude-1750933457/s/011020339835/scratchpad` (423 Mo) : tout se retélécharge
(fiches XML, fichier Scryfall, client). Rien d'effacé.

## 8. Archivable ?

**Oui pour la conversation** : le patch, la note et ce bilan suffisent pour reprendre. Avant d'oublier le
sujet, il reste à passer `tsc`, commiter les huit fichiers et lancer la Sync complète.
