import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const h = vi.hoisted(() => ({
  requireGuestOrHigher: vi.fn(),
  suggestShelfArt: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requireGuestOrHigher: h.requireGuestOrHigher,
}));
vi.mock("@/core/catalog/shelfArt", () => ({
  suggestShelfArt: h.suggestShelfArt,
}));

import { GET } from "./route";

const request = (query: string) =>
  new NextRequest(`http://localhost/api/shelves/art?${query}`);

describe("GET /api/shelves/art", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.requireGuestOrHigher.mockResolvedValue({
      user: { id: "u1", role: "admin" },
    });
    h.suggestShelfArt.mockResolvedValue({
      suggestions: [{ url: "https://x.test/logo.png" }],
    });
  });

  it("rend les logos suggérés pour une étagère de n'importe quel type", async () => {
    const response = await GET(request("name=Pok%C3%A9mon&type=tcg"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      suggestions: [{ url: "https://x.test/logo.png" }],
    });
    expect(h.suggestShelfArt).toHaveBeenCalledWith(
      expect.objectContaining({
        shelfName: "Pokémon",
        shelfType: "tcg",
      }),
    );
  });

  it("ne cherche rien sans nom ni type", async () => {
    const response = await GET(request("name=&type=games"));
    expect(await response.json()).toEqual({ suggestions: [] });
    expect(h.suggestShelfArt).not.toHaveBeenCalled();
  });

  it("empêche le cache HTTP de conserver un résultat incomplet", async () => {
    h.suggestShelfArt.mockResolvedValue({ suggestions: [], incomplete: true });

    const response = await GET(request("name=Pok%C3%A9mon&type=tcg"));

    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({
      suggestions: [],
      incomplete: true,
    });
  });

  it("refuse un invité", async () => {
    h.requireGuestOrHigher.mockResolvedValue({
      user: { id: "g", role: "guest" },
    });
    const response = await GET(request("name=Wii&type=games"));
    expect(response.status).toBe(403);
  });

  it("laisse passer la réponse d'authentification", async () => {
    h.requireGuestOrHigher.mockResolvedValue(
      NextResponse.json({ error: "no" }, { status: 401 }),
    );
    expect((await GET(request("name=Wii&type=games"))).status).toBe(401);
  });
});
