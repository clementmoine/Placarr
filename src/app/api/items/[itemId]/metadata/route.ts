import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { requireGuestOrHigher } from "@/lib/auth";
import { withRequestUiLocale } from "@/core/locale/serverPreference";
import { presentItemFromStorage } from "@/core/collect/present";
import { resolveItemMetadataLookupQuery } from "@/core/collect/metadataLookupQuery";
import { resolveItemId } from "@/lib/routing/resolveIds";
import { startItemMetadataRefresh } from "@/core/collect/jobs/scheduleMetadataRefresh";
import { resetItemMetadata } from "@/core/collect/resetItemMetadata";
import { createLog } from "@/lib/log";

const aPIMetadataRefreshLog = createLog("API Metadata Refresh");

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ itemId: string }> },
) {
  return withRequestUiLocale(req, async (uiLocale) => {
    const auth = await requireGuestOrHigher(req);
    if (auth instanceof NextResponse) return auth;

    if (auth.user.role === "guest") {
      return NextResponse.json(
        { error: "Guests cannot refresh metadata" },
        { status: 403 },
      );
    }

    const { itemId } = await context.params;
    const shelfId = req.nextUrl.searchParams.get("shelfId");

    try {
      const body = await req.json().catch(() => ({}));
      const resolvedItemId = await resolveItemId(itemId, shelfId, auth.user.id);
      const item = await prisma.item.findUnique({
        where: { id: resolvedItemId },
        include: {
          shelf: true,
          metadata: true,
        },
      });

      if (!item) {
        return NextResponse.json({ error: "Item not found" }, { status: 404 });
      }

      if (auth.user.role !== "admin" && item.userId !== auth.user.id) {
        return NextResponse.json({ error: "Access denied" }, { status: 403 });
      }

      // `reset: true` : refaire la recherche entièrement — la fiche est
      // détachée et la mémoire des sources oubliée avant le rafraîchissement.
      const reset = body.reset === true;
      if (reset) await resetItemMetadata(item.id);

      const lookupQuery = resolveItemMetadataLookupQuery({
        name: item.name,
        barcode: item.barcode,
        // Après un reset, l'ancien titre fusionné ne doit pas guider la recherche.
        metadataTitle: reset ? null : item.metadata?.title,
        explicitQuery:
          typeof body.lookupQuery === "string" ? body.lookupQuery : undefined,
      });

      const { startedAt: metadataRefreshStartedAt } =
        await startItemMetadataRefresh({
          itemId: item.id,
          lookupQuery,
          shelfType: item.shelf.type,
          barcode: item.barcode,
          shelfName: item.shelf.name,
          clearRemoteCover:
            !reset &&
            Boolean(item.imageUrl && item.imageUrl.startsWith("http")),
          bypassMetadataCache: true,
          forceRefresh: true,
          discoverAllEligibleProviders: true,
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
          accepted: true,
          metadataRefreshStartedAt: metadataRefreshStartedAt.toISOString(),
          item: refreshedItem
            ? presentItemFromStorage(refreshedItem, { uiLocale })
            : null,
        },
        { status: 202 },
      );
    } catch (error) {
      aPIMetadataRefreshLog.error("Error refreshing metadata:", error);
      return NextResponse.json(
        { error: "Internal server error" },
        { status: 500 },
      );
    }
  });
}
