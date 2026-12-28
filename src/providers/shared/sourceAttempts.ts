/**
 * Enchaîner des sources indépendantes : celle qui échoue n'arrête qu'elle-même,
 * paraît dans le relevé de Sync et dans `failures`, et la suivante tourne.
 * Une annulation passe : elle arrête bien toute la suite.
 */
import { isAbortError } from "@/lib/http/abort";
import { reportSyncGap } from "@/lib/http/syncReport";
import { createLog } from "@/lib/log";

const rawLog = createLog();

export type SourceFailure = { source: string; error: string };

export type SourceAttempts = {
  failures: SourceFailure[];
  /** Résultat de la source, ou `null` si elle a échoué. */
  attempt: <T>(source: string, run: () => T | Promise<T>) => Promise<T | null>;
};

export function createSourceAttempts(): SourceAttempts {
  const failures: SourceFailure[] = [];
  return {
    failures,
    async attempt(source, run) {
      try {
        return await run();
      } catch (err) {
        if (isAbortError(err)) throw err;
        const error = err instanceof Error ? err.message : String(err);
        failures.push({ source, error });
        reportSyncGap(source, error);
        rawLog.warn(`   ⚠ ${source} : ${error} — source passée, suite`);
        return null;
      }
    },
  };
}
