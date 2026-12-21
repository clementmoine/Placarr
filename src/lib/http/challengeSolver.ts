/**
 * ChallengeSolver — résolution de challenges anti-bot derrière une interface.
 *
 * Un site protégé (Cloudflare « just a moment »…) ne se fetch pas, il se
 * *résout* : un navigateur externe passe le challenge et rend le HTML ou les
 * cookies de session. L'implémentation du jour est Trawl (API FlareSolverr
 * `/v1`) ; un autre sidecar compatible ne touche que le câblage ci-dessous,
 * pas les appelants — `scrapeFetch` ne connaît que cette interface.
 */
import {
  flareSolverrCookiesFor,
  flareSolverrDownloadImages,
  flareSolverrRequestGet,
  flareSolverrRequestPost,
} from "@/lib/http/flareSolverr";
import { challengeSolverUrl } from "@/lib/http/challengeSolverUrl";
import { isImpervaBlockPage } from "@/lib/http/impervaBlockPage";
import { EnvSource } from "@/lib/env";

const MAX_CHALLENGE_SCAN_BYTES = 16 * 1024;

function challengeBodyText(body: unknown): string {
  if (typeof body === "string") return body.slice(0, MAX_CHALLENGE_SCAN_BYTES);
  if (Buffer.isBuffer(body)) {
    return body.subarray(0, MAX_CHALLENGE_SCAN_BYTES).toString("utf8");
  }
  if (body instanceof ArrayBuffer) {
    return Buffer.from(
      body,
      0,
      Math.min(body.byteLength, MAX_CHALLENGE_SCAN_BYTES),
    ).toString("utf8");
  }
  if (ArrayBuffer.isView(body)) {
    return Buffer.from(
      body.buffer,
      body.byteOffset,
      Math.min(body.byteLength, MAX_CHALLENGE_SCAN_BYTES),
    ).toString("utf8");
  }
  if (typeof body === "object" && body !== null) {
    return Object.values(body as Record<string, unknown>)
      .filter((value): value is string => typeof value === "string")
      .slice(0, 20)
      .join(" ")
      .slice(0, MAX_CHALLENGE_SCAN_BYTES);
  }
  return "";
}

/**
 * Réponse d'erreur XML d'un stockage objet (S3 et compatibles) pour une clé
 * absente : `NoSuchKey`, ou `AccessDenied` quand le seau n'accorde pas la
 * liste. Ce n'est pas un anti-robot ; une sonde y lit « absente ».
 */
export function isObjectStoreMissingKey(body: unknown): boolean {
  const text = challengeBodyText(body);
  return (
    /<Error>/.test(text) &&
    /<Code>(?:NoSuchKey|AccessDenied)<\/Code>/.test(text)
  );
}

/** Detect known challenge markers, including Turnstile pages with HTTP 200. */
export function isChallengePage(body: unknown): boolean {
  const text = challengeBodyText(body);
  if (!text) return false;
  const titleMatch = text.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch?.[1]?.replace(/<[^>]+>/g, "").trim() ?? "";
  const titleIsChallenge =
    /^(?:just a moment(?:\.{3}|…)?(?:\s*\|\s*cloudflare)?|attention required!?(?:\s*\|\s*cloudflare)?|making sure (?:you(?:'re| are) )?not a bot!?|enable javascript and cookies|verify you are human)$/i.test(
      title,
    );
  return (
    titleIsChallenge ||
    isImpervaBlockPage(text) ||
    /cf-browser-verification|techaro\.lol-anubis|anubis-challenge|challenges\.cloudflare\.com\/turnstile|cf-turnstile|cf_chl_|cf-chl-|making sure (?:you(?:'re| are) )?not a bot/i.test(
      text,
    )
  );
}

export function isChallengeSolverConfigured(env?: EnvSource): boolean {
  return challengeSolverUrl(env) !== null;
}

export type ChallengeFetchOptions = {
  maxTimeoutMs?: number;
  signal?: AbortSignal;
};

export type ChallengePostFetchOptions = ChallengeFetchOptions & {
  headers?: Record<string, string>;
};

/** Cookies + User-Agent de la session une fois le challenge résolu. */
export type ChallengeCookies = {
  cookie: string;
  userAgent: string;
};

export type ChallengeImage = {
  buffer: Buffer;
  contentType?: string;
};

export interface ChallengeSolver {
  /** HTML de la page après résolution, `null` si le challenge a échoué. */
  fetchHtml(
    url: string,
    options?: ChallengeFetchOptions,
  ): Promise<string | null>;
  /** HTML response from an explicitly opted-in, read-only browser POST. */
  fetchPostHtml?(
    url: string,
    postData: string,
    options?: ChallengePostFetchOptions,
  ): Promise<string | null>;
  /** Cookies de session après résolution, `null` si le challenge a échoué. */
  fetchCookies(
    referer: string,
    options?: ChallengeFetchOptions,
  ): Promise<ChallengeCookies | null>;
  /** Image bytes after browser-side download, `null` if resolution failed. */
  fetchImage?(
    url: string,
    options?: ChallengeFetchOptions,
  ): Promise<ChallengeImage | null>;
}

/**
 * Implémentation par défaut : Byparr via le client Flare-compatible. Les
 * appels sont délégués à l'invocation (pas au chargement du module) pour que
 * les tests qui mockent `@/lib/http/flareSolverr` interceptent aussi ce solver.
 */
export const flareSolverrChallengeSolver: ChallengeSolver = {
  fetchHtml: (url, options) =>
    flareSolverrRequestGet(url, {
      maxTimeoutMs: options?.maxTimeoutMs,
      signal: options?.signal,
    }),
  fetchPostHtml: (url, postData, options) =>
    flareSolverrRequestPost(url, postData, {
      headers: options?.headers,
      maxTimeoutMs: options?.maxTimeoutMs,
      signal: options?.signal,
    }),
  fetchCookies: (referer, options) =>
    flareSolverrCookiesFor(referer, options?.maxTimeoutMs, options?.signal),
  fetchImage: async (url, options) => {
    const [image] = await flareSolverrDownloadImages(
      url,
      [url],
      options?.maxTimeoutMs,
      options?.signal,
    );
    return image
      ? { buffer: image.buffer, contentType: image.contentType }
      : null;
  },
};

let activeChallengeSolver: ChallengeSolver = flareSolverrChallengeSolver;

export function getChallengeSolver(): ChallengeSolver {
  return activeChallengeSolver;
}

/**
 * Remplace le solver actif — câblage au démarrage, ou stub en test.
 * `null` restaure l'implémentation par défaut.
 */
export function setChallengeSolver(solver: ChallengeSolver | null): void {
  activeChallengeSolver = solver ?? flareSolverrChallengeSolver;
}
