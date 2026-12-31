import { describe, expect, it } from "vitest";

import {
  CATALOG_SYNC_RESUME_MAX_ATTEMPTS,
  FAILED_SYNC_RESUME_MIN_MS,
  planCatalogSyncResume,
  resumeAfterFailedSync,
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

describe("resumeAfterFailedSync", () => {
  const unreachable = Object.assign(
    new Error("getaddrinfo ENOTFOUND host.test"),
    { code: "ENOTFOUND" },
  );

  it("resumes after a Sync whose host could not be reached", () => {
    expect(resumeAfterFailedSync(unreachable, null)).toEqual({
      afterMs: FAILED_SYNC_RESUME_MIN_MS,
      reasons: ["getaddrinfo ENOTFOUND host.test"],
    });
  });

  it("sees the unreachable host behind a provider's own error", () => {
    const wrapped = new Error("version introuvable", { cause: unreachable });
    expect(resumeAfterFailedSync(wrapped, null)).not.toBeNull();
  });

  it("replays the whole Sync: the steps after the failure never ran", () => {
    expect(
      resumeAfterFailedSync(new Error("boom"), {
        afterMs: 60 * 60_000,
        only: ["faces"],
        reasons: ["cdn.test coupé (faces)"],
      }),
    ).toEqual({
      afterMs: 60 * 60_000,
      reasons: ["cdn.test coupé (faces)"],
    });
  });

  it("waits a minimum even when the circuit is about to reopen", () => {
    expect(
      resumeAfterFailedSync(new Error("boom"), { afterMs: 5, reasons: [] })
        ?.afterMs,
    ).toBe(FAILED_SYNC_RESUME_MIN_MS);
  });

  it("does not resume a failure that is not the network's", () => {
    expect(resumeAfterFailedSync(new Error("bad JSON"), null)).toBeNull();
    const answered = Object.assign(new Error("404"), {
      code: "ENOTFOUND",
      response: { status: 404 },
    });
    expect(resumeAfterFailedSync(answered, null)).toBeNull();
  });
});
