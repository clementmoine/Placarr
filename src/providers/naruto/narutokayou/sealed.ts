/**
 * Kayou sealed SKUs from kayouofficial.com series pages → products-index.json.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { packSealedProductsDir } from "@/lib/packPaths";
import { writeLocalSealedProducts } from "@/providers/shared/sealedProducts/localWrite";
import type { SealedKind } from "@/providers/shared/sealedProducts/kinds";

import { kayouOfficialIdToPrint } from "./identity";
import { NARUTO_KAYOU_PACK_ID } from "./pack";
import { parseKayouOfficialSeriesDetail } from "./parse/hosts";
import {
  readKayouOfficialCatalog,
  type KayouOfficialCatalog,
  type KayouOfficialCatalogSeries,
} from "./sources/crawl";
import { fetchText } from "./sources/fetchText";
import { downloadCardFaceBytes } from "@/providers/shared/cardCatalogue/faceInstall";

/** Série du catalogue : celle dont la plupart de ses cartes portent le numéro. */
export function kayouOfficialSeriesSetCode(series: {
  cards: readonly { idCode: string }[];
}): string | null {
  const votes = new Map<string, number>();
  for (const card of series.cards) {
    const set = kayouOfficialIdToPrint(card.idCode)?.setCode;
    if (set) votes.set(set, (votes.get(set) ?? 0) + 1);
  }
  return [...votes].sort((x, y) => y[1] - x[1])[0]?.[0] ?? null;
}

export function kayouOfficialModelSlug(model: string): string {
  return model
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function parseKayouPackagingCounts(
  packaging: string | null | undefined,
): { cardsPerPack: number | null; packsContained: number | null } {
  const text = packaging?.trim() ?? "";
  if (!text) return { cardsPerPack: null, packsContained: null };
  const cardsPerPack = Number(
    text.match(/(\d+)\s*cards?\s*(?:\/|per\s+)pack/i)?.[1] ??
      text.match(/1\/Pack\s*=\s*(\d+)\/Card/i)?.[1],
  );
  const packsContained = Number(
    text.match(/(\d+)\s*packs?\s*(?:\/|per\s+)box/i)?.[1] ??
      text.match(/1\/Box\s*=\s*(\d+)\/Pack/i)?.[1],
  );
  return {
    cardsPerPack: Number.isFinite(cardsPerPack) ? cardsPerPack : null,
    packsContained: Number.isFinite(packsContained) ? packsContained : null,
  };
}

export function kayouOfficialSealedKind(
  series: Pick<KayouOfficialCatalogSeries, "productName" | "productSpecs">,
): SealedKind {
  const label =
    `${series.productName ?? ""} ${series.productSpecs["Packaging Specs"] ?? ""}`.toLowerCase();
  if (/collector box|premium collector/.test(label)) return "coffret";
  if (/packs?\s*(?:\/|per)\s*box|packs per box|1\/box\s*=/.test(label)) {
    return "display";
  }
  return "booster";
}

export function kayouOfficialSealedDisplayName(
  series: Pick<
    KayouOfficialCatalogSeries,
    "sectionTitle" | "seriesTitle" | "seriesTypeName" | "model"
  >,
): string {
  const title =
    [series.sectionTitle, series.seriesTitle].filter(Boolean).join(" ") ||
    series.seriesTypeName;
  const model = series.model?.trim();
  return model ? `${title} (${model})` : title;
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

async function resolveHeroBoxImage(
  series: KayouOfficialCatalogSeries,
): Promise<string | null> {
  if (series.heroBoxImage?.trim()) return series.heroBoxImage.trim();
  const html = await fetchText(series.url);
  return (
    parseKayouOfficialSeriesDetail(html, series.seriesId).heroBoxImage ?? null
  );
}

function stagingPath(slug: string): string {
  // CDN packshots are URL-recoverable → data/products only (ADR-006).
  return path.join(
    packSealedProductsDir(NARUTO_KAYOU_PACK_ID),
    slug,
    "en",
    "art.kayouofficial.png",
  );
}

export async function ingestKayouOfficialSealedProducts(
  opts: { catalog?: KayouOfficialCatalog | null; force?: boolean } = {},
): Promise<{ written: number; skipped: number; file: string }> {
  const catalog = opts.catalog ?? readKayouOfficialCatalog();
  if (!catalog?.series.length) {
    return { written: 0, skipped: 0, file: "" };
  }

  const products = [];
  let skipped = 0;

  for (const series of catalog.series) {
    const model = series.model?.trim();
    if (!model) {
      skipped += 1;
      continue;
    }
    const slug = kayouOfficialModelSlug(model);
    const dest = stagingPath(slug);
    if (!opts.force && existsSync(dest)) {
      // reuse cached packshot
    } else {
      const heroBoxImage = await resolveHeroBoxImage(series);
      if (!heroBoxImage) {
        skipped += 1;
        continue;
      }
      const buf = await downloadImage(heroBoxImage, series.url);
      if (!buf) {
        skipped += 1;
        continue;
      }
      mkdirSync(path.dirname(dest), { recursive: true });
      writeFileSync(dest, buf);
    }

    const packaging = parseKayouPackagingCounts(
      series.productSpecs["Packaging Specs"],
    );
    const kind = kayouOfficialSealedKind(series);
    const release = series.productSpecs["Release Date"];
    products.push({
      slug,
      kind,
      category: series.seriesTypeDescription || "Kayou Smriti",
      name: kayouOfficialSealedDisplayName(series),
      setCode: model,
      catalogueSetId: kayouOfficialSeriesSetCode(series),
      lang: "en",
      // « TBD » n'est pas une date.
      releaseDate: release && /\d{4}/.test(release) ? release : null,
      declaredCardCount: series.cards.length,
      cardsPerPack: packaging.cardsPerPack,
      packsContained: packaging.packsContained,
      path: series.url,
      artPath: dest,
    });
  }

  if (!products.length) {
    return { written: 0, skipped, file: "" };
  }

  const result = writeLocalSealedProducts({
    packId: NARUTO_KAYOU_PACK_ID,
    source: "kayouofficial",
    products,
  });
  return {
    written: result.written,
    skipped: skipped + result.skipped,
    file: result.file,
  };
}
