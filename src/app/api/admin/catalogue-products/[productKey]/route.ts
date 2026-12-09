import { NextResponse } from "next/server";

import { getCatalogueProductDetailAsync } from "@/lib/admin/catalogueProducts";
import { requireCatalogueRequest } from "@/lib/admin/catalogueRequest";

type RouteContext = {
  params: Promise<{ productKey: string }>;
};

/**
 * Full sealed SKU for the Scellés content dialog.
 * `productKey` is URL-encoded (`pokemon%3A%3Aslug`).
 */
export async function GET(req: Request, context: RouteContext) {
  const access = await requireCatalogueRequest(req);
  if (access instanceof NextResponse) return access;
  const { pack } = access;

  const { productKey: rawKey } = await context.params;
  const productKey = decodeURIComponent(rawKey ?? "").trim();
  if (!productKey) {
    return NextResponse.json({ error: "productKey required" }, { status: 400 });
  }

  const detail = await getCatalogueProductDetailAsync(pack, productKey);
  if (!detail) {
    return NextResponse.json({ error: "product not found" }, { status: 404 });
  }
  return NextResponse.json(detail);
}
