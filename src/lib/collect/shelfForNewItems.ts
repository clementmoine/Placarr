import { NextResponse } from "next/server";

import { canWriteOwnedRow } from "@/lib/auth/collectionOwner";
import { prisma } from "@/lib/db/prisma";
import { resolveShelfId } from "@/lib/routing/resolveIds";

/**
 * The shelf new items go to (single create, batch create): id or slug
 * resolved, 404 when missing, 403 unless the user is admin or its owner.
 */
export async function loadShelfForNewItems(
  shelfIdOrSlug: string,
  user: { id: string; role?: string | null },
) {
  const id = await resolveShelfId(shelfIdOrSlug, user.id);
  const shelf = await prisma.shelf.findUnique({
    where: { id },
    select: { type: true, userId: true, name: true },
  });
  if (!shelf) {
    return NextResponse.json({ error: "Shelf not found" }, { status: 404 });
  }
  if (!canWriteOwnedRow(user, shelf.userId)) {
    return NextResponse.json(
      { error: "You don't have permission to add items to this shelf" },
      { status: 403 },
    );
  }
  return { id, ...shelf };
}
