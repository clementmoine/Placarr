/**
 * Contrat d'un pack du hub Catalogue : ce qu'un provider annonce sur son
 * module (`ProviderCatalogHooks.hubPacks`) pour apparaître dans l'admin
 * Catalogue. Données seules, sérialisables, lisibles côté client — jamais de
 * callback ici (les crochets serveur vivent sur le module).
 */

/**
 * Identifiant d'un pack du hub Catalogue (`data/<pack>/`). Une chaîne : aucun
 * pack n'est nommé ici, chaque provider annonce le sien (ADR-050).
 */
export type CataloguePackId = string;

export type CatalogueBrowseScope =
  "foils" | "all" | "sealed" | "documents" | "stories";

/** Cible d'extraction côté worker / admin ; peut différer de l'id du pack. */
export type CatalogueExtractTarget = string;

/** Onglet de franchise du hub, déclaré par les packs qui s'y rangent. */
export type CatalogueFranchiseId = string;

/** Inventory / Lorcana — CDN scrape + extract within a dev session. */
export const CATALOGUE_EXTRACT_TIMEOUT_MS = 40 * 60 * 1000;

/** Pokémon catalogue (~93k bundles): scrape skip-pass + extract can run hours. */
export const CATALOGUE_EXTRACT_FULL_TIMEOUT_MS = 8 * 60 * 60 * 1000;

/** Masters first-run Deckplanet dump (~10k WebP) plus Bandai scrape. */
export const CATALOGUE_EXTRACT_DBS_FACES_TIMEOUT_MS = 2 * 60 * 60 * 1000;

/**
 * ``inventory`` (default) scrapes the derived APK ∪ Malie stem list.
 * ``catalogue`` re-dumps the CDN AssetManifests and scrapes everything they
 * list — authoritative and phantom-free, but that is the full ~93k bundles.
 */
export const CATALOGUE_EXTRACT_SCOPES = ["inventory", "catalogue"] as const;
export type CatalogueExtractScope = (typeof CATALOGUE_EXTRACT_SCOPES)[number];

/** Extract descriptor — in-process pipeline via catalogueExtractRunner. */
export type CataloguePackExtract = {
  /**
   * Static header lines for the admin extract log. Packs whose command line
   * is dynamic (APK probe, scope flags) build their prelude in the runner.
   */
  prelude?: readonly string[];
  /** Default extract timeout. */
  timeoutMs: number;
  /** Heavier per-scope timeout (Pokémon catalogue scope). */
  timeoutMsByScope?: Partial<Record<CatalogueExtractScope, number>>;
  /**
   * Ordered pipeline steps the pack accepts via `--skip` / `--only`.
   * When set, the foil worker can resume after a crash by appending
   * `--skip` for `payload.completedSteps` (see catalogueExtractCheckpoint).
   */
  pipelineSteps?: readonly string[];
};

export type CataloguePackInfo = {
  id: CataloguePackId;
  /**
   * Rang dans le hub (croissant). L'ordre des onglets et des lignes vient de
   * là, pas de l'ordre d'enregistrement des providers.
   */
  hubOrder: number;
  /**
   * Autres noms sous lesquels ce pack est demandé (slug d'URL, ancien id),
   * comparés sans ponctuation ni casse.
   */
  aliases?: readonly string[];
  /**
   * Anciens ids de pack que celui-ci a repris (une ligne fusionnée dans une
   * autre) : ils désignent toujours ce pack et son dossier `data/`.
   */
  legacyIds?: readonly string[];
  /** Top-level Catalogue tab. Several packs share one franchise. */
  franchiseId: CatalogueFranchiseId;
  franchiseLabelFr: string;
  franchiseLabelEn: string;
  /** Product-line tab, shown when the franchise has more than one line. */
  lineLabelFr: string;
  lineLabelEn: string;
  /**
   * Éditeur / famille produit **dans** la franchise (Bandai vs Panini…).
   * Optionnel : absent → la ligne reste dans le groupe « Autres » du sélecteur.
   * N'existe que pour ranger l'UI ; le pack disque reste `id`.
   */
  lineFamily?: {
    id: string;
    labelFr: string;
    labelEn: string;
  };
  /** Standalone pack name (logs, extract label, single-line tab). */
  labelFr: string;
  labelEn: string;
  /** Materials / WebGL playroom (Pokémon + Lorcana). */
  hasFoilEffects: boolean;
  /**
   * Retail sealed SKUs expected in `products-index`.
   * `false` = arcade / stickers / no attested retail sealed — Catalogue
   * shows an honest empty message instead of « Lance une sync ».
   * Default `true` when omitted.
   */
  hasSealedProducts?: boolean;
  /** Default scope when opening the pack. */
  defaultScope: CatalogueBrowseScope;
  /**
   * When a print has no face yet, reuse art from another print that shares the
   * same printed prefix + number (Naruto promo stub → retail — not NI→N).
   * Prefer {@link artBorrowFrom} chains when both are set.
   */
  sameNumberArtFallback?: boolean;
  /**
   * Read-only **same-locale** set→set art inheritance.
   *
   * Missing face at `cards/{lang}/{set}/{card}/` may *display* art from the
   * first donor set in the chain that has that collector **in the same lang**.
   * Never copies / materializes files into the requester folder.
   *
   * Default scope is **same locale only**. Cross-lang display is a separate
   * pack/series/card opt-in: {@link localeArt.bestFaceAcrossLocales} (+
   * `locale-specific-faces.json` denylist for text faces). Empty chain
   * (`foo: []`) = no inheritance for that set. S6 FR (cancelled) borrows
   * S5→S1 until a real `fr/s6/{id}/` face lands — then owned wins.
   */
  artBorrowFrom?: Readonly<Record<string, readonly string[]>>;
  /**
   * Disk card folder is the collector id (`ni0001`), not parsePrintKey's bare
   * number. Carddass / similar — path is still `cards/{lang}/{set}/{card}/`.
   */
  collectorCardFolder?: boolean;
  /**
   * One grid tile per locale in the identity corpus (Naruto Carddass, Ninja
   * Ranks). Without this, `pickLang` keeps a single row and hides FR / IT /
   * EN faces that live on other lang slots.
   */
  expandLocales?: boolean;
  /**
   * With `expandLocales` + `catalogueLocales`, emit an empty tile for each
   * declared locale missing on the print (Ninja Ranks FR gaps). Off by
   * default so Lorcana/Pokémon do not invent empty FR/EN shells.
   */
  catalogueExpandMissingLocales?: boolean;
  /**
   * When `expandLocales` is on, emit a tile for every listed locale even when
   * identity corpus has no lang slot yet (shown as missing art, not hidden).
   */
  catalogueLocales?: readonly string[];
  /**
   * Admin browse language selector when {@link catalogueLocales} is omitted
   * (Carddass: no invent shells on materialize, but ja/it must stay selectable).
   */
  browseLocales?: readonly string[];
  /**
   * SQL browse can honour `foilOnly` (Live / foil_types / attested finishes).
   * Without this, foilOnly returns an empty page — never an unfiltered corpus.
   */
  foilAwareBrowse?: boolean;
  /**
   * Prefixed pack backs for every browse locale (shared `back.webp` deduped).
   * Server fold / collapse / print-scoped / locale-axis hooks live on the
   * module (`catalog.hubHooks`) — never attach Node callbacks here
   * (`cataloguePackInfo` is read by client code).
   */
  unifiedCatalogueBacks?: boolean;
  /**
   * Nom du jeu de règles « imprimé en carton » à appliquer au-delà du drapeau
   * de l'index. Absent ou `"slot"` = la règle commune. Le pack nomme ses
   * propres règles ; aucun nom de jeu n'est listé dans ce contrat.
   */
  cardboardPrintedRules?: string;
  /**
   * Hide FR/IT invent tiles on promo printKeys not on the promo checklist
   * (JA tourney reprints with hung EU titles).
   */
  gatePromoLocaleTiles?: boolean;
  /**
   * Cross-locale recto policy. Default off = faces stay on the tile lang
   * (Yu-Gi-Oh, most Pokémon). Opt in only when art is language-neutral
   * (no text / identical across langs) for that TCG / series / card.
   * Versos always stay on the tile locale; a missing back is honest.
   * Denylist: `locale-specific-faces.json` next to `catalog.sqlite`.
   */
  localeArt?: {
    /**
     * Explicit opt-in: after same-locale {@link artBorrowFrom}, a missing
     * recto may display the best face from another locale (same collector).
     * Does not apply to cards listed as locale-specific. Never materializes.
     */
    bestFaceAcrossLocales?: boolean;
    /**
     * Treat a localized title (even without a scan) as locale presence when
     * building / evaluating the language-specific ledger — Carddass FR/IT
     * titles must not borrow JA shop rectos.
     */
    countLocalizedNames?: boolean;
    /**
     * « Sans image » / incomplete after disk resolve. Opt in when
     * `print_assets` still holds CDN URLs (Bandai SAMPLE…) that SQL would
     * treat as present art while the admin tile is local-only.
     */
    auditAfterLocalResolve?: boolean;
  };
  /**
   * Langues dont les numéros désignent d'autres cartes que le même numéro
   * ailleurs (Pokémon japonais). Ni face, ni foil, ni emprunt ne passe de
   * l'une à l'autre : `core/identify/localeNumbering.ts`.
   */
  ownNumberingLocales?: readonly string[];
  extractTarget: CatalogueExtractTarget;
  /** No store APK fetch — Bandai / Wayback catalogue sync. */
  catalogueOnly?: boolean;
  /** Foil meta hydrate + store APK fetch (Pokémon + Lorcana). */
  hasFoilMeta?: boolean;
  /**
   * Android app the foil dump comes from — single source of truth for the
   * store auto-fetch (APKPure / APKCombo).
   */
  androidPackageId?: string;
  /**
   * SHA-256 of that app's primary signer certificate, read on a trusted copy.
   * A store artifact signed by anyone else is rejected before promotion.
   */
  androidSignerSha256?: string;
  /**
   * Extract-presence probes, relative to `data/<pack>/` — foilStatus watches
   * their newest mtime; the newest hit over 200 bytes marks the extract present.
   */
  extractMarkers: readonly string[];
  /**
   * The pack "looks empty" (auto-sync kicks an extract) when none of these
   * paths exists, relative to `data/<pack>/`.
   */
  emptyUnless: readonly string[];
  /** Extract timeouts / prelude / resume steps (in-process runner). */
  extract: CataloguePackExtract;
  blurbFr?: string;
  blurbEn?: string;
};

export type CatalogueFranchise = {
  id: CatalogueFranchiseId;
  labelFr: string;
  labelEn: string;
  lines: readonly CataloguePackInfo[];
};

/** Groupe d'éditeur pour le sélecteur de lignes (ordre = première apparition). */
export type CatalogueLineFamily = {
  id: string;
  labelFr: string;
  labelEn: string;
  lines: readonly CataloguePackInfo[];
};
