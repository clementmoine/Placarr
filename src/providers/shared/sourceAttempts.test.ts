import { describe, expect, it } from "vitest";

import { runWithSyncReport } from "@/lib/http/syncReport";

import { createSourceAttempts } from "./sourceAttempts";

describe("createSourceAttempts", () => {
  it("passe la source en panne, garde la suite et le dit", async () => {
    const { attempt, failures } = createSourceAttempts();
    const { result, sources } = await runWithSyncReport(async () => [
      await attempt("A", () => {
        throw new Error("liste absente");
      }),
      await attempt("B", async () => 2),
    ]);
    expect(result).toEqual([null, 2]);
    expect(failures).toEqual([{ source: "A", error: "liste absente" }]);
    expect(sources.map((s) => [s.source, s.failed])).toEqual([["A", 1]]);
  });

  it("laisse passer une annulation", async () => {
    const { attempt } = createSourceAttempts();
    const abort = new DOMException("stop", "AbortError");
    await expect(
      attempt("A", () => {
        throw abort;
      }),
    ).rejects.toBe(abort);
  });
});
