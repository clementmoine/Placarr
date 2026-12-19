import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { deriveItemCatalogOrigin } from "@/core/collect/catalogLink";
import {
  CatalogLinkActionError,
  decideItemCatalogLink,
} from "@/core/collect/jobs/catalogAutoLink";
import { readSession, requireOwner } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { readJsonBody, requiredText } from "@/lib/http/requestBody";
import { resolveItemId } from "@/lib/routing/resolveIds";
import { canWriteOwnedRow } from "@/lib/auth/collectionOwner";

const DECISION_REQUIRED =
  "linkId and action (accept | reject | revert) are required";

const decisionBody = z.object({
  linkId: requiredText(DECISION_REQUIRED),
  action: z.enum(["accept", "reject", "revert"], { error: DECISION_REQUIRED }),
});

async function loadItem(
  rawId: string,
  shelfIdParam: string | null,
  userId: string,
  role: string,
) {
  const resolvedId = await resolveItemId(rawId, shelfIdParam, userId);
  const item = await prisma.item.findUnique({
    where: { id: resolvedId },
    select: {
      id: true,
      userId: true,
      printKey: true,
      skuKey: true,
      metadataId: true,
    },
  });
  if (!item) {
    return {
      error: NextResponse.json({ error: "Item not found" }, { status: 404 }),
    };
  }
  if (!canWriteOwnedRow({ id: userId, role }, item.userId)) {
    return {
      error: NextResponse.json({ error: "Access denied" }, { status: 403 }),
    };
  }
  return { item };
}

async function originPayload(item: {
  id: string;
  printKey: string | null;
  skuKey: string | null;
  metadataId: string | null;
}) {
  const links = await prisma.itemCatalogLink.findMany({
    where: { itemId: item.id },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      status: true,
      method: true,
      targetKind: true,
      targetKey: true,
      title: true,
      reference: true,
      imageUrl: true,
      createdAt: true,
      decidedAt: true,
    },
  });
  return {
    itemId: item.id,
    origin: deriveItemCatalogOrigin(item, links),
    proposals: links.filter((link) => link.status === "proposed"),
    links,
  };
}

/** Origine catalogue d'un item + propositions de lien en attente (P0 §4/§5). */
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ itemId: string }> },
) {
  const auth = await readSession();
  const { itemId: rawId } = await context.params;
  const loaded = await loadItem(
    rawId,
    req.nextUrl.searchParams.get("shelfId"),
    auth.user.id,
    auth.user.role,
  );
  if (loaded.error) return loaded.error;
  return NextResponse.json(await originPayload(loaded.item));
}

/** `{ linkId, action: accept | reject | revert }`. */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ itemId: string }> },
) {
  const auth = await requireOwner();
  if (auth instanceof NextResponse) return auth;
  if (auth.user.role === "guest") {
    return NextResponse.json(
      { error: "Guests cannot change catalogue links" },
      { status: 403 },
    );
  }
  const { itemId: rawId } = await context.params;
  const loaded = await loadItem(
    rawId,
    req.nextUrl.searchParams.get("shelfId"),
    auth.user.id,
    auth.user.role,
  );
  if (loaded.error) return loaded.error;

  const body = await readJsonBody(req, decisionBody);
  if (body instanceof NextResponse) return body;
  const { linkId, action } = body;

  try {
    await decideItemCatalogLink({ itemId: loaded.item.id, linkId, action });
  } catch (error) {
    if (error instanceof CatalogLinkActionError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }
    throw error;
  }

  const fresh = await prisma.item.findUnique({
    where: { id: loaded.item.id },
    select: { id: true, printKey: true, skuKey: true, metadataId: true },
  });
  return NextResponse.json(await originPayload(fresh ?? loaded.item));
}
