import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  findUnique: vi.fn(),
  resolveShelfId: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: { shelf: { findUnique: h.findUnique } },
}));
vi.mock("@/lib/routing/resolveIds", () => ({
  resolveShelfId: h.resolveShelfId,
}));

import { NextResponse } from "next/server";

import { loadShelfForNewItems } from "./shelfForNewItems";

const SHELF = { type: "book", userId: "u1", name: "Mangas" };

beforeEach(() => {
  h.findUnique.mockReset();
  h.resolveShelfId.mockReset().mockResolvedValue("shelf-1");
});

describe("loadShelfForNewItems", () => {
  it("rend l'étagère résolue (slug → id) à son propriétaire", async () => {
    h.findUnique.mockResolvedValue(SHELF);
    const shelf = await loadShelfForNewItems("mangas", { id: "u1" });
    expect(h.resolveShelfId).toHaveBeenCalledWith("mangas", "u1");
    expect(shelf).toEqual({ id: "shelf-1", ...SHELF });
  });

  it("répond 404 quand l'étagère n'existe pas", async () => {
    h.findUnique.mockResolvedValue(null);
    const res = await loadShelfForNewItems("x", { id: "u1" });
    expect(res).toBeInstanceOf(NextResponse);
    expect((res as NextResponse).status).toBe(404);
  });

  it("répond 403 à qui n'est ni l'admin ni le propriétaire", async () => {
    h.findUnique.mockResolvedValue(SHELF);
    const res = await loadShelfForNewItems("x", { id: "u2", role: "user" });
    expect((res as NextResponse).status).toBe(403);
    expect(
      await loadShelfForNewItems("x", { id: "a", role: "admin" }),
    ).toMatchObject({ id: "shelf-1" });
  });
});
