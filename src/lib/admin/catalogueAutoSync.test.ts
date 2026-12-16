import { describe, expect, it } from "vitest";

import {
  catalogAutoSyncDue,
  duplicateCatalogProviderSyncIdsToCancel,
} from "@/lib/admin/catalogueAutoSync";
import { BACKGROUND_WORK_STATUS } from "@/core/collect/jobs/workQueue";

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-12-16T12:00:00Z");
const RECHECK_MS = 30 * DAY;

function statusAt(daysAgo: number | null, over: { stale?: boolean } = {}) {
  return {
    empty: false,
    stale: over.stale ?? true,
    lastSyncAt:
      daysAgo == null
        ? null
        : new Date(NOW.getTime() - daysAgo * DAY).toISOString(),
  };
}

describe("catalogAutoSyncDue", () => {
  it.each([undefined, "living"] as const)(
    "ligne vivante (%s) : suit `stale`, quel que soit l'âge",
    (lifecycle) => {
      const base = { lifecycle, now: NOW, finishedRecheckMs: RECHECK_MS };
      expect(catalogAutoSyncDue({ ...base, status: statusAt(3) })).toBe(true);
      expect(
        catalogAutoSyncDue({ ...base, status: statusAt(90, { stale: false }) }),
      ).toBe(false);
    },
  );

  it("ligne terminée : pas relancée parce qu'elle est seulement périmée", () => {
    expect(
      catalogAutoSyncDue({
        lifecycle: "finished",
        status: statusAt(10),
        now: NOW,
        finishedRecheckMs: RECHECK_MS,
      }),
    ).toBe(false);
  });

  it("ligne terminée : recontrôlée une fois le délai passé", () => {
    expect(
      catalogAutoSyncDue({
        lifecycle: "finished",
        status: statusAt(31),
        now: NOW,
        finishedRecheckMs: RECHECK_MS,
      }),
    ).toBe(true);
  });

  it("ligne terminée jamais synchronisée ou vide : à faire", () => {
    const base = {
      lifecycle: "finished",
      now: NOW,
      finishedRecheckMs: RECHECK_MS,
    } as const;
    expect(catalogAutoSyncDue({ ...base, status: statusAt(null) })).toBe(true);
    expect(
      catalogAutoSyncDue({
        ...base,
        status: { ...statusAt(1), empty: true },
      }),
    ).toBe(true);
  });

  it("catalogue vide mais pas périmé (aucune source à synchroniser) : rien", () => {
    for (const lifecycle of [undefined, "finished"] as const) {
      expect(
        catalogAutoSyncDue({
          lifecycle,
          status: { empty: true, stale: false, lastSyncAt: null },
          now: NOW,
          finishedRecheckMs: RECHECK_MS,
        }),
      ).toBe(false);
    }
  });

  it("ligne terminée à jour selon son propre statut : rien à faire", () => {
    expect(
      catalogAutoSyncDue({
        lifecycle: "finished",
        status: statusAt(400, { stale: false }),
        now: NOW,
        finishedRecheckMs: RECHECK_MS,
      }),
    ).toBe(false);
  });
});

describe("duplicateCatalogProviderSyncIdsToCancel", () => {
  const t0 = new Date("2026-09-19T12:00:00Z");
  const t1 = new Date("2026-09-19T12:01:00Z");
  const t2 = new Date("2026-09-19T12:02:00Z");

  it("keeps a single pending job per provider (oldest)", () => {
    expect(
      duplicateCatalogProviderSyncIdsToCancel([
        {
          id: "a1",
          status: BACKGROUND_WORK_STATUS.pending,
          providerId: "dbsfw",
          createdAt: t0,
        },
        {
          id: "a2",
          status: BACKGROUND_WORK_STATUS.pending,
          providerId: "dbsfw",
          createdAt: t1,
        },
        {
          id: "a3",
          status: BACKGROUND_WORK_STATUS.pending,
          providerId: "dbsfw",
          createdAt: t2,
        },
        {
          id: "b1",
          status: BACKGROUND_WORK_STATUS.pending,
          providerId: "dbscg",
          createdAt: t0,
        },
      ]),
    ).toEqual(["a2", "a3"]);
  });

  it("prefers the running job over older pendings", () => {
    expect(
      duplicateCatalogProviderSyncIdsToCancel([
        {
          id: "old",
          status: BACKGROUND_WORK_STATUS.pending,
          providerId: "dbsfw",
          createdAt: t0,
        },
        {
          id: "run",
          status: BACKGROUND_WORK_STATUS.running,
          providerId: "dbsfw",
          createdAt: t1,
        },
        {
          id: "new",
          status: BACKGROUND_WORK_STATUS.pending,
          providerId: "dbsfw",
          createdAt: t2,
        },
      ]),
    ).toEqual(["old", "new"]);
  });

  it("leaves singleton jobs alone", () => {
    expect(
      duplicateCatalogProviderSyncIdsToCancel([
        {
          id: "only",
          status: BACKGROUND_WORK_STATUS.pending,
          providerId: "tcgdex",
          createdAt: t0,
        },
      ]),
    ).toEqual([]);
  });
});
