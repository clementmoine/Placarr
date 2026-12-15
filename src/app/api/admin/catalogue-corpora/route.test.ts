import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ enqueue: vi.fn() }));

vi.mock("@/lib/auth", () => ({
  requireAdmin: async () => ({ user: { id: "u1", role: "admin" } }),
}));
vi.mock("@/lib/http/rateLimit", () => ({
  consumeRateLimit: () => ({ allowed: true }),
}));
vi.mock("@/core/catalog/catalog", () => {
  const mdl = { info: { id: "demo", label: "Démo" }, catalog: {} };
  return {
    discoverCatalogProviderModules: () => [mdl],
    getCatalogProviderModule: (id: string) => (id === "demo" ? mdl : undefined),
  };
});
vi.mock("@/core/collect/jobs/workQueue", () => ({
  BACKGROUND_WORK_KIND: { catalogProviderSync: "catalogProviderSync" },
  enqueueBackgroundWorkJob: h.enqueue,
}));

import { POST } from "./route";

function post(body: unknown) {
  return POST(
    new NextRequest("http://localhost/api/admin/catalogue-corpora", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

describe("POST /api/admin/catalogue-corpora", () => {
  beforeEach(() => {
    h.enqueue.mockReset().mockResolvedValue({ id: "job1" });
  });

  it("met en file la Sync avec les options envoyées", async () => {
    const res = await post({
      providerId: "demo",
      auto: true,
      only: ["faces"],
      langs: "fr,en",
      limit: 5,
      extractScope: "catalogue",
    });

    expect(res.status).toBe(200);
    expect(h.enqueue.mock.calls[0]![0].payload).toEqual({
      providerId: "demo",
      source: "admin",
      auto: true,
      only: ["faces"],
      langs: ["fr", "en"],
      limit: 5,
      extractScope: "catalogue",
    });
    expect((await post({ all: true })).status).toBe(200);
  });

  it("refuse en 400 un corps invalide", async () => {
    for (const body of [
      "pas du json",
      {},
      { providerId: 3 },
      { providerId: "inconnu" },
      { all: "oui" },
      { providerId: "demo", only: [3] },
      { providerId: "demo", limit: {} },
    ]) {
      expect((await post(body)).status, JSON.stringify(body)).toBe(400);
    }
    expect(h.enqueue).not.toHaveBeenCalled();
  });
});
