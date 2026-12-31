import { describe, expect, it } from "vitest";

import {
  noteHostCut,
  runWithSyncResumeScope,
  withSyncStep,
} from "./syncResume";

describe("runWithSyncResumeScope", () => {
  it("turns a host cut inside a declared step into a resume of that step", async () => {
    const { resume } = await runWithSyncResumeScope(() =>
      withSyncStep("faces", async () => {
        noteHostCut("cdn.test", 120_000);
        noteHostCut("cdn.test", 60_000);
      }),
    );
    expect(resume).toEqual({
      afterMs: 120_000,
      only: ["faces"],
      reasons: ["cdn.test coupé (faces)"],
    });
  });

  it("resumes the whole Sync when the cut step was not declared", async () => {
    const { resume } = await runWithSyncResumeScope(async () => {
      await withSyncStep("faces", async () => noteHostCut("a.test", 1_000));
      noteHostCut("b.test", 900_000);
    });
    expect(resume?.afterMs).toBe(900_000);
    expect(resume?.only).toBeUndefined();
  });

  it("unions the steps of several cut hosts", async () => {
    const { resume } = await runWithSyncResumeScope(async () => {
      await withSyncStep("a", async () => noteHostCut("x.test", 1));
      await withSyncStep("b", async () => noteHostCut("y.test", 2));
    });
    expect(resume?.only).toEqual(["a", "b"]);
  });

  it("returns no resume when no host was cut", async () => {
    const { result, resume } = await runWithSyncResumeScope(async () => 1);
    expect(result).toBe(1);
    expect(resume).toBeNull();
  });

  it("hands over the cut hosts when the Sync fails, and keeps the error", async () => {
    const boom = new Error("boom");
    const failed: unknown[] = [];
    await expect(
      runWithSyncResumeScope(
        async () => {
          noteHostCut("a.test", 60_000);
          throw boom;
        },
        (resume) => failed.push(resume),
      ),
    ).rejects.toBe(boom);
    expect(failed).toEqual([{ afterMs: 60_000, reasons: ["a.test coupé"] }]);
  });

  it("notes nothing outside a Sync (scripts, API routes, tests)", () => {
    expect(() => noteHostCut("x.test", 1)).not.toThrow();
  });
});
