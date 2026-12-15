import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

const h = vi.hoisted(() => ({
  authReturn: { user: { role: "admin" } } as unknown,
  read: vi.fn(),
  set: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requireAdmin: vi.fn(async () => h.authReturn),
}));
vi.mock("@/core/collect/jobs/workQueue", () => ({
  readPausedBackgroundWorkKinds: h.read,
  setPausedBackgroundWorkKinds: h.set,
}));

import { GET, PUT } from "./route";

function put(body: unknown) {
  return PUT(
    new Request("http://localhost/api/admin/work-queue/pause", {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  );
}

describe("/api/admin/work-queue/pause", () => {
  beforeEach(() => {
    h.authReturn = { user: { role: "admin" } } as unknown;
    h.read.mockReset().mockResolvedValue(["priceRefresh"]);
    h.set.mockReset().mockImplementation(async (kinds: string[]) => kinds);
  });

  it("refuse un non-admin", async () => {
    h.authReturn = NextResponse.json({ error: "no" }, { status: 401 });
    expect((await GET()).status).toBe(401);
    expect((await put({ kinds: [] })).status).toBe(401);
    expect(h.set).not.toHaveBeenCalled();
  });

  it("renvoie les types en pause", async () => {
    expect(await (await GET()).json()).toEqual({ kinds: ["priceRefresh"] });
  });

  it("remplace la liste et refuse un corps sans liste", async () => {
    expect(await (await put({ kinds: ["metadataRefresh", 3] })).json()).toEqual(
      { kinds: ["metadataRefresh"] },
    );
    expect((await put({ kinds: "x" })).status).toBe(400);
    expect((await put(null)).status).toBe(400);
    expect(await (await put({})).json()).toMatchObject({
      error: "kinds must be a list",
    });
  });
});
