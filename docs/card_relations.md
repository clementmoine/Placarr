# Relier les cartes d'un jeu

Ce que la fiche d'une carte montre : ses autres versions, les cartes du même
personnage, les cartes liées, les critères pour un deck et les decks publiés.
Décision : ADR-060. Contrat commenté : `src/types/cardRelations.ts`.
Sources relevées par jeu : `docs/backlog/2026-12-26-sources-liens-cartes.md`.

## Brancher un autre jeu

Trois gestes, tous dans `src/providers/<franchise>/` :

1. **Relever.** La Sync du pack écrit déjà ses sources dans `data/<pack>/`. Si
   un fichier manque (decks, par exemple), l'ajouter au `catalog.refresh`.
2. **Déclarer.** Écrire `cardRelations.ts` à côté du module, avec son test.
3. **Poser le crochet** sur le module qui possède le corpus :
   `cardRelations: { build: loadXxxRelations }`, dans `defineProvider(…)` ou
   dans la spec de `createLocalTcgLine(…)`.

Aucun changement dans `src/core/`, l'API ou la fiche. Si un jeu semble en
demander un, c'est le contrat qu'il faut discuter (nouvel ADR).

## Exemple

```ts
import {
  CARD_GROUP,
  CHARACTER_GROUP,
  type CardRelations,
  type RelationProof,
} from "@/types/cardRelations";

export function loadDemoRelations(): CardRelations | null {
  const source = readDemoLedger(); // écrit par la Sync
  if (!source) return null; // pas encore relevé : l'index en place reste

  const attested: RelationProof = {
    provider: "demotcg",
    basis: "source",
    observedAt: source.observed,
    confidence: 1,
    url: source.url, // page ou document, jamais une page d'accueil
  };

  return {
    facets: [{ kind: "energy", label: { fr: "Énergie", en: "Energy" } }],
    linkKinds: [
      {
        kind: "evolves-from",
        label: { fr: "Évolue de", en: "Evolves from" },
        reverseLabel: { fr: "Évolue en", en: "Evolves into" },
      },
    ],
    groups: [
      // Même carte : l'app sépare seule variantes (même set) et rééditions.
      {
        kind: CARD_GROUP,
        key: "raichu-14",
        label: { fr: "Raichu" },
        prints: ["demo:base-14", "demo:base2-14"],
        proof: attested,
      },
      // Rapproché par le nom : même clé, autre preuve.
      {
        kind: CARD_GROUP,
        key: "raichu-14",
        label: { fr: "Raichu" },
        prints: ["demo:promo-3"],
        proof: { ...attested, basis: "deduced", confidence: 0.6 },
      },
      {
        kind: CARD_GROUP,
        key: "pikachu-58",
        label: { fr: "Pikachu" },
        prints: ["demo:base-58"],
        proof: attested,
      },
      {
        kind: CHARACTER_GROUP,
        key: "pikachu",
        label: { fr: "Pikachu" },
        prints: ["demo:base-58"],
        proof: attested,
      },
      {
        kind: "energy",
        key: "lightning",
        label: { fr: "Électrique", en: "Lightning" },
        prints: ["demo:base-14", "demo:base-58"],
        proof: attested,
      },
    ],
    links: [
      {
        from: { kind: CARD_GROUP, key: "raichu-14" },
        to: { kind: CHARACTER_GROUP, key: "pikachu" },
        kind: "evolves-from",
        proof: attested,
      },
    ],
    decks: [
      {
        key: "demo-starter-1",
        name: { fr: "Deck Foudre", en: "Lightning Deck" },
        url: "https://example.org/decks/1",
        cards: [{ card: "raichu-14", quantity: 2 }],
        proof: { ...attested, url: "https://example.org/decks/1" },
      },
    ],
  };
}
```

`src/providers/shared/cardCatalogue/relationGroups.ts` évite de réécrire deux
gestes : `createRelationGroups` réunit les tirages d'une même preuve,
`createGlossary` apprend une traduction sur deux listes jumelles.

Exemples réels :

- `src/providers/lorcana/lorcanatcg/cardRelations.ts` : tout vient d'une source ;
- `src/providers/mtg/cardRelations.ts` : gros corpus, personnages lus sur les
  illustrations, lien sans sens ;
- `src/providers/yugioh/cardRelations.ts` : deux sources qui se complètent, puis
  le nom en dernier recours.

## Règles

- **`source` ou `deduced`.** Un identifiant ou un champ de la source est
  `source`. Un nom identique est `deduced`, avec une confiance sous 1. Dans le
  doute, ne pas relier.
- **Tous les tirages dans un groupe `card`**, même seuls : les liens et les
  decks visent des cartes, et une carte visée sans groupe est refusée.
- **Les clés sont libres** mais stables et en minuscules. Elles sont propres au
  pack.
- **Un personnage écrit de deux façons** (Vaiana, Moana) reçoit une seule clé.
- **Plusieurs packs pour un jeu** (Naruto) : chacun déclare les siens, l'app
  les réunit par le jeu du `printKey`.
- **Un numéro qui nomme deux cartes selon la langue** (ADR-062) : celle de la
  langue à numérotation propre se déclare avec `numberedPrintRef(printKey, langue)`
  (`jeu:set-1@ja`), l'autre avec sa clé nue. Une clé non partagée reste nue.
- **Un deck** garde ses quantités par carte et le lien de sa propre page. Si la
  source ne dit pas combien d'exemplaires, `quantity: null`.
- **Un lien dont la source ne donne pas le sens** se déclare sans `reverseLabel` :
  les deux cartes se montrent l'une l'autre dans la même rangée.
- **Une URL par fait** : la recherche ou la page qui le montre, pas l'adresse
  d'un fichier du jour, qui disparaît demain.

## Vérifier

1. Admin → Catalogue → **Sync** du jeu, complète. Le journal affiche
   `── liens entre cartes (<pack>) : … tirages ; groupes … ; liens … ; … decks`.
   Un compte trop bas veut dire que la source n'est pas jointe aux `printKey`.
2. Ouvrir la fiche d'une carte rééditée.
3. Tests : le tien, plus
   `pnpm vitest run src/providers/shared/cardCatalogue/relationsStore.test.ts src/effects/blindnessGuard.test.ts`.

## Où ça vit

| Quoi                     | Fichier                                                           |
| ------------------------ | ----------------------------------------------------------------- |
| Écriture et lecture      | `src/providers/shared/cardCatalogue/relationsStore.ts`            |
| Étape de Sync            | `src/providers/shared/cardCatalogue/relationsSync.ts`             |
| Rangées et recherche     | `src/core/catalog/cardRelations.ts`                               |
| Titres, images, possédés | `src/lib/collect/printRelations.ts`                               |
| API publique             | `GET /api/prints/relations`                                       |
| Fiche                    | `src/app/shelves/[shelfId]/[itemId]/_parts/ItemCardRelations.tsx` |
| Données                  | `data/<pack>/relations.sqlite` (re-dérivable)                     |
