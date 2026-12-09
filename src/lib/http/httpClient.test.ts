import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("axios", () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));

import axios from "axios";

import {
  apiCircuitOpen,
  HTTP_DEFAULT_TIMEOUT_MS,
  HTTP_DEFAULT_USER_AGENT,
  httpClientStats,
  httpGet,
  httpPost,
  resetHttpClient,
} from "./httpClient";
import { setChallengeSolver } from "./challengeSolver";
import {
  ConnectTimeoutHttpAgent,
  ConnectTimeoutHttpsAgent,
} from "./connectTimeout";
import {
  resetHostLimiterForTests,
  setHostLimiterEnabledForTests,
} from "./hostLimiter";
import { resetCircuitBreakersForTests } from "./circuitBreaker";
import { setCircuitPersistenceRoot } from "./circuitPersistence";
import { runWithSyncResumeScope, withSyncStep } from "./syncResume";

const mockedGet = vi.mocked(axios.get);
const mockedPost = vi.mocked(axios.post);

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function response(data: unknown, status = 200) {
  return { status, data, headers: {}, config: {}, statusText: "OK" };
}

describe("httpGet", () => {
  beforeEach(() => {
    mockedGet.mockReset();
    resetHttpClient();
    resetHostLimiterForTests();
  });

  afterEach(() => {
    resetHttpClient();
    resetHostLimiterForTests();
  });

  it("donne par défaut des agents qui bornent l'établissement de la connexion", async () => {
    mockedGet.mockResolvedValue(response("<html>"));
    await httpGet("https://example.test/agents");
    const config = mockedGet.mock.calls[0]?.[1] as {
      httpAgent?: unknown;
      httpsAgent?: unknown;
    };
    expect(config.httpAgent).toBeInstanceOf(ConnectTimeoutHttpAgent);
    expect(config.httpsAgent).toBeInstanceOf(ConnectTimeoutHttpsAgent);
  });

  it("applies the default timeout when the caller does not set one", async () => {
    mockedGet.mockResolvedValue(response("<html>"));

    await httpGet("https://example.test/a");

    expect(mockedGet).toHaveBeenCalledWith(
      "https://example.test/a",
      expect.objectContaining({ timeout: HTTP_DEFAULT_TIMEOUT_MS }),
    );
  });

  it("keeps an explicit timeout", async () => {
    mockedGet.mockResolvedValue(response("<html>"));

    await httpGet("https://example.test/a", { timeout: 45_000 });

    expect(mockedGet).toHaveBeenCalledWith(
      "https://example.test/a",
      expect.objectContaining({ timeout: 45_000 }),
    );
  });

  it("serves concurrent identical GETs from a single request", async () => {
    const first = deferred<ReturnType<typeof response>>();
    mockedGet.mockReturnValueOnce(first.promise);

    const a = httpGet("https://example.test/search?q=hades");
    const b = httpGet("https://example.test/search?q=hades");
    first.resolve(response("rows"));

    expect((await a).data).toBe("rows");
    expect((await b).data).toBe("rows");
    expect(mockedGet).toHaveBeenCalledTimes(1);
    expect(httpClientStats()).toMatchObject({ requests: 1, dedupHits: 1 });
  });

  it("does not join requests that differ by headers", async () => {
    mockedGet.mockResolvedValue(response("rows"));

    await Promise.all([
      httpGet("https://example.test/a", { headers: { "X-Key": "one" } }),
      httpGet("https://example.test/a", { headers: { "X-Key": "two" } }),
    ]);

    expect(mockedGet).toHaveBeenCalledTimes(2);
  });

  it("replays a cached response inside the TTL, then refetches", async () => {
    mockedGet.mockResolvedValue(response("rows"));

    await httpGet("https://example.test/a", { cacheTtlMs: 60_000 });
    await httpGet("https://example.test/a", { cacheTtlMs: 60_000 });
    expect(mockedGet).toHaveBeenCalledTimes(1);
    expect(httpClientStats().cacheHits).toBe(1);

    vi.useFakeTimers();
    try {
      vi.setSystemTime(Date.now() + 61_000);
      await httpGet("https://example.test/a", { cacheTtlMs: 60_000 });
    } finally {
      vi.useRealTimers();
    }
    expect(mockedGet).toHaveBeenCalledTimes(2);
  });

  it("keeps a recently reused response when the cache is full", async () => {
    mockedGet.mockResolvedValue(response("rows"));
    const options = { cacheTtlMs: 60_000, minIntervalMs: 0 };
    const read = (index: number) =>
      httpGet(`https://example.test/cache/${index}`, options);

    for (let index = 0; index < 200; index++) await read(index);
    await read(0);
    await read(200);
    await read(0);
    expect(mockedGet).toHaveBeenCalledTimes(201);
    await read(1);
    expect(mockedGet).toHaveBeenCalledTimes(202);
  });

  it("never caches or joins a stream response", async () => {
    mockedGet.mockResolvedValue(response("stream"));

    await httpGet("https://example.test/sitemap.xml", {
      responseType: "stream",
      cacheTtlMs: 60_000,
    });
    await httpGet("https://example.test/sitemap.xml", {
      responseType: "stream",
      cacheTtlMs: 60_000,
    });

    expect(mockedGet).toHaveBeenCalledTimes(2);
  });

  it("aborting one caller leaves the shared request alive for the others", async () => {
    const pending = deferred<ReturnType<typeof response>>();
    mockedGet.mockReturnValueOnce(pending.promise);

    const leaving = new AbortController();
    const staying = httpGet("https://example.test/a");
    const abandoned = httpGet("https://example.test/a", {
      signal: leaving.signal,
    });
    const abandonedResult = abandoned.catch((error: Error) => error.name);

    leaving.abort();
    expect(await abandonedResult).toBe("AbortError");

    pending.resolve(response("rows"));
    expect((await staying).data).toBe("rows");
  });

  it("aborts the socket once the last waiter leaves", async () => {
    const pending = deferred<ReturnType<typeof response>>();
    let sharedSignal: AbortSignal | undefined;
    mockedGet.mockImplementationOnce((_url, config) => {
      sharedSignal = (config as { signal?: AbortSignal })?.signal;
      return pending.promise;
    });

    const controller = new AbortController();
    const request = httpGet("https://example.test/a", {
      signal: controller.signal,
    });
    const outcome = request.catch((error: Error) => error.name);

    // Laisse le limiteur par host délivrer son créneau : la requête partagée
    // n'existe qu'après ce saut asynchrone.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mockedGet).toHaveBeenCalledTimes(1);

    controller.abort();

    expect(await outcome).toBe("AbortError");
    expect(sharedSignal?.aborted).toBe(true);
  });

  it("rejects immediately when the caller signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(
      httpGet("https://example.test/a", { signal: controller.signal }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(mockedGet).not.toHaveBeenCalled();
  });

  it("sends the honest default User-Agent when the caller sets none", async () => {
    mockedGet.mockResolvedValue(response("<html>"));

    await httpGet("https://example.test/a");

    const config = mockedGet.mock.calls[0]?.[1] as {
      headers: Record<string, string>;
    };
    expect(config.headers["User-Agent"]).toBe(HTTP_DEFAULT_USER_AGENT);
  });

  it("keeps a caller-provided User-Agent, whatever its casing", async () => {
    mockedGet.mockResolvedValue(response("<html>"));

    await httpGet("https://example.test/a", {
      headers: { "user-agent": "MyScraper/2.0" },
    });

    const config = mockedGet.mock.calls[0]?.[1] as {
      headers: Record<string, string>;
    };
    expect(config.headers["user-agent"]).toBe("MyScraper/2.0");
    expect(config.headers["User-Agent"]).toBeUndefined();
  });

  it("donne à une page demandée en navigateur les en-têtes Sec-Fetch d'une navigation", async () => {
    mockedGet.mockResolvedValue(response("<html>"));

    await httpGet("https://example.test/a", {
      headers: {
        "User-Agent": "Mozilla/5.0 (Macintosh) Chrome/131.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
      },
    });

    const config = mockedGet.mock.calls[0]?.[1] as {
      headers: Record<string, string>;
    };
    expect(config.headers).toMatchObject({
      "Sec-Fetch-Mode": "navigate",
      "Sec-Fetch-Dest": "document",
      "Sec-Fetch-Site": "none",
      "Sec-Fetch-User": "?1",
    });
  });

  it("n'ajoute pas Sec-Fetch à un appel d'API, au UA honnête ni par-dessus l'appelant", async () => {
    mockedGet.mockResolvedValue(response("{}"));

    await httpGet("https://example.test/api", {
      headers: {
        "User-Agent": "Mozilla/5.0 Chrome/131.0",
        Accept: "application/json",
      },
    });
    await httpGet("https://example.test/page", {
      headers: { Accept: "text/html" },
    });
    await httpGet("https://example.test/ajax", {
      headers: {
        "User-Agent": "Mozilla/5.0 Chrome/131.0",
        Accept: "text/html",
        "sec-fetch-mode": "cors",
      },
    });

    const headersOf = (index: number) =>
      (mockedGet.mock.calls[index]?.[1] as { headers: Record<string, string> })
        .headers;
    expect(headersOf(0)["Sec-Fetch-Mode"]).toBeUndefined();
    expect(headersOf(1)["Sec-Fetch-Mode"]).toBeUndefined();
    expect(headersOf(2)["sec-fetch-mode"]).toBe("cors");
    expect(headersOf(2)["Sec-Fetch-Mode"]).toBeUndefined();
  });

  it("falls back to the challenge solver for a Turnstile page on HTTP 200", async () => {
    const fetchHtml = vi.fn().mockResolvedValue('{"ok":true}');
    vi.stubEnv("BYPARR_URL", "http://byparr.test");
    setChallengeSolver({
      fetchHtml,
      fetchCookies: vi.fn().mockResolvedValue(null),
    });
    mockedGet.mockResolvedValue(
      response(
        '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js"></script>',
      ),
    );

    try {
      const result = await httpGet<{ ok: boolean }>(
        "https://shop.test/search",
        { minIntervalMs: 0 },
      );

      expect(result.data).toEqual({ ok: true });
      expect(result.status).toBe(200);
      expect(fetchHtml).toHaveBeenCalledWith(
        "https://shop.test/search",
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
    } finally {
      setChallengeSolver(null);
      vi.unstubAllEnvs();
    }
  });

  it("rejects a challenge page that the solver did not resolve", async () => {
    const challenge =
      '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js"></script>';
    vi.stubEnv("BYPARR_URL", "http://byparr.test");
    setChallengeSolver({
      fetchHtml: vi.fn().mockResolvedValue(challenge),
      fetchCookies: vi.fn().mockResolvedValue(null),
    });
    mockedGet.mockResolvedValue(response(challenge));

    await expect(
      httpGet("https://shop.test/search", { minIntervalMs: 0 }),
    ).rejects.toThrow("Challenge solver did not resolve the challenge");
  });

  it("paces two calls to the same host through the limiter", async () => {
    vi.useFakeTimers();
    setHostLimiterEnabledForTests(true);
    try {
      const startedAt: number[] = [];
      mockedGet.mockImplementation(async () => {
        startedAt.push(Date.now());
        return response("rows");
      });

      const t0 = Date.now();
      await httpGet("https://example.test/a", { noDedup: true });
      const second = httpGet("https://example.test/b", { noDedup: true });

      await vi.advanceTimersByTimeAsync(119);
      expect(startedAt).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1);
      await second;

      expect(startedAt.map((at) => at - t0)).toEqual([0, 120]);
    } finally {
      setHostLimiterEnabledForTests(false);
      vi.useRealTimers();
    }
  });

  it("does not pace calls to different hosts", async () => {
    mockedGet.mockResolvedValue(response("rows"));

    await httpGet("https://example.test/a", { noDedup: true });
    await httpGet("https://other.test/a", { noDedup: true });

    expect(mockedGet).toHaveBeenCalledTimes(2);
  });
});

/** Erreurs axios telles qu'axios les rejette (le mock n'expose pas la classe). */
function httpError(status: number) {
  return Object.assign(new Error(`HTTP ${status}`), {
    isAxiosError: true,
    response: { status, headers: {}, data: null },
  });
}
function networkError(code = "ECONNRESET") {
  return Object.assign(new Error(code), { isAxiosError: true, code });
}

describe("httpGet — résilience par défaut", () => {
  beforeEach(() => {
    mockedGet.mockReset();
    resetHttpClient();
    resetHostLimiterForTests();
    resetCircuitBreakersForTests();
    setCircuitPersistenceRoot(null);
  });

  afterEach(() => {
    resetHttpClient();
    resetCircuitBreakersForTests();
    setChallengeSolver(null);
    vi.unstubAllEnvs();
  });

  it("uses the browser downloader for an arraybuffer Turnstile response", async () => {
    const buffer = Buffer.from("image bytes");
    const fetchImage = vi.fn().mockResolvedValue({ buffer });
    vi.stubEnv("BYPARR_URL", "http://byparr.test");
    setChallengeSolver({
      fetchHtml: vi.fn(),
      fetchCookies: vi.fn(),
      fetchImage,
    });
    mockedGet.mockResolvedValue(
      response(Buffer.from("cf-turnstile challenge"), 200),
    );

    const result = await httpGet<ArrayBuffer | Buffer>(
      "https://cdn.test/image.jpg",
      { responseType: "arraybuffer", minIntervalMs: 0 },
    );

    expect(result.data).toBe(buffer);
    expect(fetchImage).toHaveBeenCalledWith(
      "https://cdn.test/image.jpg",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it("falls back after an HTTP 403 carrying a known challenge marker", async () => {
    const fetchHtml = vi.fn().mockResolvedValue("<html>solved</html>");
    vi.stubEnv("BYPARR_URL", "http://byparr.test");
    setChallengeSolver({
      fetchHtml,
      fetchCookies: vi.fn(),
    });
    mockedGet.mockRejectedValueOnce({
      isAxiosError: true,
      response: {
        status: 403,
        data: "<title>Attention Required! | Cloudflare</title>",
      },
    });

    const result = await httpGet<string>("https://shop.test/search", {
      minIntervalMs: 0,
      responseType: "text",
    });

    expect(result).toMatchObject({ status: 200, data: "<html>solved</html>" });
    expect(fetchHtml).toHaveBeenCalledOnce();
  });

  it("does not send an ordinary API 403 to the challenge solver", async () => {
    const fetchHtml = vi.fn();
    vi.stubEnv("BYPARR_URL", "http://byparr.test");
    setChallengeSolver({
      fetchHtml,
      fetchCookies: vi.fn(),
    });
    mockedGet.mockRejectedValueOnce({
      isAxiosError: true,
      response: { status: 403, data: "Invalid API key" },
    });

    await expect(
      httpGet("https://api.test/private", { minIntervalMs: 0 }),
    ).rejects.toMatchObject({ response: { status: 403 } });
    expect(fetchHtml).not.toHaveBeenCalled();
  });

  it("does not mistake ordinary API data for a challenge", async () => {
    const fetchHtml = vi.fn();
    vi.stubEnv("BYPARR_URL", "http://byparr.test");
    setChallengeSolver({
      fetchHtml,
      fetchCookies: vi.fn(),
    });
    mockedGet.mockResolvedValue(
      response({ title: "Anubis: The Dark Descent" }),
    );

    await expect(
      httpGet("https://api.test/catalogue", { minIntervalMs: 0 }),
    ).resolves.toMatchObject({
      data: { title: "Anubis: The Dark Descent" },
    });
    expect(fetchHtml).not.toHaveBeenCalled();
  });

  it("allows callers with their own fallback to disable the shared solver", async () => {
    const fetchHtml = vi.fn();
    vi.stubEnv("BYPARR_URL", "http://byparr.test");
    setChallengeSolver({
      fetchHtml,
      fetchCookies: vi.fn(),
    });
    const challenge =
      '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js"></script>';
    mockedGet.mockResolvedValue(response(challenge));

    await httpGet("https://shop.test/search", {
      minIntervalMs: 0,
      challengeFallback: false,
    });

    expect(fetchHtml).not.toHaveBeenCalled();
  });

  it("rejoue une fois une erreur transitoire (5xx, réseau) puis rend la réponse", async () => {
    mockedGet
      .mockRejectedValueOnce(httpError(503))
      .mockResolvedValueOnce(response("ok"));
    await expect(
      httpGet("https://api.test/a", { minIntervalMs: 0 }),
    ).resolves.toMatchObject({ data: "ok" });

    mockedGet
      .mockRejectedValueOnce(networkError())
      .mockResolvedValueOnce(response("ok2"));
    await expect(
      httpGet("https://api.test/b", { minIntervalMs: 0 }),
    ).resolves.toMatchObject({ data: "ok2" });
    expect(mockedGet).toHaveBeenCalledTimes(4);
  });

  it("ne rejoue jamais une erreur définitive ni un quota (404, 429)", async () => {
    mockedGet.mockRejectedValueOnce(httpError(404));
    await expect(
      httpGet("https://api.test/404", { minIntervalMs: 0 }),
    ).rejects.toThrow("HTTP 404");
    mockedGet.mockRejectedValueOnce(httpError(429));
    await expect(
      httpGet("https://api.test/429", { minIntervalMs: 0 }),
    ).rejects.toThrow("HTTP 429");
    expect(mockedGet).toHaveBeenCalledTimes(2);
  });

  it("`retries: 1` désactive le rejeu", async () => {
    mockedGet.mockRejectedValueOnce(httpError(502));
    await expect(
      httpGet("https://api.test/once", { minIntervalMs: 0, retries: 1 }),
    ).rejects.toThrow("HTTP 502");
    expect(mockedGet).toHaveBeenCalledTimes(1);
  });

  it("ouvre le circuit d'un host après 5 échecs transitoires consécutifs, sans toucher aux autres", async () => {
    mockedGet.mockRejectedValue(httpError(503));
    for (let i = 0; i < 5; i += 1) {
      await expect(
        httpGet(`https://down.test/${i}`, { minIntervalMs: 0, retries: 1 }),
      ).rejects.toThrow("HTTP 503");
    }
    const callsBefore = mockedGet.mock.calls.length;
    await expect(
      httpGet("https://down.test/next", { minIntervalMs: 0 }),
    ).rejects.toMatchObject({ code: "ECIRCUITOPEN" });
    expect(mockedGet.mock.calls.length).toBe(callsBefore);

    mockedGet.mockResolvedValueOnce(response("fine"));
    await expect(
      httpGet("https://up.test/a", { minIntervalMs: 0 }),
    ).resolves.toMatchObject({ data: "fine" });
  });

  it("apiCircuitOpen ne fait que lire : en half-open, la sonde reste à la vraie requête", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      mockedGet.mockRejectedValue(httpError(503));
      for (let i = 0; i < 5; i += 1) {
        await expect(
          httpGet(`https://cdn.test/${i}`, { minIntervalMs: 0, retries: 1 }),
        ).rejects.toThrow("HTTP 503");
      }
      expect(apiCircuitOpen("https://cdn.test/x")).toBe(true);

      // Cooldown passé : half-open. Une boucle de masse vérifie avant chaque
      // téléchargement — ces lectures ne doivent pas prendre la sonde.
      vi.setSystemTime(Date.now() + 24 * 60 * 60_000);
      expect(apiCircuitOpen("https://cdn.test/x")).toBe(false);
      expect(apiCircuitOpen("https://cdn.test/x")).toBe(false);

      mockedGet.mockResolvedValueOnce(response("face"));
      await expect(
        httpGet("https://cdn.test/probe", { minIntervalMs: 0, retries: 1 }),
      ).resolves.toMatchObject({ data: "face" });
      expect(apiCircuitOpen("https://cdn.test/y")).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("PLACARR_HTTP_RESILIENCE=off (rejeu déterministe) : ni rejeu ni circuit", async () => {
    vi.stubEnv("PLACARR_HTTP_RESILIENCE", "off");
    try {
      mockedGet.mockRejectedValue(httpError(504));
      for (let i = 0; i < 7; i += 1) {
        await expect(
          httpGet(`https://replay.test/${i}`, { minIntervalMs: 0 }),
        ).rejects.toThrow("HTTP 504");
      }
      // Un appel par requête (pas de rejeu), et jamais de circuit ouvert.
      expect(mockedGet).toHaveBeenCalledTimes(7);
      mockedGet.mockResolvedValueOnce(response("couvert"));
      await expect(
        httpGet("https://replay.test/ok", { minIntervalMs: 0 }),
      ).resolves.toMatchObject({ data: "couvert" });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("un succès remet le compteur d'échecs du host à zéro", async () => {
    for (let round = 0; round < 2; round += 1) {
      for (let i = 0; i < 4; i += 1) {
        mockedGet.mockRejectedValueOnce(httpError(500));
        await expect(
          httpGet(`https://flaky.test/${round}-${i}`, {
            minIntervalMs: 0,
            retries: 1,
          }),
        ).rejects.toThrow();
      }
      mockedGet.mockResolvedValueOnce(response("ok"));
      await httpGet(`https://flaky.test/ok-${round}`, { minIntervalMs: 0 });
    }
    mockedGet.mockResolvedValueOnce(response("still closed"));
    await expect(
      httpGet("https://flaky.test/last", { minIntervalMs: 0 }),
    ).resolves.toMatchObject({ data: "still closed" });
  });

  it("note l'hôte coupé pour la Sync en cours : elle reprendra à sa réouverture", async () => {
    mockedGet.mockRejectedValue(httpError(503));
    const { resume } = await runWithSyncResumeScope(() =>
      withSyncStep("faces", async () => {
        for (let i = 0; i < 6; i += 1) {
          await httpGet(`https://cut.test/${i}`, {
            minIntervalMs: 0,
            retries: 1,
          }).catch(() => null);
        }
      }),
    );
    expect(resume?.only).toEqual(["faces"]);
    expect(resume?.reasons).toEqual(["cut.test coupé (faces)"]);
    // Premier palier du circuit : 2 min.
    expect(resume?.afterMs).toBeGreaterThan(60_000);
    expect(resume?.afterMs).toBeLessThanOrEqual(2 * 60_000);
  });

  it("ne note rien quand le host répond, même en erreur franche", async () => {
    mockedGet.mockRejectedValue(httpError(404));
    const { resume } = await runWithSyncResumeScope(async () => {
      for (let i = 0; i < 6; i += 1) {
        await httpGet(`https://alive.test/${i}`, { minIntervalMs: 0 }).catch(
          () => null,
        );
      }
    });
    expect(resume).toBeNull();
  });

  it("une page anti-bot en 503 n'est pas une panne du host : ni rejeu ni circuit", async () => {
    const challenge = Object.assign(new Error("HTTP 503"), {
      isAxiosError: true,
      response: {
        status: 503,
        headers: {},
        data: "<html><title>Just a moment...</title></html>",
      },
    });
    mockedGet.mockRejectedValue(challenge);
    for (let i = 0; i < 6; i += 1) {
      await expect(
        httpGet(`https://guarded.test/${i}`, { minIntervalMs: 0 }),
      ).rejects.toThrow("HTTP 503");
    }
    // Un seul appel par requête (pas de rejeu), et le host reste ouvert.
    expect(mockedGet).toHaveBeenCalledTimes(6);
    expect(apiCircuitOpen("https://guarded.test/x")).toBe(false);
  });

  it("ne rejoue pas une requête vers un host injoignable", async () => {
    mockedGet.mockRejectedValue(networkError("ENOTFOUND"));
    await expect(
      httpGet("https://gone.test/a", { minIntervalMs: 0 }),
    ).rejects.toThrow("ENOTFOUND");
    expect(mockedGet).toHaveBeenCalledTimes(1);
  });

  it("coupe un host injoignable après 5 échecs, profil `scrape` compris", async () => {
    mockedGet.mockRejectedValue(networkError("ENOTFOUND"));
    for (let i = 0; i < 5; i += 1) {
      await expect(
        httpGet(`https://dead-shop.test/${i}`, {
          minIntervalMs: 0,
          hostProfile: "scrape",
        }),
      ).rejects.toThrow("ENOTFOUND");
    }
    const callsBefore = mockedGet.mock.calls.length;
    await expect(
      httpGet("https://dead-shop.test/next", {
        minIntervalMs: 0,
        hostProfile: "scrape",
      }),
    ).rejects.toMatchObject({ code: "ECIRCUITOPEN" });
    expect(mockedGet.mock.calls.length).toBe(callsBefore);
  });

  it("compte les POST d'un host injoignable et les coupe avec ses GET", async () => {
    mockedPost.mockReset();
    mockedGet.mockRejectedValue(networkError("ECONNECTTIMEOUT"));
    mockedPost.mockRejectedValue(networkError("ECONNECTTIMEOUT"));
    // Une recherche qui alterne page (GET) et API (POST), comme Babelio.
    for (let i = 0; i < 5; i += 1) {
      const call =
        i % 2 === 0
          ? httpGet(`https://dead-search.test/page/${i}`, { minIntervalMs: 0 })
          : httpPost("https://dead-search.test/api", `q=${i}`, {
              minIntervalMs: 0,
            });
      await expect(call).rejects.toThrow("ECONNECTTIMEOUT");
    }
    const postsBefore = mockedPost.mock.calls.length;
    await expect(
      httpPost("https://dead-search.test/api", "q=next", { minIntervalMs: 0 }),
    ).rejects.toMatchObject({ code: "ECIRCUITOPEN" });
    expect(mockedPost.mock.calls.length).toBe(postsBefore);
  });

  it("un 429 coupe le host aussitôt : les requêtes suivantes ne partent plus", async () => {
    for (const hostProfile of ["api", "scrape"] as const) {
      mockedGet.mockReset();
      resetCircuitBreakersForTests();
      mockedGet.mockRejectedValueOnce(httpError(429));
      await expect(
        httpGet(`https://quota-${hostProfile}.test/a`, {
          minIntervalMs: 0,
          hostProfile,
        }),
      ).rejects.toThrow("HTTP 429");
      await expect(
        httpGet(`https://quota-${hostProfile}.test/b`, {
          minIntervalMs: 0,
          hostProfile,
        }),
      ).rejects.toMatchObject({ code: "ECIRCUITOPEN" });
      expect(mockedGet).toHaveBeenCalledTimes(1);
    }
  });

  it("laisse le profil `scrape` à son propre circuit (scrapeFetch)", async () => {
    mockedGet.mockRejectedValue(networkError());
    for (let i = 0; i < 6; i += 1) {
      await expect(
        httpGet(`https://shop.test/${i}`, {
          minIntervalMs: 0,
          retries: 1,
          hostProfile: "scrape",
        }),
      ).rejects.toThrow("ECONNRESET");
    }
  });
});
