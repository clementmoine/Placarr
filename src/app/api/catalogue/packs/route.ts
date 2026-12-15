import { NextResponse } from "next/server";

import { cataloguePacks } from "@/lib/admin/cataloguePacks";

/**
 * Packs du hub Catalogue, tels que les providers les annoncent (ADR-050).
 * Pour le code navigateur hors admin (scan), qui ne reçoit pas la liste par
 * le layout.
 */
export async function GET() {
  return NextResponse.json(cataloguePacks());
}
