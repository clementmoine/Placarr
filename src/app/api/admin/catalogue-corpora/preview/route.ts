import { NextResponse, type NextRequest } from "next/server";

import { getCatalogProviderModule } from "@/core/catalog/catalog";
import { requireAdmin } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth instanceof NextResponse) return auth;

  const params = req.nextUrl.searchParams;
  const providerId = (params.get("providerId") ?? "").trim();
  const preview = providerId
    ? getCatalogProviderModule(providerId)?.catalog?.preview
    : undefined;
  if (!preview) {
    return NextResponse.json(
      { error: "Preview unavailable for this catalogue" },
      { status: 404 },
    );
  }

  const requestedPage = Number(params.get("page"));
  const page =
    Number.isSafeInteger(requestedPage) && requestedPage > 0
      ? requestedPage
      : 1;
  const result = await preview.list({
    query: (params.get("q") ?? "").slice(0, 100),
    filter: (params.get("filter") ?? "").slice(0, 80),
    page,
  });

  return NextResponse.json(result, {
    headers: { "Cache-Control": "no-store" },
  });
}
