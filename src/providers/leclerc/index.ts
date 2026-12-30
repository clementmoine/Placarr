/**
 * E.Leclerc — une ligne catalogue par opération (Marvel / Disney / Star Wars),
 * printKeys partagés `leclerc:…`.
 */
import { createEmptyLocalTcgProvider } from "@/providers/shared/cardCatalogue/createEmptyLocalTcgProvider";
import type { ProviderModule } from "@/types/providerModule";

import { loadLeclercRelations } from "./cardRelations";
import {
  LECLERC_ACTIVE_OPS,
  LECLERC_PRINT_GAME,
  type LeclercOpSpec,
} from "./pack";
import { leclercHubPack } from "./cataloguePack";
import { colekaLeclercPrices } from "./colekaPrices";
import { leclercFaceWatermarked } from "./faceWatermarks";
import {
  formatLeclercReference,
  leclercSetLabel,
  leclercSetSortKey,
} from "./printKey";

function buildOpModule(op: LeclercOpSpec) {
  const built = buildOpProvider(op);
  // Un registre de prix familial, déclaré par chaque opération (ADR-056).
  return {
    ...built,
    module: { ...built.module, colekaPrices: colekaLeclercPrices },
  };
}

function buildOpProvider(op: LeclercOpSpec) {
  const label = leclercSetLabel(op.setCode);
  return createEmptyLocalTcgProvider({
    hub: leclercHubPack(op),
    hubHooks: {
      runExtract: async (argv) => {
        const { runLeclercExtractTargetPipeline } = await import("./extract");
        await runLeclercExtractTargetPipeline(op.extractTarget, argv);
      },
    },
    lineSpec: {
      providerId: op.providerId,
      providerLabel: `E.Leclerc — ${label}`,
      catalogueLabel: label,
      factLabel: label,
      packId: op.packId,
      effectPackId: op.effectPackId,
      printGame: LECLERC_PRINT_GAME,
      cardRelations: { build: () => loadLeclercRelations(op) },
      defaultLanguage: "fr",
      catalogLifecycle: op.lifecycle,
      syncHint: `Catalogue Sync (admin) — ${label}`,
      websiteUrl: "https://www.e.leclerc/",
      archiveSites: { last: ["leclerc"] },
      notes: `Opération collector E.Leclerc « ${label} » → \`data/${op.packId}/\`. Checklist curated. Catalogue-only, pas de foil.`,
      setLabel: leclercSetLabel,
      setSortKey: leclercSetSortKey,
      formatReference: formatLeclercReference,
      faceWatermarked: (id, file) =>
        leclercFaceWatermarked(id.set, id.card, file),
    },
    runPipeline: async (argv) => {
      const { runLeclercOpPipeline } = await import(
        /* webpackIgnore: true */
        "./extract"
      );
      return runLeclercOpPipeline(op, argv);
    },
  });
}

const builtBySet = Object.fromEntries(
  LECLERC_ACTIVE_OPS.map((op) => [op.setCode, buildOpModule(op)]),
) as Record<string, ReturnType<typeof buildOpModule>>;

export const leclercModules: ProviderModule[] = LECLERC_ACTIVE_OPS.map(
  (op) => builtBySet[op.setCode]!.module,
);

export const leclercMarvel21Module = builtBySet.marvel21!.module;
export const leclercDisney25Module = builtBySet.disney25!.module;
export const leclercDisney26Module = builtBySet.disney26!.module;
