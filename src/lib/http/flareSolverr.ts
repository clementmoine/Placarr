import axios from "axios";

import { AsyncQueue } from "@/lib/async";
import { isAbortError } from "@/lib/http/abort";
import { challengeSolverUrl } from "@/lib/http/challengeSolverUrl";
import { isImpervaBlockPage } from "@/lib/http/impervaBlockPage";
import { resolveRequestAbortSignal } from "@/lib/http/jobAbort";
import { looksLikeImageBuffer } from "@/core/enrich/media/imageBuffer";
import { CHROME_USER_AGENT } from "@/lib/http/userAgents";

export type FlareSolverrCookies = {
  cookie: string;
  userAgent: string;
};

export type FlareSolverrDownloadedImage = {
  url: string;
  buffer: Buffer;
  contentType?: string;
};

/**
 * Challenge browser sidecar Trawl (FlareSolverr-compatible /v1). Trawl
 * ouvre une page par requête : 6 requêtes parallèles y passent en 17 s contre
 * ~42 s en série (mesuré le 2026-12-04). Le nombre d'appels simultanés reste
 * borné (`TRAWL_CONCURRENCY`, défaut 3) pour que le fan-out d'un enrichissement
 * ne noie ni le navigateur ni la boucle d'événements.
 */
const DEFAULT_TRAWL_CONCURRENCY = 3;

export function byparrConcurrency(
  env: Record<string, string | undefined> = process.env,
): number {
  const parsed = Number.parseInt(
    env.TRAWL_CONCURRENCY ?? env.BYPARR_CONCURRENCY ?? "",
    10,
  );
  return Number.isFinite(parsed) && parsed > 0
    ? parsed
    : DEFAULT_TRAWL_CONCURRENCY;
}

let flareQueueState: { size: number; queue: AsyncQueue } | null = null;

function flareQueue(): AsyncQueue {
  const size = byparrConcurrency();
  if (flareQueueState?.size !== size) {
    flareQueueState = { size, queue: new AsyncQueue(size) };
  }
  return flareQueueState.queue;
}

function envMs(name: string, fallback: number): number {
  const parsed = Number(process.env[name]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function envMsOptional(name: string): number | null {
  const parsed = Number(process.env[name]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/** Per-challenge solve budget handed to the sidecar itself. */
function flareMaxTimeoutMs(): number {
  return (
    envMsOptional("TRAWL_MAX_TIMEOUT_MS") ??
    envMsOptional("BYPARR_MAX_TIMEOUT_MS") ??
    envMs("FLARESOLVERR_MAX_TIMEOUT_MS", 30_000)
  );
}

/**
 * How long a caller may sit in the queue before giving up. A deep queue used
 * to add its whole depth to an item's refresh before the solve even started. The solve timeout each caller asks
 * for is unchanged — this only bounds the waiting.
 */
function flareMaxQueueWaitMs(): number {
  return (
    envMsOptional("TRAWL_MAX_QUEUE_WAIT_MS") ??
    envMsOptional("BYPARR_MAX_QUEUE_WAIT_MS") ??
    envMs("FLARESOLVERR_MAX_QUEUE_WAIT_MS", 45_000)
  );
}

let lastQueueWaitLogAt = 0;

function logQueueWaitSkip(waitedMs: number): void {
  const now = Date.now();
  if (now - lastQueueWaitLogAt < 60_000) return;
  lastQueueWaitLogAt = now;
  console.warn(
    `[Trawl] Skipped a request after ${Math.round(waitedMs / 1000)}s of queue wait (cap ${Math.round(flareMaxQueueWaitMs() / 1000)}s) — lower WORKER_CONCURRENCY or raise TRAWL_MAX_QUEUE_WAIT_MS`,
  );
}

/** Rolling outcome counters for operator logs (watch queue wait pressure). */
const flareStats = {
  attempts: 0,
  ok: 0,
  fail: 0,
  lastLogAt: 0,
};

function recordFlareOutcome(ok: boolean): void {
  flareStats.attempts += 1;
  if (ok) flareStats.ok += 1;
  else flareStats.fail += 1;
  const now = Date.now();
  if (flareStats.attempts % 10 !== 0 && now - flareStats.lastLogAt < 60_000) {
    return;
  }
  flareStats.lastLogAt = now;
  console.info(
    `[Trawl] outcomes attempts=${flareStats.attempts} ok=${flareStats.ok} fail=${flareStats.fail} (queue pressure → lower WORKER_CONCURRENCY or TRAWL_CONCURRENCY if fail climbs)`,
  );
}

function flareSolverrBaseUrl(): string | null {
  return challengeSolverUrl();
}

/**
 * Take a Flare slot. Callers that waited longer than the queue cap
 * never reach the browser — `onQueueWaitExceeded` answers for them.
 */
function runFlareExclusive<T>(
  fn: () => Promise<T>,
  onQueueWaitExceeded: () => T,
): Promise<T> {
  const queuedAt = Date.now();
  return flareQueue().run(async () => {
    const signal = resolveRequestAbortSignal();
    if (signal?.aborted) {
      const reason = signal.reason;
      if (reason instanceof Error) throw reason;
      const error = new Error("Aborted");
      error.name = "AbortError";
      throw error;
    }

    const waitedMs = Date.now() - queuedAt;
    if (waitedMs >= flareMaxQueueWaitMs()) {
      logQueueWaitSkip(waitedMs);
      recordFlareOutcome(false);
      return onQueueWaitExceeded();
    }
    return fn();
  });
}

export async function flareSolverrCookiesFor(
  referer: string,
  maxTimeoutMs = flareMaxTimeoutMs(),
  signal?: AbortSignal,
): Promise<FlareSolverrCookies | null> {
  const baseUrl = flareSolverrBaseUrl();
  if (!baseUrl) return null;

  return runFlareExclusive(
    async () => {
      try {
        const response = await axios.post(
          `${baseUrl}/v1`,
          {
            cmd: "request.get",
            url: referer,
            maxTimeout: maxTimeoutMs,
          },
          { timeout: maxTimeoutMs + 5_000, validateStatus: () => true, signal },
        );
        if (response.data?.status !== "ok") {
          recordFlareOutcome(false);
          return null;
        }
        const solution = response.data.solution;
        const cookie = (solution?.cookies || [])
          .map(
            (entry: { name: string; value: string }) =>
              `${entry.name}=${entry.value}`,
          )
          .join("; ");
        if (!cookie) {
          recordFlareOutcome(false);
          return null;
        }
        recordFlareOutcome(true);
        return {
          cookie,
          userAgent: solution?.userAgent || CHROME_USER_AGENT,
        };
      } catch (error) {
        if (isAbortError(error)) throw error;
        recordFlareOutcome(false);
        return null;
      }
    },
    () => null,
  );
}

/**
 * Uses FlareSolverr's browser fetch (download + downloadUrls) to bypass TLS
 * fingerprinting on protected CDN assets such as Booknode /full/ JPEGs.
 */
export async function flareSolverrDownloadImages(
  referer: string,
  imageUrls: string[],
  maxTimeoutMs = flareMaxTimeoutMs(),
  signal?: AbortSignal,
): Promise<FlareSolverrDownloadedImage[]> {
  const baseUrl = flareSolverrBaseUrl();
  if (!baseUrl || imageUrls.length === 0) return [];

  return runFlareExclusive(
    async () => {
      try {
        const response = await axios.post(
          `${baseUrl}/v1`,
          {
            cmd: "request.get",
            url: referer,
            maxTimeout: maxTimeoutMs,
            download: true,
            downloadUrls: imageUrls,
          },
          { timeout: maxTimeoutMs + 5_000, validateStatus: () => true, signal },
        );
        if (response.data?.status !== "ok") {
          recordFlareOutcome(false);
          return [];
        }

        const downloads = response.data?.solution?.download;
        if (!Array.isArray(downloads)) {
          recordFlareOutcome(false);
          return [];
        }

        const results: FlareSolverrDownloadedImage[] = [];
        for (const entry of downloads) {
          const entryUrl = typeof entry?.url === "string" ? entry.url : "";
          const encoded =
            typeof entry?.encoded_data === "string" ? entry.encoded_data : "";
          if (!entryUrl || !encoded) continue;

          const buffer = Buffer.from(encoded, "base64");
          const contentType =
            typeof entry?.mime_type === "string" ? entry.mime_type : undefined;
          if (!looksLikeImageBuffer(buffer, contentType)) continue;

          results.push({ url: entryUrl, buffer, contentType });
        }
        recordFlareOutcome(results.length > 0);
        return results;
      } catch (error) {
        if (isAbortError(error)) throw error;
        recordFlareOutcome(false);
        return [];
      }
    },
    () => [],
  );
}

export type FlareSolverrRequestGetOptions = {
  maxTimeoutMs?: number;
  waitInSeconds?: number;
  session?: string;
  signal?: AbortSignal;
};

export type FlareSolverrRequestPostOptions = {
  headers?: Record<string, string>;
  maxTimeoutMs?: number;
  signal?: AbortSignal;
};

/**
 * Une page navigateur coûte 4 à 8 s : un GET identique en vol est partagé et
 * une page réussie resservie quelques minutes (passe métadonnées puis passe
 * prix d'un même objet). Lecture seule, bornée en nombre ; un échec n'est
 * jamais retenu.
 */
const FLARE_RESPONSE_MEMO_TTL_MS = 10 * 60 * 1000;
const FLARE_RESPONSE_MEMO_MAX = 100;
const flareResponseMemo = new Map<string, { at: number; html: string }>();
const flareResponsesInFlight = new Map<string, Promise<string | null>>();

export function resetFlareResponseMemoForTests(): void {
  flareResponseMemo.clear();
  flareResponsesInFlight.clear();
}

function flareResponseMemoKey(
  url: string,
  options: FlareSolverrRequestGetOptions,
): string {
  return [url, options.waitInSeconds ?? "", options.session ?? ""].join(
    "\u0000",
  );
}

function rememberFlareResponse(key: string, html: string): void {
  flareResponseMemo.delete(key);
  flareResponseMemo.set(key, { at: Date.now(), html });
  while (flareResponseMemo.size > FLARE_RESPONSE_MEMO_MAX) {
    const oldest = flareResponseMemo.keys().next().value;
    if (oldest == null) break;
    flareResponseMemo.delete(oldest);
  }
}

export async function flareSolverrRequestGet(
  url: string,
  options: FlareSolverrRequestGetOptions = {},
): Promise<string | null> {
  const key = flareResponseMemoKey(url, options);
  const remembered = flareResponseMemo.get(key);
  if (remembered && Date.now() - remembered.at < FLARE_RESPONSE_MEMO_TTL_MS) {
    return remembered.html;
  }
  const inFlight = flareResponsesInFlight.get(key);
  if (inFlight) {
    try {
      return await inFlight;
    } catch (error) {
      // Annulée pour l'appelant qui l'a lancée, pas pour celui-ci.
      if (
        !isAbortError(error) ||
        resolveRequestAbortSignal(options.signal)?.aborted
      ) {
        throw error;
      }
      return flareSolverrRequestGet(url, options);
    }
  }

  const request = flareSolverrRequestGetUncached(url, options).then((html) => {
    if (html != null) rememberFlareResponse(key, html);
    return html;
  });
  flareResponsesInFlight.set(key, request);
  try {
    return await request;
  } finally {
    flareResponsesInFlight.delete(key);
  }
}

async function flareSolverrRequestGetUncached(
  url: string,
  options: FlareSolverrRequestGetOptions,
): Promise<string | null> {
  const baseUrl = flareSolverrBaseUrl();
  if (!baseUrl) return null;

  const maxTimeoutMs = options.maxTimeoutMs ?? flareMaxTimeoutMs();
  const signal = resolveRequestAbortSignal(options.signal);
  if (signal?.aborted) {
    const reason = signal.reason;
    if (reason instanceof Error) throw reason;
    const error = new Error("Aborted");
    error.name = "AbortError";
    throw error;
  }
  const body: Record<string, unknown> = {
    cmd: "request.get",
    url,
    // On ne lit que le HTML : images, médias et polices coûtent le CPU du
    // navigateur partagé (goulot mesuré le 2026-12-04) sans rien apporter.
    blockMedia: true,
  };
  if (options.session) body.session = options.session;
  if (options.waitInSeconds) body.waitInSeconds = options.waitInSeconds;

  return runFlareExclusive(
    async () => {
      const postOnce = async (waitInSeconds?: number) => {
        const payload: Record<string, unknown> = {
          ...body,
          maxTimeout: maxTimeoutMs,
        };
        if (waitInSeconds) payload.waitInSeconds = waitInSeconds;
        const response = await axios.post(`${baseUrl}/v1`, payload, {
          timeout: maxTimeoutMs + 5_000,
          validateStatus: () => true,
          signal,
        });
        const html = response.data?.solution?.response;
        const status = Number(response.data?.solution?.status || 0);
        if (typeof html !== "string" || status >= 400) return null;
        return html;
      };

      try {
        let html = await postOnce(options.waitInSeconds);
        // Anubis sometimes returns the challenge shell with HTTP 200 and
        // "Challenge not detected!" — wait and retry once before giving up.
        if (
          html &&
          /making sure you're not a bot|techaro\.lol-anubis/i.test(html) &&
          !options.waitInSeconds
        ) {
          html = await postOnce(5);
        }
        if (
          !html ||
          isImpervaBlockPage(html) ||
          /making sure you're not a bot|techaro\.lol-anubis/i.test(html)
        ) {
          recordFlareOutcome(false);
          return null;
        }
        recordFlareOutcome(true);
        return html;
      } catch (error) {
        if (isAbortError(error)) throw error;
        recordFlareOutcome(false);
        return null;
      }
    },
    () => null,
  );
}

export async function flareSolverrRequestPost(
  url: string,
  postData: string,
  options: FlareSolverrRequestPostOptions = {},
): Promise<string | null> {
  const baseUrl = flareSolverrBaseUrl();
  if (!baseUrl) return null;

  const maxTimeoutMs = options.maxTimeoutMs ?? flareMaxTimeoutMs();
  const signal = resolveRequestAbortSignal(options.signal);
  if (signal?.aborted) {
    const reason = signal.reason;
    if (reason instanceof Error) throw reason;
    const error = new Error("Aborted");
    error.name = "AbortError";
    throw error;
  }

  return runFlareExclusive(
    async () => {
      try {
        const response = await axios.post(
          `${baseUrl}/v1`,
          {
            cmd: "request.post",
            url,
            postData,
            blockMedia: true,
            ...(options.headers ? { headers: options.headers } : {}),
            maxTimeout: maxTimeoutMs,
          },
          { timeout: maxTimeoutMs + 5_000, validateStatus: () => true, signal },
        );
        const html = response.data?.solution?.response;
        const status = Number(response.data?.solution?.status || 0);
        if (typeof html !== "string" || status >= 400) {
          recordFlareOutcome(false);
          return null;
        }
        recordFlareOutcome(true);
        return html;
      } catch (error) {
        if (isAbortError(error)) throw error;
        recordFlareOutcome(false);
        return null;
      }
    },
    () => null,
  );
}

export async function flareSolverrDestroySession(
  session: string,
  signal?: AbortSignal,
): Promise<void> {
  const baseUrl = flareSolverrBaseUrl();
  if (!baseUrl || !session) return;

  // Session teardown is cleanup — it must run even past the caller's budget.
  return flareQueue().run(async () => {
    try {
      await axios.post(
        `${baseUrl}/v1`,
        { cmd: "sessions.destroy", session },
        { timeout: 10_000, validateStatus: () => true, signal },
      );
    } catch (error) {
      if (isAbortError(error)) throw error;
    }
  });
}

export async function fetchWithFlareSolverr(
  url: string,
  maxTimeoutMs = flareMaxTimeoutMs(),
  signal?: AbortSignal,
): Promise<string | null> {
  return flareSolverrRequestGet(url, { maxTimeoutMs, signal });
}
