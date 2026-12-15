import { NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getServerSession = vi.hoisted(() => vi.fn());
vi.mock("next-auth", () => ({ getServerSession }));
vi.mock("@/lib/auth/config", () => ({ authOptions: {} }));

import { readSession, requireAdmin, requireOwner } from "./session";

const session = (role: string) => ({
  user: { id: "u1", role, email: null, name: null, image: null },
  expires: "",
});

describe("accès des routes", () => {
  beforeEach(() => getServerSession.mockReset());

  describe("readSession — lecture publique", () => {
    it("rend la session quand l'app est déverrouillée", async () => {
      getServerSession.mockResolvedValue(session("admin"));
      expect((await readSession()).user).toMatchObject({
        id: "u1",
        role: "admin",
      });
    });

    it("rend un invité anonyme sans session, jamais une réponse d'erreur", async () => {
      getServerSession.mockResolvedValue(null);
      const auth = await readSession();
      expect(auth).not.toBeInstanceOf(NextResponse);
      expect(auth.user).toMatchObject({ id: "", role: "guest" });
    });
  });

  describe("requireOwner — écriture", () => {
    it("401 sans session", async () => {
      getServerSession.mockResolvedValue(null);
      const res = await requireOwner();
      expect(res).toBeInstanceOf(NextResponse);
      expect((res as NextResponse).status).toBe(401);
    });

    it("403 pour un invité", async () => {
      getServerSession.mockResolvedValue(session("guest"));
      const res = await requireOwner();
      expect((res as NextResponse).status).toBe(403);
    });

    it("rend la session du propriétaire", async () => {
      getServerSession.mockResolvedValue(session("user"));
      expect(await requireOwner()).toMatchObject({ user: { id: "u1" } });
    });
  });

  describe("requireAdmin", () => {
    it("401 sans session, 403 sans le rôle admin", async () => {
      getServerSession.mockResolvedValue(null);
      expect(((await requireAdmin()) as NextResponse).status).toBe(401);
      getServerSession.mockResolvedValue(session("user"));
      expect(((await requireAdmin()) as NextResponse).status).toBe(403);
    });

    it("rend la session d'un admin", async () => {
      getServerSession.mockResolvedValue(session("admin"));
      expect(await requireAdmin()).toMatchObject({ user: { role: "admin" } });
    });
  });
});
