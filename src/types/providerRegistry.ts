export type MediaType =
  | "games"
  | "movies"
  | "musics"
  | "books"
  | "boardgames"
  | "hardware"
  | "tcg"
  | "toys";

export type Capability =
  | "identify"
  | "price"
  | "rating"
  | "ageRating"
  | "cover"
  | "description"
  | "screenshots"
  | "releaseDate"
  | "duration"
  | "people"
  | "players"
  | "pageCount"
  | "tracksCount"
  /** Logos / icônes suggérés pour une étagère, toutes catégories confondues. */
  | "shelfArt";

export type ProviderAuth =
  | { kind: "none" }
  | { kind: "scrape" }
  | { kind: "key"; env: string[]; free: boolean };

export interface ProviderInfo {
  id: string;
  label: string;
  /**
   * Compact label for source chips (e.g. fact provenance), when the full `label`
   * is too long for the UI (a long name shortened to an initialism). Defaults to
   * `label`. Lets a provider own its short name instead of a switch in core.
   */
  factLabel?: string;
  /**
   * Le **jeu** que ce provider catalogue, tel qu'un joueur le nomme.
   *
   * `label` désigne la *source* — « LorcanaJSON », « TCGdex » — ce qui est juste
   * pour une provenance de fait, et faux pour un choix de catalogue : on y
   * cherche « Lorcana » ou « Pokémon », pas le nom du dépôt de données. Le
   * provider possède son nom de jeu, plutôt qu'un aiguillage dans le cœur.
   *
   * Absent = `label` fait l'affaire (c'est déjà le nom du jeu).
   */
  catalogueLabel?: string;
  /**
   * Autres noms sous lesquels un collectionneur étiquette une étagère pour
   * **ce** catalogue (« Naruto CCG », « JCC Naruto », « Ultra Challenge »).
   *
   * Servent uniquement à préremplir le sélecteur d'ajout de carte quand le nom
   * d'étagère désigne clairement un jeu — un match ambigu ne force rien. Un
   * objet `{ label, language }` fixe aussi la langue d'impression (ex. CCG
   * anglais Shippuden ≠ Carddass FR, même provider).
   */
  catalogueAliases?: Array<
    string | { label: string; language?: "fr" | "en" | "ja" | "it" | "de" }
  >;
  /**
   * This provider supplies authoritative *reference/catalog* prices (a price
   * database) rather than live marketplace listings — so its presence alone makes
   * cached pricing trustworthy. Lets the price-cache policy stay provider-blind.
   */
  referencePriceSource?: boolean;
  /**
   * Price rows from this provider are resolved from the barcode/product page
   * (not a broad marketplace search), so unnamed offers are still item-specific.
   */
  barcodeScopedPriceSource?: boolean;
  /**
   * Price rows come from a broad marketplace title search (noisy homonyms,
   * accessories, wrong platform). Named offers need extra title filtering.
   */
  marketplaceSearchPriceSource?: boolean;
  /**
   * `refreshBarcodePriceOffers` honors `evidenceOnly` (ProviderEvidence replay,
   * zero HTTP). Collect skips other price modules during evidence-only passes.
   */
  evidenceOnlyPriceRefresh?: boolean;
  /**
   * Langues imprimées que cette source cote, et elles seules. Absent : la source
   * ne distingue pas les langues, et ne cote donc jamais un exemplaire d'une
   * langue à numérotation propre (`CataloguePackInfo.ownNumberingLocales`).
   */
  pricedPrintLanguages?: readonly string[];
  /**
   * Provider supplies authoritative time-to-beat / playtime facts for games.
   */
  timeToBeatSource?: boolean;
  /**
   * Prefix stamped on fact `source` chips for this provider's playtime rows
   * (may differ from `label` spacing/casing).
   */
  timeToBeatFactSourcePrefix?: string;
  /**
   * Barcode lookup from this provider is too slow for slim RECORD fixtures; the
   * task builder is not invoked when `BARCODE_RECORD_SLIM=1`.
   */
  slowBarcodeLookup?: boolean;
  /**
   * Re-query this provider when a discovered ISBN replaces a missing barcode
   * (see `bookIsbnBootstrapProviderIds`).
   */
  bookIsbnBootstrapSource?: boolean;
  /**
   * Deterministic cover URL from a cleaned ISBN barcode; `{isbn}` is substituted.
   */
  isbnCoverUrlTemplate?: string;
  types: MediaType[];
  capabilities: Capability[];
  /**
   * Capabilities actually emitted by the provider's metadata adapter, when it
   * differs from `capabilities`. Some providers advertise a capability (e.g.
   * `price`) that is served by a separate flow (barcode/price tasks) while their
   * metadata adapter only returns a subset (e.g. cover). The metadata
   * price/duration "chase" gating reads this instead of `capabilities` so it
   * does not pull in a scrape that cannot contribute through the metadata flow.
   * Defaults to `capabilities` when unset.
   */
  metadataCapabilities?: Capability[];
  auth: ProviderAuth;
  canonical: boolean;
  notes?: string;
  defaultLanguage?: "fr" | "en" | "ja" | "unknown";
  isRealBoxCover?: boolean;
  /**
   * Numeric display-score adjustment applied to this provider's image
   * attachments after the server stamps provider traits onto them. Use negative
   * values for noisy marketplace/listing images that should remain available
   * but lose against catalog covers.
   */
  imageScoreAdjustment?: number;
  /**
   * Substring identifying this provider's cover/image URLs (e.g. its CDN host).
   * Lets cover-quality ranking map a stored image URL back to the provider (and
   * its `isRealBoxCover`) without naming providers in core.
   */
  coverUrlHost?: string;
  /**
   * Declarative URL→provenance rules for this provider's cover images, matched as
   * case-insensitive substrings against the attachment URL. Lets the data-first
   * cover ranking tell a clean catalog render from a photographed copy
   * (`docs/unbiased_ranking.md` §5 Images Tier) without a provider-id branch in
   * core: the server stamps the resolved `coverProvenance` onto each attachment
   * and the client-safe scorer reads it. First matching bucket wins, in order
   * userPhoto → listingPhoto → catalog.
   */
  coverProvenanceRules?: {
    userPhoto?: string[];
    listingPhoto?: string[];
    catalog?: string[];
  };
  /**
   * Optional legacy flag: providers that used to keep remote URLs when localization
   * failed. New enrichments localize into /uploads/ and drop failed downloads.
   */
  remoteImageFallback?: boolean;
  /**
   * Conditions de la source : ses images ne sont montrées que depuis leur
   * copie locale. Toujours téléchargées à l'enrichissement (hors plafond),
   * retirées si la copie échoue — jamais gardées en URL distante.
   */
  localImageCopyOnly?: boolean;
  /**
   * Referer sent when fetching this provider's cover CDN server-side during
   * image localization at enrichment time.
   */
  remoteImageReferer?: string;
  /**
   * User-Agent envoyé aux hôtes d'images de cette source à la place du
   * navigateur générique : certaines exigent un client qui se nomme
   * (politique des robots de Wikimedia, qui renvoie 429 à un faux Chrome).
   */
  remoteImageUserAgent?: { userAgent: string; hosts: readonly string[] };
  /**
   * Préfixes d'adresse (https, terminés par `/`) d'où l'app peut télécharger les
   * visuels d'étagère de cette source. Toute autre adresse est refusée.
   * `minIntervalMs` : délai entre deux téléchargements, si la source en demande.
   */
  shelfArtOrigins?: readonly { prefix: string; minIntervalMs?: number }[];
  /**
   * When set, FlareSolverr is only attempted once with this timeout (ms) for
   * this provider's cover CDN — no long retry. Omit for the default 60s pass.
   */
  remoteImageFlareTimeoutMs?: number;
  /**
   * For books: primary FR/community covers win over secondary catalog zebras
   * (Open Library, Google Books) during metadata merge.
   */
  bookCoverPriority?: "primary" | "secondary";
  /**
   * Alternate `source` tokens an attachment may carry for this provider, besides
   * its `id` (e.g. a short marketplace handle). Used to canonicalise a stored
   * attachment source back to the provider id when reading provider-declared
   * cover traits, so historical/aliased sources resolve identically.
   */
  sourceAliases?: string[];
  /**
   * The provider's covers are full front+back wraps (a single image spanning the
   * whole sleeve), which look wrong shown as a portrait cover, so they are
   * penalised and ranked below standard 2D/3D fronts in the display scorer.
   */
  fullWrapCover?: boolean;
  isSecondary?: boolean;
  /**
   * Provider art is digital-storefront (e.g. PC capsule/header), not the physical
   * product being scanned, so it is excluded from a physical-game cover set
   * unless PC sources are explicitly requested.
   */
  digitalStorefrontArt?: boolean;
  /**
   * The provider's `imageUrl` is the definitive cover for its media type and is
   * trusted as-is (no re-ranking) when it is the highest-weight result.
   */
  canonicalCover?: boolean;
  /**
   * The authoritative name→canonical-title database for this media type, queried
   * by `confrontWithDatabase` to clean up noisy marketplace names (e.g. IGDB for
   * games, TMDB for movies). Resolved by name, not barcode.
   */
  nameDatabase?: boolean;
  /**
   * Provider enforces a tight rate limit or quota (e.g. ScreenScraper threads),
   * so its searches run one at a time and fallback-name resolutions are
   * throttled harder.
   */
  rateLimited?: boolean;
  /**
   * Minimum delay between two requests to this provider's hosts, from its
   * documented rate limit. Applied to every request of its searches by the
   * host limiter, so two searches may overlap (ADR-037) — declare it here
   * rather than teaching core about provider ids.
   */
  minRequestIntervalMs?: number;
  /**
   * How many searches of this provider may be in flight at once. Defaults to 1
   * for rate-limited providers, `PACED_PROVIDER_CONCURRENCY` for scrapes and
   * anything with a min interval, `API_PROVIDER_CONCURRENCY` otherwise. Set it
   * to pin a value.
   */
  maxConcurrentRequests?: number;
  /**
   * Live scrape that reliably stalls (host unreachable / connection blocked /
   * bot-protected) with no canonical anchor to show for it, so it eats its full
   * request timeout on most calls. Skipped while recording network fixtures in
   * slim mode so RECORD runs stay fast. Lets the record-mode skip set stay
   * provider-blind (derived from this trait instead of hard-coded ids). Reserve
   * for genuinely blocked hosts — a fast JSON source (e.g. a GraphQL BFF) does
   * not qualify just because it is non-canonical.
   */
  slowScanScrape?: boolean;
  /**
   * Provider fuzzy-matches by name and can return a different product, so its
   * result is validated against the requested title before being merged (the
   * name-searched game databases: IGDB, TheGamesDB, LaunchBox, RAWG).
   */
  requiresTitleAlignment?: boolean;
  /**
   * After the initial metadata pass, re-query with canonical fallback names when
   * the first hit is a weak or over-qualified title match (ScreenScraper).
   */
  metadataMatchRecheck?: boolean;
  /**
   * Game catalog whose clean title can backfill a weak merged title and preserve
   * the user's display wording as aliases when both refer to the same product
   * (PriceCharting).
   */
  catalogDisplayTitleFallback?: boolean;
  /**
   * Provider supplies the canonical screenshot / physical-box gallery expected
   * for a fully-enriched game item (ScreenScraper).
   */
  gameMediaGallerySource?: boolean;
  /**
   * Provider supplies the canonical music release gallery (Discogs covers/images).
   */
  musicGallerySource?: boolean;
  /**
   * Provider supplies retailer gallery assets for books (marketplace screenshots,
   * Chasse aux Livres product photos, artbook spreads).
   */
  bookGallerySource?: boolean;
  /**
   * Photo produit = jaquette de l'**édition** d'un film (DVD, Blu-ray…), pas
   * l'affiche de cinéma : tant qu'aucune source ainsi déclarée n'a répondu,
   * un film garde ces boutiques dans la passe galerie.
   */
  movieGallerySource?: boolean;
  /** Retry metadata adapter probes on transient scrape/API failures. */
  mappingProbeRetry?: boolean;
  /**
   * Retail marketplace images embed catalog product titles in alt text; filter
   * gallery entries whose title names another product than the shelf item.
   */
  retailCatalogImageTitles?: boolean;
  /**
   * Catalog/database cover images carry the resolved product title (not a
   * generic box-face role label). Used to filter mismatched gallery rows.
   */
  catalogCoverTitles?: boolean;
  /**
   * Cover platform must match the shelf — detected from URL/title, not just role.
   */
  strictShelfPlatformCover?: boolean;
  /**
   * Game metadata may omit `platformKey` on a platform shelf (community art /
   * grids). Without this trait, unstamped hits are rejected when the shelf has
   * a resolved platform — stops title-only providers from masquerading as the
   * shelf console.
   */
  platformAgnosticMetadata?: boolean;
  /** Provider-declared 3D box roles are authoritative (never demoted). */
  authoritative3dCoverRole?: boolean;
  /**
   * La source distingue ses vues : une jaquette qu'elle ne marque pas 3D est un
   * scan **à plat** (2D). Sans ce trait, la vue reste inconnue — on ne la
   * devine jamais des pixels. Voir `resolveCoverView`.
   */
  flatCoverScans?: boolean;
  /** Grid-style cover labels include a style token in attachment title. */
  gridStyleCoverLabels?: boolean;
  /** Collector age-rating facts map to cover region (e.g. PEGI → EU). */
  collectorCoverRegionFromAgeRating?: boolean;
  /** Default cover region when inferring 3D roles from filename hints. */
  /**
   * Product images are served from the shop's own domain (not a CDN), so the
   * host must be allowed for `next/image`. Declared here rather than listed in
   * core — the middleware mirror is generated from the registry and pinned by
   * `nextImageRemoteHosts.test.ts`.
   */
  scrapeCatalogImageBaseUrl?: string;
  coverDefaultRegion?: "fr" | "en" | "eu" | "us" | "jp" | "wor";
  /**
   * Friendlier mapping-audit message when a keyed provider is unconfigured
   * (falls back to a generic Missing env line).
   */
  mappingProbeConfigHint?: string;
  /** Public website linked from the admin provider matrix. */
  websiteUrl?: string;
  /** Sites que cette source cite, et quand les archiver (ADR-068). */
  archiveSites?: ArchiveSites;
  /** API key / developer console URL linked from admin health cards. */
  apiKeyDashboardUrl?: string;
  /**
   * How this provider obtains durable data. Catalog providers use
   * `local_catalog` / `scrape_cache` plus optional `ProviderModule.catalog`.
   * Defaults to `api_live` in `materializeProviderInfo`.
   * @see docs/provider_supply_modes.md
   */
  supplyMode?: ProviderSupplyMode;
  /**
   * Catalogue corpus lifecycle. Auto-sync reads this trait — never provider ids.
   * - `living`: new prints / APK / API still arrive → stale auto-enqueue OK.
   * - `finished`: closed historical line → nothing new is expected, but what it
   *   already holds may change at its sources: auto-sync re-checks it at a
   *   slower pace (a month by default) instead of every stale period.
   * Unset = treat as living when `supplyMode` implies a catalog.
   * @see docs/provider_supply_modes.md
   */
  catalogLifecycle?: ProviderCatalogLifecycle;
}

/**
 * Place d'un site dans l'archivage des sources. Un site que personne ne
 * déclare passe entre `first` et `last`. Une entrée sans point (`amazon`) vaut
 * pour toutes les extensions du nom ; avec un point, pour l'hôte et ses
 * sous-domaines.
 */
export type ArchiveSites = {
  /** Annonces : disparaissent en quelques semaines. */
  first?: readonly string[];
  /** Boutiques et cotes. */
  last?: readonly string[];
  /** Éditeurs et grandes bases, stables : pas pour l'instant. */
  later?: readonly string[];
  /** Jamais : accord qui ne couvre pas une copie publique, site qui nous a bannis. */
  never?: readonly string[];
};

export type ProviderSupplyMode = "api_live" | "scrape_cache" | "local_catalog";

/** Closed historical corpus vs still-updating catalogue. */
export type ProviderCatalogLifecycle = "living" | "finished";
