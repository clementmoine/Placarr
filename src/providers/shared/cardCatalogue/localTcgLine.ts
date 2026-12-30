/**
 * Ligne TCG locale — le boilerplate commun aux catalogues qui existent
 * comme onglet, parfois avant d'avoir une seule carte.
 *
 * Ce qui change d'une ligne à l'autre (id, pack, dos, notes) reste chez le
 * provider. Ce qui ne change pas : schéma, recherche, sonde, santé.
 */
import { existsSync } from "node:fs";
import path from "node:path";

import { createMetadataHealthCheck } from "@/core/catalog/healthUtils";
import { parseSealedSkuKey } from "@/core/collect/sealedOpen";
import { SKU_KEY_MERGE_KEY } from "@/core/enrich/internalMergeKeys";
import {
  comparePrintKeys,
  parsePrintKey,
  registerPrintKeyCatalogueSets,
  registerPrereleaseHomeSet,
} from "@/core/identify/printKey";
import { metadataProbe } from "@/lib/dev/mappingProbe";
import {
  assetsCardUrl,
  assetsPrintFaceUrl,
  type CardDiskId,
} from "@/lib/packAssetUrls";
import { assetsPackBackUrl, assetsSetBackUrl } from "@/lib/packPaths";
import type { ArchiveSites } from "@/types/providerRegistry";
import { enumerateSetPrints } from "@/providers/shared/cardCatalogue/setPrints";
import { distinctPrintLanguages } from "@/providers/shared/cardCatalogue/languages";
import {
  mergePrintSetOptions,
  type SetOption,
} from "@/providers/shared/cardCatalogue/sets";
import { artOrientationForPackPrint } from "@/providers/shared/cardCatalogue/cardsIndexOrientation";
import { buildCatalogueDiskFaceAttachments } from "@/providers/shared/cardCatalogue/catalogueDiskFaceAttachments";
import type { ProviderCardRelations } from "@/types/cardRelations";
import type {
  MetadataAttachment,
  MetadataFact,
  MetadataResult,
} from "@/types/metadataProvider";
import type {
  MetadataAdapterContext,
  PrintCandidate,
  ProviderCatalogHooks,
  ProviderModule,
} from "@/types/providerModule";

import {
  createLocalPrintsIndex,
  type LocalPrintSearchRow,
  type LocalPrintsIndex,
} from "./localPrintsIndex";

export type LocalTcgLineSpec = {
  providerId: string;
  providerLabel: string;
  catalogueLabel: string;
  /**
   * Autres noms d'étagère pour ce catalogue (voir `ProviderInfo.catalogueAliases`).
   */
  catalogueAliases?: Array<
    string | { label: string; language?: "fr" | "en" | "ja" | "it" | "de" }
  >;
  factLabel: string;
  packId: string;
  effectPackId: string;
  printGame: string;
  /**
   * Alphabetic catalogue chapters for this game (`nr`, `uc`, `dn`…).
   * Registered into {@link registerPrintKeyCatalogueSets} so ownership /
   * checklist can read the set from the printKey without `Item.setCode`.
   * Omit when every set code already carries a digit (`s1`, `ks1`, `t1w1`).
   */
  catalogueSetCodes?: readonly string[];
  /**
   * When this line folds the brief `prerelease` catalogue set into a home
   * series (`prerelease-ni0019` → `s1-ni0019-prerelease`), register that home
   * so ownership matching aliases both keys.
   */
  prereleaseHomeSet?: string;
  notes: string;
  defaultLanguage: "fr" | "en" | "ja" | "unknown";
  /** Ce que dit le health-check si la base n'est pas encore là. */
  syncHint: string;
  websiteUrl?: string;
  archiveSites?: ArchiveSites;
  /**
   * Affiche la référence collectionneur. Le 3ᵉ argument (grouping) est
   * optionnel — les lignes Bandai / promo Lorcana le passent. Le 4ᵉ
   * (langue du titre / filtre) laisse un set afficher sa ref locale
   * (ex. Ninja Ranks `BL-1` US vs `GS-1` EU). Le 5ᵉ est le code du set, pour
   * les lignes dont le premier argument dit la sorte de carte.
   */
  formatReference?: (
    cardType: string,
    number: string,
    grouping?: string | null,
    language?: string | null,
    setCode?: string,
  ) => string;
  setLabel?: (setCode: string, language?: string | null) => string;
  /**
   * Code affiché en tête de libellé set (`S1` plutôt que l'id disque
   * `part1`). Passé à `finalizeSetOptions` comme `code`.
   */
  setDisplayCode?: (setCode: string) => string | null;
  /** `false` = libellé déjà composé (ex. Détecteur). Défaut : préfixer. */
  setPrefixCode?: (setCode: string) => boolean;
  setSortKey?: (setCode: string) => number | null;
  /**
   * Traduit une requête utilisateur avant la recherche SQL (ex. référence
   * imprimée `忍伝-43` → id disque `shi0043`).
   */
  normalizeSearchQuery?: (query: string) => string;
  /**
   * Langues listées dans le sélecteur. Défaut : ce que la base contient
   * réellement (`distinctPrintLanguages`).
   */
  listPrintLanguages?: () => string[];
  /** Langues déclarées sur chaque set (ex. jeu JA-only → `["ja"]`). */
  listSetLanguages?: readonly string[];
  /**
   * Langue préférée pour le ORDER BY de recherche. Défaut : `defaultLanguage`
   * quand c'est `en`/`fr`, sinon `fr`.
   */
  searchPreferLanguage?: string;
  /**
   * URL fichier sous `/assets/…/cards/…` (attachements, verso carte).
   * Défaut : {@link assetsCardUrl}. Override pour les arbres Carddass-like
   * (`{set}/{card}/{lang}/`, ex. 疾風伝).
   *
   * Les candidats `imageUrl` / `thumbnailUrl` passent par
   * {@link assetsPrintFaceUrl} (`…/prints/…/face`) sauf si cet override
   * est posé — alors on garde le basename (chemins custom).
   */
  cardAssetUrl?: (id: CardDiskId, file: string) => string;
  /**
   * Face filigranée d'après sa source (constat déclaré par le pack) — suit
   * chaque fichier `art.*` de la carte, gagnant ou non.
   */
  faceWatermarked?: (id: CardDiskId, file: string) => boolean;
  /**
   * Si le titre n'a pas de scan dans sa langue, emprunter une face d'une
   * autre locale (comme Catalogue `bestFaceAcrossLocales`).
   */
  borrowFaceAcrossLocales?: boolean;
  /**
   * Closed historical line → auto-sync only re-checks it from time to time.
   * Default unset (= living).
   */
  catalogLifecycle?: "living" | "finished";
  /**
   * Sets announced remotely (API / bulk index) but not yet in the local DB.
   * Merged into `listPrintSets` so a stale harvest cannot hide new extensions.
   */
  listRemotePrintSets?: (
    language?: string | null,
  ) => Promise<readonly SetOption[]>;
  /**
   * Post-process a candidate after disk faces are resolved (e.g. OPTCG
   * category sleeve backs). Default: identity.
   */
  decorateCandidate?: (
    candidate: PrintCandidate,
    row: LocalPrintSearchRow,
  ) => PrintCandidate;
  /**
   * Stable printKey for mapping probes / admin health. When set, replaces the
   * empty lookup that factory lines used to ship.
   */
  probePrintKey?: string;
  /**
   * Dig / catalogue facts for a print row (Distribution, Insert… with proof URL).
   */
  printFacts?: (row: LocalPrintSearchRow, providerId: string) => MetadataFact[];
  /**
   * Dig citation for a sealed SKU slug (`packId::slug` via enrich `__skuKey`).
   */
  sealedCitation?: (slug: string) => { label: string; url: string } | null;
  /** Liens entre cartes de ce jeu (ADR-060, `docs/card_relations.md`). */
  cardRelations?: ProviderCardRelations;
};

export type LocalTcgLine = {
  spec: LocalTcgLineSpec;
  index: LocalPrintsIndex;
  /** Catalogue hooks à poser par le pack — son CLI, pas un import circulaire. */
  attachCatalog: (catalog: ProviderCatalogHooks) => ProviderModule;
  searchPrints: (
    query: string,
    opts?: {
      language?: string;
      limit?: number;
      setId?: string | null;
      catalogueBrowse?: boolean;
    },
  ) => PrintCandidate[];
  lookupPrint: (
    printKey: string,
    language?: string | null,
  ) => PrintCandidate | null;
  curatedDir: () => string;
};

function defaultReference(
  cardType: string,
  number: string,
  grouping?: string | null,
): string {
  const digits = number.replace(/^[a-z]+/i, "").replace(/^0+/, "");
  const prefix = cardType.trim().toUpperCase();
  const base = `${prefix}-${digits || number}`;
  const group = grouping?.trim();
  return group ? `${base}_${group.toUpperCase()}` : base;
}

function faceUrl(spec: LocalTcgLineSpec, id: CardDiskId, file: string): string {
  return (
    spec.cardAssetUrl ??
    ((diskId, name) => assetsCardUrl(spec.packId, diskId, name))
  )(id, file);
}

function resolveFaceFiles(
  index: LocalPrintsIndex,
  spec: LocalTcgLineSpec,
  row: LocalPrintSearchRow,
): {
  diskLang: string;
  art: string | null;
  thumb: string | null;
  back: string | null;
} {
  if (row.art || row.thumb || row.back) {
    return {
      diskLang: row.lang?.trim().toLowerCase(),
      art: row.art,
      thumb: row.thumb,
      back: row.back,
    };
  }
  if (!spec.borrowFaceAcrossLocales) {
    return {
      diskLang: row.lang?.trim().toLowerCase(),
      art: null,
      thumb: null,
      back: null,
    };
  }
  const borrowed = index.lookupAssets(row.printKey, {
    preferLang: row.lang,
  });
  if (!borrowed) {
    return {
      diskLang: row.lang?.trim().toLowerCase(),
      art: null,
      thumb: null,
      back: null,
    };
  }
  return {
    diskLang: borrowed.lang?.trim().toLowerCase(),
    art: borrowed.art,
    thumb: borrowed.thumb,
    back: borrowed.back,
  };
}

function toCandidate(
  spec: LocalTcgLineSpec,
  index: LocalPrintsIndex,
  row: LocalPrintSearchRow,
): PrintCandidate {
  const format = spec.formatReference ?? defaultReference;
  const reference = format(
    row.cardType,
    row.number,
    row.grouping,
    row.lang,
    row.setCode,
  );
  /*
    Le dossier disque suit `set_code` (home set), pas `card_type` (famille
    D/SP…). Confondre les deux cassait DB JCC dès que card_type = `d`.
  */
  const set = row.setCode.trim().toLowerCase();
  const card = row.grouping?.trim()
    ? `${row.number.trim().toLowerCase()}-${row.grouping.trim().toLowerCase()}`
    : row.number.trim().toLowerCase();
  const faces = resolveFaceFiles(index, spec, row);
  const diskId: CardDiskId = { set, lang: faces.diskLang, card };
  /*
    Rôle stable `/prints/…/face` — shelf / checklist identity. Basename
    (`art.coleka.webp`) stays on disk; HTTP resolve re-ranks by criteria
    (`face.json` is not SSOT). Affiche collapses the print-role twin when
    `/cards/…/art.*` dumps are already in the gallery.
  */
  const usePrintRoles = !spec.cardAssetUrl;
  /*
    Stem = locale des *octets* (faces.diskLang), pas la langue du titre.
    Sinon un trou Imadoki IT (`sd-0004`) publie `…/sd-0004-it/face` alors que
    le scan vit en EN — le resolver doit alors emprunter, et un 404 laisse
    la check-list sans vignette.
  */
  const faceLang = (
    faces.diskLang ||
    row.lang?.trim().toLowerCase() ||
    ""
  ).trim();
  const art = faces.art
    ? usePrintRoles
      ? assetsPrintFaceUrl(spec.packId, row.printKey, faceLang, "face")
      : faceUrl(spec, diskId, faces.art)
    : null;
  const thumb =
    faces.art || faces.thumb
      ? usePrintRoles
        ? assetsPrintFaceUrl(spec.packId, row.printKey, faceLang, "thumb")
        : faces.thumb
          ? faceUrl(spec, diskId, faces.thumb)
          : faces.art
            ? faceUrl(spec, diskId, faces.art)
            : null
      : null;
  /*
    Dos propre à la carte d'abord ; sinon le dos du set, puis celui du pack —
    seulement s'ils existent sur disque. Beaucoup de lignes n'ont qu'un verso
    par extension (`cards/{set}/back.webp`) : sans ce repli, l'affichage
    tombait sur le dos par défaut du pack d'effets, qui ignore l'extension.
  */
  const backLang = faceLang || undefined;
  const back = faces.back
    ? faceUrl(spec, diskId, faces.back)
    : (assetsSetBackUrl(spec.packId, set, backLang) ??
      assetsPackBackUrl(spec.packId, backLang));
  const setLabel =
    spec.setLabel ?? ((code: string) => code.trim().toUpperCase());
  const orient = artOrientationForPackPrint(
    spec.packId,
    row.printKey,
    row.lang,
  );
  return {
    printKey: row.printKey,
    title: row.fullName?.trim() || reference,
    reference,
    setLabel: setLabel(row.setCode, row.lang),
    ...(row.rarity ? { rarity: row.rarity } : {}),
    ...(row.category ? { category: row.category } : {}),
    ...(art ? { imageUrl: art } : {}),
    ...(thumb ? { thumbnailUrl: thumb } : {}),
    ...(back ? { cardBackUrl: back } : {}),
    language: row.lang,
    ...(row.printed === 0 || row.printed === false
      ? { printed: false as const }
      : {}),
    effectPack: spec.effectPackId,
    ...(orient?.landscapeFace ? { landscapeFace: true } : {}),
    ...(orient?.faceQuarterTurns
      ? { faceQuarterTurns: orient.faceQuarterTurns }
      : {}),
    ...(orient?.landscapePrint ? { landscapePrint: true } : {}),
  };
}

function candidateForRow(
  spec: LocalTcgLineSpec,
  index: LocalPrintsIndex,
  row: LocalPrintSearchRow,
): PrintCandidate {
  const base = toCandidate(spec, index, row);
  return spec.decorateCandidate ? spec.decorateCandidate(base, row) : base;
}

export function createLocalTcgLine(spec: LocalTcgLineSpec): LocalTcgLine {
  if (spec.catalogueSetCodes?.length) {
    registerPrintKeyCatalogueSets(spec.printGame, spec.catalogueSetCodes);
  }
  if (spec.prereleaseHomeSet) {
    registerPrereleaseHomeSet(spec.printGame, spec.prereleaseHomeSet);
  }
  const index = createLocalPrintsIndex(spec.packId);
  const preferLang =
    spec.searchPreferLanguage ??
    (spec.defaultLanguage === "unknown" ? "fr" : spec.defaultLanguage);

  const searchPrints = (
    query: string,
    opts: {
      language?: string;
      limit?: number;
      setId?: string | null;
      catalogueBrowse?: boolean;
    } = {},
  ): PrintCandidate[] => {
    const normalized = spec.normalizeSearchQuery?.(query) ?? query;
    const catalogueBrowse = Boolean(opts.catalogueBrowse);
    const rows = index.searchRows(normalized, {
      ...opts,
      catalogueBrowse,
      language: opts.language ?? preferLang,
    });
    const seen = new Set<string>();
    const out: PrintCandidate[] = [];
    for (const row of rows) {
      if (seen.has(row.printKey)) continue;
      seen.add(row.printKey);
      out.push(candidateForRow(spec, index, row));
      if (!catalogueBrowse && opts.limit && out.length >= opts.limit) break;
    }
    /*
      Parcours catalogue : tri set (sortKey pack) puis numéro — `part2` avant
      `part10`, D-1 avant D-2. On trie la fenêtre SQL entière avant de couper.
    */
    if (catalogueBrowse) {
      out.sort((a, b) => {
        const pa = parsePrintKey(a.printKey);
        const pb = parsePrintKey(b.printKey);
        if (spec.setSortKey && pa && pb) {
          const sa = spec.setSortKey(pa.set);
          const sb = spec.setSortKey(pb.set);
          if (sa != null || sb != null) {
            if (sa == null) return 1;
            if (sb == null) return -1;
            if (sa !== sb) return sa - sb;
          }
        }
        return comparePrintKeys(a.printKey, b.printKey);
      });
      return opts.limit ? out.slice(0, opts.limit) : out;
    }
    return out;
  };

  const lookupPrint = (
    printKey: string,
    language?: string | null,
  ): PrintCandidate | null => {
    const parsed = parsePrintKey(printKey);
    if (parsed?.game !== spec.printGame) return null;
    /*
      Sans langue demandée, le JOIN SQLite tombe sur la première locale
      (souvent EN pour Ninja Ranks). On aligne sur `preferLang` — même règle
      que searchPrints — pour que l'étagère FR affiche la face FR.
    */
    const lang = language?.trim() || preferLang;
    const row = index.lookupRow(printKey, {
      ...(lang ? { language: lang } : {}),
    });
    return row ? candidateForRow(spec, index, row) : null;
  };

  /**
   * Standard `{set}/{lang}/{card}/` layout only — custom `cardAssetUrl` packs
   * (family trees, …) keep a single winner URL from `lookupPrint`.
   */
  const diskArtAttachmentsForHit = (
    row: LocalPrintSearchRow,
    title: string,
  ): { attachments: MetadataAttachment[]; defaultUrl: string | null } => {
    if (spec.cardAssetUrl) {
      return { attachments: [], defaultUrl: null };
    }
    const faces = resolveFaceFiles(index, spec, row);
    if (!faces.art && !faces.thumb && !faces.back) {
      return { attachments: [], defaultUrl: null };
    }
    const card = row.grouping?.trim()
      ? `${row.number.trim().toLowerCase()}-${row.grouping.trim().toLowerCase()}`
      : row.number.trim().toLowerCase();
    const diskId: CardDiskId = {
      set: row.setCode.trim().toLowerCase(),
      lang: faces.diskLang,
      card,
    };
    return buildCatalogueDiskFaceAttachments({
      packId: spec.packId,
      diskId,
      preferredArt: faces.art,
      providerId: spec.providerId,
      printGame: spec.printGame,
      title,
      proofUrl: row.sourceUrl,
      winnerArtKind: row.artKind,
      winnerWatermarked: row.watermarked,
      ...(spec.faceWatermarked
        ? {
            watermarkedForFile: (file: string) =>
              spec.faceWatermarked!(diskId, file),
          }
        : {}),
    });
  };

  /**
   * Bridge print corpus → enrich cover. Same face URL as `lookupPrint` /
   * PrintCandidate — no second path (admin JSON is only a browse projection).
   * Foreign printGame → null (never name-fallback).
   * When the card folder holds several `art.*` dumps, emit them all so the
   * Images picker can propose same-print catalogue faces.
   */
  const resolveSealedFromLocal = (
    ctx: MetadataAdapterContext,
  ): MetadataResult | null => {
    if (!spec.sealedCitation) return null;
    const skuKey = ctx.externalIds?.[SKU_KEY_MERGE_KEY]?.trim() || "";
    const parsed = parseSealedSkuKey(skuKey);
    if (!parsed || parsed.packId !== spec.packId) return null;
    /*
      Lazy: `sealedProductsLoad` pulls pack indexes that can cycle back through
      the provider registry while `createLocalTcgLine` is still initializing.
    */
    const { loadSealedProductEntries } =
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require("@/lib/collect/sealedProductsLoad") as typeof import("@/lib/collect/sealedProductsLoad");
    const entry = loadSealedProductEntries(spec.packId).find(
      (row) => row.slug === parsed.slug,
    );
    const title = entry?.name?.trim();
    if (!title) return null;
    const citation = spec.sealedCitation(parsed.slug);
    const facts: MetadataFact[] = [];
    if (citation) {
      facts.push({
        kind: "category",
        label: "Distribution",
        value: citation.label,
        source: spec.providerId,
        url: citation.url,
        confidence: 0.85,
        priority: 34,
      });
    }
    return {
      title,
      ...(entry?.image ? { imageUrl: entry.image } : {}),
      ...(facts.length ? { facts } : {}),
      externalIds: {
        [spec.providerId]: skuKey,
        skuKey,
      },
    };
  };

  const resolveFromLocal = (
    ctx: MetadataAdapterContext,
  ): MetadataResult | null => {
    const sealed = resolveSealedFromLocal(ctx);
    if (sealed) return sealed;

    const printKey =
      ctx.printKey?.trim() || ctx.externalIds?.printKey?.trim() || "";
    if (!printKey) return null;
    if (parsePrintKey(printKey)?.game !== spec.printGame) return null;
    const hit = lookupPrint(printKey, null);
    if (!hit?.title?.trim()) return null;
    const title = hit.title.trim();
    const row = index.lookupRow(printKey, {
      language: preferLang || undefined,
    });
    const disk = row
      ? diskArtAttachmentsForHit(row, title)
      : { attachments: [] as MetadataAttachment[], defaultUrl: null };
    const imageUrl = disk.defaultUrl || hit.imageUrl || undefined;
    const facts =
      row && spec.printFacts
        ? spec.printFacts(row, spec.providerId)
        : undefined;
    return {
      title,
      ...(imageUrl ? { imageUrl } : {}),
      ...(disk.attachments.length > 0 ? { attachments: disk.attachments } : {}),
      ...(facts?.length ? { facts } : {}),
      externalIds: {
        [spec.providerId]: printKey,
        printKey,
      },
    };
  };

  const curatedDir = () =>
    path.join(process.cwd(), "src", "providers", spec.providerId, "curated");

  const providerModule: ProviderModule = {
    info: {
      id: spec.providerId,
      label: spec.providerLabel,
      catalogueLabel: spec.catalogueLabel,
      ...(spec.catalogueAliases?.length
        ? { catalogueAliases: spec.catalogueAliases }
        : {}),
      factLabel: spec.factLabel,
      types: ["tcg"],
      capabilities: ["identify", "cover"],
      nameDatabase: true,
      auth: { kind: "none" },
      supplyMode: "local_catalog",
      ...(spec.catalogLifecycle
        ? { catalogLifecycle: spec.catalogLifecycle }
        : {}),
      canonical: false,
      defaultLanguage: spec.defaultLanguage,
      ...(spec.websiteUrl ? { websiteUrl: spec.websiteUrl } : {}),
      ...(spec.archiveSites ? { archiveSites: spec.archiveSites } : {}),
      notes: spec.notes,
    },
    evidence: {
      label: spec.providerLabel,
      sourceWeight: 0.9,
    },
    suggestDatabaseTitles: async ({ cleanedName }) => {
      const cards = searchPrints(cleanedName, { limit: 10 });
      return Array.from(new Set(cards.map((card) => card.title)));
    },
    createMetadataAdapter: () => ({
      id: spec.providerId,
      async resolve(ctx) {
        return resolveFromLocal(ctx);
      },
    }),
    /*
      Lues dans la base : un catalogue vide n'annonce aucune langue, donc le
      filtre n'a rien à cacher. Le jour où une moisson pose des titres FR, le
      japonais le retirera tout seul — sauf override explicite (jeu JA-only).
    */
    listPrintLanguages: () =>
      spec.listPrintLanguages?.() ?? distinctPrintLanguages(index.dbPath()),
    printGames: [spec.printGame],
    ...(spec.cardRelations ? { cardRelations: spec.cardRelations } : {}),
    labelPrintSet: ({ setCode, language }) => {
      const code = setCode.trim();
      if (!code) return null;
      return (
        spec.setLabel?.(code, language)?.trim() ||
        code.trim().toUpperCase() ||
        null
      );
    },
    listPrintSets: async (_type, language) => {
      const local = index.listSets({
        setLabel: (code) =>
          spec.setLabel?.(code, language) ?? code.trim().toUpperCase(),
        setDisplayCode: spec.setDisplayCode,
        setPrefixCode: spec.setPrefixCode,
        setSortKey: spec.setSortKey,
        ...(spec.listSetLanguages
          ? { languages: [...spec.listSetLanguages] }
          : {}),
      });
      if (!spec.listRemotePrintSets) return local;
      try {
        const remote = await spec.listRemotePrintSets(language);
        return mergePrintSetOptions(local, remote);
      } catch {
        return local;
      }
    },
    listSetPrints: ({ setId, language, includeUnprinted }) =>
      enumerateSetPrints({
        setId,
        language,
        includeUnprinted,
        search: (opts) => searchPrints(opts.query, opts),
      }),
    searchPrints: async ({ query, language, limit, setId, catalogueBrowse }) =>
      searchPrints(query, {
        language: language ?? undefined,
        limit,
        setId,
        catalogueBrowse,
      }).filter((row) => row.printed !== false),
    lookupPrint: async ({ printKey, language }) =>
      lookupPrint(printKey, language),
    runMappingProbe: async () =>
      metadataProbe(lookupPrint(spec.probePrintKey ?? "")),
    mappingProbe: {
      sampleInput: spec.probePrintKey ?? spec.packId,
      context: spec.probePrintKey ? { printKey: spec.probePrintKey } : {},
    },
    testHandlers: {
      [`${spec.providerId}-search`]: {
        label: `${spec.catalogueLabel} - Recherche`,
        kind: "metadata",
        run: (query) => Promise.resolve(searchPrints(query, { limit: 10 })),
      },
      [`${spec.providerId}-printkey`]: {
        label: `${spec.catalogueLabel} - Clé de tirage`,
        kind: "metadata",
        run: (query) => Promise.resolve(lookupPrint(query)),
      },
    },
    healthCheck: createMetadataHealthCheck(
      spec.providerId,
      spec.providerLabel,
      async () => {
        const start = Date.now();
        const dbPath = index.dbPath();
        const ok = existsSync(dbPath) && Boolean(index.ensure());
        return {
          ok,
          latency: Date.now() - start,
          error: ok ? null : `Catalogue absent — ${spec.syncHint} (${dbPath})`,
          configured: true,
        };
      },
    ),
  };

  return {
    spec,
    index,
    attachCatalog: (catalog) => ({
      ...providerModule,
      catalog: {
        ...catalog,
        effectPack: catalog.effectPack ?? spec.effectPackId,
      },
    }),
    searchPrints,
    lookupPrint,
    curatedDir,
  };
}
