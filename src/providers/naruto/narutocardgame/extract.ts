/**
 * Naruto Card Game (Bandai 2027) — Catalogue Sync.
 * STEPS : `seed` · `market` (FR+JA) · `tcghub` · `guide` · `sim` · `nindo` · `fest` · `products`.
 */
import { selectCatalogueSteps } from "@/providers/shared/cardCatalogue/catalogueSteps";
import { runLocalTcgPipeline } from "@/providers/shared/cardCatalogue/localTcgLinePipeline";

import { dropEnglishFaceCopies } from "./install/englishCopies";
import { installNarutoCardgameWelcomeGallery } from "./install/fromWelcomeGallery";
import { NARUTO_CARDGAME_PACK_ID } from "./pack";
import { narutoCardgameCuratedDir } from "./curatedPaths";
import { ingestNarutoCardgameSealedProducts } from "./sealed";
import {
  ensureBandaiFestPremiumPackshot,
  installBandaiFestPremiumVol00,
} from "./sources/bandaiFestPremium";
import {
  harvestNarutoCardGuide,
  installNarutoCardGuide,
} from "./sources/narutocardguide";
import {
  harvestNarutoMarketCards,
  installNarutoMarketCards,
} from "./sources/narutomarket";
import {
  harvestNarutoMarketSim,
  installNarutoMarketSim,
} from "./sources/narutomarketSim";
import {
  harvestNarutoNindo,
  installNarutoNindo,
  pruneMisreadKakashiK039,
} from "./sources/nindo";
import {
  harvestNarutoTcgCards,
  installNarutoTcgCards,
} from "./sources/narutotcgcards";
import {
  narutoCardgameFestLists,
  narutoCardgameProductLists,
} from "./sources/lists";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

export const NARUTO_CARDGAME_STEPS = [
  "seed",
  "market",
  "tcghub",
  "guide",
  "sim",
  "nindo",
  "fest",
  "products",
] as const;
export type NarutoCardgameStep = (typeof NARUTO_CARDGAME_STEPS)[number];

/** CDN Bandai + narutomarket + hubs + nindodb + Fest. */
const NARUTO_CARDGAME_ONLINE = new Set<NarutoCardgameStep>([
  "seed",
  "market",
  "tcghub",
  "guide",
  "sim",
  "nindo",
  "fest",
]);

export function selectNarutoCardgameSteps(
  argv: readonly string[],
): NarutoCardgameStep[] {
  return selectCatalogueSteps(argv, NARUTO_CARDGAME_STEPS, {
    online: NARUTO_CARDGAME_ONLINE,
  });
}

export async function runNarutoCardgamePackPipeline(
  argv: readonly string[] = [],
): Promise<{ cards: number; products: number }> {
  const steps = selectNarutoCardgameSteps(argv);
  rawLog.info(
    `── Naruto Card Game — étapes : ${steps.join(" → ") || "(curated only)"}`,
  );

  return runLocalTcgPipeline({
    packId: NARUTO_CARDGAME_PACK_ID,
    curatedDir: narutoCardgameCuratedDir(),
    label: "Naruto Card Game",
    seed: async (index) => {
      let prints = 0;
      let titles = 0;

      if (steps.includes("seed")) {
        const installed = await installNarutoCardgameWelcomeGallery(index, {
          downloadFaces: true,
        });
        rawLog.info(
          `── Naruto Card Game gallery — ${installed.prints} prints, ${installed.titles} titres, ${installed.faces} faces`,
        );
        prints += installed.prints;
        titles += installed.titles;
      }

      if (steps.includes("market")) {
        for (const locale of ["fr", "ja"] as const) {
          const harvested = await harvestNarutoMarketCards({ locale });
          rawLog.info(
            `── narutomarket[${locale}] — listing ${harvested.listed}, détails ${harvested.details}, fetch ${harvested.fetched}`,
          );
          const market = await installNarutoMarketCards(index, {
            downloadFaces: true,
            locale,
          });
          rawLog.info(
            `── narutomarket[${locale}] — ${market.prints} prints, ${market.titles} titres, ${market.faces} faces (skip artwork ${market.skippedArtwork})`,
          );
          prints += market.prints;
          titles += market.titles;
        }
      }

      if (steps.includes("tcghub")) {
        const harvested = await harvestNarutoTcgCards({});
        rawLog.info(
          `── narutotcgcards — listing ${harvested.listed}, détails ${harvested.details}, fetch ${harvested.fetched}`,
        );
        const hub = await installNarutoTcgCards(index, {
          downloadFaces: true,
        });
        rawLog.info(
          `── narutotcgcards — ${hub.prints} prints, ${hub.titles} titres, ${hub.faces} faces (skip ${hub.skipped})`,
        );
        prints += hub.prints;
        titles += hub.titles;
      }

      if (steps.includes("guide")) {
        const harvested = await harvestNarutoCardGuide({});
        rawLog.info(
          `── narutocardguide — listing ${harvested.listed}, fetch ${harvested.fetched}`,
        );
        const guide = await installNarutoCardGuide(index, {
          downloadFaces: true,
        });
        rawLog.info(
          `── narutocardguide — ${guide.prints} prints, ${guide.titles} titres, ${guide.faces} faces (skip ${guide.skipped})`,
        );
        prints += guide.prints;
        titles += guide.titles;
      }

      if (steps.includes("sim")) {
        const harvested = await harvestNarutoMarketSim({});
        const parts = Object.entries(harvested.locales)
          .map(([loc, s]) => `${loc}:${s.listed}`)
          .join(" ");
        rawLog.info(`── narutomarket sim — ${parts}`);
        const sim = await installNarutoMarketSim(index, {
          downloadFaces: true,
        });
        rawLog.info(
          `── narutomarket sim — ${sim.prints} prints, ${sim.titles} titres, ${sim.faces} faces (skip ${sim.skipped})`,
        );
        prints += sim.prints;
        titles += sim.titles;
      }

      if (steps.includes("nindo")) {
        const harvested = await harvestNarutoNindo({});
        const parts = Object.entries(harvested.locales)
          .map(([loc, s]) => `${loc}:${s.listed}/${s.details}`)
          .join(" ");
        rawLog.info(`── nindodb — ${parts}`);
        const nindo = await installNarutoNindo(index, {
          downloadFaces: true,
        });
        rawLog.info(
          `── nindodb — ${nindo.prints} prints, ${nindo.titles} titres, ${nindo.faces} faces (skip ${nindo.skipped}, prune k039 ${nindo.pruned})`,
        );
        prints += nindo.prints;
        titles += nindo.titles;
      }

      if (steps.includes("fest")) {
        await narutoCardgameFestLists.refresh();
        const fest = await installBandaiFestPremiumVol00(index, {
          downloadFaces: true,
        });
        rawLog.info(
          `── bandai fest premium vol.00 — ${fest.prints} prints, ${fest.titles} titres JP, ${fest.faces} faces`,
        );
        prints += fest.prints;
        titles += fest.titles;
        const packshot = await ensureBandaiFestPremiumPackshot();
        if (packshot) {
          rawLog.info(`── bandai fest — packshot → ${packshot}`);
        }
      }

      const copies = dropEnglishFaceCopies(index);
      if (copies > 0) {
        rawLog.info(
          `── ${copies} visuels anglais retirés du français et du japonais`,
        );
      }

      // Toujours : K-039 mal-lu → N-009 (même si step nindo off).
      const pruned = pruneMisreadKakashiK039(index);
      if (pruned > 0) {
        rawLog.info(`── remap Kakashi — prune demo-k039 (${pruned})`);
      }

      return { prints, titles };
    },
    seedProducts: steps.includes("products")
      ? async () => {
          if (!argv.includes("--offline")) {
            await narutoCardgameProductLists.refresh();
          }
          await ensureBandaiFestPremiumPackshot();
          const sealed = ingestNarutoCardgameSealedProducts();
          rawLog.info(
            `── Naruto Card Game sealed — ${sealed.written} SKU (skip ${sealed.skipped})`,
          );
          return sealed;
        }
      : undefined,
    writeLocaleSpecificFacesFromIndex: {
      catalogueLocales: ["ja", "fr", "en"],
      note: "JA original + EN + FR — gallery Bandai, narutomarket, play#sim, guide, Fest Premium",
    },
  });
}
