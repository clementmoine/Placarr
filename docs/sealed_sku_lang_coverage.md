# Couverture langue : cartes vs SKUs scellés

Contrat catalogue (partout) : **original + FR (s’il existe) + EN**.
Pas DE / IT / ES / ptbr sauf quand c’est **l’original** (Ninja Ranks IT,
Lamincards IT, …). Voir `isCatalogueLang` /
`isCatalogueProductLang`.

Mesuré localement. **Pas de miroir FR** — les trous restent des trous jusqu’à
un harvest attesté.

## État

| Pack            | Langues cartes (catalogue) | Langues SKU catalogue                     | Notes                                            |
| --------------- | -------------------------- | ----------------------------------------- | ------------------------------------------------ |
| Lorcana         | en / fr                    | en / fr (DE/IT masqués + plus moissonnés) | site officiel `fr-FR`+`en-US` only               |
| Pokémon         | fr / en (Live)             | fr (pkmcards)                             | Live DE/IT/ES/ptbr hors tuiles admin             |
| DBS CG          | fr / en                    | fr                                        |                                                  |
| DBS FW          | en / ja                    | en                                        |                                                  |
| One Piece       | ja / fr / en               | en / fr / ja                              |                                                  |
| Naruto Carddass | ja / fr / en               | JA / FR / EN                              | IT/DE/ES hors products-index                     |
| Ninja Ranks     | en / fr / **it**           | EN / fr                                   | IT = original Imadoki                            |
| MTG             | en / fr                    | fr                                        | exclusives other-lang sur disque, masquées admin |

Kinds first-class à l’index (`etb`, `trove`, `multipack`, …) via
`rewriteSealedProductsIndex`.

## Prochaines sources réelles (pas de clone)

### Lorcana

- Site officiel `disneylorcana.com` : locales **fr / en / de / it**
  (`OFFICIAL_SITE_LOCALES`), une variante de packshot par type et par langue.

#### Session 2026-12-19 — site officiel passé sous WordPress

- **Fait** : lecteur `scrape/officialSite.ts` réécrit (Cheerio). Fiches
  `https://disneylorcana.com/<lang>/product/<slug>/` ; l'ancienne forme
  `/fr-FR/product/<slug>` redirige encore. Menu Produits de l'accueil = sorties
  récentes seulement (9 fiches) ; le sitemap Jetpack `/en/sitemap.xml` →
  `sitemap-1.xml` liste les 24 fiches (pages liste, `books`, `…/retailers/`,
  `…/chain-stores/` écartées). Toutes les fiches existent dans les quatre
  langues, sauf `palace-heist` et `great-hunny-rescue` en IT.
- **Images** : `i0.wp.com/disneylorcana.com/wp-content/uploads/AAAA/MM/<fichier>?fit=W,H`
  → l'original `https://disneylorcana.com/wp-content/uploads/…` répond
  directement. Les dossiers `sN-…/` de l'ancien CDN `ravensburger.cloud` ont
  disparu : l'extension vient du slug, jamais d'un nom de fichier.
- **Où sont les choses** : packshots scellés en carrousel 1920×1080 (alt
  localisé : « Les packs d'avant-première », « boîte de paquets d'extension »,
  « Schatzkiste der Luminari », « bustine e i box ») ; logo = alt « logo »
  (648×300) ; spoilers = grille de faces 537×750 (ou 299×500 sur les quêtes),
  alt titré sur une partie seulement ; contenu sous « Contents Include: »
  (EN) ou « Contenu : » (FR), en `<p>`, `<br>` ou `<ul>`.
- **Pièges** : l'og:title est anglais dans toutes les langues (le nom
  localisé vient du libellé du menu) ; les alts des spoilers portent des
  préfixes (« Carte Disney Lorcana : », « Karte: », « Image of ») ; les fonds
  mobiles 1080×1920 ont presque le format d'une carte ; certaines fiches
  montrent des produits d'une autre (promos croisées).
- **Garde** : une moisson vide ou partielle ne réécrit plus le ledger
  durable `data/lorcana/logs/official-site-pages.json` (réécrit vide le
  17 décembre par l'ancien lecteur).

### One Piece

- `opecards.fr` déjà multi-lang (`en-` / `japanese-` / …).
- Audit : `sealedLangCoverageForPack("onepiece")` après chaque ingest.

### DBS CG / Fusion World

- Hosts TCG Cards + Bandai par locale — une fiche = une preuve.

### Pokémon

- `pkmcards.fr` = graph FR only.
- Sources régionales EN (pokemon.com US gallery) quand on voudra fermer le trou
  scellé EN — pas DE/IT/ES sauf original attesté (n/a papier Live).

## Outil

```ts
import { sealedLangCoverageForPack } from "@/providers/shared/sealedProducts/langCoverage";
sealedLangCoverageForPack("pokemon");
// → { cardLangs, skuLangs, missingSkuLangs }
```
