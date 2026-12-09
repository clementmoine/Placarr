import { afterEach, describe, expect, it, vi } from "vitest";

import { logHttpFailure } from "./failureLog";

function axiosError(status: number) {
  return Object.assign(new Error(`Request failed with status code ${status}`), {
    isAxiosError: true,
    response: { status },
  });
}

afterEach(() => vi.restoreAllMocks());

describe("logHttpFailure", () => {
  it("ne dit rien d'un arrêt voulu : délai de la file, job annulé, circuit ouvert", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    logHttpFailure(
      "[Philibert] Search failed",
      new DOMException("x", "AbortError"),
    );
    logHttpFailure("[Play-In] Search failed", { code: "ERR_CANCELED" });
    logHttpFailure(
      "[FullSet] Search request failed",
      Object.assign(new Error("circuit open"), { code: "ECIRCUITOPEN" }),
    );
    expect(error).not.toHaveBeenCalled();
  });

  it("résume un vrai échec en une ligne, sans pile", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    logHttpFailure("[Okkazeo] Search failed", axiosError(502));
    logHttpFailure("[MyLudo] Barcode lookup failed", new TypeError("boom"));
    expect(error.mock.calls).toEqual([
      ["[Okkazeo] Search failed: HTTP 502"],
      ["[MyLudo] Barcode lookup failed: TypeError: boom"],
    ]);
  });
});
