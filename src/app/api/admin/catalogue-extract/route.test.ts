import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ enqueue: vi.fn() }));

vi.mock("@/lib/auth", () => ({
  requireAdmin: async () => ({ user: { id: "u1", role: "admin" } }),
}));
vi.mock("@/core/collect/jobs/workQueue", () => ({
  BACKGROUND_WORK_KIND: { catalogProviderSync: "catalogProviderSync" },
  enqueueBackgroundWorkJob: h.enqueue,
}));
vi.mock("@/lib/admin/catalogueExtractRunner", () => ({
  catalogueExtractTargets: () => ["demo"],
  catalogueExtractLabel: (target: string) => target,
  normalizeCatalogueExtractScope: (scope: unknown) => scope ?? "inventory",
  normalizeCatalogueExtractTarget: (target: string) =>
    target === "demo" ? target : null,
}));
vi.mock("@/lib/admin/cataloguePacks", () => ({
  cataloguePackForExtractTarget: () => ({ id: "demo" }),
}));
vi.mock("@/lib/admin/catalogueExtractLog", () => ({
  beginCatalogueExtractLog: async () => undefined,
}));
vi.mock("@/providers/shared/packOwner", () => ({
  catalogProviderIdsForDataPack: () => ["demo"],
}));

import { POST } from "./route";

function post(body: unknown) {
  return POST(
    new NextRequest("http://localhost/api/admin/catalogue-extract", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

describe("POST /api/admin/catalogue-extract", () => {
  beforeEach(() => {
    h.enqueue.mockReset().mockResolvedValue({ id: "job1" });
  });

  it("met en file la Sync de la cible demandée", async () => {
    const res = await post({ target: "demo", scope: "catalogue" });

    expect(res.status).toBe(200);
    expect(h.enqueue.mock.calls[0]![0].payload).toMatchObject({
      providerId: "demo",
      extractScope: "catalogue",
    });
    expect((await post({ target: "demo" })).status).toBe(200);
  });

  it("refuse en 400 un corps invalide", async () => {
    for (const body of [
      "pas du json",
      {},
      { target: "inconnue" },
      { target: ["demo"] },
      { target: "demo", scope: 3 },
    ]) {
      expect((await post(body)).status, JSON.stringify(body)).toBe(400);
    }
    expect(h.enqueue).not.toHaveBeenCalled();
  });
});
