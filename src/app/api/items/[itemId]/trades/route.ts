import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { tradeLinksForItem } from "@/core/collect/itemTrade";
import { readSession, requireOwner } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { readJsonBody, requiredText } from "@/lib/http/requestBody";
import { resolveItemId } from "@/lib/routing/resolveIds";
import { canWriteOwnedRow } from "@/lib/auth/collectionOwner";

const linkTradeBody = z.object({
  counterpartItemId: requiredText("counterpartItemId is required"),
  note: z.string().nullish(),
});

/** L'un des deux suffit. */
const unlinkTradeBody = z.object({
  linkId: z.string().trim().nullish(),
  counterpartItemId: z.string().trim().nullish(),
});

const counterpartSelect = {
  id: true,
  name: true,
  slug: true,
  shelfId: true,
} as const;

async function loadOwnedItem(
  rawId: string,
  shelfIdParam: string | null,
  userId: string,
  role: string,
) {
  const resolvedId = await resolveItemId(rawId, shelfIdParam, userId);
  const item = await prisma.item.findUnique({
    where: { id: resolvedId },
    select: { id: true, userId: true, shelfId: true, name: true },
  });
  if (!item)
    return {
      error: NextResponse.json({ error: "Item not found" }, { status: 404 }),
    };
  if (!canWriteOwnedRow({ id: userId, role }, item.userId)) {
    return {
      error: NextResponse.json({ error: "Access denied" }, { status: 403 }),
    };
  }
  return { item };
}

/**
 * Trade counterparts for an item (bidirectional read of ItemTradeLink).
 * POST links this item (out) to a counterpart (in) — the piece received.
 */
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ itemId: string }> },
) {
  const auth = await readSession();

  const { itemId: rawId } = await context.params;
  const shelfIdParam = req.nextUrl.searchParams.get("shelfId");
  const loaded = await loadOwnedItem(
    rawId,
    shelfIdParam,
    auth.user.id,
    auth.user.role,
  );
  if (loaded.error) return loaded.error;

  const edges = await prisma.itemTradeLink.findMany({
    where: {
      OR: [{ itemOutId: loaded.item.id }, { itemInId: loaded.item.id }],
    },
    include: {
      itemOut: { select: counterpartSelect },
      itemIn: { select: counterpartSelect },
    },
    orderBy: { createdAt: "asc" },
  });

  const out = edges.filter((edge) => edge.itemOutId === loaded.item.id);
  const inn = edges.filter((edge) => edge.itemInId === loaded.item.id);

  return NextResponse.json({
    itemId: loaded.item.id,
    links: tradeLinksForItem(loaded.item.id, { out, in: inn }),
  });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ itemId: string }> },
) {
  const auth = await requireOwner();
  if (auth instanceof NextResponse) return auth;

  if (auth.user.role === "guest") {
    return NextResponse.json(
      { error: "Guests cannot link trades" },
      { status: 403 },
    );
  }

  const { itemId: rawId } = await context.params;
  const shelfIdParam = req.nextUrl.searchParams.get("shelfId");
  const loaded = await loadOwnedItem(
    rawId,
    shelfIdParam,
    auth.user.id,
    auth.user.role,
  );
  if (loaded.error) return loaded.error;

  const body = await readJsonBody(req, linkTradeBody);
  if (body instanceof NextResponse) return body;

  const counterpartId = await resolveItemId(
    body.counterpartItemId,
    shelfIdParam,
    auth.user.id,
  );
  if (counterpartId === loaded.item.id) {
    return NextResponse.json(
      { error: "Cannot trade an item against itself" },
      { status: 400 },
    );
  }

  const counterpart = await prisma.item.findUnique({
    where: { id: counterpartId },
    select: counterpartSelect,
  });
  if (!counterpart) {
    return NextResponse.json(
      { error: "Counterpart item not found" },
      { status: 404 },
    );
  }
  if (auth.user.role !== "admin") {
    const owner = await prisma.item.findUnique({
      where: { id: counterpartId },
      select: { userId: true },
    });
    if (!owner || owner.userId !== auth.user.id) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }
  }

  const note = body.note?.trim() || null;

  const link = await prisma.itemTradeLink.upsert({
    where: {
      itemOutId_itemInId: {
        itemOutId: loaded.item.id,
        itemInId: counterpart.id,
      },
    },
    create: {
      itemOutId: loaded.item.id,
      itemInId: counterpart.id,
      note,
    },
    update: { note },
    include: {
      itemOut: { select: counterpartSelect },
      itemIn: { select: counterpartSelect },
    },
  });

  const views = tradeLinksForItem(loaded.item.id, { out: [link], in: [] });
  return NextResponse.json({ link: views[0] ?? null }, { status: 201 });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ itemId: string }> },
) {
  const auth = await requireOwner();
  if (auth instanceof NextResponse) return auth;

  if (auth.user.role === "guest") {
    return NextResponse.json(
      { error: "Guests cannot unlink trades" },
      { status: 403 },
    );
  }

  const { itemId: rawId } = await context.params;
  const shelfIdParam = req.nextUrl.searchParams.get("shelfId");
  const loaded = await loadOwnedItem(
    rawId,
    shelfIdParam,
    auth.user.id,
    auth.user.role,
  );
  if (loaded.error) return loaded.error;

  const body = await readJsonBody(req, unlinkTradeBody, { allowEmpty: true });
  if (body instanceof NextResponse) return body;
  const { linkId, counterpartItemId: counterpartRaw } = body;

  if (linkId) {
    const existing = await prisma.itemTradeLink.findUnique({
      where: { id: linkId },
      select: { id: true, itemOutId: true, itemInId: true },
    });
    if (
      !existing ||
      (existing.itemOutId !== loaded.item.id &&
        existing.itemInId !== loaded.item.id)
    ) {
      return NextResponse.json(
        { error: "Trade link not found" },
        { status: 404 },
      );
    }
    await prisma.itemTradeLink.delete({ where: { id: existing.id } });
    return NextResponse.json({ ok: true });
  }

  if (counterpartRaw) {
    const counterpartId = await resolveItemId(
      counterpartRaw,
      shelfIdParam,
      auth.user.id,
    );
    await prisma.itemTradeLink.deleteMany({
      where: {
        OR: [
          { itemOutId: loaded.item.id, itemInId: counterpartId },
          { itemOutId: counterpartId, itemInId: loaded.item.id },
        ],
      },
    });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json(
    { error: "Provide linkId or counterpartItemId" },
    { status: 400 },
  );
}
