/**
 * Client de l'API « Save Page Now 2 » d'Archive.org (compte requis).
 * Limites du compte (documentation du 22 juillet 2026) : 7 captures par
 * minute, 5 Go par jour, 5 captures par jour pour une même adresse. En vrai, le
 * compte n'en a que 3 par minute (compteur remis à zéro à chaque minute, relevé
 * le 30 décembre 2026) : les dépasser rend un 429, donc on demande les places
 * libres avant d'envoyer.
 *
 * Les clés ne quittent jamais l'en-tête : aucune erreur d'ici ne les cite.
 */
import { hasEnv, readEnv } from "@/lib/env";
import { isAbortError } from "@/lib/http/abort";
import { httpGet, httpPost } from "@/lib/http/httpClient";

const SAVE_URL = "https://web.archive.org/save";
/** Une copie plus jeune que cela suffit : pas de nouvelle capture. */
const KEEP_EXISTING_WITHIN = "3650d";
const REQUEST_TIMEOUT_MS = 60_000;

export type SaveOutcome =
  | { status: "accepted"; jobId: string }
  /** Quota ou service saturé : tout arrêter pendant `retryAfterMs`. */
  | { status: "paused"; reason: string; retryAfterMs: number }
  /** Clés absentes ou refusées. */
  | { status: "unauthorized" }
  | { status: "failed"; reason: string };

export type CaptureState =
  | { status: "pending" }
  | { status: "saved"; timestamp: string; originalUrl: string }
  | { status: "paused"; reason: string; retryAfterMs: number }
  | { status: "failed"; reason: string };

export type SavePageNow = {
  /** Captures encore permises cette minute ; `null` : pas de réponse. */
  freeSlots(signal?: AbortSignal): Promise<number | null>;
  submit(url: string, signal?: AbortSignal): Promise<SaveOutcome>;
  /** État des captures ; une capture absente de la réponse est `pending`. */
  states(
    jobIds: readonly string[],
    signal?: AbortSignal,
  ): Promise<Map<string, CaptureState>>;
};

const MINUTE_MS = 60_000;
const DAILY_PAUSE_MS = 6 * 60 * MINUTE_MS;
const RATE_PAUSE_MS = 15 * MINUTE_MS;
const NETWORK_PAUSE_MS = 10 * MINUTE_MS;

export function savePageNowConfigured(): boolean {
  return hasEnv(["ARCHIVE_ORG_ACCESS_KEY", "ARCHIVE_ORG_SECRET_KEY"]);
}

type SaveBody = {
  job_id?: string | null;
  status?: string;
  status_ext?: string;
  message?: string;
};

type StatusRow = {
  job_id?: string;
  status?: string;
  status_ext?: string;
  message?: string;
  timestamp?: string;
  original_url?: string;
};

function pauseFor(reason: string): number | null {
  if (/max-daily-bandwidth(?!-host)/.test(reason)) return DAILY_PAUSE_MS;
  if (/user-session-limit|no-browsers|cannot-fetch|celery/.test(reason)) {
    return MINUTE_MS;
  }
  return null;
}

function retryAfterMs(header: unknown): number {
  const seconds = Number(header);
  return Number.isFinite(seconds) && seconds > 0
    ? Math.max(seconds * 1000, RATE_PAUSE_MS)
    : RATE_PAUSE_MS;
}

export function createSavePageNow(): SavePageNow {
  const headers = () => ({
    Accept: "application/json",
    "Content-Type": "application/x-www-form-urlencoded",
    Authorization: `LOW ${readEnv("ARCHIVE_ORG_ACCESS_KEY")}:${readEnv("ARCHIVE_ORG_SECRET_KEY")}`,
  });
  const post = <T>(
    url: string,
    form: Record<string, string>,
    signal?: AbortSignal,
  ) =>
    httpPost<T>(url, new URLSearchParams(form).toString(), {
      headers: headers(),
      timeout: REQUEST_TIMEOUT_MS,
      signal,
      validateStatus: () => true,
    });

  return {
    async freeSlots(signal) {
      try {
        const res = await httpGet<{ available?: unknown }>(
          // Paramètre demandé par la documentation, contre leur cache.
          `${SAVE_URL}/status/user?_t=${Date.now()}`,
          {
            headers: headers(),
            timeout: REQUEST_TIMEOUT_MS,
            signal,
            validateStatus: () => true,
          },
        );
        const free = res.status === 200 ? res.data?.available : null;
        return typeof free === "number" ? free : null;
      } catch (error) {
        if (isAbortError(error)) throw error;
        return null;
      }
    },

    async submit(url, signal) {
      if (!savePageNowConfigured()) return { status: "unauthorized" };
      try {
        const res = await post<SaveBody | string>(
          SAVE_URL,
          { url, if_not_archived_within: KEEP_EXISTING_WITHIN },
          signal,
        );
        if (res.status === 401) return { status: "unauthorized" };
        if (res.status === 429) {
          return {
            status: "paused",
            reason: "HTTP 429",
            retryAfterMs: retryAfterMs(res.headers?.["retry-after"]),
          };
        }
        const body = typeof res.data === "object" && res.data ? res.data : null;
        if (body?.job_id) return { status: "accepted", jobId: body.job_id };
        if (res.status >= 500 || !body) {
          return {
            status: "paused",
            reason: `HTTP ${res.status}`,
            retryAfterMs: NETWORK_PAUSE_MS,
          };
        }
        const reason = body.status_ext || body.message || `HTTP ${res.status}`;
        const pause = pauseFor(reason);
        return pause
          ? { status: "paused", reason, retryAfterMs: pause }
          : { status: "failed", reason };
      } catch (error) {
        if (isAbortError(error)) throw error;
        // Le message d'axios peut citer la requête : on ne le recopie pas.
        return {
          status: "paused",
          reason: "réseau",
          retryAfterMs: NETWORK_PAUSE_MS,
        };
      }
    },

    async states(jobIds, signal) {
      const out = new Map<string, CaptureState>();
      if (jobIds.length === 0) return out;
      let rows: StatusRow[] = [];
      try {
        const res = await post<StatusRow[] | StatusRow>(
          `${SAVE_URL}/status`,
          { job_ids: jobIds.join(",") },
          signal,
        );
        if (res.status === 200 && typeof res.data === "object" && res.data) {
          rows = Array.isArray(res.data) ? res.data : [res.data];
        }
      } catch (error) {
        if (isAbortError(error)) throw error;
      }
      for (const row of rows) {
        if (!row.job_id) continue;
        if (row.status === "success" && row.timestamp && row.original_url) {
          out.set(row.job_id, {
            status: "saved",
            timestamp: row.timestamp,
            originalUrl: row.original_url,
          });
        } else if (row.status === "error") {
          const reason = row.status_ext || row.message || "erreur sans motif";
          const pause = pauseFor(reason);
          out.set(
            row.job_id,
            pause
              ? { status: "paused", reason, retryAfterMs: pause }
              : { status: "failed", reason },
          );
        }
      }
      return out;
    },
  };
}
