# Audit d'harmonisation — 11 décembre 2026

Suite de l'audit global du 9 décembre
([2026-12-09-audit-global-fiabilite-maintenabilite.md](2026-12-09-audit-global-fiabilite-maintenabilite.md)).
Cette fois, on cherche ce qui est répété, inutilisé ou fait de plusieurs
façons. Mesures reproductibles : `pnpm health` (knip puis jscpd) et les
recherches notées à chaque lot.

## Chiffres

| Mesure                                 | 9 décembre               | 11 décembre                         |
| -------------------------------------- | ------------------------ | ----------------------------------- |
| Fichiers inutilisés (knip)             | 42                       | 15                                  |
| Exports inutilisés (knip)              | 1 188 exports, 128 types | 1 187 exports, 127 types            |
| — dont ré-exports de façades           | —                        | 857                                 |
| — dont déclarations mortes             | —                        | 457 (229 fonctions, 161 constantes) |
| Doublons d'export (même objet, 2 noms) | —                        | 21                                  |
| Code dupliqué (jscpd)                  | 104 blocs, 0,45 %        | 104 blocs, 1 964 lignes, 0,45 %     |

knip compte les tests et les scripts comme points d'entrée et ignore les
exports utilisés dans leur propre fichier : un export signalé ne sert
**nulle part**.

## Lot 1 — Ce qui se voit à l'écran (priorité haute, petit)

- **Montants en euros formatés de cinq façons.** La grille d'étagère montre
  « 5.95 € » et « Valeur estimée : 756.60 € », la fiche « 8,58 € ».
  `lib/money/formatEuros.ts` (`formatEuroCents`) existe, mais ces endroits
  font leur propre format (`toFixed(2)`, `.replace(".", ",")`) :
  - `components/ItemCard.tsx` (prix de la tuile) ;
  - `app/shelves/[shelfId]/page.tsx`, `app/items/page.tsx` (totaux) ;
  - `components/modals/QuickScanModal.tsx` ;
  - `core/collect/itemAbsence.ts` (prix de vente d'un objet sorti) ;
  - `core/commerce/retailer/catalogueResolver.ts` ;
  - `app/shelves/[shelfId]/checklist/AdvicePanel.tsx`,
    `components/admin/CatalogueBrowser.tsx`,
    `CatalogueSealedDetailDialog.tsx` (`Intl.NumberFormat` en dur).
    Recherche : `grep -rn 'toFixed(2)\|Intl.NumberFormat(' src`.
- **Dates : la langue de l'app traduite en locale de trois façons.** L'admin
  passe `fr-FR` / `en-US`, la frise et l'origine catalogue `fr-FR` / `en-GB`,
  `ItemDetailsGrid` passe `fr` / `en` tel quel. En anglais, une même date
  sort au format américain dans l'admin et britannique ailleurs. Aucun
  utilitaire commun : en créer un dans `core/locale` (locale d'affichage →
  locale `Intl`), y passer les 9 endroits (`toLocaleDateString(`,
  `Intl.DateTimeFormat(`), et `formatEuroCents` avec.

## Lot 2 — Mémoire (priorité haute)

- **Cache des textures de foil sans borne, côté navigateur**
  (`core/render/foil/cache.ts`) : `imageCache` garde chaque `ImageBitmap`
  décodée, indexée par URL, sans jamais rien retirer (idem fragments et
  tampons). Parcourir beaucoup de cartes brillantes fait grossir la mémoire
  de l'onglet sans limite, le même genre de cause que les plantages iOS du
  scan ([scan_mobile_memoire.md](../scan_mobile_memoire.md)). À passer sur un
  LRU borné qui ferme (`close()`) les images évincées.
- **iCollect, `memoryItemUrlByBarcodeKey`** (`providers/icollect/fetch.ts`) :
  une durée de vie, mais une entrée expirée jamais relue reste pour toujours
  (clé : code-barres). C'est le défaut corrigé le 9 décembre pour eBay, Back
  Market et AchatMoinsCher ; passer sur `createTtlCache` (`lib/cache.ts`).

## Lot 3 — Canaux partagés contournés (priorité moyenne)

- **Accents retirés à la main dans 11 endroits** (`normalize("NFKD")` puis
  suppression des marques) alors que `lib/text/fold.ts` fait exactement
  cela (`foldMarks`, `foldDiacritics`) :
  `core/identify/ocrTitleHint.ts` (×2),
  `providers/pokemon/tcgdex/scrape/pkmcards/crosswalk.ts`,
  `providers/shared/tcgcards/parseCommonBacks.ts` (×2),
  `providers/shared/setCrosswalk/learnSetCrosswalk.ts` (×2),
  `providers/naruto/narutocarddass/parse/catalogues.ts`,
  `providers/dragonball/dbscg/disk/dbscardsFaces.ts`,
  `providers/leclerc/parseColekaLeclerc.ts`, `lib/admin/packDocuments.ts`.
  Les y faire passer, puis verrouiller par ESLint (`no-restricted-syntax`
  sur `.normalize("NFD" | "NFKD")` hors `lib/text/fold.ts`), comme les
  entités HTML : une règle que rien ne vérifie se contourne.
- **Slugs** : quatre variantes locales de `slugify` (crosswalk Pokémon,
  dos TCG, scellés Naruto, documents de pack) à côté de
  `lib/routing/slugs.ts`. Certaines ont une forme imposée par un site
  (apostrophes, `_`) : garder la forme, partager le pliage.
- **Compteurs formatés à la main** (« 1 234 avis ») :
  `new Intl.NumberFormat("fr-FR").format(n)` dans 10 sources (bgg, deezer,
  philibert, googlebooks, openlibrary, rawg, discogs ×2, steam ×3) : un
  utilitaire partagé, à la locale de l'app plutôt que `fr-FR` en dur.
- **Drapeaux `localStorage`** : cinq lecteurs avec chacun leur
  `try / catch` (`checklistPrefs`, `scanBlackBox`, `scanDebugStore`,
  `cardQuadOnnx`, `serverIdentifyFlag`) ; un lecteur commun dans
  `lib/client/` (`idbStore.ts` en est le pendant pour IndexedDB).
- **Canvas jetables** : 28 `createElement("canvas")` côté navigateur ;
  ceux du scan sont passés par `frameCanvas` / `releaseCanvas` le
  11 décembre. Le reste (foil, cartouche, admin) : même traitement là où
  un canvas est créé à chaque image.

## Lot 4 — Code mort (priorité moyenne, mécanique)

- **857 ré-exports de façades** : des lignes `export … from` dans des
  fichiers `index.ts` que tout le monde contourne en important le module
  directement. Les plus gros : `core/render/foil/index.ts` (69),
  `effects/pokemon/index.ts` (50), `core/collect/buyPlan/index.ts` (43),
  `core/enrich/index.ts`. Avec les **10 façades entièrement inutilisées**
  (`core/index.ts`, `core/catalog`, `core/identify`, `core/locale`,
  `lib/client`, `lib/client/scan`, `lib/unity`…), c'est la décision du
  lot G : soit on s'en sert, soit on les retire et on corrige CLAUDE.md
  (qui présente `@/core` comme façade publique).
- **457 déclarations mortes** : fonctions et constantes déclarées, jamais
  appelées. Par zone : Naruto 92, Dragon Ball 55, Leclerc 38, Pokémon 32,
  `lib/client` 19, `core/collect` 18, `core/enrich` 18, `providers/shared`
  18, `core/render` 15, `lib/packPaths.ts` 13. À retirer zone par zone, sous
  les tests ; liste exacte : `pnpm exec knip --reporter json`.
- **21 doublons d'export** : le même objet sous deux noms, souvent un ancien
  nom gardé (`loadClientEmbeddingPack` = `ensurePackResident`, marqué
  `@deprecated`), ou des identifiants de pack Naruto / Leclerc. Garder un
  nom, migrer les appels.
- **CCG Trader** : cinq fichiers câblés, jamais appelés (décision du
  lot G : brancher ou retirer).

## Lot 5 — Familles de code dupliqué (jscpd, priorité selon le besoin)

| Famille                      | Fichiers                                                           | Lignes | Piste                                               |
| ---------------------------- | ------------------------------------------------------------------ | ------ | --------------------------------------------------- |
| Librairies                   | bdfugue, decitre, furet, gibert, canalbd (`index`, `fetch`)        | ~150   | une fabrique « librairie » dans `providers/shared/` |
| Boutiques de jeux de société | philibert, okkazeo, espritjeu, playin                              | ~110   | idem, « boutique de jeux »                          |
| Plateformes e-commerce       | prestashop ↔ shopify (`resolver`, `fetch`)                         | ~50    | résolveur de boutique commun                        |
| Liseuses                     | izneo ↔ vivlio                                                     | ~20    | —                                                   |
| Dragon Ball                  | dbscg ↔ dbsfw (`search`), dbsjcc ↔ dbslamincards (`dbzcollection`) | ~85    | ADR-049 (convergence des packs)                     |
| Rendu 3D                     | `Cartridge3D` ↔ `Console3D`                                        | ~50    | boucle de rendu commune du moteur (ADR-048)         |
| Index d'empreintes           | `core/identify/cardEmbeddingIndex` ↔ `productEmbeddingIndex`       | ~50    | un index générique, deux spécialisations            |
| Pages d'étagères             | `app/shelves/page`, `[shelfId]/page`, `ScannerButton`              | ~50    | composant de barre d'outils partagé                 |
| API objets                   | `api/items/route` ↔ `api/items/batch/route`                        | ~20    | même validation partagée                            |

Le reste (une soixantaine de blocs) est intra-fichier ou sous 20 lignes.

## Lot 6 — Hygiène du lint (priorité basse)

- 60 `eslint-disable-next-line @next/next/no-img-element` : des `<img>`
  voulus (textures 3D, data URI, canvas). Une exception par dossier dans
  `eslint.config.mjs` (`components/*3D*`, foil, admin) remplacerait les
  commentaires un par un.
- 9 `no-explicit-any` désactivés localement : à revoir un par un.

## Ordre proposé

1. Lot 1 (montants, dates) et lot 2 (deux caches) : visibles ou risqués,
   petits, sans décision.
2. Lot 3 (accents + verrou ESLint, compteurs, drapeaux, slugs).
3. Lot 4, déclarations mortes et doublons d'export, zone par zone ; les
   façades et CCG Trader attendent la décision du lot G.
4. Lot 5 au fil des besoins (les librairies d'abord : cinq sources d'un
   coup) ; Dragon Ball avec l'ADR-049.
