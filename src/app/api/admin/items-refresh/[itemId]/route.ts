import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { requireAdmin } from "@/lib/auth";
import { readJsonBody } from "@/lib/http/requestBody";
import { withRequestUiLocale } from "@/core/locale/serverPreference";
import { presentItemFromStorage } from "@/core/collect/present";
import { prisma } from "@/lib/db/prisma";
import { startItemMetadataRefresh } from "@/core/collect/jobs/scheduleMetadataRefresh";
import { createLog } from "@/lib/log";

const adminItemsRefreshLog = createLog("Admin Items Refresh");

const refreshBody = z.object({ lookupQuery: z.string().nullish() });

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ itemId: string }> },
) {
  return withRequestUiLocale(req, async (uiLocale) => {
    const auth = await requireAdmin();
    if (auth instanceof NextResponse) return auth;

    const { itemId } = await context.params;

    try {
      const body = await readJsonBody(req, refreshBody, { allowEmpty: true });
      if (body instanceof NextResponse) return body;
      const item = await prisma.item.findUnique({
        where: { id: itemId },
        include: {
          shelf: true,
          metadata: true,
        },
      });

      if (!item) {
        return NextResponse.json({ error: "Item not found" }, { status: 404 });
      }

      const lookupQuery =
        body.lookupQuery?.trim() || item.metadata?.title || item.name;

      const { startedAt: metadataRefreshStartedAt } =
        await startItemMetadataRefresh({
          itemId: item.id,
          lookupQuery,
          shelfType: item.shelf.type,
          barcode: item.barcode,
          shelfName: item.shelf.name,
        });

      const refreshedItem = await prisma.item.findUnique({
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

      return NextResponse.json(
        {
          ok: true,
          accepted: true,
          metadataRefreshStartedAt: metadataRefreshStartedAt.toISOString(),
          item: refreshedItem
            ? presentItemFromStorage(refreshedItem, { uiLocale })
            : null,
        },
        { status: 202 },
      );
    } catch (error) {
      adminItemsRefreshLog.error("Error refreshing item:", error);
      return NextResponse.json(
        { error: error instanceof Error ? error.message : "Refresh failed" },
        { status: 500 },
      );
    }
  });
}
