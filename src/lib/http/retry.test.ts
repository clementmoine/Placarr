import axios from "axios";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  isRetryableError,
  resetRetryWarnStateForTests,
  retry,
  retryAfterMs,
} from "./retry";

describe("isRetryableError", () => {
  it("never retries an open circuit or a cancelled job", () => {
    // 2026-11-23 : « Retrying... Circuit ouvert pour assets.tcgdex.net
    // (réessai dans 2855s) » ×50 par lot — rejouer un circuit ouvert ne fait
    // que noyer les logs.
    expect(
      isRetryableError(
        Object.assign(new Error("Circuit ouvert pour x"), {
          code: "ECIRCUITOPEN",
        }),
      ),
    ).toBe(false);
    const aborted = new Error("job cancelled");
    aborted.name = "AbortError";
    expect(isRetryableError(aborted)).toBe(false);
  });

  it("retries network failures and 5xx responses", () => {
    expect(isRetryableError(new axios.AxiosError("timeout"))).toBe(true);
    expect(isRetryableError(new axios.AxiosError("write EPIPE", "EPIPE"))).toBe(
      true,
    );
    expect(
      isRetryableError(
        new axios.AxiosError("server", undefined, undefined, undefined, {
          status: 503,
          statusText: "Service Unavailable",
          headers: {},
          config: {} as never,
          data: {},
        }),
      ),
    ).toBe(true);
  });

  it("retries a 2xx whose body stream was cut mid-transfer", () => {
    // dbs-cardgame.com FR, 2026-11-22: `stream has been aborted` on a 200
    // was never retried, and the whole FR cardlist was dropped.
    const ok = {
      status: 200,
      statusText: "OK",
      headers: {},
      config: {} as never,
      data: "",
    };
    expect(
      isRetryableError(
        new axios.AxiosError(
          "stream has been aborted",
          "ERR_BAD_RESPONSE",
          undefined,
          undefined,
          ok,
        ),
      ),
    ).toBe(true);
    // A 4xx stays definitive even with a body error code.
    expect(
      isRetryableError(
        new axios.AxiosError("gone", "ERR_BAD_RESPONSE", undefined, undefined, {
          ...ok,
          status: 404,
        }),
      ),
    ).toBe(false);
  });

  it("does not retry quota responses", () => {
    for (const status of [429, 430]) {
      expect(
        isRetryableError(
          new axios.AxiosError("quota", undefined, undefined, undefined, {
            status,
            statusText: "Too Many Requests",
            headers: {},
            config: {} as never,
            data: {},
          }),
        ),
      ).toBe(false);
    }
  });
});

describe("retryAfterMs", () => {
  function quotaError(headers: Record<string, string>) {
    return new axios.AxiosError("quota", undefined, undefined, undefined, {
      status: 503,
      statusText: "Service Unavailable",
      headers,
      config: {} as never,
      data: {},
    });
  }

  it("parses seconds", () => {
    expect(retryAfterMs(quotaError({ "retry-after": "2" }))).toBe(2000);
  });

  it("parses an HTTP date", () => {
    const at = new Date(Date.now() + 30_000).toUTCString();
    const ms = retryAfterMs(quotaError({ "retry-after": at }));
    expect(ms).toBeGreaterThan(25_000);
    expect(ms).toBeLessThanOrEqual(30_000);
  });

  it("caps absurd values", () => {
    expect(retryAfterMs(quotaError({ "retry-after": "3600" }))).toBe(60_000);
  });

  it("returns null when absent, invalid, or not axios", () => {
    expect(retryAfterMs(quotaError({}))).toBeNull();
    expect(retryAfterMs(quotaError({ "retry-after": "bientôt" }))).toBeNull();
    expect(retryAfterMs(new Error("network"))).toBeNull();
  });
});

describe("retry", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    resetRetryWarnStateForTests();
  });

  it("throttles Retrying warns during a burst", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fn = vi
      .fn()
      .mockRejectedValueOnce(new axios.AxiosError("network", "ETIMEDOUT"))
      .mockRejectedValueOnce(new axios.AxiosError("network", "ETIMEDOUT"))
      .mockRejectedValueOnce(new axios.AxiosError("network", "ECONNRESET"))
      .mockResolvedValue("ok");

    await retry(fn, 4, 1);

    expect(fn).toHaveBeenCalledTimes(4);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toMatch(/ETIMEDOUT/);
  });

  it("applies full jitter: the wait never exceeds the attempt cap", async () => {
    vi.useFakeTimers();
    try {
      const random = vi.spyOn(Math, "random").mockReturnValue(1);
      const fn = vi
        .fn()
        .mockRejectedValueOnce(new axios.AxiosError("network"))
        .mockResolvedValue("ok");

      const promise = retry(fn, 3, 100);
      await vi.advanceTimersByTimeAsync(99);
      expect(fn).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      await expect(promise).resolves.toBe("ok");
      expect(fn).toHaveBeenCalledTimes(2);
      expect(random).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("honors Retry-After as a floor over the computed backoff", async () => {
    vi.useFakeTimers();
    try {
      vi.spyOn(Math, "random").mockReturnValue(0);
      const fn = vi
        .fn()
        .mockRejectedValueOnce(
          new axios.AxiosError("busy", undefined, undefined, undefined, {
            status: 503,
            statusText: "Service Unavailable",
            headers: { "retry-after": "2" },
            config: {} as never,
            data: {},
          }),
        )
        .mockResolvedValue("ok");

      const promise = retry(fn, 2, 100);
      await vi.advanceTimersByTimeAsync(1999);
      expect(fn).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      await expect(promise).resolves.toBe("ok");
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not retry 430 quota errors", async () => {
    const fn = vi.fn().mockRejectedValue(
      new axios.AxiosError("quota", undefined, undefined, undefined, {
        status: 430,
        statusText: "Quota",
        headers: {},
        config: {} as never,
        data: {},
      }),
    );

    await expect(retry(fn, 3, 1)).rejects.toThrow();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("does not retry a cancelled request", async () => {
    const cancelled = new axios.AxiosError("canceled", "ERR_CANCELED");
    const fn = vi.fn().mockRejectedValue(cancelled);

    await expect(retry(fn, 5, 1)).rejects.toBe(cancelled);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("bails immediately when the signal is already aborted", async () => {
    const fn = vi.fn().mockResolvedValue("ok");
    const controller = new AbortController();
    controller.abort();

    await expect(retry(fn, 5, 1, controller.signal)).rejects.toThrow(
      /aborted/i,
    );
    expect(fn).not.toHaveBeenCalled();
  });

  it("stops retrying once the signal aborts during backoff", async () => {
    const controller = new AbortController();
    const fn = vi.fn().mockRejectedValue(new axios.AxiosError("network"));

    const promise = retry(fn, 5, 20, controller.signal);
    // Let the first attempt fail and enter the backoff delay, then abort.
    await Promise.resolve();
    controller.abort();

    await expect(promise).rejects.toThrow(/aborted/i);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("does not start a new attempt when abort follows the backoff timer", async () => {
    vi.useFakeTimers();
    try {
      vi.spyOn(Math, "random").mockReturnValue(1);
      const controller = new AbortController();
      const fn = vi.fn().mockRejectedValue(new axios.AxiosError("network"));
      const outcome = expect(
        retry(fn, 2, 20, controller.signal),
      ).rejects.toMatchObject({
        name: "AbortError",
      });

      await Promise.resolve();
      vi.advanceTimersByTime(20);
      controller.abort();

      await outcome;
      expect(fn).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
