import { NextRequest, NextResponse } from "next/server";

import {
  itemFaceFingerprint,
  withItemFaceFingerprint,
} from "@/core/collect/itemFaces";
import { requireGuestOrHigher } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { resolveItemId } from "@/lib/routing/resolveIds";
import { createLog } from "@/lib/log";

const apiItemFacesLog = createLog("API Item Faces");

/**
 * PUT /api/items/:itemId/faces — enregistre l'empreinte lue sur la face avant
 * affichée quand sa pièce jointe n'en a pas (E7, ADR-042, ADR-048) : la tranche
 * de la cartouche s'apparie alors sans relire l'image dans le navigateur.
 * Corps : `{ fingerprint: { url, hash } }` (dHash 64 bits) ; rien d'autre.
 */
export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ itemId: string }> },
) {
  const auth = await requireGuestOrHigher(req);
  if (auth instanceof NextResponse) return auth;
  if (auth.user.role === "guest") {
    return NextResponse.json(
      { error: "Guests cannot edit item faces" },
      { status: 403 },
    );
  }

  const { itemId } = await context.params;
  const shelfId = req.nextUrl.searchParams.get("shelfId");
  try {
    const body = await req.json().catch(() => ({}));
    const next = withItemFaceFingerprint({}, "front", body?.fingerprint);
    const fingerprint = next.front?.fingerprint;
    if (!fingerprint) {
      return NextResponse.json(
        { error: "fingerprint { url, hash } is required" },
        { status: 400 },
      );
    }

    const resolvedItemId = await resolveItemId(itemId, shelfId, auth.user.id);
    const item = await prisma.item.findUnique({
      where: { id: resolvedItemId },
      select: { id: true, userId: true, faces: true },
    });
    if (!item) {
      return NextResponse.json({ error: "Item not found" }, { status: 404 });
    }
    if (auth.user.role !== "admin" && item.userId !== auth.user.id) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }

    const stored = itemFaceFingerprint(item.faces, "front", fingerprint.url);
    if (stored?.hash !== fingerprint.hash) {
      await prisma.item.update({
        where: { id: item.id },
        data: {
          faces: withItemFaceFingerprint(item.faces, "front", fingerprint),
        },
      });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    apiItemFacesLog.error("Failed to store face fingerprint", error);
    return NextResponse.json(
      { error: "Failed to store face fingerprint" },
      { status: 500 },
    );
  }
}
