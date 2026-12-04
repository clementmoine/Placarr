import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const h = vi.hoisted(() => ({
  requireGuestOrHigher: vi.fn(),
  suggestShelfPlatformArt: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requireGuestOrHigher: h.requireGuestOrHigher,
}));
vi.mock("@/core/catalog/platformArt", () => ({
  suggestShelfPlatformArt: h.suggestShelfPlatformArt,
}));

import { GET } from "./route";

const request = (query: string) =>
  new NextRequest(`http://localhost/api/shelves/platform-art?${query}`);

describe("GET /api/shelves/platform-art", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.requireGuestOrHigher.mockResolvedValue({
      user: { id: "u1", role: "admin" },
    });
    h.suggestShelfPlatformArt.mockResolvedValue({
      platformKey: "ps4",
      suggestions: [{ url: "https://x.test/logo.png" }],
    });
  });

  it("rend les logos de la plateforme de l'étagère", async () => {
    const response = await GET(request("name=PlayStation%204&type=games"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      platformKey: "ps4",
      suggestions: [{ url: "https://x.test/logo.png" }],
    });
    expect(h.suggestShelfPlatformArt).toHaveBeenCalledWith(
      expect.objectContaining({
        shelfName: "PlayStation 4",
        shelfType: "games",
      }),
    );
  });

  it("ne cherche rien sans nom ni type", async () => {
    const response = await GET(request("name=&type=games"));
    expect(await response.json()).toEqual({
      platformKey: null,
      suggestions: [],
    });
    expect(h.suggestShelfPlatformArt).not.toHaveBeenCalled();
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
