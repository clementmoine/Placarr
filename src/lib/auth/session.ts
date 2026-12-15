import { UserRole } from "@/generated/prisma/browser";
import { getServerSession } from "next-auth";
import type { Session } from "next-auth";
import { NextResponse } from "next/server";

import { authOptions } from "@/lib/auth/config";

export async function getAuthSession() {
  return await getServerSession(authOptions);
}

export async function requireAdmin() {
  const session = await getAuthSession();

  if (!session) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 },
    );
  }

  if (session.user.role !== UserRole.admin) {
    return NextResponse.json(
      { error: "Admin access required" },
      { status: 403 },
    );
  }

  return session;
}

/**
 * Les trois niveaux d'accès d'une route, à déclarer en tête de chaque
 * méthode (`lib/guards/routeAccessGuard.test.ts`) :
 *
 * - {@link readSession} — lecture publique : `GET` / `HEAD` seulement ;
 * - {@link requireOwner} — écriture : le propriétaire déverrouillé ;
 * - {@link requireAdmin} — administration.
 */

/** Visiteur sans session : il lit la collection du propriétaire, rien d'autre. */
function anonymousGuestSession(): Session {
  return {
    user: {
      id: "",
      role: UserRole.guest,
      email: null,
      name: null,
      image: null,
    },
    expires: "",
  } as Session;
}

/**
 * Lecture publique — la session quand l'app est déverrouillée, sinon un
 * invité anonyme. Ne refuse jamais : à ne pas utiliser pour une écriture.
 */
export async function readSession(): Promise<Session> {
  return (await getAuthSession()) ?? anonymousGuestSession();
}

/** Write access — unlocked owner (app password) only. */
export async function requireOwner() {
  const session = await getAuthSession();

  if (!session?.user?.id) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 },
    );
  }

  if (session.user.role === UserRole.guest || session.user.role === "guest") {
    return NextResponse.json(
      { error: "Write access not allowed" },
      { status: 403 },
    );
  }

  return session;
}
