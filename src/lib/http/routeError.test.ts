import { describe, expect, it, vi } from "vitest";

import { internalServerError } from "./routeError";

describe("internalServerError", () => {
  it("journalise l'erreur et répond 500 avec le message par défaut", async () => {
    const log = { error: vi.fn() };
    const boom = new Error("boom");
    const res = internalServerError(log, boom);
    expect(log.error).toHaveBeenCalledWith("", boom);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Internal server error" });
  });

  it("garde le contexte du journal et le message de la route", async () => {
    const log = { error: vi.fn() };
    const res = internalServerError(log, "x", {
      context: "Error deleting item:",
      message: "Failed to delete item",
    });
    expect(log.error).toHaveBeenCalledWith("Error deleting item:", "x");
    expect(await res.json()).toEqual({ error: "Failed to delete item" });
  });
});
