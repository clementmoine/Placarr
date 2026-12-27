import { NextResponse } from "next/server";

import { listCatalogueCards } from "@/lib/admin/catalogueCards";
import { listCatalogueProducts } from "@/lib/admin/catalogueProducts";
import { requireCatalogueRequest } from "@/lib/admin/catalogueRequest";
import { listPackDocuments } from "@/lib/admin/packDocuments";
import { listPackStorytelling } from "@/lib/admin/packStorytelling";

/** Combien d'éléments chaque onglet du catalogue affiche, sans filtre. */
export async function GET(req: Request) {
  const access = await requireCatalogueRequest(req);
  if (access instanceof NextResponse) return access;
  const { pack, url } = access;

  const cards = await listCatalogueCards({
    pack,
    preferLang: url.searchParams.get("lang") ?? undefined,
    locales: "preferred",
    limit: 1,
  });
  return NextResponse.json({
    all: cards.total,
    sealed: listCatalogueProducts({ pack, limit: 1 }).total,
    documents: listPackDocuments({ pack }).length,
    stories: listPackStorytelling(pack).length,
  });
}
