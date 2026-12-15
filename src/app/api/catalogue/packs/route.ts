import { NextRequest, NextResponse } from "next/server";

import { cataloguePacks } from "@/lib/admin/cataloguePacks";
import { requireGuestOrHigher } from "@/lib/auth";

/**
 * Packs du hub Catalogue, tels que les providers les annoncent (ADR-050).
 * Pour le code navigateur hors admin (scan), qui ne reçoit pas la liste par
 * le layout.
 */
export async function GET(req: NextRequest) {
  const auth = await requireGuestOrHigher(req);
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json(cataloguePacks());
}
