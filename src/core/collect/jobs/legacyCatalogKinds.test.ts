/**
 * Lignes de la file écrites du temps où chaque index local avait sa sorte de
 * job. Leur valeur est un format stocké : elles doivent rester exécutables,
 * avec le vrai registre et les vrais crochets de leurs providers.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  updateMany: vi.fn(async () => ({ count: 1 })),
  findFirst: vi.fn(async () => null),
  findUnique: vi.fn(async (): Promise<unknown> => ({
    status: "running",
    payload: {},
  })),
  propagate: vi.fn(async () => 0),
  autoLink: vi.fn(async () => ({ linked: 0, proposed: 0 })),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    backgroundWorkJob: {
      updateMany: h.updateMany,
      findFirst: h.findFirst,
      findUnique: h.findUnique,
    },
  },
}));
vi.mock("@/core/collect/jobs/printCatalogPropagate", () => ({
  enqueuePrintCatalogPropagate: h.propagate,
}));
vi.mock("@/core/collect/jobs/catalogAutoLink", () => ({
  runCatalogAutoLink: h.autoLink,
}));

import { getProviderModule } from "@/core/catalog/catalog";

import { catalogSyncKinds, withLegacyCatalogKinds } from "./legacyCatalogKinds";
import { isBackgroundWorkInterruptedError } from "./workJobOutcome";
import {
  CATALOG_WORKER_KINDS,
  INTERACTIVE_WORKER_KINDS,
  type BackgroundWorkJobRow,
} from "./workQueue";
import { executeBackgroundWorkJob } from "./workRunner";

const STORED_KINDS = [
  ["icollectCatalogSync", "icollect"],
  ["launchboxIndexSync", "launchbox"],
  ["nointroIndexSync", "nointro"],
] as const;

function job(kind: string, payload: unknown): BackgroundWorkJobRow {
  return {
    id: "job-ancien",
    kind,
    payload,
    attempts: 1,
    itemId: null,
    userId: null,
  } as unknown as BackgroundWorkJobRow;
}

function spyRefresh(providerId: string) {
  const catalog = getProviderModule(providerId)?.catalog;
  if (!catalog) throw new Error(`${providerId} sans catalogue`);
  return vi.spyOn(catalog, "refresh").mockResolvedValue(undefined);
}

describe.each(STORED_KINDS)("ligne ancienne %s", (kind, providerId) => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ["tick de fond", { tick: true }, true],
    ["sans origine", {}, true],
    ["payload nul", null, true],
    ["clic admin", { source: "admin", allowDownload: true }, false],
  ])("%s → le refresh de son provider", async (_label, payload, auto) => {
    const refresh = spyRefresh(providerId);

    await executeBackgroundWorkJob(job(kind, payload));

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledWith(expect.objectContaining({ auto }));
  });

  it("laisse remonter l'échec du refresh, pour la reprise du worker", async () => {
    spyRefresh(providerId).mockRejectedValue(new Error("index illisible"));

    await expect(executeBackgroundWorkJob(job(kind, {}))).rejects.toThrow(
      "index illisible",
    );
  });

  it("suit la voie d'une Sync : verrou rafraîchi, signal, propagation", async () => {
    const refresh = spyRefresh(providerId);

    await executeBackgroundWorkJob(job(kind, { tick: true }));

    expect(refresh).toHaveBeenCalledWith(
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(h.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "job-ancien", status: "running" },
        data: expect.objectContaining({ lockedAt: expect.any(Date) }),
      }),
    );
    expect(h.propagate).toHaveBeenCalledWith({ providerId });
    expect(h.autoLink).toHaveBeenCalledWith({ providerId });
  });

  it("s'interrompt au rechargement du worker au lieu de rester en cours", async () => {
    const refresh = spyRefresh(providerId).mockImplementation(
      (opts) =>
        new Promise((_resolve, reject) => {
          opts?.signal?.addEventListener("abort", () =>
            reject(opts.signal?.reason),
          );
        }),
    );
    const worker = new AbortController();
    const run = executeBackgroundWorkJob(job(kind, {}), {
      signal: worker.signal,
    }).catch((error: unknown) => error);
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
    worker.abort(new Error("rechargement"));

    expect(isBackgroundWorkInterruptedError(await run)).toBe(true);
  });

  it("est réclamée par tout worker qui prend les Sync catalogue", () => {
    expect(catalogSyncKinds()).toContain(kind);
    expect(withLegacyCatalogKinds(CATALOG_WORKER_KINDS)).toContain(kind);
    expect(withLegacyCatalogKinds(INTERACTIVE_WORKER_KINDS)).toContain(kind);
    expect(withLegacyCatalogKinds(["metadataRefresh"])).toEqual([
      "metadataRefresh",
    ]);
    expect(withLegacyCatalogKinds([])).toEqual([]);
    expect(withLegacyCatalogKinds(null)).toBeNull();
  });
});
