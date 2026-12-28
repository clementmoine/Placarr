/**
 * Scellés de l'édition européenne Panini (2007) — distincte de l'édition US
 * Inkworks (102 cartes, NS/GS EU-only, 5 cartes/pochette contre 9).
 *
 * Produits déclarés dans `sources/declared.ts`, packshots sous
 * `curated/products/{slug}/fr/`. Le conditionnement est pan-européen
 * multilingue ; `lang: "fr"` car vendu par Panini France avec étiquette
 * prix FR (1,50 € la pochette, 2,6 € l'album).
 *
 * L'index scellé du pack est une écriture unique : `ingestNinjaRanksSealedProducts`
 * regroupe les SKU Inkworks US et Panini EU dans le même `writeLocalSealedProducts`,
 * chaque SKU portant la source de son packshot (`art.paninimania.jpg`, …).
 */
import { existsSync } from "node:fs";
import path from "node:path";

import { hashNarutoCuratedJson } from "@/providers/naruto/shared/promoteNarutoDig";
import {
  writeLocalSealedProducts,
  type LocalSealedWrite,
} from "@/providers/shared/sealedProducts/localWrite";
import type { SealedKind } from "@/providers/shared/sealedProducts/kinds";

import { INKWORKS_PRODUCTS, PANINI_EU_PRODUCTS } from "./sources/declared";
import { inkworksSealedSpecs, inkworksStagingDir } from "./sources/faces";
import { NARUTO_RANKS_PACK_ID, narutoRanksCuratedDir } from "./pack";

export type PaniniEuSku = {
  slug: string;
  kind: SealedKind;
  category: string;
  name: string;
  art: string;
  back?: string;
  declaredCardCount: number | null;
  packsContained?: number | null;
  priceCents: number | null;
  attestedBy?: readonly string[];
};

export type PaniniEuProductsLedger = {
  sourceId: string;
  lang: string;
  released: string;
  setCode: string;
  skus: PaniniEuSku[];
};

/** Hôte du packshot (`art.paninimania.jpg` → `paninimania`), pour le nom stocké. */
function artHost(file: string): string {
  const match = /^(?:art|back)\.([^.]+)\./.exec(file);
  return match?.[1] ?? "panini-eu";
}

export function paniniEuSealedSpecs(
  opts: { curatedProductsDir?: string } = {},
): LocalSealedWrite[] {
  const ledger = PANINI_EU_PRODUCTS;
  const curated =
    opts.curatedProductsDir ?? path.join(narutoRanksCuratedDir(), "products");
  const lang = ledger.lang?.trim().toLowerCase();
  return ledger.skus.flatMap((sku) => {
    const artPath = path.join(curated, sku.slug, lang, sku.art);
    if (!existsSync(artPath)) return [];
    const backPath = sku.back
      ? path.join(curated, sku.slug, lang, sku.back)
      : null;
    return [
      {
        slug: sku.slug,
        kind: sku.kind,
        category: sku.category,
        name: sku.name,
        source: artHost(sku.art),
        setCode: ledger.setCode,
        catalogueSetId: ledger.setCode,
        lang: ledger.lang,
        releaseDate: ledger.released,
        declaredCardCount: sku.declaredCardCount,
        packsContained: sku.packsContained ?? null,
        priceCents: sku.priceCents,
        artPath,
        imageBackPath: backPath && existsSync(backPath) ? backPath : null,
      },
    ];
  });
}

/**
 * Tout le scellé du pack en une seule écriture d'index : Inkworks US (en)
 * + Panini EU (fr). Les SKU EN gardent la source de leur lot, les SKU EU
 * portent chacun l'hôte de leur packshot.
 */
export function ingestNinjaRanksSealedProducts(
  opts: {
    stagingDir?: string;
    curatedProductsDir?: string;
  } = {},
): {
  written: number;
  skipped: number;
  file: string;
} {
  const inkworks = inkworksSealedSpecs(opts);
  const eu = paniniEuSealedSpecs(opts);
  const stagingPath = opts.stagingDir ?? inkworksStagingDir();
  const contentHash = hashNarutoCuratedJson(INKWORKS_PRODUCTS);
  return writeLocalSealedProducts({
    packId: NARUTO_RANKS_PACK_ID,
    source: inkworks.source,
    products: [...inkworks.products, ...eu],
    purgeStaging: {
      artefactId: "sealed:inkworks",
      stagingPath,
      contentHash,
    },
  });
}
