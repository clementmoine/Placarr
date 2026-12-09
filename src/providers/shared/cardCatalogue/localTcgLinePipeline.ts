/**
 * Passe d'un catalogue local : schéma sqlite (+ faces language-specific).
 *
 * Sans `seed`, le pack s'ouvre à zéro carte — un onglet vrai, pas un trou.
 * Avec `seed`, on pose d'abord les tirages attestés (titres, pas des faces
 * inventées). `seedProducts` pose le scellé à part : un wrapper n'est pas une
 * carte.
 */
import { throwIfJobAborted } from "@/lib/http/jobAbort";
import { packCardsDir } from "@/lib/packPaths";
import { relocateSetFirstCardDirs } from "./relocateSetFirstCards";
import { enrichCardsIndexArtDimensions } from "./enrichCardsIndexArtDimensions";
import {
  createLocalPrintsIndex,
  type LocalPrintsIndex,
} from "./localPrintsIndex";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

export async function runLocalTcgPipeline(input: {
  packId: string;
  curatedDir: string;
  label: string;
  seed?: (
    index: LocalPrintsIndex,
  ) =>
    | { prints: number; titles: number }
    | Promise<{ prints: number; titles: number }>;
  seedProducts?: () =>
    | { written: number; skipped: number }
    | Promise<{ written: number; skipped: number }>;
  /** Limit curated set backs when several packs share one curated tree. */
  curatedIncludeSetCodes?: readonly string[];
  /**
   * After export, record locale-specific faces for prints that already
   * have art in ≥2 of these locales (stops cross-lang recto borrowing).
   */
  writeLocaleSpecificFacesFromIndex?: {
    catalogueLocales: readonly string[];
    note?: string;
  };
}): Promise<{ cards: number; products: number }> {
  // Faces encore rangées set-first par d'anciens writers → ordre du contrat.
  const relocated = relocateSetFirstCardDirs(packCardsDir(input.packId));
  if (relocated.moved || relocated.replaced || relocated.keptCanonical) {
    rawLog.info(
      `── ${input.label} — faces set-first → lang-first : ${relocated.moved} déplacée(s), ${relocated.replaced} remplacée(s) (plus récentes), ${relocated.keptCanonical} doublon(s) plus ancien(s) écarté(s)`,
    );
  }
  const index = createLocalPrintsIndex(input.packId);
  if (input.seed) {
    const seeded = await input.seed(index);
    rawLog.info(
      `── ${input.label} — ${seeded.prints} tirage${seeded.prints === 1 ? "" : "s"}, ${seeded.titles} titre${seeded.titles === 1 ? "" : "s"}`,
    );
  }
  // Frontières d'étape : une Sync annulée s'arrête ici (ADR-003, 2026-11-23).
  throwIfJobAborted();
  const written = input.seed
    ? (index.exportIndex() ?? index.bootstrapEmpty())
    : index.bootstrapEmpty();
  rawLog.info(
    `── ${input.label} — ${written.cards} carte${written.cards === 1 ? "" : "s"} → ${written.path}`,
  );

  if (input.writeLocaleSpecificFacesFromIndex) {
    const { buildLocaleSpecificFacesFromIndex, writeLocaleSpecificFaces } =
      await import("@/lib/admin/localeSpecificFaces");
    try {
      const doc = buildLocaleSpecificFacesFromIndex(
        written.index,
        input.writeLocaleSpecificFacesFromIndex.catalogueLocales,
        input.writeLocaleSpecificFacesFromIndex.note,
      );
      const out = writeLocaleSpecificFaces(input.packId, doc);
      rawLog.info(
        `── ${input.label} — ${out.faces} recto(s) language-specific → ${out.path}`,
      );
    } catch (err) {
      rawLog.warn(
        `── ${input.label} — locale-specific-faces : ${err instanceof Error ? err.message : err}`,
      );
    }
  }

  throwIfJobAborted();
  const dims = await enrichCardsIndexArtDimensions(input.packId);
  if (dims.probed) {
    rawLog.info(
      `── ${input.label} — ${dims.probed} face${dims.probed === 1 ? "" : "s"} dimensionnée${dims.probed === 1 ? "" : "s"} (${dims.landscapePrints} paysage)`,
    );
  }

  throwIfJobAborted();
  const { ensureCuratedPackAssets } = await import(
    /* webpackIgnore: true */
    "@/providers/shared/cardCatalogue/curatedAssets"
  );
  await ensureCuratedPackAssets({
    packId: input.packId,
    curatedDir: input.curatedDir,
    options: input.curatedIncludeSetCodes
      ? { includeSetCodes: input.curatedIncludeSetCodes }
      : undefined,
  });

  let products = 0;
  throwIfJobAborted();
  if (input.seedProducts) {
    const sealed = await input.seedProducts();
    products = sealed.written;
    rawLog.info(
      `── ${input.label} — ${sealed.written} produit${sealed.written === 1 ? "" : "s"} scellé${sealed.written === 1 ? "" : "s"}`,
    );
  }
  return { cards: written.cards, products };
}

export async function runEmptyLocalTcgPipeline(input: {
  packId: string;
  curatedDir: string;
  label: string;
}): Promise<{ cards: number; products: number }> {
  return runLocalTcgPipeline(input);
}
