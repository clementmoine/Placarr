import { describe, expect, it, vi, beforeEach } from "vitest";

import {
  API_PROVIDER_CONCURRENCY,
  configureProviderQueue,
  PACED_PROVIDER_CONCURRENCY,
  providerQueueSettings,
  PROVIDER_RESOLVE_TIMEOUT_INTERACTIVE_MS,
  resetMetadataProviderQueuesForTests,
  resolveMetadataProvidersInOrder,
  runQueuedMetadataProviderCall,
  STAGE_RESOLVE_CONCURRENCY_BACKGROUND,
  wrapMetadataProviderAdapter,
} from "@/core/enrich/providerQueue";
import { resetProviderRuntimeStatsForTests } from "@/core/enrich/providerRuntimeStats";
import { getJobAbortSignal, runWithJobAbortSignal } from "@/lib/http/jobAbort";
import {
  resetHostLimiterForTests,
  waitForHostSlot,
} from "@/lib/http/hostLimiter";

describe("metadataProviderQueue", () => {
  beforeEach(() => {
    resetMetadataProviderQueuesForTests();
    resetProviderRuntimeStatsForTests();
  });
  it("serializes calls for the same provider", async () => {
    resetMetadataProviderQueuesForTests();
    const order: number[] = [];

    const first = runQueuedMetadataProviderCall("screenscraper", async () => {
      order.push(1);
      await new Promise((resolve) => setTimeout(resolve, 20));
      order.push(2);
      return "first";
    });
    const second = runQueuedMetadataProviderCall("screenscraper", async () => {
      order.push(3);
      return "second";
    });

    await Promise.all([first, second]);
    expect(order).toEqual([1, 2, 3]);
  });

  it("allows different providers to run independently", async () => {
    resetMetadataProviderQueuesForTests();
    let igdbStarted = false;
    let ssFinished = false;

    const ss = runQueuedMetadataProviderCall("screenscraper", async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
      ssFinished = true;
      return "ss";
    });
    const igdb = runQueuedMetadataProviderCall("igdb", async () => {
      igdbStarted = true;
      expect(ssFinished).toBe(false);
      return "igdb";
    });

    await Promise.all([ss, igdb]);
    expect(igdbStarted).toBe(true);
    expect(ssFinished).toBe(true);
  });

  it("prioritizes interactive provider calls over background ones", async () => {
    resetMetadataProviderQueuesForTests();
    const order: string[] = [];

    const blocking = runQueuedMetadataProviderCall(
      "screenscraper",
      async () => {
        order.push("block-start");
        await new Promise((resolve) => setTimeout(resolve, 30));
        order.push("block-end");
        return "block";
      },
      "normal",
    );

    const normal = runQueuedMetadataProviderCall(
      "screenscraper",
      async () => {
        order.push("normal");
        return "normal";
      },
      "normal",
    );

    await new Promise((resolve) => setTimeout(resolve, 5));

    const interactive = runQueuedMetadataProviderCall(
      "screenscraper",
      async () => {
        order.push("high");
        return "interactive";
      },
      "high",
    );

    await Promise.all([blocking, normal, interactive]);
    expect(order).toEqual(["block-start", "block-end", "high", "normal"]);
  });

  it("resolves selected providers concurrently while preserving result order", async () => {
    const started: string[] = [];
    let fastFinished = false;
    const adapters = new Map([
      [
        "slow",
        {
          id: "slow",
          resolve: async () => {
            started.push("slow");
            await new Promise((resolve) => setTimeout(resolve, 30));
            expect(fastFinished).toBe(true);
            return { title: "slow" };
          },
        },
      ],
      [
        "fast",
        {
          id: "fast",
          resolve: async () => {
            started.push("fast");
            fastFinished = true;
            return { title: "fast" };
          },
        },
      ],
    ]);

    const byProvider = await resolveMetadataProvidersInOrder(
      ["slow", "fast"],
      { name: "Test" },
      adapters,
    );

    expect(started).toEqual(["slow", "fast"]);
    expect(Array.from(byProvider.keys())).toEqual(["slow", "fast"]);
    expect(byProvider.get("fast")?.title).toBe("fast");
  });

  it("caps background stage fan-out so scrapes do not all start at once", async () => {
    let active = 0;
    let peak = 0;
    const adapters = new Map(
      ["a", "b", "c", "d", "e", "f"].map((id) => [
        id,
        {
          id,
          resolve: async () => {
            active++;
            peak = Math.max(peak, active);
            await new Promise((resolve) => setTimeout(resolve, 20));
            active--;
            return { title: id };
          },
        },
      ]),
    );

    await resolveMetadataProvidersInOrder(
      ["a", "b", "c", "d", "e", "f"],
      { name: "Test", isBackground: true },
      adapters,
    );

    expect(peak).toBeLessThanOrEqual(STAGE_RESOLVE_CONCURRENCY_BACKGROUND);
  });

  it("keeps other results when a provider request aborts on its own", async () => {
    const adapters = new Map([
      [
        "aborted",
        {
          id: "aborted",
          resolve: async () => {
            throw new DOMException("Request aborted", "AbortError");
          },
        },
      ],
      ["healthy", { id: "healthy", resolve: async () => ({ title: "Test" }) }],
    ]);

    const results = await resolveMetadataProvidersInOrder(
      ["aborted", "healthy"],
      { name: "Test", signal: new AbortController().signal },
      adapters,
    );

    expect(results.get("aborted")).toBeNull();
    expect(results.get("healthy")?.title).toBe("Test");
  });

  it("returns null when a provider exceeds the soft timeout without aborting the stage", async () => {
    vi.useFakeTimers();
    try {
      const adapters = new Map([
        [
          "slow",
          {
            id: "slow",
            resolve: async (ctx: { signal?: AbortSignal }) => {
              await new Promise<void>((_resolve, reject) => {
                ctx.signal?.addEventListener(
                  "abort",
                  () => {
                    reject(new DOMException("Aborted", "AbortError"));
                  },
                  { once: true },
                );
              });
              return { title: "slow" };
            },
          },
        ],
        [
          "fast",
          {
            id: "fast",
            resolve: async () => ({ title: "fast" }),
          },
        ],
      ]);

      // Interactive path avoids setImmediate yields that fake timers do not flush.
      const pending = resolveMetadataProvidersInOrder(
        ["slow", "fast"],
        { name: "Test", isBackground: false },
        adapters,
      );
      await vi.advanceTimersByTimeAsync(
        PROVIDER_RESOLVE_TIMEOUT_INTERACTIVE_MS,
      );
      const byProvider = await pending;
      expect(byProvider.get("slow")).toBeNull();
      expect(byProvider.get("fast")?.title).toBe("fast");
    } finally {
      vi.useRealTimers();
    }
  });

  // 2026-12-04 : une source qui n'écoute pas le signal (parcours d'un index
  // page à page) tenait le job 125 s au-delà de son délai.
  it("n'attend pas une source sourde au signal au-delà de son délai", async () => {
    vi.useFakeTimers();
    try {
      const adapters = new Map([
        [
          "deaf",
          {
            id: "deaf",
            resolve: () => new Promise<null>(() => {}),
          },
        ],
      ]);
      let settled: unknown = "pending";
      void resolveMetadataProvidersInOrder(
        ["deaf"],
        { name: "Test", isBackground: false },
        adapters,
      ).then((byProvider) => {
        settled = byProvider.get("deaf");
      });
      await vi.advanceTimersByTimeAsync(
        PROVIDER_RESOLVE_TIMEOUT_INTERACTIVE_MS + 10,
      );
      expect(settled).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  // 2026-12-05 : une galerie ouvrant ses fiches une à une (Byparr, 5 s
  // chacune) continuait ses requêtes 12 s après son délai, pour un résultat
  // jeté. Les requêtes de la couche HTTP lisent le signal ambiant : celui de
  // la source doit s'y trouver, sans perdre celui du job.
  it("arrête les requêtes d'une source sourde à son délai, et à l'arrêt du job", async () => {
    vi.useFakeTimers();
    try {
      const seen: (AbortSignal | undefined)[] = [];
      const adapters = new Map([
        [
          "deaf",
          {
            id: "deaf",
            resolve: () => {
              seen.push(getJobAbortSignal());
              return new Promise<null>(() => {});
            },
          },
        ],
      ]);
      const run = (job?: AbortController) => {
        const call = () =>
          resolveMetadataProvidersInOrder(
            ["deaf"],
            { name: "Test", isBackground: false },
            adapters,
          );
        void (job ? runWithJobAbortSignal(job.signal, call) : call());
      };

      run();
      await vi.advanceTimersByTimeAsync(0);
      expect(seen[0]?.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(
        PROVIDER_RESOLVE_TIMEOUT_INTERACTIVE_MS + 10,
      );
      expect(seen[0]?.aborted).toBe(true);

      const job = new AbortController();
      run(job);
      await vi.advanceTimersByTimeAsync(0);
      expect(seen[1]?.aborted).toBe(false);
      job.abort();
      expect(seen[1]?.aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  // 2026-12-04 : avec 6 jobs en parallèle, les appels d'une source en file
  // unique expiraient sans avoir commencé (20 s d'attente) — l'objet perdait
  // cette source sans qu'aucune requête soit partie.
  it("does not count the wait for the provider's own queue against its soft timeout", async () => {
    vi.useFakeTimers();
    try {
      configureProviderQueue("serial-mock", { auth: { kind: "scrape" } });
      const work = PROVIDER_RESOLVE_TIMEOUT_INTERACTIVE_MS * 0.6;
      const adapter = wrapMetadataProviderAdapter({
        id: "serial-mock",
        resolve: async (ctx) => {
          await new Promise<void>((resolve, reject) => {
            const timer = setTimeout(resolve, work);
            ctx.signal?.addEventListener(
              "abort",
              () => {
                clearTimeout(timer);
                reject(new DOMException("Aborted", "AbortError"));
              },
              { once: true },
            );
          });
          return { title: ctx.name };
        },
      });
      const adapters = new Map([["serial-mock", adapter]]);

      // Deux objets enrichis en même temps : le second attend son tour.
      const first = resolveMetadataProvidersInOrder(
        ["serial-mock"],
        { name: "Premier", isBackground: false },
        adapters,
      );
      const second = resolveMetadataProvidersInOrder(
        ["serial-mock"],
        { name: "Second", isBackground: false },
        adapters,
      );
      await vi.advanceTimersByTimeAsync(work * 2 + 10);

      expect((await first).get("serial-mock")?.title).toBe("Premier");
      expect((await second).get("serial-mock")?.title).toBe("Second");
    } finally {
      vi.useRealTimers();
    }
  });

  it("invokes onProviderResult as each provider finishes without skipping the rest", async () => {
    resetMetadataProviderQueuesForTests();
    const seen: string[] = [];
    const adapters = new Map(
      ["a", "b", "c"].map((id) => [
        id,
        {
          id,
          resolve: async () => {
            await new Promise((resolve) => setTimeout(resolve, 5));
            return { title: id };
          },
        },
      ]),
    );

    const byProvider = await resolveMetadataProvidersInOrder(
      ["a", "b", "c"],
      { name: "Test", isBackground: false },
      adapters,
      {
        onProviderResult: ({ providerId, result }) => {
          seen.push(providerId);
          expect(result?.title).toBe(providerId);
        },
      },
    );

    expect(seen.sort()).toEqual(["a", "b", "c"]);
    expect(Array.from(byProvider.keys())).toEqual(["a", "b", "c"]);
  });
});

describe("providerQueueSettings", () => {
  // ADR-037 : l'espacement se fait requête par requête, par host ; une
  // recherche peut en chevaucher une autre de la même source.
  it("lets a scrape overlap a second search, paced per request", () => {
    expect(providerQueueSettings({ auth: { kind: "scrape" } })).toEqual({
      concurrency: PACED_PROVIDER_CONCURRENCY,
      minIntervalMs: 0,
    });
  });

  it("carries a declared interval and lets searches overlap", () => {
    expect(
      providerQueueSettings({
        auth: { kind: "key", env: ["IGDB"], free: true },
        minRequestIntervalMs: 250,
      }),
    ).toEqual({ concurrency: PACED_PROVIDER_CONCURRENCY, minIntervalMs: 250 });
  });

  it("keeps rate-limited providers serial even without an interval", () => {
    expect(
      providerQueueSettings({
        auth: { kind: "none" },
        rateLimited: true,
      }),
    ).toEqual({ concurrency: 1, minIntervalMs: 0 });
  });

  it("lets an unthrottled API provider run in parallel", () => {
    expect(providerQueueSettings({ auth: { kind: "none" } })).toEqual({
      concurrency: API_PROVIDER_CONCURRENCY,
      minIntervalMs: 0,
    });
  });

  it("honours an explicit ceiling", () => {
    expect(
      providerQueueSettings({
        auth: { kind: "scrape" },
        maxConcurrentRequests: 2,
      }),
    ).toEqual({ concurrency: 2, minIntervalMs: 0 });
  });
});

describe("configureProviderQueue", () => {
  it("runs API calls in parallel and rate-limited sources one at a time", async () => {
    resetMetadataProviderQueuesForTests();
    configureProviderQueue("parallel-api", { auth: { kind: "none" } });
    configureProviderQueue("serial-scrape", {
      auth: { kind: "scrape" },
      rateLimited: true,
    });

    const peaks = { api: 0, scrape: 0 };
    const active = { api: 0, scrape: 0 };
    const call = (id: "parallel-api" | "serial-scrape") => {
      const key = id === "parallel-api" ? "api" : "scrape";
      return runQueuedMetadataProviderCall(id, async () => {
        active[key] += 1;
        peaks[key] = Math.max(peaks[key], active[key]);
        await new Promise((resolve) => setTimeout(resolve, 10));
        active[key] -= 1;
      });
    };

    await Promise.all([
      call("parallel-api"),
      call("parallel-api"),
      call("parallel-api"),
      call("serial-scrape"),
      call("serial-scrape"),
    ]);

    expect(peaks.api).toBe(3);
    expect(peaks.scrape).toBe(1);
  });

  it("runs each search under its source's declared request interval", async () => {
    resetMetadataProviderQueuesForTests();
    resetHostLimiterForTests();
    configureProviderQueue("paced-api", {
      auth: { kind: "none" },
      minRequestIntervalMs: 40,
    });

    const startedAt: number[] = [];
    const t0 = Date.now();
    // Deux recherches qui se chevauchent : leurs requêtes vers le même host
    // restent à 40 ms d'écart au moins.
    const search = () =>
      runQueuedMetadataProviderCall("paced-api", async () => {
        await waitForHostSlot("https://paced.test/a");
        startedAt.push(Date.now() - t0);
      });
    await Promise.all([search(), search()]);

    expect(startedAt).toHaveLength(2);
    expect(startedAt[1]! - startedAt[0]!).toBeGreaterThanOrEqual(38);
  });
});
