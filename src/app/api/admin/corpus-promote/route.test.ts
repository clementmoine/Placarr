import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ decide: vi.fn(), enqueue: vi.fn() }));

vi.mock("@/lib/auth", () => ({
  requireAdmin: async () => ({ user: { id: "u1", role: "admin" } }),
}));
vi.mock("@/lib/http/rateLimit", () => ({
  consumeRateLimit: () => ({ allowed: true }),
}));
vi.mock("@/core/catalog/corpusPromote", () => ({
  decideCorpusPromoteCandidate: h.decide,
  enqueueCorpusPromoteCandidate: h.enqueue,
  listCorpusPromoteCandidates: vi.fn(),
}));

import { POST } from "./route";

function post(body: unknown) {
  return POST(
    new NextRequest("http://localhost/api/admin/corpus-promote", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

describe("POST /api/admin/corpus-promote", () => {
  beforeEach(() => {
    h.decide.mockReset().mockResolvedValue({ id: "c1", status: "accepted" });
    h.enqueue.mockReset().mockResolvedValue({ id: "c1" });
  });

  it("propose un objet, puis tranche un candidat", async () => {
    expect((await post({ itemId: " i1 " })).status).toBe(200);
    expect(h.enqueue).toHaveBeenCalledWith("i1");

    const res = await post({ id: "c1", status: "accepted", note: " ok " });
    expect(res.status).toBe(200);
    expect(h.decide).toHaveBeenCalledWith("c1", "accepted", "ok");
  });

  it("refuse en 400 un corps invalide", async () => {
    for (const body of [
      "pas du json",
      {},
      { itemId: 3 },
      { id: 3, status: "accepted" },
      { id: "c1", status: "accepted", note: {} },
    ]) {
      expect((await post(body)).status, JSON.stringify(body)).toBe(400);
    }
    expect(h.decide).not.toHaveBeenCalled();
    expect(h.enqueue).not.toHaveBeenCalled();
  });
});
