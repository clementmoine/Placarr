import { NextRequest, NextResponse } from "next/server";

import { requireGuestOrHigher } from "@/lib/auth";
import { suggestShelfArt } from "@/core/catalog/shelfArt";

/**
 * Logos proposés par les sources selon le nom et le type de l'étagère.
 * Réservé à qui peut modifier une étagère.
 */
export async function GET(req: NextRequest) {
  const auth = await requireGuestOrHigher(req);
  if (auth instanceof NextResponse) return auth;
  if (auth.user.role === "guest") {
    return NextResponse.json(
      { error: "Guests cannot edit shelves" },
      { status: 403 },
    );
  }

  const name = req.nextUrl.searchParams.get("name")?.trim() ?? "";
  const type = req.nextUrl.searchParams.get("type")?.trim() ?? "";
  if (!name || !type) {
    return NextResponse.json({ suggestions: [] });
  }

  const result = await suggestShelfArt({
    shelfName: name,
    shelfType: type,
    signal: req.signal,
  });
  return NextResponse.json(result, {
    headers: { "Cache-Control": "no-store" },
  });
}
