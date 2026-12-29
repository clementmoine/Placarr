/**
 * Project TCG Cards staging JSON into `data/<pack>/products-index.json`.
 *
 * Staging stays the scrape cache. The index is what Catalogue reads — same
 * idea as `cards-index.json`. Packshots stay remote URLs.
 */
import { existsSync } from "node:fs";
import path from "node:path";

import { PROVIDER_MODULES } from "@/core/catalog/registry";
import { providerModuleProviding } from "@/providers/shared/packOwner";

import { resolveSealedContents } from "@/core/collect/sealedContents";
import { foilPackDataDir } from "@/lib/runtimeData";
import type {
  DbscardsProductListingRow,
  DbscardsProductPage,
  DbscardsProductPrintLink,
} from "@/providers/shared/tcgcards/parseProducts";
import {
  cardsFrShopPrintKey,
  printKeyFromBandaiCollectorRef,
} from "@/providers/shared/tcgcards/cardsFrPrintRef";
import { tcgCardsSiteForPack } from "@/providers/shared/tcgcards/sites";
import { resolveTcgCardsProductsDir } from "@/providers/shared/tcgcards/productsStagingLifecycle";

import { mergeSealedBarcodes } from "./barcodes";
import {
  emptyProductsIndex,
  sealedProductKey,
  type ProductsIndexV1,
  type SealedPrintLink,
  type SealedProductEntry,
} from "./indexFormat";
import {
  refineSealedKind,
  sealedBehaviorForKind,
  sealedContentsKnown,
  sealedKindIsOpaqueContents,
} from "./kinds";
import { resolveSealedLang } from "./lang";
import { resolveContentLayers } from "./contentLayers";
import { mergeCuratedSealedContents } from "./curatedContents";
import { backfillSealedProductSetLogos } from "./backfillLogos";
import { persistSealedProductsIndex } from "./persistProductsIndex";
import { readJsonFile } from "@/lib/fs/jsonFile";

/**
 * printKey game slug for a data pack. *cards.fr rows declare `printGame` on
 * the site table; this map covers packs outside that family (Naruto lines).
 */
const PACK_PRINT_GAME_EXTRA: Readonly<Record<string, string>> = {
  "naruto/carddass": "naruto",
  "naruto/en-ccg": "naruto",
  "dragonball/jcc": "dbsjcc",
};

export function printGameForPack(packId: string): string | null {
  const fromSite = tcgCardsSiteForPack(packId)?.printGame;
  if (fromSite) return fromSite;
  return PACK_PRINT_GAME_EXTRA[packId] ?? null;
}

/** @deprecated Prefer {@link printKeyFromBandaiCollectorRef} — same Bandai path. */
export function printKeyFromCollectorRef(
  game: string,
  ref: string | null | undefined,
): string | null {
  return printKeyFromBandaiCollectorRef(game, ref);
}

function packStagingProductsDir(packId: string, stagingFolder: string): string {
  return (
    resolveTcgCardsProductsDir(packId, stagingFolder) ??
    path.join(foilPackDataDir(packId), "staging", stagingFolder)
  );
}

function readJson(file: string): unknown | null {
  if (!existsSync(file)) return null;
  try {
    return readJsonFile(file);
  } catch {
    return null;
  }
}

function listingRows(raw: unknown): DbscardsProductListingRow[] {
  if (!raw || typeof raw !== "object") return [];
  const products = (raw as { products?: unknown }).products;
  if (!Array.isArray(products)) return [];
  return products.filter(
    (row): row is DbscardsProductListingRow =>
      !!row &&
      typeof row === "object" &&
      typeof (row as DbscardsProductListingRow).slug === "string" &&
      typeof (row as DbscardsProductListingRow).category === "string",
  );
}

function productPages(raw: unknown): DbscardsProductPage[] {
  if (!raw || typeof raw !== "object") return [];
  const products = (raw as { products?: unknown }).products;
  if (!Array.isArray(products)) return [];
  return products
    .filter(
      (row): row is DbscardsProductPage =>
        !!row &&
        typeof row === "object" &&
        typeof (row as DbscardsProductPage).slug === "string" &&
        typeof (row as DbscardsProductPage).category === "string",
    )
    .map((row) => ({
      ...row,
      containedProducts: Array.isArray(row.containedProducts)
        ? row.containedProducts
        : [],
    }));
}

/**
 * Prix boutique → centimes EUR.
 *
 * Les fiches TCG Cards portent `price` + `currency` (souvent `"4.90"` /
 * `"EUR"`). Hors euro on ignore : le conseil d'achat compare en €.
 */
export function sealedPriceCentsFromShop(input: {
  price?: string | number | null;
  currency?: string | null;
}): number | null {
  const raw = input.price;
  if (raw == null || raw === "") return null;
  const currency = (input.currency ?? "EUR").trim().toUpperCase();
  if (currency && currency !== "EUR" && currency !== "€") return null;
  const euros =
    typeof raw === "number"
      ? raw
      : Number(String(raw).trim().replace(",", "."));
  if (!Number.isFinite(euros) || euros <= 0) return null;
  return Math.round(euros * 100);
}

function mapPrints(
  packId: string,
  links: readonly DbscardsProductPrintLink[] | undefined,
  resolveCatalogueSetId?: (input: {
    setCode?: string | null;
    slug?: string | null;
    name?: string | null;
  }) => string | null,
): SealedPrintLink[] {
  const game = printGameForPack(packId);
  const out: SealedPrintLink[] = [];
  const seen = new Set<string>();
  for (const link of links ?? []) {
    const key = (link.ref ?? link.slug).toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({
      name: link.name,
      slug: link.slug,
      ref: link.ref,
      printKey: game
        ? cardsFrShopPrintKey({
            game,
            print: {
              slug: link.slug,
              ref: link.ref,
              image: link.image,
              name: link.name,
            },
            resolveCatalogueSetId,
          })
        : null,
      ...(link.image ? { image: link.image } : {}),
    });
  }
  return out;
}

export function sealedProductFromStaging(input: {
  packId: string;
  listing: Pick<
    DbscardsProductListingRow,
    "slug" | "path" | "category" | "image"
  >;
  page?: DbscardsProductPage | null;
  /** Pokémon: TCGdex wordmark index. Other packs ignore it. */
  /** Fourni par le pack qui possède ce catalogue, ou absent. */
  resolveCatalogueSetId?: (input: {
    setCode?: string | null;
    slug?: string | null;
    name?: string | null;
  }) => string | null;
  resolveSetLogo?: (input: {
    setCode?: string | null;
    slug?: string | null;
    name?: string | null;
  }) => string | null;
  /** Lorcana: official viewer set thumbs. Other packs ignore it. */
  /** Dos de l'emballage, quand une source l'a photographié. */
  imageBack?: string | null;
}): SealedProductEntry | null {
  const kind = refineSealedKind({
    category: input.listing.category,
    slug: input.listing.slug,
    name: input.page?.name ?? null,
  });
  if (!kind) return null;
  const page = input.page ?? null;
  const prints = mapPrints(
    input.packId,
    page?.containsPrints,
    input.resolveCatalogueSetId,
  );
  const preview =
    page?.containsPrintsIsPreview ?? sealedKindIsOpaqueContents(kind);
  const declaredCardCount = page?.declaredCardCount ?? null;
  const contents = resolveSealedContents({
    kind,
    name: page?.name,
    slug: input.listing.slug,
    declaredCardCount,
  });
  const behavior = sealedBehaviorForKind(kind);
  const contentsKnown = sealedContentsKnown({
    kind,
    containsPrintsIsPreview: preview,
    printCount: prints.length,
  });
  const layers = resolveContentLayers({
    kind,
    behavior,
    prints,
    contentsKnown,
    containsPrintsIsPreview: preview,
  });
  const contained = page?.containedProducts ?? [];
  const guaranteedProducts =
    contained.length > 0
      ? contained.map((row) => ({
          slug: row.slug,
          ...(row.qty > 1 ? { qty: row.qty } : {}),
        }))
      : undefined;
  const packsFromComposition =
    contained.length > 0
      ? contained.reduce((sum, row) => sum + row.qty, 0)
      : null;
  const hasProductBundle = Boolean(guaranteedProducts?.length);
  const barcodes = mergeSealedBarcodes([], page?.barcodes ?? []);
  return {
    slug: input.listing.slug,
    path: input.listing.path || page?.path || "",
    kind,
    behavior,
    category: input.listing.category,
    name: page?.name ?? null,
    image: page?.image || input.listing.image || null,
    imageBack: input.imageBack ?? null,
    // Les fiches TCG Cards ne chiffrent pas la taille du set.
    setCardCount: null,
    /*
      Le pack répond, le code partagé demande. Il y avait ici deux branches
      nommant les jeux et deux imports de providers depuis `shared/` : ajouter
      un catalogue obligeait à éditer du code commun pour lui faire une place.
    */
    setLogo:
      input.resolveSetLogo?.({
        setCode: page?.setCode,
        slug: input.listing.slug,
        name: page?.name,
      }) ?? null,
    setCode: page?.setCode ?? null,
    /*
      L'extension telle que le **catalogue** la nomme. Le `setCode` ci-dessus
      est celui de la boutique, et les deux divergent : `ROTF` contre `2`. Sans
      cette traduction, aucun produit ne se rattache à un set, donc aucun
      conseil d'achat n'est possible.
    */
    catalogueSetId:
      input.resolveCatalogueSetId?.({
        setCode: page?.setCode,
        slug: input.listing.slug,
        name: page?.name,
      }) ?? null,
    lang: resolveSealedLang({
      lang: page?.lang ?? null,
      slug: input.listing.slug,
    }),
    releaseDate: page?.releaseDate ?? null,
    priceCents: sealedPriceCentsFromShop({
      price: page?.price,
      currency: page?.currency,
    }),
    cardsPerPack: contents.cardsPerPack,
    packsContained: packsFromComposition ?? contents.packsContained,
    ...(guaranteedProducts ? { guaranteedProducts } : {}),
    guaranteedPrints: layers.guaranteedPrints,
    randomPoolScope: layers.randomPoolScope,
    randomPoolPrints: layers.randomPoolPrints,
    declaredCardCount,
    /*
      La composition atteste les sachets, pas les tuiles de cartes : celles-ci
      montrent le contenu possible du booster. Et la liste fixe d'un deck ne se
      déduit pas du booster vendu avec lui.
    */
    containsPrintsIsPreview:
      hasProductBundle && prints.length === 0 ? false : preview,
    contentsKnown:
      contentsKnown || (hasProductBundle && behavior !== "known_bundle"),
    prints,
    ...(barcodes.length ? { barcodes } : {}),
  };
}

export type IngestSealedProductsResult = {
  pack: string;
  written: number;
  skipped: number;
  file: string;
};

export async function ingestSealedProducts(
  packId: string,
): Promise<IngestSealedProductsResult | null> {
  /*
    Il y avait ici un aiguillage vers l'ingest de Naruto — du code partagé qui
    appelait un jeu précis, et refermait le graphe d'imports sur lui-même : le
    provider Naruto importe ce module, qui réimportait le provider Naruto.

    Il était **inatteignable** : on n'entre ici que par `scrapeDbscardsProducts`,
    dont l'unique appelant passe le `packId` d'un site `dbscards`. Naruto n'a pas
    d'entrée dans `sites.ts` et n'en aura pas — son scellé vient de trente
    sources moissonnées à la main, pas d'un catalogue de boutique. Son ingest
    est appelé par son propre CLI, comme il se doit.
  */
  const site = tcgCardsSiteForPack(packId);
  if (!site) return null;
  const dir = packStagingProductsDir(packId, site.stagingFolder);
  const listings = listingRows(readJson(path.join(dir, "listings.json")));
  const pages = productPages(readJson(path.join(dir, "products.json")));
  const bySlug = new Map(pages.map((page) => [page.slug, page]));
  /*
    Le module qui **possède** ce pack, s'il en est un. C'est lui qui sait où
    vivent ses logos de set ; le registre est chargé d'un bloc, donc tous les
    résolveurs sont là dès qu'un seul l'est.
  */
  /*
    Plusieurs modules peuvent partager le dataPack (Pokémon Live + TCGdex) :
    prendre le hook où il est déclaré, pas le premier du registre.
  */
  const resolveSetLogo = providerModuleProviding(
    packId,
    "resolveSetLogo",
  )?.resolveSetLogo;
  const resolveCatalogueSetId = providerModuleProviding(
    packId,
    "resolveCatalogueSetId",
  )?.resolveCatalogueSetId;

  const index: ProductsIndexV1 = emptyProductsIndex(packId);
  let skipped = 0;
  const source = listings.length
    ? listings
    : pages.map((page) => ({
        slug: page.slug,
        path: page.path,
        category: page.category,
        image: page.image,
      }));
  for (const listing of source) {
    const entry = sealedProductFromStaging({
      packId,
      listing,
      page: bySlug.get(listing.slug) ?? null,
      resolveSetLogo,
      resolveCatalogueSetId,
    });
    if (!entry) {
      skipped += 1;
      continue;
    }
    index.products[sealedProductKey(packId, entry.slug)] = entry;
  }

  index.products = mergeCuratedSealedContents(packId, index.products);
  // Ajout seulement : la boutique garde ses lignes, chaque source complète les
  // champs vides et remplace les siennes à sa propre étape.
  for (const provider of PROVIDER_MODULES) {
    const stored = provider.storedSealedProducts?.(packId) ?? {};
    for (const [key, entry] of Object.entries(stored)) {
      index.products[key] ??= { ...entry };
    }
  }
  backfillPacksBySetFromGuaranteedProducts(index.products);
  backfillSealedProductSetLogos(packId, index.products);

  const { file } = persistSealedProductsIndex(packId, index.products, {
    alreadyMerged: true,
  });
  return {
    pack: packId,
    written: Object.keys(index.products).length,
    skipped,
    file,
  };
}

/**
 * Coffret multi-set (Foudre + Flamme) : `packsBySet` from child boosters'
 * `catalogueSetId` / `setCode` once the full index exists.
 *
 * Ne pas inventer un mix figé dès que la boutique liste ≥3 sets distincts
 * (coffrets cadeau : tuiles booster marketing, pas une composition attestée).
 * Sinon le conseil d'achat traite p.ex. Picsou comme 2 sachets Archazia à 4 €.
 */
export function backfillPacksBySetFromGuaranteedProducts(
  products: Record<string, SealedProductEntry>,
): void {
  const bySlug = new Map(
    Object.values(products).map((entry) => [entry.slug, entry] as const),
  );
  for (const entry of Object.values(products)) {
    const links = entry.guaranteedProducts;
    if (!links?.length) continue;
    if (entry.packsBySet && Object.keys(entry.packsBySet).length > 0) continue;
    const packsBySet: Record<string, number> = {};
    for (const link of links) {
      const child = bySlug.get(link.slug);
      const setId =
        child?.catalogueSetId?.trim() || child?.setCode?.trim() || null;
      if (!setId) continue;
      const qty = link.qty != null && link.qty > 0 ? Math.floor(link.qty) : 1;
      packsBySet[setId] = (packsBySet[setId] ?? 0) + qty;
    }
    const distinctSets = Object.keys(packsBySet).length;
    if (distinctSets === 0) continue;
    /* Assortiment multi-chapitres non attesté (gift boxes) — laisser null. */
    if (distinctSets >= 3) continue;
    entry.packsBySet = packsBySet;
  }
}
