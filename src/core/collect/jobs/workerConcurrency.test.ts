import { describe, expect, it } from "vitest";

import { resolveInteractiveWorkerConcurrency } from "./workerConcurrency";

describe("resolveInteractiveWorkerConcurrency", () => {
  it("defaults to 6 without FlareSolverr", () => {
    expect(resolveInteractiveWorkerConcurrency({})).toEqual({
      concurrency: 6,
      cappedForFlare: false,
    });
  });

  it("defaults to 2 when Byparr is configured", () => {
    expect(
      resolveInteractiveWorkerConcurrency({
        BYPARR_URL: "http://localhost:8191",
      }),
    ).toEqual({ concurrency: 2, cappedForFlare: false });
  });

  it("still honors legacy FLARESOLVERR_URL for the concurrency cap", () => {
    expect(
      resolveInteractiveWorkerConcurrency({
        FLARESOLVERR_URL: "http://localhost:8191",
      }),
    ).toEqual({ concurrency: 2, cappedForFlare: false });
  });

  it("caps explicit high concurrency at twice the Byparr parallelism", () => {
    expect(
      resolveInteractiveWorkerConcurrency({
        FLARESOLVERR_URL: "http://localhost:8191",
        WORKER_CONCURRENCY: "10",
      }),
    ).toEqual({ concurrency: 6, cappedForFlare: true });
    expect(
      resolveInteractiveWorkerConcurrency({
        BYPARR_URL: "http://localhost:8191",
        WORKER_CONCURRENCY: "6",
      }),
    ).toEqual({ concurrency: 6, cappedForFlare: false });
    expect(
      resolveInteractiveWorkerConcurrency({
        BYPARR_URL: "http://localhost:8191",
        BYPARR_CONCURRENCY: "1",
        WORKER_CONCURRENCY: "6",
      }),
    ).toEqual({ concurrency: 2, cappedForFlare: true });
  });

  it("allows forcing high concurrency past the Flare cap", () => {
    expect(
      resolveInteractiveWorkerConcurrency({
        FLARESOLVERR_URL: "http://localhost:8191",
        WORKER_CONCURRENCY: "10",
        WORKER_CONCURRENCY_FORCE: "1",
      }),
    ).toEqual({ concurrency: 10, cappedForFlare: false });
  });
});
