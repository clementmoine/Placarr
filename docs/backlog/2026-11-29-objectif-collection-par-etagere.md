# Objectif de collection par étagère (2026-11-29)

**Statut** : à réfléchir, rien de codé. Besoin exprimé le 2026-11-29.

## Le besoin

Chaque collectionneur ne traque pas la même chose. Aujourd'hui la checklist
répond à « ai-je cette carte ? » avec une seule règle par étagère ; il faut
pouvoir dire **ce que je cherche à compléter**, pour que la barre de
progression, les trous et le conseil d'achat reflètent _mon_ objectif.

Exemples réels :

| Étagère     | Objectif voulu                                                                                                                                                                                      |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Naruto      | **Master set** : chaque carte dans chaque finition. Chaque `print × finish` est un trou.                                                                                                            |
| Lorcana     | **Toutes les cartes en version normale**. Les foils sont un **bonus**, les Enchantées aussi. **Avoir la foil ne coche pas la normale** : la ligne requise reste un trou tant que la normale manque. |
| (autre cas) | **Toutes les cartes, peu importe la version** : n'importe quelle finition coche la carte (= mode « classique » actuel).                                                                             |

## Ce qui existe

- Un booléen `masterSet` par étagère, **côté client** (`localStorage`,
  `src/lib/client/checklistPrefs.ts`) — perdu en changeant d'appareil, ignoré
  par l'export et par le serveur.
- `isChecklistPrintOwned` (`src/core/collect/checklist.ts`) : classique =
  `printKey` seul (toute finition coche), master set = `printKey|finish`.
- Variante vide ⇒ `finishesOwnedByBlankVariant` (`src/core/enrich/variants.ts`)
  ne coche que les finitions plain déclarées (`plainFinishes` du
  `ProviderModule`) — on ne coche jamais une foil inventée.
- `buildRequirements` (`src/core/collect/buyPlan/requirements.ts`) : un trou
  par ligne, classique ou master set.

Le cas Lorcana **n'est exprimable ni en classique** (la foil cocherait la
normale) **ni en master set** (la foil serait un trou obligatoire).

## Piste de forme

Un **objectif** persistant sur `Shelf` (pas en `localStorage`), qui classe
chaque ligne de checklist en **requis / bonus / ignoré** et dit ce qui coche
une ligne requise :

- **Préréglages** : « toutes les cartes, toute version » (classique),
  « toutes en normale, le reste en bonus », « master set », « personnalisé ».
- **Axes** fournis par le catalogue, jamais nommés par le noyau : finitions
  (déjà déclarées, `plainFinishes`), et classes de tirage / raretés (Enchantée,
  alt art, promo…) quand le pack les expose. Pas de liste « foil »
  / « enchanted » en dur dans `core/` (blindness guards).
- **Couverture** : par défaut une ligne requise n'est couverte que par sa
  propre finition (cas Lorcana). La substitution « une foil vaut une
  normale » est une option explicite, pas la règle silencieuse.
- **Progression** : la barre compte les requis ; les bonus s'affichent à part
  (« +12 bonus »), sans faire baisser le pourcentage.
- **Achat** : `buildRequirements` ne crée des trous que pour les requis ; les
  bonus peuvent apparaître en « si tu tombes dessus ».

## À trancher

- Granularité : objectif par étagère seulement, ou surcharge par set (« master
  set sur S1, normal ailleurs ») ?
- Une ligne peut-elle être à la fois requise en normale et bonus en foil pour
  **la même** carte (oui pour Lorcana) — donc l'unité reste `print × finish`.
- Interaction avec les deux complétions déjà notées (« cartes détenues » vs
  « scellé compris », voir [collection_checklist.md](../collection_checklist.md))
  et avec les possessions `past` / `away` / virtuelles.
- Migration du booléen `masterSet` local vers le champ serveur.
- Change le contrat de complétion ⇒ **ADR** avant de coder (`write-adr`).

Lié : P3 « Check-list de collection + conseil d'achat » dans
[backlog.md](../backlog.md).
