/**
 * Naruto Mythos pack extract — Catalogue Sync / worker (in-process).
 *
 * STEPS (`--only` / `--skip` / `--offline`) : `seed` · `faces` · `products`.
 * `--titles-only` aliases `--skip faces`. Fine-grained `--skip-*` sources stay.
 */
import { selectCatalogueSteps } from "@/providers/shared/cardCatalogue/catalogueSteps";
import { runLocalTcgPipeline } from "@/providers/shared/cardCatalogue/localTcgLinePipeline";
import {
  harvestGgArchiveCards,
  harvestGgArchivePrices,
} from "@/providers/naruto/shared/gg/ggArchiveHarvest";

import { buildMythosFromLedgers } from "./pipeline/ledgers";
import {
  harvestMythosFaces,
  harvestMythosNarutomythosSite,
  harvestMythosNarutopia,
  harvestMythosScanflip,
  harvestOfficialMythosFaces,
  installMythosFaces,
  installMythosNarutomythosSiteFaces,
  installMythosNarutopiaFaces,
  installMythosOfficialStampFaces,
  installMythosScanflipFaces,
  installOfficialMythosFaces,
  readOfficialMythosChecklist,
} from "./sources/faces";
import { syncMythosGuideMasks } from "./sources/guideFoil";
import { narutoMythosLists, narutoMythosProductLists } from "./sources/lists";
import { ingestMythosSealedProducts } from "./sealed";
import { NARUTO_MYTHOS_PACK_ID, narutoMythosCuratedDir } from "./pack";
import { withTitlesOnlyAlias } from "@/providers/naruto/shared/titlesOnlyAlias";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

export const NARUTO_MYTHOS_STEPS = [
  "seed",
  "faces",
  "documents",
  "products",
] as const;
export type NarutoMythosStep = (typeof NARUTO_MYTHOS_STEPS)[number];
const NARUTO_MYTHOS_ONLINE = new Set<NarutoMythosStep>(["faces"]);

export function selectNarutoMythosSteps(
  argv: readonly string[],
): NarutoMythosStep[] {
  return selectCatalogueSteps(withTitlesOnlyAlias(argv), NARUTO_MYTHOS_STEPS, {
    online: NARUTO_MYTHOS_ONLINE,
  });
}

export async function runNarutoMythosPackPipeline(
  argv: readonly string[] = [],
): Promise<{ cards: number; products: number }> {
  const force = argv.includes("--force");
  const offline = argv.includes("--offline");
  const steps = selectNarutoMythosSteps(argv);
  rawLog.info(
    `── Naruto Mythos — étapes : ${steps.join(" → ") || "(curated only)"}`,
  );

  const skipGg = argv.includes("--skip-gg");
  const skipOfficial = argv.includes("--skip-official");
  const skipLorenzone = argv.includes("--skip-lorenzone");
  const skipScanflip = argv.includes("--skip-scanflip");
  const skipNarutopia = argv.includes("--skip-narutopia");
  const skipNarutomythosSite = argv.includes("--skip-narutomythos-site");
  const wantFaces = steps.includes("faces");

  if (!offline && !skipLorenzone) {
    if (steps.includes("seed")) await narutoMythosLists.refresh();
    if (steps.includes("products")) await narutoMythosProductLists.refresh();
  }

  if (steps.includes("seed") && !skipGg) {
    try {
      const gg = await harvestGgArchiveCards({
        packId: NARUTO_MYTHOS_PACK_ID,
        line: "mythos",
      });
      rawLog.info(
        `── narutocardgame.gg mythos — ${gg.cards} carte(s) indexées`,
      );
      const prices = await harvestGgArchivePrices({
        packId: NARUTO_MYTHOS_PACK_ID,
        line: "mythos",
      });
      rawLog.info(
        `── narutocardgame.gg mythos prices — ${prices.rows} ligne(s)`,
      );
    } catch (err) {
      rawLog.warn(
        `── narutocardgame.gg mythos — échec : ${err instanceof Error ? err.message : err}`,
      );
    }
  }

  if (steps.includes("documents")) {
    const { loadMythosCuratedDocuments } = await import("./curated/documents");
    const { harvestPackDocuments } =
      await import("@/providers/shared/documents/harvestPackDocuments");
    const docs = await harvestPackDocuments({
      packId: NARUTO_MYTHOS_PACK_ID,
      curated: loadMythosCuratedDocuments(),
      force,
    });
    rawLog.info(
      `── documents : ${docs.fetched} fetched, ${docs.skipped} skipped, ` +
        `${docs.urlOnly} url-only, ${docs.failed} failed / ${docs.total}`,
    );
    if (steps.length === 1) return { cards: 0, products: 0 };
  }

  if (wantFaces && !offline) {
    if (!skipOfficial) {
      try {
        const harvested = await harvestOfficialMythosFaces({ force });
        rawLog.info(
          `── CICABOOM official — ${harvested.cards} carte(s), ${harvested.ok} WebP, ${harvested.skip} déjà là, ${harvested.fail} manqué${harvested.fail === 1 ? "" : "s"}`,
        );
      } catch (err) {
        rawLog.warn(
          `── CICABOOM official — échec : ${err instanceof Error ? err.message : err}`,
        );
      }
    }
    if (!skipOfficial) {
      try {
        const guide = await syncMythosGuideMasks({
          prints: readOfficialMythosChecklist(),
          force,
        });
        rawLog.info(
          `── Guide officiel — ${guide.pairs} couple(s) sans foil / holo : ${guide.written} masque(s) mesuré(s), ${guide.kept} déjà là, ${guide.failed} manqué(s)`,
        );
      } catch (err) {
        rawLog.warn(
          `── Guide officiel — échec : ${err instanceof Error ? err.message : err}`,
        );
      }
    }
    if (!skipLorenzone) {
      const harvested = await harvestMythosFaces({ force });
      rawLog.info(
        `── LorenZone faces — ${harvested.ok} WebP, ${harvested.skip} déjà là, ${harvested.fail} manqué${harvested.fail === 1 ? "" : "s"}`,
      );
    }
    if (!skipNarutopia) {
      try {
        const nt = await harvestMythosNarutopia();
        rawLog.info(
          `── Narutopia mythos S1 — ${nt.cards} carte(s) → ${nt.path}`,
        );
      } catch (err) {
        rawLog.warn(
          `── Narutopia mythos S1 — échec : ${err instanceof Error ? err.message : err}`,
        );
      }
    }
    if (!skipScanflip) {
      try {
        const sf = await harvestMythosScanflip();
        rawLog.info(`── ScanFlip mythos — ${sf.cards} carte(s) → ${sf.path}`);
      } catch (err) {
        rawLog.warn(
          `── ScanFlip mythos — échec : ${err instanceof Error ? err.message : err}`,
        );
      }
    }
    if (!skipNarutomythosSite) {
      try {
        const nm = await harvestMythosNarutomythosSite();
        rawLog.info(
          `── narutomythos.com cards — ${nm.cards} carte(s) → ${nm.path}`,
        );
      } catch (err) {
        rawLog.warn(
          `── narutomythos.com cards — échec : ${err instanceof Error ? err.message : err}`,
        );
      }
    }
  }

  return runLocalTcgPipeline({
    packId: NARUTO_MYTHOS_PACK_ID,
    curatedDir: narutoMythosCuratedDir(),
    label: "Naruto Mythos",
    writeLocaleSpecificFacesFromIndex: {
      catalogueLocales: ["fr", "en"],
      note: "Mythos FR/EN portent le texte localisé — ne pas emprunter le recto cross-langue.",
    },
    seed: async (index) => {
      let prints = 0;
      let titles = 0;
      if (steps.includes("seed")) {
        const built = buildMythosFromLedgers({ index });
        prints = built.prints;
        titles = built.titles;
        if (built.skipped.length) {
          rawLog.info(
            `── Mythos — ${built.skipped.length} écartée(s) : ${built.skipped.join(", ")}`,
          );
        }
      }
      if (wantFaces) {
        if (!skipOfficial) {
          const faces = await installOfficialMythosFaces(index);
          rawLog.info(
            `── Faces — official ${faces.faces}${faces.missing.length ? `, manquant(s) ${faces.missing.length}` : ""}`,
          );
          const stamps = await installMythosOfficialStampFaces(index);
          rawLog.info(
            `── Faces — event stamps ${stamps.faces}${stamps.missing.length ? `, manquant(s) ${stamps.missing.length}` : ""}`,
          );
        }
        if (!skipLorenzone) {
          const faces = await installMythosFaces(index);
          rawLog.info(
            `── Faces — LorenZone ${faces.faces}${faces.missing.length ? `, manquant(s) ${faces.missing.length}` : ""}`,
          );
        }
        if (!skipNarutopia) {
          const faces = await installMythosNarutopiaFaces(index, { force });
          rawLog.info(
            `── Faces — Narutopia ${faces.faces} (match ${faces.matched}, skip ${faces.skipped})`,
          );
        }
        if (!skipScanflip) {
          const faces = await installMythosScanflipFaces(index, { force });
          rawLog.info(
            `── Faces — ScanFlip ${faces.faces} (match ${faces.matched}, mint ${faces.minted}, skip ${faces.skipped})`,
          );
        }
        if (!skipNarutomythosSite) {
          const faces = await installMythosNarutomythosSiteFaces(index, {
            force,
          });
          rawLog.info(
            `── Faces — narutomythos.com ${faces.faces} (match ${faces.matched}, skip ${faces.skipped})`,
          );
        }
      }
      return { prints, titles };
    },
    seedProducts: steps.includes("products")
      ? async () => ingestMythosSealedProducts()
      : undefined,
  });
}
