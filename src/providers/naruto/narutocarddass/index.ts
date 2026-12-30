/**
 * Naruto CCG (Bandai) — local closed catalogue under `data/naruto/carddass/`.
 * Provider id `narutocarddass`; printKey game slug stays `naruto`.
 */
import { colekaCarddassPrices } from "./harvest/colekaPrices";
import { existsSync } from "node:fs";

import { NARUTO_CARDDASS_EFFECT_PACK_ID } from "@/effects/narutocarddass";
import { createMetadataHealthCheck } from "@/core/catalog/healthUtils";
import { metadataProbe } from "@/lib/dev/mappingProbe";
import {
  mappingRawKeysFromFetch,
  probeContextOrDefault,
} from "@/lib/dev/mappingRawKeys";
import { parseSealedSkuKey } from "@/core/collect/sealedOpen";
import { SKU_KEY_MERGE_KEY } from "@/core/enrich/internalMergeKeys";
import { parsePrintKey } from "@/core/identify/printKey";
import type { MetadataFact, MetadataResult } from "@/types/metadataProvider";
import type {
  MetadataAdapterContext,
  ProviderCatalogHooks,
  BarcodePriceRefreshContext,
} from "@/types/providerModule";
import { cardCatalogueHooks } from "@/providers/shared/cardCatalogue/pipeline";
import { defineProvider } from "@/providers/shared/defineProvider";
import { resolveSealedPackshotUrl } from "@/providers/shared/sealedProducts/packshotUrl";
import narutoBoosterComposition from "./curated/booster-composition.json";
import type { BoosterCompositionFile } from "@/providers/shared/sealedProducts/boosterComposition";

import {
  ensureNarutoCcgIndex,
  lookupNarutoTitle,
  narutoCcgDbPath,
} from "./indexStore";
import {
  listNarutoPrintSets,
  listNarutoSetPrints,
  lookupNarutoPrint,
  lookupNarutoPrintDetail,
  NARUTO_CATALOGUE_LANGUAGES,
  searchNarutoPrints,
} from "./search";
import {
  matchNarutoPrintsAssetRest,
  resolveNarutoPrintFace,
} from "./printFaceResolve";
import { narutoPrintFacts, NARUTO_PACK_ID } from "./identity";
import {
  narutoAssetsCardUrl,
  narutoCardPathFromCollector,
  narutoFaceCoverProvenance,
  narutoFaceSourceOf,
} from "./disk";
import {
  buildNarutoDiskArtAttachments,
  resolveNarutoArtDiskNumber,
} from "./diskArtAttachments";
import { NARUTO_SEALED_SKUS } from "./sealed";
import {
  narutoSealedDistributionCitation,
  narutoStoryFactsForSealedSlug,
} from "./sources/digCitations";
import { NARUTO_INDICATIVE_PRICE_SOURCE } from "./sources/priceSourceId";
import { refreshNarutoIndicativePriceOffers } from "./sources/prices";
import {
  classicGgNumberToPrintKey,
  GG_ARCHIVE_PRICE_SOURCE,
  refreshGgArchivePriceOffers,
} from "@/providers/naruto/shared/gg/ggArchivePrices";
import type { PriceOfferInput } from "@/core/enrich/evidence";
import { loadNarutoCarddassRelations } from "./cardRelations";
import { hubPack } from "./cataloguePack";
import { hubHooks } from "./catalogueHubHooks";

/**
 * Dig FR d'abord ; sinon Suruga yen (marché JA, FX → ~EUR) ; sinon
 * classic-ccg gg (USD).
 */
export async function refreshNarutoCarddassPriceOffers(
  ctx: BarcodePriceRefreshContext,
): Promise<PriceOfferInput[]> {
  const indicative = await refreshNarutoIndicativePriceOffers(ctx);
  if (indicative.length) return indicative;
  const { refreshSurugaYenPriceOffers } = await import(
    /* webpackIgnore: true */
    "./harvest/surugaPrices"
  );
  const suruga = await refreshSurugaYenPriceOffers(ctx);
  if (suruga.length) return suruga;
  return refreshGgArchivePriceOffers({
    ctx,
    packId: NARUTO_PACK_ID,
    printGame: "naruto",
    resolvePrintKey: (row) => classicGgNumberToPrintKey(row.number ?? ""),
  });
}

const DATA_PACK = "naruto/carddass";

const narutocarddassCatalogHooks = cardCatalogueHooks({
  hub: hubPack,
  hubHooks,
  packId: DATA_PACK,
  effectPackId: NARUTO_CARDDASS_EFFECT_PACK_ID,
  dbPath: narutoCcgDbPath,
  runPipeline: async (argv) => {
    /*
      Never `process.argv`: this runs inside the background worker, whose own
      arguments have nothing to do with the pack. Reading them let unrelated
      flags leak into the pipeline — and made the same call behave differently
      depending on who invoked it.
    */
    const { runNarutoPackPipeline } = await import(
      /* webpackIgnore: true */
      "./extract"
    );
    return runNarutoPackPipeline(argv);
  },
  autoExtraArgs: ["--offline"],
  autoSkip: ["checklist"],
});

const narutocarddassCatalog: ProviderCatalogHooks = narutocarddassCatalogHooks;

const PROVIDER_ID = "narutocarddass";
const PROVIDER_LABEL = "Naruto CCG";

/** Probe sample: the first card of the first series, always on disk. */
const PROBE_PRINT_KEY = "naruto:s1-ni001";
const PROBE_CARD_NAME = "Naruto Uzumaki";

function resolveSealedFromLocal(
  ctx: MetadataAdapterContext,
): MetadataResult | null {
  const skuKey = ctx.externalIds?.[SKU_KEY_MERGE_KEY]?.trim() || "";
  const parsed = parseSealedSkuKey(skuKey);
  if (!parsed || parsed.packId !== NARUTO_PACK_ID) return null;
  const spec = NARUTO_SEALED_SKUS.find((row) => row.slug === parsed.slug);
  if (!spec?.name?.trim()) return null;

  const citation = narutoSealedDistributionCitation(parsed.slug);
  const facts: MetadataFact[] = [];
  if (citation) {
    facts.push({
      kind: "category",
      label: "Distribution",
      value: citation.label,
      source: PROVIDER_ID,
      url: citation.url,
      confidence: 0.85,
      priority: 34,
    });
  }
  for (const story of narutoStoryFactsForSealedSlug(parsed.slug)) {
    facts.push({
      kind: story.kind,
      label: story.label,
      value: story.value,
      source: PROVIDER_ID,
      url: story.url,
      confidence: story.confidence,
      priority: story.priority,
    });
  }

  const face = resolveSealedPackshotUrl({
    packId: NARUTO_PACK_ID,
    slug: parsed.slug,
    lang: spec.lang ?? "fr",
  });

  return {
    title: spec.name.trim(),
    ...(face ? { imageUrl: face } : {}),
    ...(facts.length ? { facts } : {}),
    externalIds: {
      [PROVIDER_ID]: skuKey,
      skuKey,
    },
  };
}

function resolveFromLocal(ctx: MetadataAdapterContext): MetadataResult | null {
  const sealed = resolveSealedFromLocal(ctx);
  if (sealed) return sealed;

  const printKey =
    ctx.printKey?.trim() || ctx.externalIds?.printKey?.trim() || "";
  if (!printKey) return null;
  if (!ensureNarutoCcgIndex()) return null;
  const row = lookupNarutoPrintDetail(printKey);
  if (!row) return null;
  const title =
    row.fullName?.trim() ||
    lookupNarutoTitle(printKey, "fr")?.fullName ||
    lookupNarutoTitle(printKey, "en")?.fullName;
  if (!title) return null;

  const lang = row.lang?.trim() || "fr";
  const set = row.setCode?.trim() || "s1";
  const diskNumber = resolveNarutoArtDiskNumber({
    number: row.number,
    lang,
    set,
    artFile: row.art,
  });
  const pathId = narutoCardPathFromCollector(diskNumber, lang, set);
  const disk = buildNarutoDiskArtAttachments({
    printKey,
    number: diskNumber,
    lang,
    source: PROVIDER_ID,
    title,
    sourceUrl: row.sourceUrl,
    indexedArt: row.art,
    artKind: row.artKind,
    watermarked: row.watermarked,
  });
  const face =
    disk.defaultUrl ||
    (row.art && pathId
      ? narutoAssetsCardUrl(NARUTO_PACK_ID, pathId, row.art)
      : undefined);

  /*
    Set-scoped printKey (`s3-ta0074`) already carries the extension — Extension
    facts come from the catalogue row, not a separate Item.setCode override.
  */
  return {
    title,
    ...(face ? { imageUrl: face } : {}),
    ...(disk.attachments.length > 0 ? { attachments: disk.attachments } : {}),
    facts: narutoPrintFacts(row, PROVIDER_ID),
    externalIds: {
      [PROVIDER_ID]: printKey,
      printKey,
    },
  };
}

export const narutocarddassModule = defineProvider({
  colekaPrices: colekaCarddassPrices,
  info: {
    id: PROVIDER_ID,
    label: PROVIDER_LABEL,
    catalogueLabel: "Naruto Carddass",
    catalogueAliases: [
      "Naruto CCG",
      "Naruto JCC",
      "JCC Naruto",
      "CCG Naruto",
      "Naruto Cartes à Jouer",
      {
        label: "Shippuden Collectible Card Game",
        language: "en",
      },
      {
        label: "Naruto Shippuden Collectible Card Game",
        language: "en",
      },
    ],
    types: ["tcg"],
    capabilities: ["identify", "cover", "price"],
    /** Closed local corpus: its own names are the reference for manual entry. */
    nameDatabase: true,
    auth: { kind: "none" },
    supplyMode: "local_catalog",
    catalogLifecycle: "finished",
    canonical: false,
    defaultLanguage: "fr",
    websiteUrl: "https://www.carddass.com/",
    archiveSites: {
      first: [
        "mercari",
        "mercdn.net",
        "mercari-shops-static.com",
        "fril.jp",
        "suruga-ya",
        "auctions.yahoo.co.jp",
        "auctions.c.yimg.jp",
        "paypayfleamarket.yahoo.co.jp",
        "vinted",
        "leboncoin.fr",
        "kleinanzeigen.de",
        "rakuten",
      ],
      last: [
        "capsulecorpgear.com",
        "chitoroshop.com",
        "hatatoy.shop",
        "shop-pro.jp",
        "shopify.com",
        "akamaized.net",
        "crystalcommerce.com",
        "digitaloceanspaces.com",
        "amazon",
        "media-amazon.com",
        "fnac",
        "fnac-static.com",
        "cdiscount.com",
        "ccgtrader.net",
      ],
      later: ["carddass.com"],
      never: ["picclick"],
    },
    /** Côtes dig Collection Naruto — référence quand le marché live est absent. */
    referencePriceSource: true,
    evidenceOnlyPriceRefresh: true,
    sourceAliases: [
      // Pre-rename provider id — still stamped on most Carddass fiches/facts.
      "narutoccg",
      GG_ARCHIVE_PRICE_SOURCE,
    ],
    factLabel: NARUTO_INDICATIVE_PRICE_SOURCE,
    notes:
      "Corpus Bandai CCG/JCC (FR first-class) → `data/naruto/carddass/`. Curated sous `src/providers/naruto/narutocarddass/curated/`. Sync : Catalogue Extract (admin / worker). Prix : Estimations Collection Naruto (YT 7r7) + côtes narutocardgame.gg classic-ccg.",
  },
  catalog: narutocarddassCatalog,
  cardRelations: { build: loadNarutoCarddassRelations },
  evidence: {
    label: PROVIDER_LABEL,
    // Its own catalogue, read from disk — no scrape guesswork to discount.
    sourceWeight: 0.9,
  },
  refreshBarcodePriceOffers: refreshNarutoCarddassPriceOffers,
  suggestDatabaseTitles: async ({ cleanedName }) => {
    const cards = searchNarutoPrints(cleanedName, { limit: 10 });
    // Several prints share a name (`ni023` retail + promo): the picker is what
    // tells them apart, so suggest each distinct title once.
    return Array.from(new Set(cards.map((card) => card.title)));
  },
  createMetadataAdapter: () => ({
    id: PROVIDER_ID,
    async resolve(ctx) {
      return resolveFromLocal(ctx);
    },
  }),
  searchPrints: async ({ query, language, limit, setId, catalogueBrowse }) =>
    searchNarutoPrints(query, {
      language: language ?? undefined,
      limit,
      setId,
      catalogueBrowse,
    }),
  /** Catalogue : original japonais + retail EU (FR / EN / IT). */
  listPrintLanguages: () => [...NARUTO_CATALOGUE_LANGUAGES],
  /*
    La langue choisit la **découpe**, pas seulement les libellés : le japonais
    compte en 巻ノ (dix-sept volumes 2002-2006), l'Europe en séries `s1`…`s28`,
    et les deux ne se superposent pas — le 巻ノ十 recoupe les séries 4 et 5.
  */
  printGames: ["naruto"],
  matchPrintsAssetRest: (rest) => matchNarutoPrintsAssetRest(rest),
  resolvePrintFace: ({ printKey, lang, role }) => {
    const hit = resolveNarutoPrintFace({
      printKey,
      lang,
      role: (role ?? "face") as "face" | "thumb" | "face-b",
    });
    if (!hit) return null;
    return {
      filePath: hit.filePath,
      artFile: hit.artFile,
      source: hit.source,
      ...(hit.donorPrintKey ? { donorPrintKey: hit.donorPrintKey } : {}),
      disk: hit.disk,
    };
  },
  coverProvenanceForArtFile: (artFile) => {
    const source = narutoFaceSourceOf(artFile);
    return source ? narutoFaceCoverProvenance(source) : null;
  },
  loadBoosterComposition: () => {
    const raw = narutoBoosterComposition as BoosterCompositionFile;
    return raw?.version === 1 ? raw : null;
  },
  listPrintSets: (_type, language) => listNarutoPrintSets(language),
  listSetPrints: ({ setId, language, includeUnprinted }) =>
    listNarutoSetPrints({ setId, language, includeUnprinted }),
  lookupPrint: async ({ printKey, language }) => {
    if (parsePrintKey(printKey)?.game !== "naruto") return null;
    return lookupNarutoPrint(printKey, { language: language ?? undefined });
  },
  runMappingProbe: async () =>
    metadataProbe(lookupNarutoPrintDetail(PROBE_PRINT_KEY)),
  collectMappingRawKeys: async (context) => {
    const ctx = probeContextOrDefault(context, {
      name: PROBE_CARD_NAME,
      printKey: PROBE_PRINT_KEY,
    });
    return mappingRawKeysFromFetch(async () =>
      lookupNarutoPrintDetail(ctx.printKey ?? PROBE_PRINT_KEY),
    );
  },
  testHandlers: {
    "narutocarddass-search": {
      label: "Naruto CCG - Recherche",
      kind: "metadata",
      run: (query) => Promise.resolve(searchNarutoPrints(query, { limit: 10 })),
    },
    "narutocarddass-printkey": {
      label: "Naruto CCG - Clé de tirage",
      kind: "metadata",
      run: (query) => Promise.resolve(lookupNarutoPrint(query)),
    },
  },
  mappingProbe: {
    sampleInput: PROBE_PRINT_KEY,
    context: { printKey: PROBE_PRINT_KEY },
  },
  healthCheck: createMetadataHealthCheck(
    PROVIDER_ID,
    PROVIDER_LABEL,
    async () => {
      const start = Date.now();
      const dbPath = narutoCcgDbPath();
      const ok = existsSync(dbPath) && Boolean(ensureNarutoCcgIndex());
      return {
        ok,
        latency: Date.now() - start,
        error: ok
          ? null
          : `Index unavailable — run Catalogue Sync for Naruto Carddass (${dbPath})`,
        configured: true,
      };
    },
  ),
});
