import axios from "axios";

import { isAbortError, throwIfAborted } from "@/lib/http/abort";
import { fullJitter, retryWithBackoff } from "@/lib/http/retryBackoff";
import { createLog } from "@/lib/log";

const retryLog = createLog("HTTP retry");

/**
 * Plafond d'attente entre deux tentatives. Au-delà, un provider en difficulté
 * immobilise un slot de worker pour un gain nul — et un `Retry-After`
 * déraisonnable est traité comme un signal de quota, pas comme une consigne.
 */
const MAX_BACKOFF_MS = 60_000;

/**
 * Détermine si une erreur vaut la peine d'être réessayée.
 * On réessaie sur les erreurs réseau/timeout et les 5xx (transitoires),
 * mais jamais sur les 4xx (erreurs définitives : 400/401/403/404…).
 */
export function isRetryableError(err: unknown): boolean {
  // Circuit ouvert (l'hôte est coupé pour N minutes) ou job annulé : rejouer
  // ne change rien et noie les logs.
  const e = err as { code?: unknown; name?: unknown } | null;
  if (e?.code === "ECIRCUITOPEN" || e?.code === "ERR_CANCELED") return false;
  if (e?.name === "AbortError" || e?.name === "CanceledError") return false;
  if (axios.isAxiosError(err)) {
    // Pas de réponse = problème réseau / timeout → rejouable.
    if (!err.response) return true;
    const status = err.response.status;
    // En-têtes 2xx reçus puis corps coupé en route (`stream has been aborted`) :
    // une coupure de transport, aussi transitoire qu'une erreur réseau.
    if (status >= 200 && status < 300) return true;
    // 429/430 are provider quota signals (ScreenScraper) — retrying hammers the API.
    return status >= 500 && status < 600;
  }
  // Erreurs non-HTTP (ex: parsing, réseau bas niveau) → rejouables par défaut.
  return true;
}

/**
 * Délai demandé par le serveur via `Retry-After` (secondes ou date HTTP),
 * plafonné à MAX_BACKOFF_MS. `null` si absent ou illisible. L'en-tête prime
 * sur tout backoff calculé : c'est la consigne du serveur, pas une suggestion.
 */
export function retryAfterMs(err: unknown): number | null {
  if (!axios.isAxiosError(err)) return null;
  const raw = err.response?.headers?.["retry-after"];
  if (raw == null) return null;
  const value = Array.isArray(raw) ? raw[0] : String(raw);
  const seconds = Number(value);
  let ms: number;
  if (Number.isFinite(seconds)) {
    ms = seconds * 1000;
  } else {
    const at = Date.parse(value);
    if (Number.isNaN(at)) return null;
    ms = at - Date.now();
  }
  if (!(ms > 0)) return null;
  return Math.min(ms, MAX_BACKOFF_MS);
}

/** Bulk harvests (TCGdex CDN…) can retry hundreds of times — throttle the warn. */
const RETRY_WARN_WINDOW_MS = 15_000;
const retryWarnState = {
  lastAt: 0,
  suppressed: 0,
};

/** Test hook — resets the throttled retry warn counter. */
export function resetRetryWarnStateForTests(): void {
  retryWarnState.lastAt = 0;
  retryWarnState.suppressed = 0;
}

function formatRetryDetail(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const status = err.response?.status;
    if (status) return `HTTP ${status}`;
    if (err.code) return err.code;
    return err.message || "axios";
  }
  if (err instanceof Error && err.message) return err.message;
  return "error";
}

function warnRetry(retriesLeft: number, err: unknown): void {
  const now = Date.now();
  if (now - retryWarnState.lastAt < RETRY_WARN_WINDOW_MS) {
    retryWarnState.suppressed += 1;
    return;
  }
  const detail = formatRetryDetail(err);
  const extra =
    retryWarnState.suppressed > 0
      ? ` (+${retryWarnState.suppressed} similar since last warn)`
      : "";
  retryWarnState.suppressed = 0;
  retryWarnState.lastAt = now;
  retryLog.warn(`Retrying... (${retriesLeft} left): ${detail}${extra}`);
}

/**
 * `retries` is the total number of attempts, not extra ones. Three is the
 * default because every attempt holds a background worker slot through its own
 * backoff — past that, a flaky provider costs more than it returns.
 *
 * Backoff exponentiel avec full jitter (`random(0, base * 2^attempt)`, cf. AWS
 * Architecture Blog) : sans jitter, des workers synchronisés retombent sur le
 * provider en même temps et recréent le pic qui a causé l'échec.
 */
export async function retry<T>(
  fn: () => Promise<T>,
  retries = 3,
  delayMs = 300,
  signal?: AbortSignal,
): Promise<T> {
  throwIfAborted(signal);
  return retryWithBackoff(fn, {
    attempts: retries,
    signal,
    abortError: () => new DOMException("Retry aborted", "AbortError"),
    delayAfterFailure(err, attempt) {
      if (isAbortError(err) || !isRetryableError(err)) return null;
      warnRetry(retries - attempt, err);
      const jittered = fullJitter(delayMs, attempt, MAX_BACKOFF_MS);
      const floor = retryAfterMs(err);
      return floor != null ? Math.max(jittered, floor) : jittered;
    },
  });
}
