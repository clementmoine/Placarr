import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { removeItemMediaImage } from "@/core/collect/removeItemMediaImage";
import { presentItemFromStorage } from "@/core/collect/present";
import { withRequestUiLocale } from "@/core/locale/serverPreference";
import { requireOwner } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { readJsonBody, requiredText } from "@/lib/http/requestBody";
import { resolveItemId } from "@/lib/routing/resolveIds";
import { createLog } from "@/lib/log";
import { canWriteOwnedRow } from "@/lib/auth/collectionOwner";

const apiItemMediaLog = createLog("API Item Media");

const removeImageBody = z.object({ url: requiredText("url is required") });

/**
 * DELETE /api/items/:itemId/media — drop one gallery image (attachment and/or
 * cover pin). Provider sync may recreate catalogue rows later; no blocklist.
 */
export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ itemId: string }> },
) {
  return withRequestUiLocale(req, async (uiLocale) => {
    const auth = await requireOwner();
    if (auth instanceof NextResponse) return auth;

    if (auth.user.role === "guest") {
      return NextResponse.json(
        { error: "Guests cannot edit item media" },
        { status: 403 },
      );
    }

    const { itemId } = await context.params;
    const shelfId = req.nextUrl.searchParams.get("shelfId");

    try {
      const body = await readJsonBody(req, removeImageBody);
      if (body instanceof NextResponse) return body;
      const { url } = body;

      const resolvedItemId = await resolveItemId(itemId, shelfId, auth.user.id);
      const item = await prisma.item.findUnique({
        where: { id: resolvedItemId },
        select: { id: true, userId: true },
      });

      if (!item) {
        return NextResponse.json({ error: "Item not found" }, { status: 404 });
      }

      if (!canWriteOwnedRow(auth.user, item.userId)) {
        return NextResponse.json({ error: "Access denied" }, { status: 403 });
      }

      let result;
      try {
        result = await removeItemMediaImage({ itemId: item.id, url });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Unable to remove image";
        if (message === "Image not found on item") {
          return NextResponse.json({ error: message }, { status: 404 });
        }
        if (message === "Image URL is required") {
          return NextResponse.json({ error: message }, { status: 400 });
        }
        throw error;
      }

      const refreshed = await prisma.item.findUnique({
        where: { id: item.id },
        include: {
          shelf: true,
          metadata: {
            include: {
              attachments: true,
              authors: true,
              publishers: true,
            },
          },
        },
      });

      return NextResponse.json({
        ...result,
        item: refreshed
          ? presentItemFromStorage(refreshed, { uiLocale })
          : null,
      });
    } catch (error) {
      apiItemMediaLog.error("Error removing image:", error);
      return NextResponse.json(
        { error: "Internal server error" },
        { status: 500 },
      );
    }
  });
}
