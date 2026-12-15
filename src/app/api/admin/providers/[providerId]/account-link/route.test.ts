import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

const h = vi.hoisted(() => ({
  authReturn: { user: { role: "admin" } } as unknown,
  module: undefined as unknown,
}));

vi.mock("@/lib/auth", () => ({
  requireAdmin: vi.fn(async () => h.authReturn),
}));
vi.mock("@/core/catalog/catalog", () => ({
  getProviderModule: vi.fn(() => h.module),
}));

import { GET, POST } from "./route";

const context = (providerId: string) => ({
  params: Promise.resolve({ providerId }),
});

const accountLink = {
  status: vi.fn(async () => ({
    linked: true,
    expiresAt: "2028-06-04T00:00:00.000Z",
    consentUrl: "https://consent.example/authorize",
  })),
  complete: vi.fn(async () => ({
    ok: true as const,
    expiresAt: "2028-06-04T00:00:00.000Z",
  })),
};

function post(body: unknown) {
  return new Request("http://localhost/api", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
}

describe("/api/admin/providers/[providerId]/account-link", () => {
  beforeEach(() => {
    h.authReturn = { user: { role: "admin" } } as unknown;
    h.module = { accountLink };
    accountLink.status.mockClear();
    accountLink.complete.mockClear();
  });

  it("refuse un non-admin", async () => {
    h.authReturn = NextResponse.json(
      { error: "Unauthorized" },
      { status: 401 },
    );
    const res = await GET(new Request("http://localhost/api"), context("x"));
    expect(res.status).toBe(401);
  });

  it("404 pour une source sans compte à lier", async () => {
    h.module = {};
    const res = await GET(new Request("http://localhost/api"), context("x"));
    expect(res.status).toBe(404);
  });

  it("renvoie l'état de la liaison", async () => {
    const res = await GET(new Request("http://localhost/api"), context("x"));
    expect(await res.json()).toEqual({
      linked: true,
      expiresAt: "2028-06-04T00:00:00.000Z",
      consentUrl: "https://consent.example/authorize",
    });
  });

  it("passe l'adresse d'arrivée à la source", async () => {
    const res = await POST(
      post({ returnUrl: " https://back?code=c " }),
      context("x"),
    );
    expect(res.status).toBe(200);
    expect(accountLink.complete).toHaveBeenCalledWith("https://back?code=c");
  });

  it("dit pourquoi dans `reason`, que le panneau affiche", async () => {
    const res = await POST(post({ returnUrl: 3 }), context("x"));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      ok: false,
      reason: "returnUrl requis",
    });
    expect((await POST(post(null), context("x"))).status).toBe(400);
    expect(accountLink.complete).not.toHaveBeenCalled();
  });

  it("400 sans adresse, ou quand la source refuse", async () => {
    expect((await POST(post({}), context("x"))).status).toBe(400);
    accountLink.complete.mockResolvedValueOnce({
      ok: false,
      reason: "pas de code",
    } as never);
    const res = await POST(post({ returnUrl: "https://back" }), context("x"));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, reason: "pas de code" });
  });
});
