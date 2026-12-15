/**
 * Foil gap audit — dump/data vs ported looks / motifs (admin foil-status).
 *
 * Chaque pack qui a un rendu foil déclare son audit
 * (`catalog.hubHooks.foilGapAudit`, ADR-050) ; ici, on les réunit dans
 * l'ordre du hub. Aucun jeu n'est nommé.
 */
import { cataloguePackServerHooks } from "@/core/catalog/cataloguePackHooksStore";
import { cataloguePacks } from "@/lib/admin/cataloguePackQueries";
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

let foilGapsCache: { stamp: string; report: FoilGapsReport } | null = null;

/** Compute foil integration gaps from on-disk dump + ported registries. */
export function computeFoilGaps(): FoilGapsReport {
  const audits = packAudits();
  // Inputs that change the report — poll-friendly memo.
  const stamp = audits.map(({ audit }) => audit.stamp()).join(":");
  if (foilGapsCache && foilGapsCache.stamp === stamp) {
    return foilGapsCache.report;
  }

  const actionable: FoilGapItem[] = [];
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
