/**
 * Catalogue extract runner (admin API + background worker).
 *
 * In-process Node only — no `tsx` / CLI spawn. Docker prod never needs a CLI
 * entrypoint; Catalogue Sync / Extract is the product path.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { inspect } from "node:util";
import path from "node:path";

import { dataRoot } from "@/lib/runtimeData";
import type { ProviderClientOutcome } from "@/types/providerModule";
import { cataloguePackServerHooks } from "@/core/catalog/cataloguePackHooksStore";
import { catalogueExtractSkipArgs } from "@/lib/admin/catalogueExtractCheckpoint";
import { runWithJobAbortSignal } from "@/lib/http/jobAbort";
import { runWithProbeAbsences } from "@/lib/http/probeAbsences";
import { packProbeAbsencesPath } from "@/lib/packPaths";
import {
  runWithSyncReport,
  type SyncSourceReport,
} from "@/lib/http/syncReport";
import {
  CATALOGUE_EXTRACT_DBS_FACES_TIMEOUT_MS,
  CATALOGUE_EXTRACT_FULL_TIMEOUT_MS,
  CATALOGUE_EXTRACT_SCOPES,
  CATALOGUE_EXTRACT_TIMEOUT_MS,
  cataloguePacks,
  cataloguePackForExtractTarget,
  cataloguePackInfo,
  resolveCataloguePackId,
  type CatalogueExtractScope,
  type CatalogueExtractTarget,
} from "@/lib/admin/cataloguePackQueries";

/** Same vocabulary as Catalogue packs — adding a pack is enough. */
export type { CatalogueExtractScope, CatalogueExtractTarget };
export {
  CATALOGUE_EXTRACT_DBS_FACES_TIMEOUT_MS,
  CATALOGUE_EXTRACT_FULL_TIMEOUT_MS,
  CATALOGUE_EXTRACT_SCOPES,
  CATALOGUE_EXTRACT_TIMEOUT_MS,
};

/** Cibles d'extraction annoncées par les packs du hub, sans doublon. */
export function catalogueExtractTargets(): readonly CatalogueExtractTarget[] {
  return [...new Set(cataloguePacks().map((pack) => pack.extractTarget))];
}

export function normalizeCatalogueExtractTarget(
  value: unknown,
): CatalogueExtractTarget | null {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (catalogueExtractTargets().includes(raw)) {
    return raw as CatalogueExtractTarget;
  }
  return cataloguePackInfo(resolveCataloguePackId(raw))?.extractTarget ?? null;
}

export function isCatalogueExtractTarget(
  value: unknown,
): value is CatalogueExtractTarget {
  return normalizeCatalogueExtractTarget(value) != null;
}

export function catalogueExtractLabel(target: CatalogueExtractTarget): string {
  const packs = cataloguePacks().filter(
    (pack) => pack.extractTarget === target,
  );
  if (packs.length > 1) return packs[0]!.franchiseLabelEn;
  return packs[0]?.labelEn ?? target;
}

export function catalogueExtractTimeoutMs(
  target: CatalogueExtractTarget,
  scope: CatalogueExtractScope = "inventory",
): number {
  const extract = cataloguePackForExtractTarget(target)?.extract;
  if (!extract) return CATALOGUE_EXTRACT_TIMEOUT_MS;
  return extract.timeoutMsByScope?.[scope] ?? extract.timeoutMs;
}

function repoRoot(): string {
  return path.dirname(dataRoot());
}

export type CatalogueExtractPlan = {
  target: CatalogueExtractTarget;
  /** Flags passed to the in-process pack pipeline (no CLI path). */
  argv: string[];
  prelude: string[];
};

export function normalizeCatalogueExtractScope(
  value: unknown,
): CatalogueExtractScope {
  const raw = String(value ?? "")
    .trim()
    .toLowerCase();
  return (CATALOGUE_EXTRACT_SCOPES as readonly string[]).includes(raw)
    ? (raw as CatalogueExtractScope)
    : "inventory";
}

/** Lorcana in-process providers — Unity only when an APK is available. */
export async function resolveCatalogueExtractPlan(
  target: CatalogueExtractTarget,
  opts: {
    scope?: CatalogueExtractScope;
    completedSteps?: readonly string[];
    /** Skip Unity dump when auto Sync saw no new APK (capability, not a product opt-out). */
    skipUnity?: boolean;
  } = {},
): Promise<CatalogueExtractPlan> {
  const scope = opts.scope ?? "inventory";
  const pack = cataloguePackForExtractTarget(target);
  if (!pack) {
    throw new Error(`No extract pipeline for catalogue target ${target}`);
  }
  const skipArgs = catalogueExtractSkipArgs(
    opts.completedSteps,
    pack.extract.pipelineSteps,
  );
  const resumePrelude =
    skipArgs.length > 0 ? [`reprise: ${skipArgs[0]} ${skipArgs[1]}`] : [];

  // Un pack qui choisit ses fournisseurs, son client ou ses langues le dit.
  const extractPlan = cataloguePackServerHooks(pack.id).extractPlan;
  if (extractPlan) {
    const plan = await extractPlan({
      scope,
      skipArgs,
      resumePrelude,
      skipUnity: opts.skipUnity,
    });
    return { target, argv: plan.argv, prelude: plan.prelude };
  }

  return {
    target,
    argv: [...skipArgs],
    prelude: [...resumePrelude, ...(pack.extract.prelude ?? [])],
  };
}

function formatLogArgs(args: unknown[]): string {
  return args
    .map((a) =>
      typeof a === "string"
        ? a
        : inspect(a, { depth: 2, breakLength: 120, compact: true }),
    )
    .join(" ");
}

type TeeSink = { onLog: (line: string) => void; inside: boolean };

/** Puits de log du job courant, porté par le contexte async (pas global). */
const teeContext = new AsyncLocalStorage<TeeSink>();
let consolePatched = false;

/**
 * Patch unique de la console : chaque ligne part vers le puits du contexte
 * async qui l'émet. Deux Sync simultanées n'écrivent plus l'une dans le log
 * de l'autre (l'ancien patch global capturait tout le process).
 */
function ensureConsoleRouted(): void {
  if (consolePatched) return;
  consolePatched = true;
  for (const level of ["log", "info", "warn", "error"] as const) {
    const orig = console[level].bind(console);
    console[level] = (...args: unknown[]) => {
      const sink = teeContext.getStore();
      if (sink && !sink.inside) {
        sink.inside = true;
        try {
          for (const line of formatLogArgs(args).split("\n")) {
            if (line.length > 0) sink.onLog(line);
          }
        } finally {
          sink.inside = false;
        }
      }
      orig(...args);
    };
  }
}

/**
 * Tee console → log d'extract du job, stdout conservé pour le worker.
 * Le log suit le contexte async (Sync simultanées séparées). Réentrant : si
 * ``onLog`` appelle ``console.*``, la ligne ne repart pas dans le puits.
 */
export async function withConsoleTee<T>(
  onLog: (line: string) => void,
  fn: () => Promise<T>,
): Promise<T> {
  ensureConsoleRouted();
  return teeContext.run({ onLog, inside: false }, fn);
}

async function invokePackPipeline(
  target: CatalogueExtractTarget,
  argv: string[],
  signal?: AbortSignal,
): Promise<void> {
  if (signal?.aborted) throw new Error("foil extract aborted");
  // Le pack déclare son extraction (`catalog.hubHooks.runExtract`).
  const pack = cataloguePackForExtractTarget(target);
  const runExtract = pack
    ? cataloguePackServerHooks(pack.id).runExtract
    : undefined;
  if (!runExtract) throw new Error(`No in-process pipeline for ${target}`);
  await runExtract(argv, { repoRoot: repoRoot(), signal });
}

/**
 * Run the extract in-process. Honours AbortSignal (cooperative — pipelines
 * that check `signal` stop; others finish the current step).
 *
 * Always tees stdout-style logs to ``data/<pack>/logs/foil-extract.log``.
 */
/** Issue de l'étape client du jeu (ADR-026). */
export type ExtractApkFetchOutcome = ProviderClientOutcome;

/**
 * Client du jeu du pack avant l'extract — même étape que la Sync
 * (`ensurePackClient`, ADR-026).
 */
export async function maybeFetchStoreApkForExtract(
  target: CatalogueExtractTarget,
  options: {
    force?: boolean;
    signal?: AbortSignal;
    onLog?: (line: string) => void;
  } = {},
): Promise<ExtractApkFetchOutcome> {
  const pack = cataloguePackForExtractTarget(target);
  const { ensurePackClient } = await import("@/lib/admin/catalogueClient");
  return ensurePackClient(pack?.id, options);
}

/**
 * Auto jobs still refresh the full catalogue surface when the APK did not
 * move — only Unity (needs a new binary) is skipped.
 */
export type AutoExtractPolicy = {
  skipUnity: boolean;
  preferCatalogueScope: boolean;
};

export function autoExtractPolicy(
  auto: boolean,
  outcome: ExtractApkFetchOutcome,
): AutoExtractPolicy {
  if (!auto || outcome.status === "updated") {
    return {
      skipUnity: false,
      preferCatalogueScope: false,
    };
  }
  return {
    skipUnity: true,
    preferCatalogueScope: true,
  };
}

export async function runCatalogueExtractCommand(
  target: CatalogueExtractTarget,
  options: {
    signal?: AbortSignal;
    onLog?: (line: string) => void;
    timeoutMs?: number;
    logHeader?: readonly string[];
    scope?: CatalogueExtractScope;
    completedSteps?: readonly string[];
    auto?: boolean;
    forceApk?: boolean;
  } = {},
): Promise<void> {
  const { appendCatalogueExtractLogSync, beginCatalogueExtractLog } =
    await import("@/lib/admin/catalogueExtractLog");
  await beginCatalogueExtractLog(target, options.logHeader ?? []);

  const onLog = (line: string) => {
    options.onLog?.(line);
    try {
      appendCatalogueExtractLogSync(target, line);
    } catch {
      /* best-effort */
    }
  };

  const { reportClientGap } = await import("@/lib/admin/catalogueClient");
  const apkOutcome = await maybeFetchStoreApkForExtract(target, {
    force: options.forceApk,
    signal: options.signal,
    onLog,
  });
  const policy = autoExtractPolicy(options.auto === true, apkOutcome);
  if (policy.skipUnity) {
    onLog("── auto: pas de nouvel APK — catalogue réseau (sans Unity)");
  }

  const scope =
    options.scope ?? (policy.preferCatalogueScope ? "catalogue" : "inventory");
  const timeoutMs =
    options.timeoutMs ?? catalogueExtractTimeoutMs(target, scope);

  const { argv, prelude } = await resolveCatalogueExtractPlan(target, {
    scope,
    completedSteps: options.completedSteps,
    skipUnity: policy.skipUnity,
  });

  for (const line of prelude) onLog(line);
  onLog(`in-process extract ${target} ${argv.join(" ")}`.trimEnd());

  if (options.signal?.aborted) {
    throw new Error("foil extract aborted");
  }

  const abortError = new Error("foil extract aborted");
  const onAbort = () => {
    /* cooperative pipelines check signal; this rejects the outer race */
  };
  options.signal?.addEventListener("abort", onAbort);
  let syncSources: SyncSourceReport[] | null = null;

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(
          new Error(
            `foil extract timed out after ${Math.round(timeoutMs / 1000)}s`,
          ),
        );
      }, timeoutMs);
      if (typeof timer.unref === "function") timer.unref();

      const abortReject = () => {
        clearTimeout(timer);
        reject(abortError);
      };
      options.signal?.addEventListener("abort", abortReject, { once: true });

      // Le signal du job passe aussi dans l'ALS HTTP : un pipeline qui ne lit
      // pas `signal` voit quand même ses requêtes échouer à l'annulation, au
      // lieu de continuer en arrière-plan après le rejet de la course.
      // Relevé des sites interrogés pendant l'Extract (ADR-057).
      // Sondes déjà répondues absentes non redemandées (même mémoire que la Sync).
      const runPipeline = async () => {
        const packId = cataloguePackForExtractTarget(target)?.id;
        const invoke = () => {
          // Le client a été demandé avant : sa panne se dit dans ce relevé.
          if (packId) reportClientGap(packId, apkOutcome);
          return invokePackPipeline(target, argv, options.signal);
        };
        const { sources } = await runWithSyncReport(() =>
          packId
            ? runWithProbeAbsences(packProbeAbsencesPath(packId), invoke)
            : invoke(),
        );
        syncSources = sources;
      };
      void withConsoleTee(onLog, () =>
        options.signal
          ? runWithJobAbortSignal(options.signal, runPipeline)
          : runPipeline(),
      )
        .then(() => {
          clearTimeout(timer);
          options.signal?.removeEventListener("abort", abortReject);
          resolve();
        })
        .catch((error) => {
          clearTimeout(timer);
          options.signal?.removeEventListener("abort", abortReject);
          reject(error);
        });
    });

    if (options.signal?.aborted) throw abortError;
    const pack = cataloguePackForExtractTarget(target);
    if (pack) await cataloguePackServerHooks(pack.id).afterExtract?.();
    // Every TCG extract refreshes camera identify indexes (dHash + CLIP).
    // Soft-fail so extract success is preserved if embeddings can't load.
    if (pack?.id) {
      const { runDataPackCardIdentifyIndexes } =
        await import("@/providers/shared/cardCatalogue/identifyIndexesStep");
      await runDataPackCardIdentifyIndexes(pack.id, { onLog });
      // Admin Sync is foilExtract — without this stamp, auto-sync keeps the
      // pack stale for 2 days and re-enqueues catalogProviderSync forever.
      try {
        const { mkdirSync, writeFileSync } = await import("node:fs");
        const { packCatalogDb, packLogsDir } = await import("@/lib/packPaths");
        const { measureCatalogDbCorpus } =
          await import("@/providers/shared/catalogCorpus");
        const logs = packLogsDir(pack.id);
        mkdirSync(logs, { recursive: true });
        const corpus = measureCatalogDbCorpus(packCatalogDb(pack.id));
        writeFileSync(
          path.join(logs, "last-run.json"),
          `${JSON.stringify({
            finishedAt: new Date().toISOString(),
            auto: options.auto === true,
            source: "foilExtract",
            cards: corpus.cards,
            products: corpus.products,
            sets: corpus.sets,
            ...(syncSources ? { sources: syncSources } : {}),
          })}\n`,
        );
      } catch (stampError) {
        onLog(
          `── last-run stamp skipped: ${
            stampError instanceof Error
              ? stampError.message
              : String(stampError)
          }`,
        );
      }
    }
    onLog("── done");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/aborted/i.test(message)) onLog("── cancelled");
    else onLog(`── failed: ${message}`);
    throw error;
  } finally {
    options.signal?.removeEventListener("abort", onAbort);
    // Disk log is sync (appendCatalogueExtractLogSync) — no async chain to flush.
  }
}
