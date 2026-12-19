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

## Lot 1 — Ce qui se voit à l'écran — fait le 11 décembre

- **Une seule locale `Intl` par langue** : `core/locale/intl.ts`
  (`intlLocale` : `fr-FR`, `en-GB` ; `formatAppDate`, `formatAppNumber`),
  testé. `formatEuroCents` passe par lui.
- **Montants** : tuile d'objet, totaux des pages d'étagère et d'objets, scan
  rapide, checklist et son panneau de conseils (export Markdown compris),
  prix de vente d'un objet sorti (`formatAbsencePriceEuros`,
  `formatAbsenceBadge(…, { locale })`) passent par `formatEuroCents` dans la
  langue de l'utilisateur. Le libellé en dur « Valeur estimée : » de la page
  d'étagère passe par sa clé de traduction.
- **Dates** : frise, origine catalogue, fiche (sortie, ajout, mise à jour,
  prêt), panneaux d'admin passent par `intlLocale` / `formatAppDate` ; plus
  aucun `en-US` à l'écran.
- Vérifié dans le navigateur : grille « 5,95 € » et total « 763,41 € » en
  français, « €5.95 » et « €763.41 » en anglais ; dates « 20 novembre 1997 »
  / « 20 November 1997 ».

## Lot 2 — Mémoire — fait le 11 décembre

- **Textures de foil** (`core/render/foil/cache.ts`) : sur `createTtlCache`,
  48 images décodées au plus (256 fragments, 32 tampons), 30 minutes. Une
  entrée évincée est lâchée, pas fermée (un rendu peut encore la tenir). Un
  échec reste mémorisé (contrat testé : un shader introuvable n'est pas
  redemandé à chaque image) ; il est réessayé après éviction ou expiration.
- **iCollect** (`providers/icollect/fetch.ts`) : code-barres → page sur
  `createTtlCache` (une heure, 2 000 codes).

## Lot 3 — Canaux partagés contournés — fait le 11 décembre, sauf les canvas

- **Accents** : les 11 copies de `normalize("NFKD")` puis retrait des
  marques passent par `foldCompatMarks` (nouveau, `lib/text/fold.ts`, testé :
  NFKD garde le pliage des ligatures, pleines chasses et exposants que ces
  clés faisaient). Verrou ESLint `TEXT_FOLD_SELECTORS`
  (`no-restricted-syntax` sur `.normalize("NFD" | "NFKD")`) dans `src/` et
  `scripts/`, hors `lib/text/fold.ts` et les tests.
- **Slugs** : les slugifieurs propres à un site (crosswalk Pokémon, dos TCG,
  noms Naruto vintage, faces dbscards, Fixeez Leclerc, documents de pack)
  gardent leur forme imposée et partagent désormais le pliage.
- **Prix des faits** : `euroFactText` (`lib/money/formatEuros.ts`) remplace
  23 copies (14 fonctions locales, dont le `formatEuroCents` homonyme de
  Back Market, et 9 gabarits en ligne, dont `catalogueResolver`). Forme
  fixe « 12,50 € », inchangée : le fait est persisté et relu.
- **Compteurs des faits** : `countFactText`
  (`providers/shared/factText.ts`) dans 13 sources (19 appels). Reste en
  français : le texte d'un fait l'est, comme son prix. Les notes décimales
  (`toLocaleString("fr-FR", { maximumFractionDigits })`) n'ont pas bougé.
- **Drapeaux `localStorage`** : `lib/client/localValue.ts`
  (`readLocalValue`, `writeLocalValue`, testé) pour les préférences de
  checklist, les interrupteurs du scan (debug, DocAligner et son URL,
  identification serveur), le forçage raster du foil et la langue choisie.
  La langue écrit désormais son cookie même si `localStorage` refuse.
  `scanBlackBox` garde son magasin injecté (tests).
- **Reste — canvas jetables** : non traité (foil, cartouche, admin) ; à
  mesurer d'abord, seuls ceux créés à chaque image comptent.
- **Vu en passant** : `<html lang="en">` en dur dans `src/app/layout.tsx`
  quelle que soit la langue ; l'admin (`CatalogueBrowser`,
  `CatalogueSealedBrowser`, `PackDocumentsPanel`) formate ses compteurs en
  `fr-FR` avec des libellés français en dur (pas traduit du tout).

## Lot 4 — Code mort — fait le 12 décembre, hors décisions du lot G

- **Déclarations mortes** : knip (`--fix --fix-type exports,types`) a ôté
  les `export` que rien n'importe, tests compris ; les déclarations devenues
  inutilisées (ESLint `no-unused-vars`) ont été supprimées avec leur
  JSDoc, en cascade (trois tours). Bilan : 363 fichiers, environ 5 000
  lignes en moins ; knip passe de 1 187 exports et 127 types inutilisés à
  146 et 46, presque tous des ré-exports de façades.
- **Gardés exprès** : les façades `core/**/index.ts` et `effects/*/index.ts`
  (seules en ont été retirées les lignes qui ré-exportaient une déclaration
  supprimée), les cinq fichiers CCG Trader, et `core/schemas/content-types.ts`
  entier (contrat d'objet de l'ADR-020, `coreMetadataSchema` compris, même
  non importé).
- **Doublons d'export** : 21 → 1. Un nom gardé, appels migrés :
  `NARUTO_CARDDASS_*` (alias CCG / EN CCG retirés), `NARUTO_PACK_ID`
  (`NARUTO_EN_PACK_ID`), packs Leclerc par ligne (`LECLERC_EFFECT_PACK_ID`,
  `leclercEffectPack`), `absenceSinceInputValue` (`loanedAtInputValue`),
  `CONTROLLER_RE` (`BUNDLE_PERIPHERAL_RE`). Reste exprès
  `BACKGROUND_JOBS_BUSY_POLL_MS` : réglage distinct, testé, qui vaut
  aujourd'hui `METADATA_POLL_INTERVAL_MS`.
- **Reste — décision du lot G** : les 10 façades entièrement inutilisées et
  les ré-exports inutilisés des façades gardées (`core/render/foil` 68,
  `effects/pokemon` 45, `core/collect/buyPlan` 43…), CCG Trader. Pour
  refaire la passe après décision : `pnpm exec knip --fix --fix-type
exports,types`, puis retirer ce qu'ESLint signale inutilisé.

## Lot 5 — Familles de code dupliqué (jscpd, priorité selon le besoin)

**Fait le 12 décembre** (jscpd : 104 blocs / 1 964 lignes → 95 / 1 769) :

- **Fiches produit** : `providers/shared/productPage.ts` (testé) —
  `withRetailerObservations` (observations d'une fiche de détaillant en
  français), `retailerEvidence`, `pageLinkFact` (« Voir la fiche »),
  `retailerNewPriceFacts`, `retailerOffers`, `bookshopRefreshBarcode`.
  Seuls les blocs de forme identique ont été remplacés, dans toutes les
  sources (27 liens, 10 offres, 8 filtres d'entrée, 8 blocs
  d'observations). Pas de fabrique « librairie » : confiances, champs et
  règles de rapprochement des prix diffèrent (Gibert et Canal BD comparent
  l'EAN strictement, les autres par équivalence ISBN-10/13) ; les unifier
  changerait un comportement.
- **Lecture HTML** : BD Fugue, Decitre, Furet passent par
  `fetchHtmlDocument({ flare: true })` (`lib/http/htmlPage.ts`) au lieu de
  leur copie ; une page de défi anti-robot est désormais rejetée.
- **JSON-LD** : Okkazeo, Play-in, CD and LP, Smartoys passent par
  `schemaOfType` (`providers/shared/jsonLdHtml.ts`), qui lit aussi
  `@graph` et le JSON échappé. Restent à part : achatmoinscher (parcourt
  plusieurs produits pour l'EAN) et les pages tcgcards.

**Fait le 19 décembre** (8 bis, côté sources ; 67f0ab01) :

- **Résolveur de catalogue** : Okkazeo et MyLudo passent par
  `createRetailerCatalogueResolver` (`core/commerce/retailer`), qu'Esprit
  Jeu et Play-In utilisaient déjà. Il prend la mise en forme de la source
  (`map`) et `barcodeSearchConfirms` (MyLudo n'affiche pas de code-barres,
  sa recherche par code-barres ne rend que ce jeu). Okkazeo cherche aussi
  par le seul code-barres quand l'objet n'a pas de nom. Philibert garde
  son parcours (passe code-barres seule, puis titres, image de fond).
- **PrestaShop, Shopify** : recherche par code-barres construite par la
  fabrique (`barcodeHitFromSearch`, `scrapeCatalogModuleFactory.ts`) à
  partir de `searchProduct` ; lien et prix au nom de la boutique par
  `shopPageFacts` (`productPage.ts`).
- **Offre neuve d'une fiche** (Esprit Jeu, Philibert, Play-In) :
  `newPriceOffers` (`productPage.ts`), preuve durable comprise.
- **Fiche de librairie** (BD Fugue, Furet du Nord, Gibert) :
  `bookshopMetadata` (`productPage.ts`, 9683176b) met en forme titre
  français, auteurs, éditeur, couverture, EAN sous l'id de la source et
  observations. Faits, confiances et rapprochement des prix restent à
  chaque source. Decitre attend la décision sur son retrait (site fermé).
- **Faces eBay de Leclerc** (Disney 2025 et 2026) : récolte d'un ledger
  et pose d'une face en commun (`harvestEbayLedgerFaces`,
  `installEbayCardFace`, 168a7803), testées sans réseau. Le reste des deux
  fichiers diffère vraiment (menu de variations en 2025, groupes
  d'articles en 2026).
- **Naruto** : type d'image lu dans ses premiers octets
  (`imageExtFromBytes`, `lib/media/imageBytes.ts`, GIF sur demande) et
  pose d'une face d'hôte (`writeHostArt`, `cardCatalogue/faceFiles.ts`)
  au lieu de quatre et deux copies (Data Carddass, Shippuden, Carddass,
  faces Carddass JP ; 23ba5d16). Noms italiens de Cardgameclub fusionnés
  par `mergeNarutoLedgerTitles` (option `reconcilePrintSet`, 040708bb).
  Restent à part : TV Tokyo (clé `promo` frappée telle quelle) et
  narutocards.net (plusieurs clés par numéro), dont la fusion pourrait
  déplacer des promos ; et les doublons internes à un même fichier du
  pack Carddass, pack historique qui garde sa chaîne.

**Reste** :

| Famille                      | Fichiers                                                           | Lignes | Piste                                      |
| ---------------------------- | ------------------------------------------------------------------ | ------ | ------------------------------------------ |
| Librairies                   | ~~bdfugue, furet, gibert~~ ; decitre (site fermé)                  | —      | fait le 19 décembre (`bookshopMetadata`)   |
| Boutiques de jeux de société | ~~philibert, okkazeo, espritjeu, playin~~                          | —      | fait le 19 décembre (résolveur commun)     |
| Plateformes e-commerce       | ~~prestashop ↔ shopify (`resolver`, `fetch`)~~                     | —      | fait le 19 décembre (fabrique)             |
| Liseuses                     | izneo ↔ vivlio                                                     | ~20    | —                                          |
| Dragon Ball                  | dbscg ↔ dbsfw (`search`), dbsjcc ↔ dbslamincards (`dbzcollection`) | ~85    | ADR-049 (convergence des packs)            |
| Rendu 3D                     | ~~`Cartridge3D` ↔ `Console3D`~~                                    | —      | fait le 19 décembre (couche de mouvements) |
| Index d'empreintes           | ~~`core/identify/cardEmbeddingIndex` ↔ `productEmbeddingIndex`~~   | —      | plus relevé par jscpd le 19 décembre       |
| Pages d'étagères             | ~~`app/shelves/page`, `[shelfId]/page`, `ScannerButton`~~          | —      | fait le 19 décembre (viseur, recherche)    |
| API objets                   | ~~`api/items/route` ↔ `api/items/batch/route`, declare ↔ open~~    | —      | fait le 19 décembre (droits, relecture)    |

Le reste (une soixantaine de blocs) est intra-fichier ou sous 20 lignes.

**Fait le 19 décembre, côté app et core** :

- **API objets** : `canWriteOwnedRow` (`lib/auth/collectionOwner.ts`),
  pendant d'écriture de `canReadOwnedRow`, remplace 20 contrôles
  « admin ou propriétaire » recopiés dans les routes ;
  `loadShelfForNewItems` (`lib/collect/shelfForNewItems.ts`) charge
  l'étagère cible des deux routes de création ; `presentStoredItem`
  (`lib/collect/presentStoredItem.ts`) relit et présente l'objet dans
  sept réponses d'écriture (ee47258c, 9151af0e). Le GET des produits
  scellés d'une étagère garde son contrôle en ligne : c'est une lecture
  qui refuse les visiteurs (à trancher à part).
- **Pages d'étagères** : `ScannerViewfinder` (viseur de la caméra, avec
  ses `@keyframes`, que la page des étagères ne déclarait pas) et
  `useUrlSearchQuery` (recherche liée à `?q=`) (a5daf553).
- **Rendu 3D** : `isRotationIdle` et `createIdleSwayClock`
  (`core/render/physicalMotion.ts`), `useWebglPreviewStage`
  (`components/webglPreviewStage.ts`) ; `usePhysicalRotation` et ses
  aides de geste quittent `CaseBox3D` pour
  `components/physicalRotation.ts` (cce1ed51).
- **Admin** : `CatalogueBrowseError` et `CatalogueBrowseSkeleton`
  (navigateurs de cartes et de scellés), `catalogueFaceRow` (ligne de
  face du parcours complet et de la page SQL) (308a4102). Non vu dans
  l'app : l'admin demande la session du propriétaire.
- **Client** : `absenceFormValues` (`core/collect/itemAbsence.ts`),
  `BulkLifecyclePatch` dérivé du corps de la requête, réponse des prix
  sur `SerializedPriceObservation` (531f84b7).

Mesure jscpd le 19 décembre au soir : 88 blocs / 1 613 lignes → 60 /
1 074. Restent au-dessus de 20 lignes : le foil (`foil-deltas` ↔
`webgl/renderer`, règles foil, hors lot), Dragon Ball (ADR-049) et
deux paires Naruto, faites ensuite (a71bb404 : lecture des chemins
`prints/` commune, Naruto par options ; 7e7f0cfa : recherche, jointure
et comptage du parcours admin) ; les autres paires font moins de
20 lignes (`Book3D` ↔ `CaseBox3D` 19, `catalogueProducts` ↔
`sealedProductsLoad` 17, `useInvertedPaintBlob` ↔ `maskBlobStore` 17…).

## Lot 6 — Hygiène du lint — fait le 13 décembre

- **`<img>` voulus** : les 60 `eslint-disable-next-line
@next/next/no-img-element` sont remplacés par une exception déclarée une
  fois dans `eslint.config.mjs` pour `src/components/**` et la checklist
  (`next/image` passe par `RemoteImage` ; ailleurs, textures et faces 3D,
  assets de pack, data URI). Les pages de `src/app/` gardent la règle.
- **`no-explicit-any`** : plus aucune exception dans `src/`. Charge du
  formulaire d'objet typée (`ItemFormPayload`, adaptée par le parent avant
  Prisma), réponse du scan rapide sur `BarcodeLookupView`, client Prisma
  de `dedupePrintSets` en signatures de méthode à paramètre `unknown`.
- **Avertissements** : `pnpm lint` à zéro. Dépendance `item?.variant`
  ajoutée au `useMemo` de la description de l'objet (finition périmée
  possible) ; `useMemo` inutile retiré de la grille des scellés (le
  composant se redessine déjà à l'enregistrement des effets).

## Ordre proposé

1. ~~Lot 1 (montants, dates) et lot 2 (deux caches)~~ — faits le
   11 décembre.
2. ~~Lot 3 (accents + verrou ESLint, compteurs, drapeaux, slugs)~~ — fait
   le 11 décembre ; restent les canvas jetables.
3. ~~Lot 4, déclarations mortes et doublons d'export~~ — fait le
   12 décembre ; les façades et CCG Trader attendent la décision du lot G.
4. Lot 5 au fil des besoins (les librairies d'abord : cinq sources d'un
   coup) ; Dragon Ball avec l'ADR-049.
