import { Prisma, Type } from "@/generated/prisma/browser";
import { prisma } from "@/lib/db/prisma";
import { NextRequest, NextResponse } from "next/server";

import {
  canReadOwnedRow,
  collectionUserIdFor,
  getCollectionOwnerId,
  readSession,
  requireOwner,
} from "@/lib/auth";
import { withRequestUiLocale } from "@/core/locale/serverPreference";

import {
  presentItemFromStorage,
  itemDetailMetadataInclude,
} from "@/core/collect/present";
import type { MetadataResult } from "@/types/metadataProvider";
import {
  applySeriesDisplayName,
  applySeriesDisplayNamesByShelf,
  seriesTitleEntryFromItemRow,
} from "@/core/enrich/titles/series";
import { resolveShelfId, resolveItemId } from "@/lib/routing/resolveIds";
import { createItemBody, updateItemBody } from "@/core/collect/itemWriteBody";
import { buildExactBarcodeSearchCondition } from "@/core/collect/search";
import { buildItemSearchConditionsFolded } from "@/core/collect/searchFolded";
import { clearStaleMetadataRefreshStartedAtIfNeeded } from "@/core/collect/jobs/metadataRefreshSession";
import {
  itemPricesContextFromRecord,
  readItemPrices,
  summarizeListItemPrices,
  itemPricesContextFromPresentedShelfItem,
  shelfGridItemPriceFields,
} from "@/core/commerce/pricing/itemDisplay";
import { readJsonBody } from "@/lib/http/requestBody";
import { createLog } from "@/lib/log";
import { canWriteOwnedRow } from "@/lib/auth/collectionOwner";
import { internalServerError } from "@/lib/http/routeError";
import { createItemFromBody } from "@/lib/collect/createItem";
import { updateItemFromBody } from "@/lib/collect/updateItem";

const itemsLog = createLog("Items");

const VALID_SHELF_TYPES = new Set<string>(Object.values(Type));

function parseShelfTypesParam(value: string | null): {
  values?: Type[];
  invalid?: string[];
} {
  if (!value) return {};

  const requested = value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  const invalid = requested.filter((item) => !VALID_SHELF_TYPES.has(item));
  if (invalid.length > 0) return { invalid };

  return { values: requested as Type[] };
}

const LIST_LIMIT_MAX = 500;

/** `?limit=` : les N plus récents ; absent ou invalide = liste entière. */
function parseListLimit(raw: string | null): number | null {
  if (!raw || !/^\d+$/.test(raw)) return null;
  const value = Number.parseInt(raw, 10);
  return value > 0 ? Math.min(value, LIST_LIMIT_MAX) : null;
}

export async function GET(req: NextRequest) {
  return withRequestUiLocale(req, async (uiLocale) => {
    const auth = await readSession();
    const isAdmin = auth.user.role === "admin";

    const searchParams = req.nextUrl.searchParams;
    const id = searchParams.get("id");
    const q = searchParams.get("q");
    const shelfId = searchParams.get("shelfId");
    const parsedExcludeShelfTypes = parseShelfTypesParam(
      searchParams.get("excludeShelfTypes"),
    );
    const parsedIncludeShelfTypes = parseShelfTypesParam(
      searchParams.get("shelfTypes"),
    );
    if (parsedExcludeShelfTypes.invalid || parsedIncludeShelfTypes.invalid) {
      return NextResponse.json(
        {
          error: "Invalid shelf type",
          invalidShelfTypes: [
            ...(parsedExcludeShelfTypes.invalid || []),
            ...(parsedIncludeShelfTypes.invalid || []),
          ],
        },
        { status: 400 },
      );
    }
    const excludeShelfTypes = parsedExcludeShelfTypes.values;
    const includeShelfTypes = parsedIncludeShelfTypes.values;
    const includeMetadata = searchParams.get("includeMetadata") !== "false"; // Par défaut true
    const limit = parseListLimit(searchParams.get("limit"));
    const scopeUserId = await collectionUserIdFor(auth.user);
    const collectionOwnerId =
      auth.user.role === "guest" ? scopeUserId : await getCollectionOwnerId();

    if (id) {
      const resolvedId = await resolveItemId(id, shelfId, scopeUserId);
      const item = await prisma.item.findUnique({
        where: { id: resolvedId },
        include: {
          shelf: true,
          metadata: includeMetadata ? itemDetailMetadataInclude : false,
        },
      });

      if (!item) {
        return NextResponse.json({ error: "Item not found" }, { status: 404 });
      }

      // Mono-instance: admin, owner, or guest browsing the owner's collection.
      if (!canReadOwnedRow(auth.user, item.userId, collectionOwnerId)) {
        return NextResponse.json({ error: "Access denied" }, { status: 403 });
      }

      void clearStaleMetadataRefreshStartedAtIfNeeded(
        item.id,
        item.metadataRefreshStartedAt,
      );

      const prices = await readItemPrices(itemPricesContextFromRecord(item));
      const presented = presentItemFromStorage(item, { uiLocale });
      const siblingRows = await prisma.item.findMany({
        where: { shelfId: item.shelfId },
        select: {
          id: true,
          name: true,
          metadata: { select: { title: true } },
        },
      });
      const withSeries = applySeriesDisplayName(
        presented,
        siblingRows.map(seriesTitleEntryFromItemRow),
      );
      return NextResponse.json({
        ...withSeries,
        ...(prices ?? {
          priceNew: null,
          priceUsed: null,
          priceUsedCIB: null,
          priceLastUpdated: null,
        }),
      });
    }

    const whereClause: Prisma.ItemWhereInput = {};

    // Lists are scoped to the caller's collection (guests → instance owner).
    // Admins see everything.
    if (!isAdmin) {
      whereClause.userId = scopeUserId;
    }

    if (q) {
      const barcodeExact = searchParams.get("barcodeExact") === "true";
      const exactBarcodeCondition = barcodeExact
        ? buildExactBarcodeSearchCondition(q)
        : null;

      if (barcodeExact) {
        if (!exactBarcodeCondition) {
          return NextResponse.json([]);
        }
        Object.assign(whereClause, exactBarcodeCondition);
      } else {
        whereClause.OR = await buildItemSearchConditionsFolded(q);
      }
    }

    if (shelfId) {
      whereClause.shelfId = await resolveShelfId(shelfId, scopeUserId);
    }

    if (excludeShelfTypes?.length || includeShelfTypes?.length) {
      whereClause.shelf = includeShelfTypes?.length
        ? { type: { in: includeShelfTypes } }
        : { type: { notIn: excludeShelfTypes! } };
    }

    const items = await prisma.item.findMany({
      where: whereClause,
      include: {
        shelf: true,
        metadata: includeMetadata
          ? {
              include: {
                attachments: true,
                authors: true,
                publishers: true,
              },
            }
          : false,
      },
      orderBy: { createdAt: "desc" },
      ...(limit ? { take: limit } : {}),
    });

    if (includeMetadata) {
      const priceByItemId = await summarizeListItemPrices(items);
      return NextResponse.json(
        applySeriesDisplayNamesByShelf(
          items.map((item) => {
            const presented = presentItemFromStorage(item, { uiLocale });
            const prices = shelfGridItemPriceFields(
              itemPricesContextFromPresentedShelfItem(
                {
                  id: item.id,
                  name: item.name,
                  barcode: item.barcode,
                  printKey: item.printKey,
                  language: item.language,
                  metadataId: item.metadataId,
                  metadataRefreshStartedAt: item.metadataRefreshStartedAt,
                  metadata: presented.metadata as MetadataResult | null,
                },
                item.shelf,
              ),
              priceByItemId.get(item.id) ?? null,
            );
            return {
              ...presented,
              ...prices,
            };
          }),
        ),
      );
    }

    return NextResponse.json(items);
  });
}

export async function POST(req: NextRequest) {
  return withRequestUiLocale(req, async (uiLocale) => {
    const auth = await requireOwner();
    if (auth instanceof NextResponse) return auth;

    // Only admin and regular users can create items
    if (auth.user.role === "guest") {
      return NextResponse.json(
        { error: "Guests cannot create items" },
        { status: 403 },
      );
    }

    try {
      const body = await readJsonBody(req, createItemBody);
      if (body instanceof NextResponse) return body;
      const created = await createItemFromBody(body, auth.user);
      if (created instanceof NextResponse) return created;
      return NextResponse.json(presentItemFromStorage(created, { uiLocale }));
    } catch (error) {
      return internalServerError(itemsLog, error, {
        context: "Error in POST request:",
      });
    }
  });
}

export async function PATCH(req: NextRequest) {
  return withRequestUiLocale(req, async (uiLocale) => {
    const auth = await requireOwner();
    if (auth instanceof NextResponse) return auth;

    // Only admin and regular users can update items
    if (auth.user.role === "guest") {
      return NextResponse.json(
        { error: "Guests cannot update items" },
        { status: 403 },
      );
    }

    try {
      const searchParams = req.nextUrl.searchParams;
      const body = await readJsonBody(req, updateItemBody);
      if (body instanceof NextResponse) return body;
      const { id, refreshMetadata, lookupQuery, currentShelfId, ...raw } = body;
      const requestId = id ?? searchParams.get("id");
      const sourceShelfId = currentShelfId ?? searchParams.get("shelfId");

      const updated = await updateItemFromBody({
        requestId,
        sourceShelfId,
        raw,
        refreshMetadata,
        lookupQuery,
        user: auth.user,
      });
      if (updated instanceof NextResponse) return updated;
      return NextResponse.json(presentItemFromStorage(updated, { uiLocale }));
    } catch (error) {
      return internalServerError(itemsLog, error, {
        context: "Error in PATCH request:",
      });
    }
  });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireOwner();
  if (auth instanceof NextResponse) return auth;

  // Only admin and regular users can delete items
  if (auth.user.role === "guest") {
    return NextResponse.json(
      { error: "Guests cannot delete items" },
      { status: 403 },
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    const shelfId = searchParams.get("shelfId");

    if (!id) {
      return NextResponse.json(
        { error: "Item ID is required" },
        { status: 400 },
      );
    }

    const resolvedId = await resolveItemId(id, shelfId, auth.user.id);

    // Check if item exists and user has permission to delete it
    const item = await prisma.item.findUnique({
      where: { id: resolvedId },
      select: { userId: true },
    });

    if (!item) {
      return NextResponse.json({ error: "Item not found" }, { status: 404 });
    }

    // Only allow if user is admin or the item owner
    if (!canWriteOwnedRow(auth.user, item.userId)) {
      return NextResponse.json(
        { error: "You don't have permission to delete this item" },
        { status: 403 },
      );
    }

    await prisma.item.delete({
      where: { id: resolvedId },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    return internalServerError(itemsLog, error, {
      context: "Error in DELETE request:",
    });
  }
}
