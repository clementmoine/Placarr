import { NextRequest, NextResponse } from "next/server";

import { requireGuestOrHigher } from "@/lib/auth";
import { suggestShelfPlatformArt } from "@/core/catalog/platformArt";

/**
 * Logos proposés pour une étagère, d'après la plateforme que son nom désigne.
 * `?name=PlayStation 4&type=games`. Réservé à qui peut modifier une étagère.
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
    return NextResponse.json({ platformKey: null, suggestions: [] });
  }

  const result = await suggestShelfPlatformArt({
    shelfName: name,
    shelfType: type,
    signal: req.signal,
  });
  return NextResponse.json(result, {
    headers: { "Cache-Control": "private, max-age=3600" },
  });
}
