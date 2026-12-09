/**
 * Pokémon foil extract — Catalogue Sync / worker (in-process).
 *
 * STEPS (`--only` / `--skip` / `--offline`) pick which passes run — same
 * operability contract as dbscg/dbsfw/lorcana. Legacy `--skip-scrape` etc.
 * still work and are applied after step selection.
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { selectCatalogueSteps } from "@/providers/shared/cardCatalogue/catalogueSteps";

export const POKEMON_STEPS = [
  "malie",
  "scrape",
  "extract",
  "paper-faces",
  "products",
  "documents",
  "simey",
] as const;
export type PokemonStep = (typeof POKEMON_STEPS)[number];

/** Default Sync path — full catalogue surface (identity + faces + sealed). */
const POKEMON_DEFAULT_STEPS: PokemonStep[] = [
  "malie",
  "scrape",
  "extract",
  "paper-faces",
  "products",
  "documents",
  "simey",
];

const POKEMON_ONLINE = new Set<PokemonStep>([
  "malie",
  "scrape",
  "paper-faces",
  "products",
  "documents",
  "simey",
]);

/** Resolve which Pokémon extract passes to run (full Sync surface by default). */
export function selectPokemonSteps(argv: readonly string[]): PokemonStep[] {
  return selectCatalogueSteps(argv, POKEMON_STEPS, {
    online: POKEMON_ONLINE,
    defaults: POKEMON_DEFAULT_STEPS,
  });
}

import {
  ensureEffectsLayout,
  foilPackDir,
  repoRoot,
  writeLastRun,
} from "@/providers/shared/foilPaths";
import {
  catalogueSetnumsFromConfig,
  DEFAULT_DELAY_S,
  DEFAULT_DIR_PROBE,
  DEFAULT_WORKERS,
  loadNames,
  scrape,
  type BundleResult,
  type DirProbeMode,
} from "@/providers/pokemon/live/cdn";
import {
  bootstrapMalieCatalogue,
  filterMalieStemsByLangs,
  loadMalieBundleStems,
} from "@/providers/pokemon/live/cdn/malie";
import { POKEMON_LIVE_SCRAPE_DEFAULT_LANGUAGES } from "@/providers/pokemon/live/cdn/languages";
import {
  buildScrapeInventory,
  mergeCdnResultsIntoInventory,
  mergeLiveIdentities,
} from "@/providers/pokemon/live/cdn/scrapeInventory";
import { loadCdnCatalogue } from "@/providers/pokemon/live/cdn/scrapePlan";
import { main as auditApkMain } from "./auditApkCoverage";
import {
  collectIdentitiesFromConfigCache,
  writeLiveCardsSqlite,
  writeLiveFoilMasksJson,
} from "@/providers/pokemon/live/cdn/cardDatabase";
import {
  resolveCdnTarget,
  writeSourcesReport,
} from "@/providers/pokemon/live/cdn/sources";
import { fileURLToPath } from "node:url";

import { scrapeTcgCardsProducts } from "@/providers/shared/tcgcards/scrapeProducts";
import { installProviderProductsContents } from "@/providers/shared/sealedProducts/curatedContents";
import { readJsonFile } from "@/lib/fs/jsonFile";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

const cdnLog = createLog("cdn");
const foilLog = createLog("foil");

const POKEMON_PRODUCTS_CONTENTS = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../tcgdex/curated/products-contents.json",
);

/**
 * Dump ``manifest_<locale>_<bucket>`` for every bucket × lang into
 * ``staging/cdn-manifests`` (Node / ADR-021).
 */
async function runManifestDump(
  _repo: string,
  opts: {
    staging: string;
    contentBase: string;
    contentDir: string;
    version: string;
    langs: string[];
    force?: boolean;
  },
): Promise<number> {
  const dirsManifest = path.join(
    opts.staging,
    "config-cache",
    "asset-bundle-manifest_0.0.json",
  );
  const hasDirsManifest = fs.existsSync(dirsManifest);
  if (!hasDirsManifest) {
    rawLog.warn(
      `  missing asset-bundle-manifest — cold-start via CDN epoch probe` +
        ` (ADB config-cache optional enrichment)`,
    );
  }
  const outDir = path.join(opts.staging, "cdn-manifests");
  const {
    shouldReuseCdnManifestDump,
    shouldResumeCdnManifestDump,
    writeCdnManifestTargetMeta,
  } = await import("@/providers/pokemon/live/cdn/cdnManifestTarget");
  const { directoriesFromDirsManifest } =
    await import("@/providers/pokemon/live/cdn/dumpCdnManifest");
  const { probeLiveContentDirs } =
    await import("@/providers/pokemon/live/cdn/cdnEpochProbe");
  const knownDirs = hasDirsManifest
    ? directoriesFromDirsManifest(dirsManifest)
    : [];
  const probed = await probeLiveContentDirs({
    contentBase: opts.contentBase,
    knownDirs,
  });
  if (probed.probedOk.length) {
    rawLog.info(
      `  CDN epoch probe: +${probed.probedOk.length} dated bucket(s) ` +
        `(${probed.probedOk.slice(0, 6).join(", ")}${probed.probedOk.length > 6 ? "…" : ""})`,
    );
  }
  const buckets = probed.dirs;
  const targetOpts = {
    outDir,
    version: opts.version,
    contentDir: opts.contentDir,
    contentBase: opts.contentBase,
    langs: opts.langs,
    buckets,
  };
  if (!opts.force && shouldReuseCdnManifestDump(targetOpts)) {
    rawLog.info(
      `  AssetManifests reuse (CDN target unchanged: ver=${opts.version} dir=${opts.contentDir} buckets=${buckets.length})`,
    );
    return 0;
  }
  const { pokemonCdnManifestsLedgerFresh } =
    await import("@/providers/pokemon/live/extract/liveStagingPurge");
  const { cdnManifestTargetFingerprint } =
    await import("@/providers/pokemon/live/cdn/cdnManifestTarget");
  const { loadDurableCdnCatalogue } =
    await import("@/providers/pokemon/live/cdn/durableCdnCatalogue");
  const fingerprint = cdnManifestTargetFingerprint(targetOpts);
  if (
    !opts.force &&
    pokemonCdnManifestsLedgerFresh("pokemon", fingerprint) &&
    loadDurableCdnCatalogue(path.join(opts.staging, ".."))
  ) {
    rawLog.info(
      `  AssetManifests reuse via ingest ledger (staging purged; ver=${opts.version})`,
    );
    return 0;
  }
  const resume = !opts.force && shouldResumeCdnManifestDump(targetOpts);
  if (resume) {
    rawLog.info(
      `  AssetManifests resume (skip existing; ver=${opts.version} dir=${opts.contentDir})`,
    );
  }
  writeCdnManifestTargetMeta(outDir, {
    version: opts.version,
    contentDir: opts.contentDir,
    contentBase: opts.contentBase,
    langs: opts.langs,
    buckets,
    complete: false,
  });
  const { dumpCdnManifests } =
    await import("@/providers/pokemon/live/cdn/dumpCdnManifest");
  const result = await dumpCdnManifests({
    contentBase: opts.contentBase,
    buckets: "all",
    dirsManifest: hasDirsManifest ? dirsManifest : undefined,
    extraBuckets: probed.probedOk,
    locales: opts.langs.join(","),
    outDir,
    skipExisting: resume,
  });
  rawLog.info(JSON.stringify(result));
  if (result.failed.length === 0) {
    writeCdnManifestTargetMeta(outDir, {
      version: opts.version,
      contentDir: opts.contentDir,
      contentBase: opts.contentBase,
      langs: opts.langs,
      buckets,
      complete: true,
    });
    return 0;
  }
  // Keep complete:false so the next Sync resumes missing buckets only.
  writeCdnManifestTargetMeta(outDir, {
    version: opts.version,
    contentDir: opts.contentDir,
    contentBase: opts.contentBase,
    langs: opts.langs,
    buckets,
    complete: false,
  });
  return result.written > 0 || resume ? 0 : 2;
}

async function runExtract(
  repo: string,
  opts: {
    bundlesDir: string;
    extractLimit: number;
    textureMode: string;
    extractWorkers: number | null;
  },
  runOpts?: { signal?: AbortSignal },
): Promise<Record<string, unknown>> {
  if (runOpts?.signal?.aborted) throw new Error("foil extract cancelled");
  const { extractAllNode } =
    await import("@/providers/pokemon/live/extract/extractAllNode");
  return extractAllNode({
    repo,
    bundlesDir: opts.bundlesDir,
    textureMode: opts.textureMode as "cards" | "masks" | "all" | "none",
    limitCards: opts.extractLimit > 0 ? opts.extractLimit : undefined,
    extractWorkers: opts.extractWorkers ?? undefined,
  });
}

export type UpdateOpts = {
  langs: string[];
  skipScrape?: boolean;
  scrapeLimit?: number;
  extractLimit?: number;
  workers?: number;
  delayS?: number;
  dirProbe?: DirProbeMode;
  /**
   * Source the scrape list from the CDN's own AssetManifests instead of the
   * derived APK ∪ Malie inventory. Authoritative: no phantoms, no dir probing
   * (each bundle's bucket comes with it).
   */
  fromManifest?: boolean;
  /** Re-dump the per-bucket AssetManifests before reading the catalogue. */
  refreshManifests?: boolean;
  /** Pull Malie card-databases → exact CDN stem list before scrape (default on). */
  bootstrapMalie?: boolean;
  /** Cap Malie DB files during bootstrap (0 = all). */
  malieLimitFiles?: number;
  withShared?: boolean;
  includeFoilT?: boolean;
  textureMode?: string;
  extractWorkers?: number | null;
  skipApkAudit?: boolean;
  strictApkScrape?: boolean;
  skipStoreAudit?: boolean;
  strictStoreAudit?: boolean;
  /** Paper sealed-product graph from pkmcards.fr (TCG Cards family). */
  skipProducts?: boolean;
  /** Skip Coleka / TCGPlayer / pkmcards face harvest (resume / step selection). */
  skipPaperFaces?: boolean;
  /** Official PDFs / rulebooks → `data/pokemon/documents/`. */
  skipDocuments?: boolean;
  /** Kit foil web simeydotme (CSS + textures simey_*) — `foil/simey`, `foil/textures`. */
  skipSimey?: boolean;
  /** AbortSignal from CLI background-job cancel. */
  signal?: AbortSignal;
};

function applyPokemonSteps(
  steps: readonly PokemonStep[],
  opts: UpdateOpts,
): UpdateOpts {
  const set = new Set(steps);
  return {
    ...opts,
    bootstrapMalie: set.has("malie") && opts.bootstrapMalie !== false,
    skipScrape: !set.has("scrape") || Boolean(opts.skipScrape),
    textureMode: set.has("extract") ? (opts.textureMode ?? "cards") : "none",
    skipPaperFaces: !set.has("paper-faces") || Boolean(opts.skipPaperFaces),
    skipProducts: !set.has("products"),
    skipDocuments: !set.has("documents"),
    skipSimey: !set.has("simey"),
  };
}

export async function runUpdate(
  repo: string,
  opts: UpdateOpts,
): Promise<Record<string, unknown>> {
  ensureEffectsLayout(repo);
  const signal = opts.signal;
  const throwIfAborted = () => {
    if (signal?.aborted) throw new Error("foil extract cancelled");
  };
  throwIfAborted();
  if (!opts.skipProducts) {
    rawLog.info("── products pkmcards.fr (papier scellé, famille TCG Cards)");
    installProviderProductsContents("pokemon", POKEMON_PRODUCTS_CONTENTS);
    const products = await scrapeTcgCardsProducts("pkmcards", {
      onProgress: (message) => rawLog.info(`   products — ${message}`),
    });
    rawLog.info(
      `── products : ${products.listed} SKU, ${products.detail} fiches, ` +
        `${products.printsLinked} liens carte (${products.fetched} GET)`,
    );
  }

  let documentsReport: Record<string, unknown> | null = null;
  if (!opts.skipDocuments) {
    rawLog.info("── documents (rulebooks / OP PDFs → data/pokemon/documents)");
    const { loadPokemonCuratedDocuments } =
      await import("@/providers/pokemon/live/curated/documents");
    const { harvestPackDocuments } =
      await import("@/providers/shared/documents/harvestPackDocuments");
    const docs = await harvestPackDocuments({
      packId: "pokemon",
      curated: loadPokemonCuratedDocuments(),
      signal,
    });
    documentsReport = docs as unknown as Record<string, unknown>;
    rawLog.info(
      `── documents : ${docs.fetched} fetched, ${docs.skipped} skipped, ` +
        `${docs.urlOnly} url-only, ${docs.failed} failed / ${docs.total}`,
    );
  }

  if (!opts.skipSimey) {
    rawLog.info(
      "── simey (CSS + textures foil web → foil/simey, foil/textures)",
    );
    const { syncSimeyWebAssets } =
      await import("@/providers/pokemon/live/foil/simeyWeb");
    const simey = await syncSimeyWebAssets();
    rawLog.info(
      `── simey : ${simey.refreshed.length} rafraîchi(s), ${simey.upToDate.length} à jour, ${simey.failed.length} échec(s)`,
    );
  }

  // `--only documents` (or equivalent skips) must not fall through into CDN /
  // Malie / texture extract — that path is minutes of no-op work.
  const foilWork =
    opts.bootstrapMalie !== false ||
    !opts.skipScrape ||
    !opts.skipPaperFaces ||
    !opts.skipProducts ||
    (opts.textureMode != null && opts.textureMode !== "none");
  if (!foilWork) {
    return {
      ok: true,
      documentsOnly: true,
      documents: documentsReport,
    };
  }

  const cache = path.join(repo, "data/pokemon");
  const staging = path.join(cache, "staging");
  const bundles = path.join(staging, "cdn-bundles");
  const configCache = path.join(staging, "config-cache");
  const pack = foilPackDir(repo, "pokemon");

  const sources = await writeSourcesReport(cache);
  const target = await resolveCdnTarget(cache);
  rawLog.info(
    `CDN target ver=${target.version} dir=${target.content_dir}` +
      (target.content_base ? ` base=${target.content_base}` : "") +
      ` (ver:${target.versionSource}, dir:${target.dirSource}` +
      (target.contentBaseSource ? `, base:${target.contentBaseSource}` : "") +
      `)`,
  );

  let malieReport: Record<string, unknown> | null = null;
  let malieIdentities: ReturnType<typeof collectIdentitiesFromConfigCache> = [];
  // Malie catalogue (skip unchanged DBs) — merge into APK inventory below.
  if (opts.bootstrapMalie !== false) {
    rawLog.info("── Malie bootstrap (catalogue stems; skip unchanged)");
    const boot = await bootstrapMalieCatalogue({
      outDir: staging,
      langs: opts.langs,
      signal,
      limitFiles: opts.malieLimitFiles ?? 0,
    });
    malieReport = boot.report as unknown as Record<string, unknown>;
    malieIdentities = boot.identities;
    rawLog.info(
      `  Malie report: fetched=${boot.report.fetched}` +
        ` skipped=${boot.report.skipped}` +
        ` identities=${boot.report.identities}` +
        ` stems=${boot.report.bundleStems}`,
    );
    const { yieldMalieEventLoop } =
      await import("@/providers/pokemon/live/cdn/malie");
    await yieldMalieEventLoop();
  }

  const catPath = path.join(staging, "cdn-catalogue-setnum.txt");
  let setnums = fs.existsSync(configCache)
    ? catalogueSetnumsFromConfig(configCache)
    : [];
  if (!setnums.length && fs.existsSync(catPath)) {
    setnums = fs
      .readFileSync(catPath, "utf8")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#"));
  }
  if (setnums.length) {
    fs.writeFileSync(catPath, `${setnums.join("\n")}\n`, "utf8");
  }
  rawLog.info(`Catalogue setnums=${setnums.length} → ${catPath}`);

  const apkIdentities = fs.existsSync(configCache)
    ? collectIdentitiesFromConfigCache(configCache)
    : [];
  const identityRows = mergeLiveIdentities(malieIdentities, apkIdentities);

  let liveCardsIndex: Record<string, unknown> | null = null;
  if (identityRows.length) {
    rawLog.info("── index live.sqlite (Malie ∪ APK)");
    liveCardsIndex = writeLiveCardsSqlite(
      identityRows,
      path.join(cache, "live.sqlite"),
    ) as unknown as Record<string, unknown>;
    const foilMasks = writeLiveFoilMasksJson(
      identityRows,
      path.join(repo, "data", "pokemon", "liveFoilMasks.json"),
    );
    liveCardsIndex = { ...liveCardsIndex, foilMasks };
    rawLog.info(
      `  indexed rows=${(liveCardsIndex as { rows?: number }).rows ?? identityRows.length}` +
        ` foilMasks=${foilMasks.entries}`,
    );
    // Release identity object graphs before CDN catalogue / scrape allocate.
    malieIdentities = [];
    identityRows.length = 0;
  } else if (fs.existsSync(configCache)) {
    rawLog.info("no card-database identities to index");
  }

  // Malie writes stems under staging/ (same as bootstrap outDir).
  const malieStems = filterMalieStemsByLangs(
    loadMalieBundleStems(staging),
    opts.langs,
  );
  const apkStems = [
    ...new Set(
      apkIdentities.map((r) => r.bundle_stem).filter((s) => Boolean(s?.trim())),
    ),
  ];
  rawLog.info("── scrape inventory (APK/config ∪ Malie)");
  // When Malie stems exist they are lang-exact. Expanding setnum×langs
  // creates ~6× phantoms (Malie-miss) and wastes CDN GETs — ptcgl.dev /
  // Malie consumers scrape the exact list, not the cartesian product.
  const expandSetnums = malieStems.length === 0;
  if (!expandSetnums) {
    rawLog.info(
      `  Malie stems=${malieStems.length} → skip setnum×langs expand` +
        ` (would be ~${setnums.length * opts.langs.length} phantoms)`,
    );
  }
  const inventory = buildScrapeInventory({
    outDir: cache,
    langs: opts.langs,
    apkStems,
    apkSetnums: expandSetnums ? setnums : [],
    malieStems,
    includeFoilT: Boolean(opts.includeFoilT),
  });
  rawLog.info(
    JSON.stringify(
      {
        stems: inventory.report.stemCount,
        bySource: inventory.report.bySource,
        malieUnavailable: inventory.report.malieUnavailable,
        malieUnavailablePath: inventory.report.malieUnavailablePath,
      },
      null,
      2,
    ),
  );
  if (inventory.report.malieUnavailable > 0) {
    rawLog.info(
      `  Malie miss: ${inventory.report.malieUnavailable} stems known from APK/config only → will try Pokémon CDN`,
    );
  }

  throwIfAborted();
  let scrapeReport: Record<string, unknown> | null = null;
  let catalogue: ReturnType<typeof loadCdnCatalogue> | null = null;
  let catalogueFingerprint: string | null = null;
  if (opts.fromManifest) {
    if (opts.refreshManifests) {
      rawLog.info("── dump AssetManifests (14 buckets × langs)");
      const code = await runManifestDump(repo, {
        staging,
        contentBase: target.content_base,
        contentDir: target.content_dir,
        version: target.version,
        langs: opts.langs,
      });
      if (code !== 0) {
        rawLog.warn("  manifest dump failed — falling back to dumps on disk");
      }
    }
    // Manifest dumps + dirs live under staging/ (post data-layout migrate).
    rawLog.info("── load CDN catalogue from AssetManifest dumps");
    const { cdnManifestTargetFingerprint: fpOf, readCdnManifestTargetMeta } =
      await import("@/providers/pokemon/live/cdn/cdnManifestTarget");
    const manifestMeta = readCdnManifestTargetMeta(
      path.join(staging, "cdn-manifests"),
    );
    catalogueFingerprint = manifestMeta
      ? fpOf({
          version: manifestMeta.version,
          contentDir: manifestMeta.contentDir,
          contentBase: manifestMeta.contentBase,
          langs: manifestMeta.langs,
          buckets: manifestMeta.buckets,
        })
      : fpOf({
          version: target.version,
          contentDir: target.content_dir,
          contentBase: target.content_base ?? "",
          langs: opts.langs,
        });
    catalogue = loadCdnCatalogue(staging, {
      langs: opts.langs,
      includeThumbnails: Boolean(opts.includeFoilT),
      fingerprint: catalogueFingerprint,
    });
    rawLog.info(
      `── catalogue CDN: ${catalogue.names.length} bundles` +
        ` sur ${catalogue.buckets.length} buckets × ${catalogue.locales.length} langues`,
    );
    if (catalogue.buckets.length) {
      rawLog.info(`  buckets: ${catalogue.buckets.join(", ")}`);
    }
    const freshSets = new Set<string>();
    for (const name of catalogue.names) {
      const m = /^([a-z0-9.-]+)_[a-z]{2}_\d+$/i.exec(name);
      if (m) freshSets.add(m[1]!.toLowerCase());
    }
    const inventorySets = new Set<string>();
    for (const stem of inventory.stems) {
      const m = /^([a-z0-9.-]+)_[a-z]{2}_\d+$/i.exec(stem);
      if (m) inventorySets.add(m[1]!.toLowerCase());
    }
    const newSets = [...freshSets].filter((s) => !inventorySets.has(s)).sort();
    if (newSets.length) {
      rawLog.info(
        `  CDN sets absents de l'inventaire APK/Malie: ${newSets.length}` +
          ` (${newSets.slice(0, 12).join(", ")}${newSets.length > 12 ? "…" : ""})`,
      );
    }
    if (!catalogue.names.length) {
      rawLog.warn(
        "  aucun dump de manifeste sous staging/cdn-manifests —" +
          " relance avec --refresh-manifests ; on retombe sur l'inventaire APK ∪ Malie",
      );
      catalogue = null;
    }
  }
  if (!opts.skipScrape) {
    const extras = opts.withShared === false ? [] : ["shadersbundle"];
    let cardNames = catalogue ? catalogue.names : inventory.stems;
    if (!cardNames.length) {
      cardNames = await loadNames({
        names: [],
        fromSetnums: setnums.length ? catPath : null,
        langs: opts.langs,
        includeFoilT: Boolean(opts.includeFoilT),
        limit: opts.scrapeLimit ?? 0,
        extras: [],
      });
    } else if (opts.scrapeLimit) {
      cardNames = cardNames.slice(0, opts.scrapeLimit);
    }
    let names = [...extras, ...cardNames];
    /*
      Inventaire (Sync par défaut) : les stems n'ont pas de dossier. On
      découvre les dossiers de contenu (primaire + buckets datés mémorisés ;
      la liste exacte est un config-document authentifié, backlog #14), puis
      leurs AssetManifests publics disent où vit chaque bundle — un set récent
      n'existe que dans le sien (me5-5 → 20260915_1700). Un bundle qu'aucun
      manifest ne liste est absent : pas de HEAD dossier par dossier.
    */
    let contentDirs: string[] | undefined;
    let bucketIndex: ReturnType<typeof loadCdnCatalogue> | null = null;
    const absentResults: BundleResult[] = [];
    if (!catalogue) {
      const { resolveLiveContentDirs } =
        await import("@/providers/pokemon/live/cdn/cdnEpochProbe");
      contentDirs = await resolveLiveContentDirs({
        contentBase: target.content_base,
        cacheRoot: path.dirname(staging),
      });
      rawLog.info(
        `  dossiers de contenu : ${contentDirs.length} (${contentDirs.slice(0, 5).join(", ")}${contentDirs.length > 5 ? "…" : ""})`,
      );
      const { dumpCdnManifests } =
        await import("@/providers/pokemon/live/cdn/dumpCdnManifest");
      const dumped = await dumpCdnManifests({
        contentBase: target.content_base,
        buckets: contentDirs.join(","),
        locales: opts.langs.join(","),
        outDir: path.join(staging, "cdn-manifests"),
      });
      throwIfAborted();
      if (dumped.failed.length === 0) {
        bucketIndex = loadCdnCatalogue(staging, { langs: opts.langs });
        const { splitByManifestIndex } =
          await import("@/providers/pokemon/live/cdn/manifestIndex");
        const split = splitByManifestIndex(cardNames, bucketIndex.bucketOf);
        names = [...extras, ...split.located];
        for (const name of split.absent) {
          absentResults.push({
            name,
            ok: false,
            status: 404,
            error: "absent-des-manifests",
          });
        }
        rawLog.info(
          `  manifests : ${split.located.length} bundle(s) localisé(s), ${split.absent.length} absent(s) de tous les dossiers`,
        );
      } else {
        rawLog.warn(
          `  manifests incomplets (${dumped.failed.length} échec(s)) — sondage dossier par dossier`,
        );
      }
    }
    rawLog.info(
      `Scraping ${names.length} (${catalogue ? "catalogue CDN" : "inventory"} ∪ shared)` +
        ` langs=${opts.langs.join(",")}` +
        ` → ${bundles} (CDN; Malie-miss already logged)`,
    );
    const index = catalogue ?? bucketIndex;
    scrapeReport = (await scrape(names, bundles, {
      version: target.version,
      contentDir: target.content_dir,
      contentBase: target.content_base,
      // Le manifest porte le dossier de chaque bundle → plus de sondage.
      dirProbe:
        index || contentDirs?.length
          ? "all"
          : (opts.dirProbe ?? DEFAULT_DIR_PROBE),
      contentDirs,
      bucketOf: index?.bucketOf ?? null,
      hashOf: index?.hashOf ?? null,
      configCache: fs.existsSync(configCache) ? configCache : null,
      workers: opts.workers ?? DEFAULT_WORKERS,
      delayS: opts.delayS ?? DEFAULT_DELAY_S,
      dryRun: false,
      signal,
    })) as unknown as Record<string, unknown>;
    if (absentResults.length) {
      scrapeReport.results = [
        ...((scrapeReport.results ?? []) as BundleResult[]),
        ...absentResults,
      ];
    }
    const results = (scrapeReport.results ?? []) as BundleResult[];
    mergeCdnResultsIntoInventory(inventory, results);
    rawLog.info(
      `  CDN miss logged: ${inventory.report.cdnUnavailable}` +
        ` → ${inventory.report.cdnUnavailablePath}`,
    );
    const keys = [
      "requested",
      "ok",
      "skipped",
      "failed",
      "aborted",
      "byStatus",
      "version",
      "contentDir",
      "contentBase",
      "workers",
      "delayS",
    ] as const;
    rawLog.info(
      JSON.stringify(
        Object.fromEntries(keys.map((k) => [k, scrapeReport![k]])),
        null,
        2,
      ),
    );
  }

  throwIfAborted();
  rawLog.info(`Extract → ${pack}`);
  const ew =
    opts.extractWorkers ?? Math.max(1, Math.floor((os.cpus().length || 4) / 2));
  const extractReport = await runExtract(
    repo,
    {
      bundlesDir: bundles,
      extractLimit: opts.extractLimit ?? 0,
      textureMode: opts.textureMode ?? "cards",
      extractWorkers: ew,
    },
    { signal },
  );

  let apkAuditRc: number | null = null;
  if (!opts.skipApkAudit && fs.existsSync(configCache)) {
    rawLog.info("── audit APK coverage");
    const auditArgv: string[] = [];
    if (opts.strictApkScrape) auditArgv.push("--strict-scrape");
    apkAuditRc = auditApkMain(auditArgv);
  }

  let storeAuditRc: number | null = null;
  if (!opts.skipStoreAudit) {
    rawLog.info("── audit store coverage");
    const storeCmd = [
      "exec",
      "tsx",
      "src/providers/pokemon/live/extract/audit_store.ts",
    ];
    if (opts.strictStoreAudit) storeCmd.push("--", "--strict");
    storeAuditRc =
      spawnSync("pnpm", storeCmd, { cwd: repo, stdio: "inherit" }).status ?? 1;
  }

  const extractErrors = Number(extractReport.extractErrors ?? 0);
  const summary: Record<string, unknown> = {
    ok:
      extractErrors === 0 &&
      extractReport?.cardBackOk !== false &&
      (apkAuditRc == null || apkAuditRc === 0) &&
      (storeAuditRc == null || storeAuditRc === 0),
    cdn: (sources as { cdn?: unknown }).cdn,
    catalogueSetnums: setnums.length,
    scrape: scrapeReport
      ? {
          requested: scrapeReport.requested,
          ok: scrapeReport.ok,
          failed: scrapeReport.failed,
        }
      : null,
    extract: extractReport,
    apkAuditExit: apkAuditRc,
    storeAuditExit: storeAuditRc,
    liveCardsIndex,
    malieBootstrap: malieReport,
    scrapeInventory: {
      stems: inventory.report.stemCount,
      bySource: inventory.report.bySource,
      malieUnavailable: inventory.report.malieUnavailable,
      cdnUnavailable: inventory.report.cdnUnavailable,
      availabilityPath: inventory.report.availabilityPath,
    },
    sourcesReport: path.join(cache, "sources-report.json"),
    packDir: pack,
  };

  if (
    scrapeReport &&
    scrapeReport.ok === 0 &&
    (scrapeReport.requested as number) > 0
  ) {
    summary.ok = false;
  }

  if (summary.ok) {
    try {
      const { promoteAndPurgeLiveStaging } = await import("./liveStagingPurge");
      let apkVersionHash: string | null = null;
      const apkMetaCandidates = [
        path.join(cache, "logs", "apk-store-meta.json"),
        path.join(staging, "apks", "apk-store-meta.json"),
      ];
      for (const apkMetaPath of apkMetaCandidates) {
        if (!fs.existsSync(apkMetaPath)) continue;
        try {
          const meta = readJsonFile<{
            versionCode?: number;
          }>(apkMetaPath);
          if (typeof meta.versionCode === "number") {
            apkVersionHash = `versionCode:${meta.versionCode}`;
            break;
          }
        } catch {
          /* try next */
        }
      }
      const purged = promoteAndPurgeLiveStaging({
        cacheRoot: cache,
        stagingDir: staging,
        catalogue,
        manifestFingerprint: catalogueFingerprint,
        apkVersionHash,
      });
      if (purged.cdnBundles.promoted > 0) {
        rawLog.info(
          `── cdn-bundles: ${purged.cdnBundles.promoted} assumed → verified (extract OK, pas de re-DL)`,
        );
      }
      rawLog.info(
        `── cdn-bundles purge (ledger verified): ${purged.cdnBundles.purged} removed, ${purged.cdnBundles.kept} kept` +
          (purged.orphans ? ` (+${purged.orphans} orphans)` : ""),
      );
      if (purged.durableCatalogue) {
        rawLog.info(
          "── cdn-manifests → logs durable catalogue + staging purge",
        );
      }
      if (purged.malieDatabases) {
        rawLog.info("── malie-databases purge (inventory durable under logs/)");
      }
      if (purged.apks.purgedApks > 0 || purged.apks.keptMeta) {
        rawLog.info(
          `── apks purge: ${purged.apks.purgedApks} .apk removed` +
            (purged.apks.keptMeta ? " (meta → logs/)" : ""),
        );
      }
      if (purged.configCachePurged) {
        rawLog.info("── config-cache purge (cold-start = Malie + epoch probe)");
      }
      (summary as { liveStagingPurge?: unknown }).liveStagingPurge = purged;
    } catch (err) {
      cdnLog.warn(`purge skipped: ${err instanceof Error ? err.message : err}`);
    }
  }

  writeLastRun(repo, "pokemon", { provider: "tcglive-update", ...summary });

  // Rebuild per-print foil index from cards.json (same DB as live_cards).
  try {
    const { buildCardFoilIndex } = await import("../foil/indexCardFoil");
    const foil = buildCardFoilIndex();
    rawLog.info(
      `card_foil: ${foil.rows} rows from ${foil.bundles} bundles → ${foil.path}`,
    );
    (summary as { cardFoil?: unknown }).cardFoil = foil;
  } catch (err) {
    foilLog.warn(
      `index-card-foil skipped: ${err instanceof Error ? err.message : err}`,
    );
  }

  if (opts.skipPaperFaces) {
    rawLog.info("── paper faces skipped");
  } else {
    try {
      const { runPokemonPaperFacesHarvest } =
        await import("@/providers/pokemon/tcgdex/scrape/paperFacesHarvest");
      const { withSyncStep } = await import("@/lib/http/syncResume");
      // Étape déclarée : un hôte coupé ici ne fait rejouer que `paper-faces`.
      const paper = await withSyncStep("paper-faces", () =>
        runPokemonPaperFacesHarvest({
          force: Boolean(
            (opts as { forcePaperFaces?: boolean }).forcePaperFaces,
          ),
          rebuildIndex: false,
        }),
      );
      (summary as { paperFaces?: unknown }).paperFaces = paper;
    } catch (err) {
      foilLog.warn(
        `paper faces skipped: ${err instanceof Error ? err.message : err}`,
      );
    }
  }

  try {
    const { prunePokemonCardLangs } = await import("../cdn/pruneCardLangs");
    const { pokemonCardLangsToKeep } = await import("../cdn/languages");
    /*
      Always keep catalogue locales (en+fr). `opts.langs` is the scrape set
      (often just `fr`) — using it alone as keepLangs wiped `en` and left
      opt-in shells (de/it/es/ptbr) when a prior pass had asked for all six.
    */
    const prunedLangs = prunePokemonCardLangs({
      keepLangs: pokemonCardLangsToKeep(opts.langs),
      cardsRoot: path.join(repo, "data", "pokemon", "cards"),
      apply: true,
    });
    if (prunedLangs.removedDirs > 0) {
      const gb = (prunedLangs.removedBytes / 1e9).toFixed(1);
      rawLog.info(
        `── prune card langs: kept=${prunedLangs.keptLangs.join(",")}` +
          ` removed=${prunedLangs.removedLangs.join(",") || "—"}` +
          ` (${prunedLangs.removedDirs} dirs, ~${gb} Go)`,
      );
    }
    (summary as { pruneCardLangs?: unknown }).pruneCardLangs = prunedLangs;
  } catch (err) {
    cdnLog.warn(
      `prune card langs skipped: ${err instanceof Error ? err.message : err}`,
    );
  }

  try {
    const { rebuildPokemonCardsIndex } =
      await import("../pipeline/rebuildCardsIndex");
    const faces = rebuildPokemonCardsIndex({ root: repo });
    if (faces.skipped) {
      rawLog.warn("cards-index: skipped — no data/pokemon/cards yet");
    } else {
      rawLog.info(
        `cards-index: ${faces.cards} stems (${faces.named} nommées) → ${faces.path}`,
      );
    }
    (summary as { cardsIndex?: unknown }).cardsIndex = faces;
  } catch (err) {
    foilLog.warn(
      `cards-index skipped: ${err instanceof Error ? err.message : err}`,
    );
  }

  return summary;
}

export async function runPokemonFoilExtract(
  argv: string[] = [],
  opts: { repo?: string; signal?: AbortSignal } = {},
): Promise<Record<string, unknown>> {
  const args = parseArgs(argv);
  const repo = path.resolve(opts.repo || args.repo || repoRoot());
  const { repo: _repo, ...updateOpts } = args;
  const steps = selectPokemonSteps(argv);
  rawLog.info(`── Pokémon — étapes : ${steps.join(" → ") || "(rien)"}`);
  return runUpdate(repo, {
    ...applyPokemonSteps(steps, updateOpts),
    signal: opts.signal,
  });
}

function parseArgs(argv: string[]): UpdateOpts & { repo: string } {
  const out: UpdateOpts & { repo: string } = {
    repo: process.cwd(),
    langs: [...POKEMON_LIVE_SCRAPE_DEFAULT_LANGUAGES],
    skipScrape: false,
    scrapeLimit: 0,
    extractLimit: 0,
    workers: DEFAULT_WORKERS,
    delayS: DEFAULT_DELAY_S,
    dirProbe: DEFAULT_DIR_PROBE,
    bootstrapMalie: true,
    malieLimitFiles: 0,
    withShared: true,
    includeFoilT: false,
    textureMode: "cards",
    extractWorkers: null,
    skipApkAudit: false,
    strictApkScrape: false,
    skipStoreAudit: false,
    strictStoreAudit: false,
    // Overwritten by applyPokemonSteps from step selection (products on by default).
    skipProducts: false,
    skipPaperFaces: false,
    skipDocuments: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "--repo") out.repo = path.resolve(argv[++i]!);
    else if (a === "--langs") {
      out.langs = argv[++i]!.split(",")
        .map((x) => x.trim())
        .filter(Boolean);
    } else if (a === "--skip-scrape") out.skipScrape = true;
    else if (a === "--scrape-limit") out.scrapeLimit = Number(argv[++i]);
    else if (a === "--extract-limit") out.extractLimit = Number(argv[++i]);
    else if (a === "--workers") out.workers = Number(argv[++i]);
    else if (a === "--delay") out.delayS = Number(argv[++i]);
    else if (a === "--probe-all-dirs") out.dirProbe = "all";
    else if (a === "--from-manifest") out.fromManifest = true;
    else if (a === "--refresh-manifests") {
      out.fromManifest = true;
      out.refreshManifests = true;
    } else if (a === "--bootstrap-malie") out.bootstrapMalie = true;
    else if (a === "--skip-bootstrap-malie") out.bootstrapMalie = false;
    else if (a === "--malie-limit-files") {
      out.malieLimitFiles = Number(argv[++i]);
    } else if (a === "--no-shared") out.withShared = false;
    else if (a === "--foil-t") out.includeFoilT = true;
    else if (a === "--textures") out.textureMode = argv[++i]!;
    else if (a === "--extract-workers") out.extractWorkers = Number(argv[++i]);
    else if (a === "--skip-apk-audit") out.skipApkAudit = true;
    else if (a === "--strict-apk-scrape") out.strictApkScrape = true;
    else if (a === "--skip-store-audit") out.skipStoreAudit = true;
    else if (a === "--strict-store-audit") out.strictStoreAudit = true;
  }
  return out;
}
