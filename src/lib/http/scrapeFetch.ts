import { type AxiosRequestConfig } from "axios";

import { isAbortError } from "@/lib/http/abort";
import {
  getChallengeSolver,
  isChallengePage,
} from "@/lib/http/challengeSolver";
import {
  circuitAllowsRequest,
  circuitRetryAfterMs,
  circuitStateOf,
  recordCircuitFailure,
  recordCircuitSuccess,
} from "@/lib/http/circuitBreaker";
import { hostKeyOf, waitForHostSlot } from "@/lib/http/hostLimiter";
import { isHostUnreachableError } from "@/lib/http/connectTimeout";
import { CIRCUIT_OPEN_CODE, httpGet, httpPost } from "@/lib/http/httpClient";
import { recordSyncRequest } from "@/lib/http/syncReport";
import { resolveRequestAbortSignal } from "@/lib/http/jobAbort";
import { noteHostCut } from "@/lib/http/syncResume";
import { yieldToEventLoop } from "@/lib/async";
import { solverJsonBody } from "@/lib/http/solverBody";

export type ScrapeFetchResponse = {
  status: number;
  data: unknown;
  viaFlareSolverr: boolean;
  responseUrl?: string;
};

/** True when a scrape response looks blocked (WAF, bot wall, permission page). */
export function scrapeAccessBlocked(status: number, body: unknown): boolean {
  if (status === 403 || status === 429 || status === 503) return true;
  if (isChallengePage(body)) return true;
  const text = bodyToText(body);
  return (
    /don't have permission/i.test(text) ||
    /<title[^>]*>\s*acc[eè]s refus[eé]\s*!?\s*<\/title>/i.test(text)
  );
}

function bodyToText(body: unknown): string {
  if (typeof body === "string") return body;
  if (typeof body === "object" && body !== null) {
    try {
      return JSON.stringify(body);
    } catch {
      return "";
    }
  }
  return "";
}

function parseFlareBody(body: string): unknown {
  const json = solverJsonBody(body);
  return json !== undefined ? json : body;
}

function directResponseAccepted(
  status: number,
  body: unknown,
  validateStatus: (status: number) => boolean,
): boolean {
  return validateStatus(status) && !scrapeAccessBlocked(status, body);
}

/**
 * Relevé de Sync (ADR-057) : la page demandée au solveur. Après un essai
 * direct déjà compté, une réussite le rattrape ; sans essai direct, c'est la
 * seule requête vers le site.
 */
function noteSolverOutcome(
  url: string,
  triedDirect: boolean,
  ok: boolean,
): void {
  if (ok) {
    recordSyncRequest(url, { kind: triedDirect ? "rescued" : "ok" });
  } else if (!triedDirect) {
    recordSyncRequest(url, { kind: "blocked", reason: "solveur sans page" });
  }
}

/**
 * GET with a single challenge-solver retry when direct access is blocked or
 * fails. Solving requires a configured solver (FlareSolverr par défaut,
 * `TRAWL_URL`).
 *
 * Le circuit breaker du host est consulté avant l'appel direct : un host qui
 * a répondu 403/429/503 (ou une page de challenge) ouvre son circuit, et les
 * appels suivants sont court-circuités — on tente le solver sans re-marteler
 * l'origine — jusqu'au reset exponentiel. L'état est **persisté** sous
 * `data/http/circuits/` : un restart de worker ne repart pas innocent.
 * Le direct passe par le profil `scrape` du limiteur par host (1 s entre
 * requêtes vers une même cible).
 */
export async function fetchGetWithFlareFallback(
  url: string,
  options: AxiosRequestConfig & {
    flareMaxTimeoutMs?: number;
    signal?: AbortSignal;
    skipDirect?: boolean;
    /** Reuse an identical direct GET for this long (shared client). */
    cacheTtlMs?: number;
    /** Cadence plancher vers ce host (défaut : profil `scrape`, 1 s). */
    minIntervalMs?: number;
  } = {},
): Promise<ScrapeFetchResponse> {
  const {
    flareMaxTimeoutMs,
    signal: explicitSignal,
    skipDirect,
    cacheTtlMs,
    minIntervalMs,
    ...axiosOptions
  } = options;
  const signal = resolveRequestAbortSignal(explicitSignal);
  if (signal?.aborted) {
    const reason = signal.reason;
    if (reason instanceof Error) throw reason;
    const error = new Error("Aborted");
    error.name = "AbortError";
    throw error;
  }
  const validateStatus =
    axiosOptions.validateStatus ??
    ((status: number) => status >= 200 && status < 300);

  let directStatus = 0;
  let directData: unknown = null;
  const host = hostKeyOf(url);

  const tryDirect = !skipDirect && circuitAllowsRequest(host);
  if (tryDirect) {
    try {
      const response = await httpGet(url, {
        ...axiosOptions,
        ...(cacheTtlMs ? { cacheTtlMs } : {}),
        hostProfile: "scrape",
        ...(minIntervalMs != null ? { minIntervalMs } : {}),
        validateStatus: () => true,
        challengeFallback: false,
        signal,
      });
      directStatus = response.status;
      directData = response.data;
      if (directResponseAccepted(directStatus, directData, validateStatus)) {
        recordCircuitSuccess(host);
        return {
          status: directStatus,
          data: directData,
          viaFlareSolverr: false,
          responseUrl:
            (response.request as { res?: { responseUrl?: string } })?.res
              ?.responseUrl ?? url,
        };
      }
      // Le host a répondu : un blocage ouvre le circuit, une réponse franche
      // (404…) le referme — seule la "stop" compte comme un ban.
      if (scrapeAccessBlocked(directStatus, directData)) {
        recordCircuitFailure(host);
      } else {
        recordCircuitSuccess(host);
      }
    } catch (error) {
      if (isAbortError(error)) throw error;
      // Host injoignable : le solver passe par le même réseau, inutile de lui
      // confier la page (ADR-039).
      if (directHostDown(error)) {
        return { status: 0, data: null, viaFlareSolverr: false };
      }
      // Autre silence réseau : neutre pour le breaker — un host en panne
      // n'est pas un host qui nous bannit.
    }
  }

  // Sans essai direct, la page demandée au solver prend elle-même son créneau
  // vers le host visé : c'est lui qui la reçoit.
  if (!tryDirect) {
    await waitForHostSlot(url, {
      profile: "scrape",
      ...(minIntervalMs != null ? { minIntervalMs } : {}),
      signal,
    });
  }
  const flareBody = await getChallengeSolver().fetchHtml(url, {
    maxTimeoutMs: flareMaxTimeoutMs,
    signal,
  });
  // Flare returns a large HTML string; yield before sync parse/return so
  // interactive API routes can run on the shared Next event loop.
  await yieldToEventLoop();
  const flareOk =
    flareBody != null &&
    !scrapeAccessBlocked(200, flareBody) &&
    validateStatus(200);
  noteSolverOutcome(url, tryDirect, flareOk);
  if (flareOk) {
    return {
      status: 200,
      data: parseFlareBody(flareBody),
      viaFlareSolverr: true,
      responseUrl: url,
    };
  }

  // Ni le direct ni le solver ne passent, et l'hôte nous bloque (circuit
  // ouvert) : la Sync en cours reprendra quand le circuit rouvre.
  if (circuitStateOf(host) === "open") {
    noteHostCut(host, circuitRetryAfterMs(host));
  }
  return {
    status: directStatus,
    data: directData,
    viaFlareSolverr: false,
  };
}

/**
 * Le direct n'a pas joint le host (DNS, connexion), ou son circuit de
 * joignabilité est ouvert : en profil `scrape`, seul un host injoignable
 * l'ouvre (`httpClient`).
 */
function directHostDown(error: unknown): boolean {
  return (
    isHostUnreachableError(error) ||
    (error as { code?: unknown } | null)?.code === CIRCUIT_OPEN_CODE
  );
}

/** HTML/text GET — returns body or null. */
export async function fetchTextWithFlareFallback(
  url: string,
  options: AxiosRequestConfig & {
    flareMaxTimeoutMs?: number;
    signal?: AbortSignal;
    /** Skip direct GET and go straight to the challenge solver. */
    skipDirect?: boolean;
  } = {},
): Promise<string | null> {
  const response = await fetchGetWithFlareFallback(url, {
    ...options,
    validateStatus: (status) => status >= 200 && status < 400,
  });
  if (
    response.status >= 400 ||
    scrapeAccessBlocked(response.status, response.data)
  ) {
    return null;
  }
  return typeof response.data === "string"
    ? response.data
    : bodyToText(response.data) || null;
}

export type FetchPostTextWithFlareFallbackOptions = {
  flareMaxTimeoutMs?: number;
  headers?: Record<string, string>;
  minIntervalMs?: number;
  signal?: AbortSignal;
  skipDirect?: boolean;
  timeout?: number;
};

/**
 * POST text with an explicit browser-solver fallback for read-only searches.
 * Callers must opt in only when replaying the submitted body is safe.
 */
export async function fetchPostTextWithFlareFallback(
  url: string,
  postData: string,
  options: FetchPostTextWithFlareFallbackOptions = {},
): Promise<string | null> {
  const signal = resolveRequestAbortSignal(options.signal);
  if (signal?.aborted) {
    const reason = signal.reason;
    if (reason instanceof Error) throw reason;
    const error = new Error("Aborted");
    error.name = "AbortError";
    throw error;
  }

  let directStatus = 0;
  let directData: unknown = null;
  const host = hostKeyOf(url);

  const tryDirect = !options.skipDirect && circuitAllowsRequest(host);
  if (tryDirect) {
    try {
      const response = await httpPost(url, postData, {
        headers: options.headers,
        hostProfile: "scrape",
        minIntervalMs: options.minIntervalMs,
        signal,
        timeout: options.timeout,
        validateStatus: () => true,
      });
      directStatus = response.status;
      directData = response.data;
      if (
        directResponseAccepted(
          directStatus,
          directData,
          (status) => status >= 200 && status < 400,
        )
      ) {
        recordCircuitSuccess(host);
        return typeof directData === "string"
          ? directData
          : bodyToText(directData) || null;
      }
      if (scrapeAccessBlocked(directStatus, directData)) {
        recordCircuitFailure(host);
      } else {
        recordCircuitSuccess(host);
        return null;
      }
    } catch (error) {
      if (isAbortError(error)) throw error;
      if (directHostDown(error)) return null;
    }
  }

  if (!tryDirect) {
    await waitForHostSlot(url, {
      profile: "scrape",
      ...(options.minIntervalMs != null
        ? { minIntervalMs: options.minIntervalMs }
        : {}),
      signal,
    });
  }
  const fallbackBody = await getChallengeSolver().fetchPostHtml?.(
    url,
    postData,
    {
      headers: options.headers,
      maxTimeoutMs: options.flareMaxTimeoutMs,
      signal,
    },
  );
  const fallbackOk =
    fallbackBody != null && !scrapeAccessBlocked(200, fallbackBody);
  noteSolverOutcome(url, tryDirect, fallbackOk);
  if (fallbackOk) return fallbackBody;

  if (circuitStateOf(host) === "open") {
    noteHostCut(host, circuitRetryAfterMs(host));
  }
  return directStatus > 0 && !scrapeAccessBlocked(directStatus, directData)
    ? typeof directData === "string"
      ? directData
      : bodyToText(directData) || null
    : null;
}
