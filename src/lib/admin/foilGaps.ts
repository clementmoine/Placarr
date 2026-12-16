/**
 * Foil gap audit — dump/data vs ported looks / motifs (admin foil-status).
 *
 * Chaque pack qui a un rendu foil déclare son audit
 * (`catalog.hubHooks.foilGapAudit`, ADR-050) ; ici, on les réunit dans
 * l'ordre du hub. Les uniformes sans valeur se contrôlent ici pour tous les
 * packs d'effets. Aucun jeu n'est nommé.
 */
import "@/lib/foilMetaLoad.server";

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { cataloguePackServerHooks } from "@/core/catalog/cataloguePackHooksStore";
import { listEffectPacks } from "@/effects";
import { cataloguePacks } from "@/lib/admin/cataloguePackQueries";
import { effectPackDataId, foilUniformGaps } from "@/lib/admin/foilUniformGaps";
import { fileMtimeMs } from "@/lib/fs/dirs";
import { packShadersDir } from "@/lib/packPaths";
import type { FoilGapItem } from "@/types/cataloguePackHooks";

export type { FoilGapItem } from "@/types/cataloguePackHooks";

export type FoilGapsReport = {
  finishedAt: string;
  docs: string;
  actionableCount: number;
  /** Écarts à traiter à la main, puis ceux qui attendent un client du jeu. */
  items: FoilGapItem[];
  apkGated: FoilGapItem[];
  /** Mesures propres à chaque pack audité, par id de pack. */
  details: Record<string, Record<string, unknown>>;
};

function packAudits() {
  return cataloguePacks().flatMap((pack) => {
    const audit = cataloguePackServerHooks(pack.id).foilGapAudit;
    return audit ? [{ packId: pack.id, audit }] : [];
  });
}

function readDumpedFragment(dataPack: string, fragment: string): string | null {
  const file = path.join(packShadersDir(dataPack), fragment);
  return existsSync(file) ? readFileSync(file, "utf8") : null;
}

let foilGapsCache: { stamp: string; report: FoilGapsReport } | null = null;

/** Compute foil integration gaps from on-disk dump + ported registries. */
export function computeFoilGaps(): FoilGapsReport {
  const audits = packAudits();
  // Inputs that change the report — poll-friendly memo.
  const effectPacks = listEffectPacks();
  const stamp = [
    ...audits.map(({ audit }) => audit.stamp()),
    ...effectPacks.map((pack) =>
      fileMtimeMs(packShadersDir(effectPackDataId(pack))),
    ),
  ].join(":");
  if (foilGapsCache && foilGapsCache.stamp === stamp) {
    return foilGapsCache.report;
  }

  const actionable: FoilGapItem[] = foilUniformGaps(
    effectPacks,
    readDumpedFragment,
  );
  const apkGated: FoilGapItem[] = [];
  const details: FoilGapsReport["details"] = {};
  for (const { packId, audit } of audits) {
    const result = audit.run();
    for (const item of result.items) {
      (item.apkGated ? apkGated : actionable).push(item);
    }
    if (result.details) details[packId] = result.details;
  }

  const report: FoilGapsReport = {
    finishedAt: new Date().toISOString(),
    docs: "docs/foil_new_finish.md",
    actionableCount: actionable.length + apkGated.length,
    items: [...actionable, ...apkGated],
    apkGated,
    details,
  };
  foilGapsCache = { stamp, report };
  return report;
}
