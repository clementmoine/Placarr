import { NextRequest, NextResponse } from "next/server";

import { listLocalShelfArt } from "@/core/catalog/localShelfArt";
import { requireAdmin } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth instanceof NextResponse) return auth;

  const params = req.nextUrl.searchParams;
  const source = params.get("source");
  const page = Number(params.get("page"));
  const result = await listLocalShelfArt({
    query: (params.get("q") ?? "").slice(0, 100),
    // Validée par le cœur contre les sources qui déclarent un corpus.
    source: source && source !== "all" ? source.slice(0, 100) : null,
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
    signal: req.signal,
  });
  return NextResponse.json(result, {
    headers: { "Cache-Control": "no-store" },
  });
}
