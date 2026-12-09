import { NextResponse } from "next/server";

import { listCatalogueProducts } from "@/lib/admin/catalogueProducts";
import {
  catalogueListQuery,
  catalogueQueryFlag,
  requireCatalogueRequest,
} from "@/lib/admin/catalogueRequest";

export async function GET(req: Request) {
  const access = await requireCatalogueRequest(req);
  if (access instanceof NextResponse) return access;
  const { pack, url } = access;

  const contentsUnknown = catalogueQueryFlag(
    url.searchParams,
    "contentsUnknown",
  );
  const missingPrice = catalogueQueryFlag(url.searchParams, "missingPrice");

  return NextResponse.json(
    listCatalogueProducts({
      pack,
      ...catalogueListQuery(url.searchParams),
      contentsUnknown: contentsUnknown || undefined,
      missingPrice: missingPrice || undefined,
    }),
  );
}
