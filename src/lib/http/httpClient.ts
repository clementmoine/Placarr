/**
 * Shared outbound HTTP client.
 *
 * Every provider GET should go through here so three things are uniform:
 * a request timeout (axios has none by default — a stalled scrape used to hold
 * a worker slot forever), the ambient job abort signal (cancelling an item's
 * refresh actually cancels its sockets), and de-duplication of identical
 * in-flight GETs (the same search URL is often requested by several passes at
 * once).
 *
 * Résilience par défaut (GET / HEAD, idempotents) : un rejeu sur erreur
 * transitoire (réseau, délai, 5xx — jamais 4xx ni 429, signal de quota) et un
 * circuit breaker par host d'API, ouvert après quelques échecs transitoires
 * consécutifs. Les GET retentent aussi les pages de challenge reconnues via
 * Byparr, si configuré ; le profil `scrape` garde son propre circuit.
 */
import {
  connectTimeoutAgents,
  isHostUnreachableError,
} from "@/lib/http/connectTimeout";
import { solverJsonBody } from "@/lib/http/solverBody";
import axios, {
  type AxiosError,
  type AxiosRequestConfig,
  type AxiosResponse,
} from "axios";
import { LRUCache } from "lru-cache";

import {
  circuitAllowsRequest,
  circuitRetryAfterMs,
  circuitStateOf,
  recordCircuitFailure,
  recordCircuitSuccess,
} from "@/lib/http/circuitBreaker";
import {
  getChallengeSolver,
  isChallengePage,
  isObjectStoreMissingKey,
  isChallengeSolverConfigured,
} from "@/lib/http/challengeSolver";
import {
  hostKeyOf,
  waitForHostSlot,
  type HostLimiterProfile,
} from "@/lib/http/hostLimiter";
import { resolveRequestAbortSignal } from "@/lib/http/jobAbort";
import { fullJitter, retryWithBackoff } from "@/lib/http/retryBackoff";
import { noteHostCut } from "@/lib/http/syncResume";
import { isAbortError } from "@/lib/http/abort";
import { recordSyncRequest, syncReportActive } from "@/lib/http/syncReport";
import { knownProbeAbsence, noteProbeOutcome } from "@/lib/http/probeAbsences";
import { readEnvFlag } from "@/lib/env";

/** Third-party JSON object whose members the caller narrows itself. */
export type JsonObject = { [key: string]: unknown };

/** Cap for any GET that does not ask for its own timeout. */
export const HTTP_DEFAULT_TIMEOUT_MS = 15_000;

/**
 * User-Agent déclaré quand l'appelant n'en fournit pas : on ne se fait pas
 * passer pour un navigateur quand on n'est pas en train d'imiter un
 * navigateur. À faire suivre avec `version` dans package.json. Les providers
 * de scraping qui posent leur propre UA navigateur gardent la main — cet
 * en-tête n'est posé qu'en l'absence du leur.
 */
export const HTTP_DEFAULT_USER_AGENT = "Placarr/0.1.0 (+https://github.com/)";

/**
 * Re-exported so providers can narrow errors thrown by {@link httpGet} /
 * {@link httpPost} without importing axios directly (no-restricted-imports).
 */
export function isAxiosError(error: unknown): error is AxiosError {
  return axios.isAxiosError(error);
}

const MAX_CACHE_ENTRIES = 200;

export type HttpGetOptions = AxiosRequestConfig & {
  signal?: AbortSignal;
  /**
   * Reuse an identical response for this long. Off by default — only callers
   * that know the resource is stable within a pass should opt in.
   */
  cacheTtlMs?: number;
  /** Bypass both the in-flight join and the response cache. */
  noDedup?: boolean;
  /**
   * Cadence plancher vers ce host, en ms. Défaut : le profil `api` du
   * limiteur (voir `hostLimiter`). `0` court-circuite le limiteur.
   */
  minIntervalMs?: number;
  /** Profil de cadence du limiteur par host (`api` par défaut). */
  hostProfile?: HostLimiterProfile;
  /**
   * Nombre total d'essais sur erreur transitoire (réseau, délai, 5xx).
   * Défaut {@link HTTP_DEFAULT_ATTEMPTS} ; `1` = aucun rejeu (l'appelant gère
   * déjà le sien, ou chaque seconde compte).
   */
  retries?: number;
  /**
   * Retry a detected anti-bot challenge through the configured browser solver.
   * Enabled by default for GETs; disable when the caller owns its fallback.
   */
  challengeFallback?: boolean;
  /**
   * La requête vérifie si une ressource existe (face candidate, variante
   * d'adresse) : dans le relevé de Sync (ADR-057), un 404 / 410 ou la clé
   * absente d'un stockage objet compte « absente », pas en échec ni bloquée.
   * `"fresh"` : pareil, mais l'absence n'est jamais mémorisée — la ressource
   * peut paraître d'un jour à l'autre (dossier daté d'un CDN).
   */
  probe?: boolean | "fresh";
};

/** Un rejeu par défaut : assez pour un hoquet réseau, pas de quoi immobiliser un worker. */
export const HTTP_DEFAULT_ATTEMPTS = 2;
const RETRY_BASE_DELAY_MS = 250;
/** Échecs transitoires consécutifs avant d'ouvrir le circuit d'un host d'API. */
export const API_CIRCUIT_FAILURE_THRESHOLD = 5;
export const CIRCUIT_OPEN_CODE = "ECIRCUITOPEN";

/**
 * Erreur réseau / délai / 5xx — rejouable. Lu structurellement (pas via
 * `axios.isAxiosError`) pour rester compatible avec les tests qui mockent
 * axios au strict minimum.
 */
export function isTransientHttpError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as {
    isAxiosError?: boolean;
    code?: string;
    name?: string;
    response?: { status?: number };
  };
  if (e.name === "AbortError" || e.name === "CanceledError") return false;
  if (e.code === "ERR_CANCELED" || e.code === CIRCUIT_OPEN_CODE) return false;
  if (!e.isAxiosError) return false;
  // Une page anti-bot (même servie en 503) n'est pas une panne : le host
  // répond, il demande un navigateur. Pas de rejeu, pas de circuit — le
  // fallback challenge s'en charge.
  if (isChallengePage((e.response as { data?: unknown } | undefined)?.data)) {
    return false;
  }
  const status = e.response?.status;
  if (status == null) return true;
  return status >= 500 && status < 600;
}

/**
 * `PLACARR_HTTP_RESILIENCE=off` : ni rejeu ni circuit d'API. Réservé au rejeu
 * déterministe des fixtures HTTP (`tests/helpers/httpReplay`), enregistrées
 * sans ces mécanismes — une requête non couverte y rend un 504 qui, rejoué ou
 * compté, fausserait le chemin rejoué. Jamais en production.
 */
function httpResilienceOff(): boolean {
  return !readEnvFlag("PLACARR_HTTP_RESILIENCE", true);
}

/** Rejoue `fn` sur erreur transitoire, backoff exponentiel à jitter complet. */
async function withTransientRetry<T>(
  attempts: number,
  signal: AbortSignal | undefined,
  fn: () => Promise<T>,
): Promise<T> {
  return retryWithBackoff(fn, {
    attempts: httpResilienceOff() ? 1 : attempts,
    signal,
    abortError,
    delayAfterFailure: (error, attempt) =>
      isTransientHttpError(error) && !isHostUnreachableError(error)
        ? fullJitter(RETRY_BASE_DELAY_MS, attempt)
        : null,
  });
}

/** Échecs transitoires consécutifs par host d'API (mémoire du process). */
const apiFailures = new Map<string, number>();
/** Hosts dont ce process a ouvert le circuit — seuls eux consultent le breaker. */
const apiOpened = new Set<string>();

function circuitOpenError(url: string, key: string): Error {
  const seconds = Math.ceil(circuitRetryAfterMs(key) / 1000);
  return Object.assign(
    new Error(
      `Circuit ouvert pour ${hostKeyOf(url)} (réessai dans ${seconds}s)`,
    ),
    { code: CIRCUIT_OPEN_CODE },
  );
}

/**
 * Circuit breaker des hosts d'API : rien à lire ni écrire tant que le host
 * répond ; le disque (`circuitBreaker`) n'est touché qu'à l'ouverture et à la
 * fermeture. Une réponse — même 404 — prouve que le host est vivant.
 */
async function withApiCircuit<T>(
  url: string,
  profile: HostLimiterProfile,
  fn: () => Promise<T>,
): Promise<T> {
  if (httpResilienceOff()) return fn();
  // Profil `scrape` : les blocages relèvent du circuit de `scrapeFetch` ;
  // seul un host injoignable compte ici (ADR-039).
  const countsAsDown =
    profile === "scrape" ? isHostUnreachableError : isTransientHttpError;
  const key = `api:${hostKeyOf(url)}`;
  if (apiOpened.has(key) && !circuitAllowsRequest(key)) {
    noteHostCut(hostKeyOf(url), circuitRetryAfterMs(key));
    throw circuitOpenError(url, key);
  }
  try {
    const result = await fn();
    noteApiAlive(key);
    return result;
  } catch (error) {
    if (isRateLimitedHttpError(error)) noteApiRateLimited(key, url);
    else if (countsAsDown(error)) noteApiFailure(key, url);
    else if ((error as { response?: unknown })?.response) noteApiAlive(key);
    throw error;
  }
}

/**
 * 429 : le host demande d'arrêter. Pas une panne (pas de rejeu), mais chaque
 * requête suivante aggraverait le quota — le circuit s'ouvre dès le premier,
 * quel que soit le profil, au palier suivant s'il était déjà ouvert.
 */
function isRateLimitedHttpError(error: unknown): boolean {
  const e = error as { response?: { status?: number } } | null;
  return e?.response?.status === 429;
}

function noteApiRateLimited(key: string, url: string): void {
  apiFailures.delete(key);
  apiOpened.add(key);
  openApiCircuit(key, url);
}

/**
 * Le circuit de ce host d'API est-il ouvert ? Pour qu'une boucle de masse
 * (miroir de faces) s'arrête au lieu d'enchaîner des échecs immédiats.
 */
export function apiCircuitOpen(url: string): boolean {
  if (httpResilienceOff()) return false;
  const key = `api:${hostKeyOf(url)}`;
  // Lecture seule : `circuitAllowsRequest` prendrait la sonde half-open, et
  // la vraie requête qui suit serait refusée sans jamais refermer le circuit.
  return apiOpened.has(key) && circuitStateOf(key) === "open";
}

function noteApiAlive(key: string): void {
  apiFailures.delete(key);
  if (apiOpened.delete(key)) recordCircuitSuccess(key);
}

function noteApiFailure(key: string, url: string): void {
  // Sonde half-open ratée : le circuit se rouvre au palier suivant.
  if (apiOpened.has(key)) {
    openApiCircuit(key, url);
    return;
  }
  const failures = (apiFailures.get(key) ?? 0) + 1;
  if (failures < API_CIRCUIT_FAILURE_THRESHOLD) {
    apiFailures.set(key, failures);
    return;
  }
  apiFailures.delete(key);
  apiOpened.add(key);
  openApiCircuit(key, url);
}

/**
 * Ouvre (ou rouvre) le circuit et le signale à la Sync en cours : elle se
 * remettra dans la file pour l'heure de réouverture, sans que le provider ait
 * rien à faire.
 */
function openApiCircuit(key: string, url: string): void {
  const { until } = recordCircuitFailure(key);
  noteHostCut(hostKeyOf(url), until - Date.now());
}

type InFlight = {
  promise: Promise<AxiosResponse<unknown>>;
  controller: AbortController;
  /** Callers still waiting; the socket is aborted when the last one leaves. */
  waiters: number;
};

const inFlight = new Map<string, InFlight>();
const responseCache = new LRUCache<
  string,
  { at: number; response: AxiosResponse<unknown> }
>({ max: MAX_CACHE_ENTRIES });

const stats = { requests: 0, dedupHits: 0, cacheHits: 0 };

/** Counters for tests and the runtime audit. */
export function httpClientStats(): Readonly<typeof stats> {
  return { ...stats };
}

export function resetHttpClient(): void {
  inFlight.clear();
  responseCache.clear();
  apiFailures.clear();
  apiOpened.clear();
  stats.requests = 0;
  stats.dedupHits = 0;
  stats.cacheHits = 0;
}

function abortError(reason: unknown): Error {
  if (reason instanceof Error) return reason;
  const error = new Error("Aborted");
  error.name = "AbortError";
  return error;
}

function stableStringify(value: unknown): string {
  if (value == null || typeof value !== "object") return String(value ?? "");
  const record = value as Record<string, unknown>;
  return JSON.stringify(
    Object.keys(record)
      .sort()
      .map((key) => [key, record[key]]),
  );
}

function requestKey(url: string, options: HttpGetOptions): string {
  return [
    url,
    stableStringify(options.params),
    stableStringify(options.headers),
    options.responseType ?? "",
    options.maxRedirects ?? "",
    options.challengeFallback ?? true,
  ].join("|");
}

function responseFromError<T>(error: unknown): AxiosResponse<T> | undefined {
  if (!error || typeof error !== "object") return undefined;
  const response = (error as AxiosError<T>).response;
  return response && typeof response.status === "number" ? response : undefined;
}

function parseChallengeHtml(
  body: string,
  responseType: AxiosRequestConfig["responseType"],
): { ok: true; data: unknown } | { ok: false } {
  if (responseType === "stream" || responseType === "blob")
    return { ok: false };
  if (responseType === "arraybuffer") return { ok: false };
  if (responseType === "text") return { ok: true, data: body };

  const json = solverJsonBody(body);
  if (json !== undefined) return { ok: true, data: json };
  if (responseType === "json") return { ok: false };
  return { ok: true, data: body };
}

/**
 * Replay only a detected challenge. Ordinary 403s (for example invalid API
 * credentials) and network failures retain their original HTTP semantics.
 */
async function withChallengeSolverFallback<T>(
  url: string,
  options: AxiosRequestConfig,
  signal: AbortSignal | undefined,
  enabled: boolean,
  request: () => Promise<AxiosResponse<T>>,
): Promise<AxiosResponse<T>> {
  let directResponse: AxiosResponse<T>;
  let directError: unknown;
  let failed = false;
  try {
    directResponse = await request();
  } catch (error) {
    failed = true;
    directError = error;
    const response = responseFromError<T>(error);
    if (!response) throw error;
    directResponse = response;
  }

  if (
    !enabled ||
    httpResilienceOff() ||
    options.responseType === "stream" ||
    options.responseType === "blob" ||
    !isChallengeSolverConfigured() ||
    !isChallengePage(directResponse.data)
  ) {
    if (failed) throw directError;
    return directResponse;
  }

  const validateStatus =
    options.validateStatus ??
    ((status: number) => status >= 200 && status < 300);
  if (!validateStatus(200)) {
    if (failed) throw directError;
    return directResponse;
  }

  const solver = getChallengeSolver();
  const unresolvedChallengeError = (): Error => {
    if (failed) throw directError;
    return new Error("Challenge solver did not resolve the challenge");
  };
  let fallbackData: unknown;
  if (options.responseType === "arraybuffer") {
    const image = await solver.fetchImage?.(url, { signal });
    if (!image || isChallengePage(image.buffer))
      throw unresolvedChallengeError();
    fallbackData = image.buffer;
  } else {
    const html = await solver.fetchHtml(url, { signal });
    if (html == null || isChallengePage(html)) throw unresolvedChallengeError();
    const parsed = parseChallengeHtml(html, options.responseType);
    if (!parsed.ok) throw unresolvedChallengeError();
    fallbackData = parsed.data;
  }

  return {
    ...directResponse,
    status: 200,
    statusText: "OK",
    data: fallbackData as T,
  };
}

/**
 * Join an in-flight request. Aborting one caller must not cancel the others,
 * so the shared socket is only aborted once every waiter has left.
 */
function joinInFlight(
  entry: InFlight,
  signal: AbortSignal | undefined,
): Promise<AxiosResponse<unknown>> {
  entry.waiters += 1;

  if (!signal) {
    return entry.promise.finally(() => {
      entry.waiters -= 1;
    });
  }

  return new Promise<AxiosResponse<unknown>>((resolve, reject) => {
    let settled = false;
    const leave = () => {
      if (settled) return;
      settled = true;
      entry.waiters -= 1;
      signal.removeEventListener("abort", onAbort);
    };
    const onAbort = () => {
      const reason = signal.reason;
      leave();
      if (entry.waiters <= 0) entry.controller.abort(reason);
      reject(abortError(reason));
    };

    signal.addEventListener("abort", onAbort, { once: true });
    entry.promise.then(
      (response) => {
        leave();
        resolve(response);
      },
      (error) => {
        leave();
        reject(error);
      },
    );
  });
}

/**
 * Vrai si les en-têtes portent déjà un User-Agent — objet plat ou instance
 * `AxiosHeaders`, casse indifférente. Un provider qui assume son UA navigateur
 * le garde.
 */
function hasUserAgent(headers: unknown): boolean {
  return headerValue(headers, "User-Agent") !== undefined;
}

/** Valeur d'un en-tête, casse indifférente (objet plat ou `AxiosHeaders`). */
function headerValue(headers: unknown, name: string): string | undefined {
  if (!headers || typeof headers !== "object") return undefined;
  const maybeAxiosHeaders = headers as { get?: unknown; has?: unknown };
  if (
    typeof maybeAxiosHeaders.has === "function" &&
    typeof maybeAxiosHeaders.get === "function"
  ) {
    const axiosHeaders = headers as {
      has: (name: string) => boolean;
      get: (name: string) => unknown;
    };
    return axiosHeaders.has(name)
      ? String(axiosHeaders.get(name) ?? "")
      : undefined;
  }
  const lower = name.toLowerCase();
  const entry = Object.entries(headers as Record<string, unknown>).find(
    ([key]) => key.toLowerCase() === lower,
  );
  return entry ? String(entry[1] ?? "") : undefined;
}

/**
 * Une page demandée sous un UA de navigateur porte les en-têtes Sec-Fetch
 * d'une navigation, comme un vrai navigateur : certains sites servent sinon
 * une page vide en 200 (Okkazeo, 2026-12-04). Rien pour un appel d'API, pour
 * l'UA honnête, ni par-dessus un Sec-Fetch posé par l'appelant.
 */
function withBrowserNavigationHeaders(
  headers: AxiosRequestConfig["headers"],
): AxiosRequestConfig["headers"] {
  const userAgent = headerValue(headers, "User-Agent") ?? "";
  const accept = headerValue(headers, "Accept") ?? "";
  if (
    !userAgent.startsWith("Mozilla/") ||
    !/text\/html/i.test(accept) ||
    headerValue(headers, "Sec-Fetch-Mode") !== undefined
  ) {
    return headers;
  }
  return {
    ...plainHeaders(headers),
    "Sec-Fetch-Mode": "navigate",
    "Sec-Fetch-Dest": "document",
    "Sec-Fetch-Site": "none",
    "Sec-Fetch-User": "?1",
  };
}

/**
 * Pose l'UA honnête si l'appelant n'en a pas mis un. Les en-têtes fournis sont
 * copiés (jamais mutés) ; un `AxiosHeaders` est aplati via son `toJSON` —
 * pas d'import de la classe, pour rester compatible avec les tests qui
 * mockent `axios` au strict minimum.
 */
function withDefaultUserAgent(
  headers: AxiosRequestConfig["headers"],
): AxiosRequestConfig["headers"] {
  if (hasUserAgent(headers)) return withBrowserNavigationHeaders(headers);
  return { ...plainHeaders(headers), "User-Agent": HTTP_DEFAULT_USER_AGENT };
}

/** Copie plate des en-têtes ; un `AxiosHeaders` est aplati via `toJSON`. */
function plainHeaders(
  headers: AxiosRequestConfig["headers"],
): Record<string, unknown> {
  return headers &&
    typeof (headers as { toJSON?: unknown }).toJSON === "function"
    ? (headers as { toJSON: () => Record<string, unknown> }).toJSON()
    : { ...(headers as Record<string, unknown> | undefined) };
}

/** Issue d'une réponse pour le relevé de Sync (ADR-057). */
function syncOutcomeOfResponse(status: number, data: unknown, probe = false) {
  if (
    probe &&
    (status === 404 ||
      status === 410 ||
      (status === 403 && isObjectStoreMissingKey(data)))
  ) {
    return { kind: "absent" as const };
  }
  if (status === 401 || status === 403 || status === 429 || status === 503) {
    return { kind: "blocked" as const, reason: `HTTP ${status}` };
  }
  if (status >= 400)
    return { kind: "failed" as const, reason: `HTTP ${status}` };
  if (isChallengePage(data)) {
    return { kind: "blocked" as const, reason: "page de défi" };
  }
  return { kind: "ok" as const };
}

/**
 * Compte la requête dans le relevé de la Sync en cours, s'il y en a une.
 * Une annulation n'est pas comptée : ce n'est pas une réponse du site.
 */
function trackSyncRequest<T>(
  url: string,
  request: Promise<AxiosResponse<T>>,
  probe = false,
): Promise<AxiosResponse<T>> {
  if (!syncReportActive()) return request;
  return request.then(
    (response) => {
      recordSyncRequest(
        url,
        syncOutcomeOfResponse(response.status, response.data, probe),
      );
      return response;
    },
    (error: unknown) => {
      if (!isAbortError(error)) {
        const response = responseFromError(error);
        recordSyncRequest(
          url,
          response
            ? syncOutcomeOfResponse(response.status, response.data, probe)
            : {
                kind: "failed",
                reason:
                  (error as { code?: string; message?: string })?.code ??
                  (error as { message?: string })?.message ??
                  "erreur réseau",
              },
        );
      }
      throw error;
    },
  );
}

/** Absence mémorisée d'une sonde : la même forme qu'un 404 reçu. */
function rememberedAbsenceError(url: string): Error {
  return Object.assign(new Error(`Absente (sonde mémorisée) : ${url}`), {
    isAxiosError: true,
    code: "ERR_BAD_REQUEST",
    response: {
      status: 404,
      statusText: "Not Found",
      data: "",
      headers: {},
      config: {},
    },
  });
}

/**
 * Sonde pendant une Sync : une absence connue ne repart pas sur le réseau
 * (ni comptée au relevé), une issue nouvelle est retenue (`probeAbsences`).
 */
function withProbeMemory<T>(
  url: string,
  probe: HttpGetOptions["probe"],
  send: () => Promise<AxiosResponse<T>>,
): Promise<AxiosResponse<T>> {
  if (probe !== true) return send();
  if (knownProbeAbsence(url)) {
    return Promise.reject(rememberedAbsenceError(url));
  }
  const note = (status: number, data: unknown) => {
    const kind = syncOutcomeOfResponse(status, data, true).kind;
    if (kind === "absent") noteProbeOutcome(url, true);
    else if (kind === "ok") noteProbeOutcome(url, false);
  };
  return send().then(
    (response) => {
      note(response.status, response.data);
      return response;
    },
    (error: unknown) => {
      const response = isAbortError(error) ? null : responseFromError(error);
      if (response) note(response.status, response.data);
      throw error;
    },
  );
}

/**
 * GET with a default timeout, the ambient job signal, and in-flight dedup.
 * Responses are shared between joined callers — treat them as read-only.
 */
export function httpGet<T = unknown>(
  url: string,
  options: HttpGetOptions = {},
): Promise<AxiosResponse<T>> {
  return withProbeMemory(url, options.probe, () =>
    trackSyncRequest(
      url,
      httpGetUntracked<T>(url, options),
      Boolean(options.probe),
    ),
  );
}

async function httpGetUntracked<T>(
  url: string,
  options: HttpGetOptions,
): Promise<AxiosResponse<T>> {
  const {
    cacheTtlMs = 0,
    noDedup,
    minIntervalMs,
    hostProfile,
    retries = HTTP_DEFAULT_ATTEMPTS,
    challengeFallback = true,
    signal: explicitSignal,
    probe: _probe,
    ...rest
  } = options;
  const signal = resolveRequestAbortSignal(explicitSignal);
  if (signal?.aborted) throw abortError(signal.reason);
  const profile = hostProfile ?? "api";

  const axiosOptions: AxiosRequestConfig = {
    ...rest,
    headers: withDefaultUserAgent(rest.headers),
    timeout: rest.timeout ?? HTTP_DEFAULT_TIMEOUT_MS,
    httpAgent: rest.httpAgent ?? connectTimeoutAgents.http,
    httpsAgent: rest.httpsAgent ?? connectTimeoutAgents.https,
  };

  // Chaque requête qui part réellement prend un créneau du limiteur de son
  // host — les hits cache/dedup n'attendent pas, eux.
  const waitSlot = (slotSignal?: AbortSignal) =>
    waitForHostSlot(url, {
      profile,
      minIntervalMs,
      signal: slotSignal,
    });

  // Streams have a single consumer — never share or replay them.
  const shareable = !noDedup && axiosOptions.responseType !== "stream";
  if (!shareable) {
    return withChallengeSolverFallback(
      url,
      axiosOptions,
      signal,
      challengeFallback,
      () =>
        withApiCircuit(url, profile, () =>
          withTransientRetry(retries, signal, async () => {
            stats.requests += 1;
            await waitSlot(signal);
            return axios.get<T>(url, { ...axiosOptions, signal });
          }),
        ),
    );
  }

  const key = requestKey(url, options);

  if (cacheTtlMs > 0) {
    const cached = responseCache.get(key);
    if (cached && Date.now() - cached.at <= cacheTtlMs) {
      stats.cacheHits += 1;
      return cached.response as AxiosResponse<T>;
    }
    if (cached) responseCache.delete(key);
  }

  const pending = inFlight.get(key);
  if (pending) {
    stats.dedupHits += 1;
    return (await joinInFlight(pending, signal)) as AxiosResponse<T>;
  }

  const controller = new AbortController();
  stats.requests += 1;
  const entry: InFlight = {
    controller,
    waiters: 0,
    // Rejeu et circuit dans la promesse partagée : les appelants joints
    // profitent du même rejeu au lieu d'en relancer chacun un.
    promise: withChallengeSolverFallback(
      url,
      axiosOptions,
      controller.signal,
      challengeFallback,
      () =>
        withApiCircuit(url, profile, () =>
          withTransientRetry(retries, controller.signal, () =>
            waitSlot(controller.signal).then(() => {
              // Tous les waiters sont partis pendant l'attente du créneau : ne pas
              // émettre une requête que plus personne n'écoute.
              if (controller.signal.aborted)
                throw abortError(controller.signal.reason);
              return axios.get<T>(url, {
                ...axiosOptions,
                signal: controller.signal,
              });
            }),
          ),
        ),
    )
      .then((response) => {
        if (cacheTtlMs > 0 && response.status >= 200 && response.status < 300) {
          responseCache.set(key, { at: Date.now(), response });
        }
        return response;
      })
      .finally(() => {
        inFlight.delete(key);
      }),
  };
  inFlight.set(key, entry);

  return (await joinInFlight(entry, signal)) as AxiosResponse<T>;
}

/**
 * POST with the same timeout and abort defaults as {@link httpGet}.
 * Never de-duplicated — POSTs are not idempotent.
 */
export function httpPost<T = unknown>(
  url: string,
  body?: unknown,
  options: Omit<
    HttpGetOptions,
    "cacheTtlMs" | "noDedup" | "retries" | "challengeFallback"
  > = {},
): Promise<AxiosResponse<T>> {
  return trackSyncRequest(url, httpPostUntracked<T>(url, body, options));
}

async function httpPostUntracked<T>(
  url: string,
  body: unknown,
  options: Omit<
    HttpGetOptions,
    "cacheTtlMs" | "noDedup" | "retries" | "challengeFallback"
  >,
): Promise<AxiosResponse<T>> {
  const {
    signal: explicitSignal,
    minIntervalMs,
    hostProfile,
    ...rest
  } = options;
  const signal = resolveRequestAbortSignal(explicitSignal);
  if (signal?.aborted) throw abortError(signal.reason);

  stats.requests += 1;
  const profile = hostProfile ?? "api";
  // Même circuit que les GET du host : une recherche qui alterne page et API
  // ne doit pas relancer un host injoignable par son POST.
  return withApiCircuit(url, profile, async () => {
    await waitForHostSlot(url, { profile, minIntervalMs, signal });
    return axios.post<T>(url, body, {
      ...rest,
      headers: withDefaultUserAgent(rest.headers),
      timeout: rest.timeout ?? HTTP_DEFAULT_TIMEOUT_MS,
      httpAgent: rest.httpAgent ?? connectTimeoutAgents.http,
      httpsAgent: rest.httpsAgent ?? connectTimeoutAgents.https,
      signal,
    });
  });
}

/**
 * HEAD with the same timeout and abort defaults as {@link httpGet}.
 * Never de-duplicated or cached — existence probes must hit the origin.
 */
export function httpHead(
  url: string,
  options: Omit<
    HttpGetOptions,
    "cacheTtlMs" | "noDedup" | "challengeFallback"
  > = {},
): Promise<AxiosResponse<unknown>> {
  return withProbeMemory(url, options.probe, () =>
    trackSyncRequest(
      url,
      httpHeadUntracked(url, options),
      Boolean(options.probe),
    ),
  );
}

async function httpHeadUntracked(
  url: string,
  options: Omit<HttpGetOptions, "cacheTtlMs" | "noDedup" | "challengeFallback">,
): Promise<AxiosResponse<unknown>> {
  const {
    signal: explicitSignal,
    minIntervalMs,
    hostProfile,
    retries = HTTP_DEFAULT_ATTEMPTS,
    probe: _probe,
    ...rest
  } = options;
  const signal = resolveRequestAbortSignal(explicitSignal);
  if (signal?.aborted) throw abortError(signal.reason);
  const profile = hostProfile ?? "api";

  return withApiCircuit(url, profile, () =>
    withTransientRetry(retries, signal, async () => {
      stats.requests += 1;
      await waitForHostSlot(url, { profile, minIntervalMs, signal });
      return axios.head(url, {
        ...rest,
        headers: withDefaultUserAgent(rest.headers),
        timeout: rest.timeout ?? HTTP_DEFAULT_TIMEOUT_MS,
        httpAgent: rest.httpAgent ?? connectTimeoutAgents.http,
        httpsAgent: rest.httpsAgent ?? connectTimeoutAgents.https,
        signal,
      });
    }),
  );
}
