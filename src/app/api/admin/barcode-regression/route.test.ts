import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({
  requireAdmin: async () => ({ user: { id: "u1", role: "admin" } }),
}));

import { DEFAULT_BARCODE_REGRESSION_CASES } from "@/core/identify/lookup/regressionCases";

import { POST } from "./route";

const lookup = vi.fn();

function post(body?: unknown) {
  return POST(
    new NextRequest("http://localhost/api/admin/barcode-regression", {
      method: "POST",
      body:
        body === undefined || typeof body === "string"
          ? (body as string | undefined)
          : JSON.stringify(body),
    }),
  );
}

describe("POST /api/admin/barcode-regression", () => {
  beforeEach(() => {
    lookup.mockReset().mockImplementation(async () => Response.json({}));
    vi.stubGlobal("fetch", lookup);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("rejoue les cas connus quand le corps est vide", async () => {
    const res = await post();

    expect(res.status).toBe(200);
    expect((await res.json()).totalCount).toBe(
      DEFAULT_BARCODE_REGRESSION_CASES.length,
    );
  });

  it("rejoue les codes ou les cas envoyés", async () => {
    const codes = await post({
      barcodes: ["3307211503465"],
      type: "games",
      refresh: false,
      concurrency: 1,
    });
    expect(await codes.json()).toMatchObject({ totalCount: 1, refresh: false });
    expect(String(lookup.mock.calls[0]![0])).toContain("q=3307211503465");

    const cases = await post({ cases: [DEFAULT_BARCODE_REGRESSION_CASES[0]] });
    expect((await cases.json()).results[0].case).toEqual(
      DEFAULT_BARCODE_REGRESSION_CASES[0],
    );
  });

  it("refuse en 400 un corps invalide", async () => {
    for (const body of [
      "pas du json",
      { barcodes: "3307211503465" },
      { barcodes: [3307211503465] },
      { cases: [{ id: "x" }] },
      { refresh: "non" },
    ]) {
      expect((await post(body)).status, JSON.stringify(body)).toBe(400);
    }
    expect(lookup).not.toHaveBeenCalled();
  });
});
