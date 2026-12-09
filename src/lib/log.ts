import { readEnv } from "@/lib/env";

/**
 * Journal commun : un niveau, un contexte, une ligne.
 *
 * Il écrit par `console` et non directement sur la sortie standard : pendant
 * un Extract, `lib/admin/catalogueExtractRunner.ts` remplace `console.*` pour
 * recopier chaque ligne dans le journal du job affiché dans l'admin, et les
 * tests espionnent `console`. Il marche aussi côté navigateur.
 *
 * Le niveau minimal vient de `LOG_LEVEL` (debug, info, warn, error ; défaut
 * info), relu à chaque appel pour suivre un changement sans redémarrer.
 *
 * ```ts
 * const log = createLog("Prices");
 * log.warn("Cote illisible", error); // → console.warn("[Prices] Cote illisible", error)
 * log.child("Source").info("…");     // → "[Prices:Source] …"
 * ```
 */

export type LogLevel = "debug" | "info" | "warn" | "error";

const LEVEL_RANK: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const DEFAULT_LEVEL: LogLevel = "info";

function isLogLevel(value: string): value is LogLevel {
  return value in LEVEL_RANK;
}

/** Niveau minimal journalisé, d'après `LOG_LEVEL`. */
export function logLevelThreshold(): LogLevel {
  const raw = readEnv("LOG_LEVEL")?.toLowerCase();
  return raw && isLogLevel(raw) ? raw : DEFAULT_LEVEL;
}

export type Log = {
  debug: (message: string, ...details: unknown[]) => void;
  info: (message: string, ...details: unknown[]) => void;
  warn: (message: string, ...details: unknown[]) => void;
  error: (message: string, ...details: unknown[]) => void;
  /** Journal d'un sous-contexte : `[Parent:enfant]`. */
  child: (scope: string) => Log;
};

/**
 * Journal d'un contexte (`[scope] message`). Sans contexte, la ligne sort
 * telle quelle (lignes déjà préfixées par un outil).
 */
export function createLog(scope?: string): Log {
  const prefix = scope ? `[${scope}] ` : "";
  const write =
    (level: LogLevel) =>
    (message: string, ...details: unknown[]) => {
      if (LEVEL_RANK[level] < LEVEL_RANK[logLevelThreshold()]) return;
      console[level](`${prefix}${message}`, ...details);
    };
  return {
    debug: write("debug"),
    info: write("info"),
    warn: write("warn"),
    error: write("error"),
    child: (child) => createLog(scope ? `${scope}:${child}` : child),
  };
}
