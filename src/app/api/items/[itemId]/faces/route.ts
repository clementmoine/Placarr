import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import {
  itemFaceFingerprint,
  withItemFaceFingerprint,
} from "@/core/collect/itemFaces";
import { requireOwner } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { readJsonBody, requiredText } from "@/lib/http/requestBody";
import { resolveItemId } from "@/lib/routing/resolveIds";
import { createLog } from "@/lib/log";
import { canWriteOwnedRow } from "@/lib/auth/collectionOwner";
import { internalServerError } from "@/lib/http/routeError";

const apiItemFacesLog = createLog("API Item Faces");

const FINGERPRINT_REQUIRED = "fingerprint { url, hash } is required";

const faceFingerprintBody = z.object(
  {
    fingerprint: z.object(
      {
        url: requiredText(FINGERPRINT_REQUIRED),
        hash: requiredText(FINGERPRINT_REQUIRED),
      },
      { error: FINGERPRINT_REQUIRED },
    ),
  },
  { error: FINGERPRINT_REQUIRED },
);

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
  const auth = await requireOwner();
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
    const body = await readJsonBody(req, faceFingerprintBody);
    if (body instanceof NextResponse) return body;
    const next = withItemFaceFingerprint({}, "front", body.fingerprint);
    const fingerprint = next.front?.fingerprint;
    if (!fingerprint) {
      return NextResponse.json(
        { error: FINGERPRINT_REQUIRED },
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
    if (!canWriteOwnedRow(auth.user, item.userId)) {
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
    return internalServerError(apiItemFacesLog, error, {
      context: "Failed to store face fingerprint",
      message: "Failed to store face fingerprint",
    });
  }
}
