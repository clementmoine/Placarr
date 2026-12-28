/**
 * Mythos sealed SKUs from LorenZone (Shopify) → products-index.json.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { packSealedProductsDir } from "@/lib/packPaths";
import { downloadCardFaceBytes } from "@/providers/shared/cardCatalogue/faceInstall";
import { installProviderProductsContents } from "@/providers/shared/sealedProducts/curatedContents";
import {
  writeLocalSealedProducts,
  type LocalSealedWrite,
} from "@/providers/shared/sealedProducts/localWrite";
import type { SealedKind } from "@/providers/shared/sealedProducts/kinds";

import { buildMythosKanaBorutoTbv6SealedWrite } from "./kanaMangaSealed";
import {
  NARUTO_MYTHOS_PACK_ID,
  narutoMythosCuratedDir,
  narutoMythosSourcePath,
} from "./pack";
import { LORENZONE_PRODUCTS_FILE } from "./sources/lists";
import { readJsonFileIfExists } from "@/lib/fs/jsonFile";

export type LorenzoneProductEntry = {
  slug: string;
  kind: SealedKind;
  category: string;
  name: string;
  /** Boutique SKU when LorenZone publishes one (ex. LZ-DISPLAY-NM3-FR). */
  shopSku?: string | null;
  catalogueSetId?: string | null;
  lang: string;
  releaseDate?: string | null;
  priceCents?: number | null;
  cardsPerPack?: number | null;
  packsContained?: number | null;
  declaredCardCount?: number | null;
  path: string;
  imageUrl: string;
};

export type LorenzoneProductsLedger = {
  source: string;
  url: string;
  observed: string;
  products: LorenzoneProductEntry[];
};

export function lorenzoneProductsPath(): string {
  return narutoMythosSourcePath(LORENZONE_PRODUCTS_FILE);
}

export function readLorenzoneProductsLedger(): LorenzoneProductsLedger {
  return (
    readJsonFileIfExists<LorenzoneProductsLedger>(lorenzoneProductsPath()) ?? {
      source: "",
      url: "",
      observed: "",
      products: [],
    }
  );
}

function artPath(slug: string, lang: string): string {
  // LorenZone CDN packshots are URL-recoverable → data/products (ADR-006).
  return path.join(
    packSealedProductsDir(NARUTO_MYTHOS_PACK_ID),
    slug,
    lang?.trim().toLowerCase(),
    "art.lorenzone.png",
  );
}

/** PNG header stubs (8 B) or truncated downloads must not block a re-fetch. */
function artLooksComplete(dest: string): boolean {
  if (!existsSync(dest)) return false;
  try {
    const buf = readFileSync(dest);
    return buf.byteLength > 500;
  } catch {
    return false;
  }
}

async function downloadImage(
  url: string,
  referer: string,
): Promise<Buffer | null> {
  return downloadCardFaceBytes(url, {
    referer,
    minBytes: 501,
    timeoutMs: 60_000,
  });
}

export async function harvestLorenzoneProductImages(
  opts: {
    force?: boolean;
    ledger?: LorenzoneProductsLedger;
  } = {},
): Promise<{ ok: number; skip: number; fail: number }> {
  const ledger = opts.ledger ?? readLorenzoneProductsLedger();
  let ok = 0;
  let skip = 0;
  let fail = 0;
  for (const product of ledger.products) {
    const dest = artPath(product.slug, product.lang);
    if (!opts.force && artLooksComplete(dest)) {
      skip += 1;
      continue;
    }
    const buf = await downloadImage(product.imageUrl, ledger.url);
    if (!buf) {
      fail += 1;
      continue;
    }
    mkdirSync(path.dirname(dest), { recursive: true });
    writeFileSync(dest, buf);
    ok += 1;
  }
  return { ok, skip, fail };
}

export async function ingestMythosSealedProducts(
  opts: {
    force?: boolean;
    ledger?: LorenzoneProductsLedger;
  } = {},
): Promise<{ written: number; skipped: number; file: string }> {
  const ledger = opts.ledger ?? readLorenzoneProductsLedger();
  await harvestLorenzoneProductImages({ force: opts.force, ledger });

  const products: LocalSealedWrite[] = ledger.products.flatMap((row) => {
    const dest = artPath(row.slug, row.lang);
    if (!existsSync(dest)) return [];
    const catalogueSetId = row.catalogueSetId?.trim().toLowerCase() || null;
    // Never invent a set: Set 2/3 SKUs must declare catalogueSetId explicitly.
    if (!catalogueSetId) return [];
    return [
      {
        slug: row.slug,
        kind: row.kind,
        category: row.category,
        name: row.name,
        setCode: row.shopSku ?? row.slug,
        catalogueSetId,
        lang: row.lang,
        releaseDate: row.releaseDate ?? null,
        priceCents: row.priceCents ?? null,
        cardsPerPack: row.cardsPerPack ?? null,
        packsContained: row.packsContained ?? null,
        declaredCardCount: row.declaredCardCount ?? null,
        path: row.path,
        artPath: dest,
      },
    ];
  });

  // Curated contents (Boruto TBV t.6 → guaranteed VV2 promo) before write so
  // mergeCuratedSealedContents densifies the SKU.
  installProviderProductsContents(
    NARUTO_MYTHOS_PACK_ID,
    path.join(narutoMythosCuratedDir(), "products-contents.json"),
  );

  const kana = await buildMythosKanaBorutoTbv6SealedWrite({
    force: opts.force,
  });
  if (kana.product) products.push(kana.product);

  if (!products.length) {
    return { written: 0, skipped: ledger.products.length, file: "" };
  }

  const result = writeLocalSealedProducts({
    packId: NARUTO_MYTHOS_PACK_ID,
    source: "lorenzone",
    products,
  });
  const lorenzoneAttempted = ledger.products.length;
  const lorenzoneLanded = products.filter((p) => p.source !== "kana").length;
  return {
    written: result.written,
    skipped: result.skipped + (lorenzoneAttempted - lorenzoneLanded),
    file: result.file,
  };
}
