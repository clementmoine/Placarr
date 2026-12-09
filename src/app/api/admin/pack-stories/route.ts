import { NextResponse } from "next/server";

import { listPackStorytelling } from "@/lib/admin/packStorytelling";
import { requireCatalogueRequest } from "@/lib/admin/catalogueRequest";

export async function GET(req: Request) {
  const access = await requireCatalogueRequest(req);
  if (access instanceof NextResponse) return access;
  const { pack, url } = access;

  const q = url.searchParams.get("q");
  const stories = listPackStorytelling(pack, { q });
  return NextResponse.json({ pack, stories });
}
