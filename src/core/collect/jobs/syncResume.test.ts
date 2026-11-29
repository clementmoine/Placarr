import { describe, expect, it } from "vitest";

import {
  CATALOG_SYNC_RESUME_MAX_ATTEMPTS,
  planCatalogSyncResume,
} from "./syncResume";

describe("planCatalogSyncResume", () => {
  const now = new Date("2026-11-29T10:00:00Z");

  it("re-runs the same provider on the asked steps once the host reopens", () => {
    const plan = planCatalogSyncResume({
      payload: { providerId: "p", langs: ["fr"], only: ["x", "y"] },
      resume: { afterMs: 15 * 60_000, only: ["paper-faces"], reasons: [] },
      now,
    });
    expect(plan).toEqual({
      runAfter: new Date("2026-11-29T10:15:30Z"),
      payload: {
        providerId: "p",
        langs: ["fr"],
        only: ["paper-faces"],
        auto: true,
        resumeAttempt: 1,
      },
    });
  });

  it("keeps the original steps when the request named none", () => {
    const plan = planCatalogSyncResume({
      payload: { providerId: "p", only: ["x"], resumeAttempt: 2 },
      resume: { afterMs: 0, reasons: [] },
      now,
    });
    expect(plan?.payload.only).toEqual(["x"]);
    expect(plan?.payload.resumeAttempt).toBe(3);
  });

  it("stops after the attempt cap so a dead host cannot loop forever", () => {
    expect(
      planCatalogSyncResume({
        payload: {
          providerId: "p",
          resumeAttempt: CATALOG_SYNC_RESUME_MAX_ATTEMPTS,
        },
        resume: { afterMs: 0, reasons: [] },
        now,
      }),
    ).toBeNull();
  });

  it("does nothing without a resume request", () => {
    expect(
      planCatalogSyncResume({
        payload: { providerId: "p" },
        resume: null,
        now,
      }),
    ).toBeNull();
  });
});
