/**
 * Relevé des sources d'une Sync de catalogue (ADR-057).
 *
 * Pendant une Sync ou un Extract, chaque requête de la couche réseau est
 * comptée par site : réussie, en échec, bloquée (anti-robot), ou rattrapée par
 * le solveur. Le bilan (`last-run.json`) garde ce relevé, et l'admin montre un
 * site muet. Les packs n'ont rien à écrire : toutes leurs requêtes passent par
 * `lib/http` (ADR-008). Un échec qui n'est pas réseau (fichier absent, page
 * lue sans ligne utile) peut être déclaré par {@link reportSyncGap}.
 *
 * Diagnostic seulement : le relevé n'arrête rien et ne change pas l'issue
 * d'une Sync. Hors d'une Sync (serveur web, scan), rien n'est relevé.
 */
import { AsyncLocalStorage } from "node:async_hooks";

import { hostKeyOf } from "@/lib/http/hostLimiter";

export type SyncSourceStatus = "ok" | "partiel" | "muet";

export type SyncSourceReport = {
  /** Site (hôte de l'URL) ou nom déclaré par le pack. */
  source: string;
  requests: number;
  ok: number;
  failed: number;
  blocked: number;
  /** Pages bloquées en direct puis obtenues par le solveur anti-robot. */
  rescued: number;
  /**
   * Sondes répondues « absente » (404, clé absente d'un stockage objet) :
   * une réponse du site, ni un échec ni un blocage. Absent des anciens bilans.
   */
  absent?: number;
  lastError?: string;
  status: SyncSourceStatus;
};

export type SyncRequestOutcome =
  | { kind: "ok" }
  | { kind: "rescued" }
  /** Une sonde (`probe`) apprend que la ressource n'existe pas. */
  | { kind: "absent" }
  | { kind: "failed" | "blocked"; reason?: string };

type Tally = Omit<SyncSourceReport, "source" | "status" | "absent"> & {
  absent: number;
};
type Report = Map<string, Tally>;

/** Relevés actifs, du plus englobant au plus proche. */
const activeReports = new AsyncLocalStorage<readonly Report[]>();

export function syncReportActive(): boolean {
  return (activeReports.getStore()?.length ?? 0) > 0;
}

function record(source: string, outcome: SyncRequestOutcome): void {
  const reports = activeReports.getStore();
  if (!reports?.length || !source) return;
  for (const report of reports) {
    const tally = report.get(source) ?? {
      requests: 0,
      ok: 0,
      failed: 0,
      blocked: 0,
      rescued: 0,
      absent: 0,
    };
    if (outcome.kind === "rescued") {
      // Rattrapage d'une requête déjà comptée (bloquée) : pas une de plus.
      tally.ok += 1;
      tally.rescued += 1;
    } else {
      tally.requests += 1;
      if (outcome.kind === "ok") tally.ok += 1;
      else if (outcome.kind === "absent") tally.absent += 1;
      else {
        tally[outcome.kind] += 1;
        if (outcome.reason) tally.lastError = outcome.reason;
      }
    }
    report.set(source, tally);
  }
}

/** Compte une requête vers `url` dans les relevés de Sync en cours. */
export function recordSyncRequest(
  url: string,
  outcome: SyncRequestOutcome,
): void {
  if (!syncReportActive()) return;
  record(hostKeyOf(url), outcome);
}

/**
 * Déclare une lacune qui n'est pas réseau (fichier de staging absent, format
 * changé, page lue sans ligne utile), sous le nom de source choisi par le pack.
 */
export function reportSyncGap(source: string, reason: string): void {
  record(source.trim(), { kind: "failed", reason });
}

function statusOf(tally: Tally): SyncSourceStatus {
  if (tally.ok === 0 && tally.absent === 0) return "muet";
  const unresolved = tally.failed + tally.blocked - tally.rescued;
  return unresolved > 0 ? "partiel" : "ok";
}

function summarize(report: Report): SyncSourceReport[] {
  return [...report.entries()]
    .map(([source, { absent, ...tally }]) => ({
      source,
      ...tally,
      ...(absent > 0 ? { absent } : {}),
      status: statusOf({ ...tally, absent }),
    }))
    .sort((a, b) => a.source.localeCompare(b.source));
}

/**
 * Lance `fn` sous un relevé de Sync et rend son résultat avec le relevé des
 * sources. Un relevé imbriqué remonte aussi dans les relevés englobants.
 */
export async function runWithSyncReport<T>(
  fn: () => Promise<T>,
): Promise<{ result: T; sources: SyncSourceReport[] }> {
  const report: Report = new Map();
  const parents = activeReports.getStore() ?? [];
  const result = await activeReports.run([...parents, report], fn);
  return { result, sources: summarize(report) };
}
