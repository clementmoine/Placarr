import { NextResponse } from "next/server";

import {
  attachCatalogueFaceFiles,
  versionCatalogueRowUrls,
} from "@/lib/admin/catalogueCardFaces";
import { listCatalogueCards } from "@/lib/admin/catalogueCards";
import {
  catalogueListQuery,
  catalogueQueryFlag,
  requireCatalogueRequest,
} from "@/lib/admin/catalogueRequest";

export async function GET(req: Request) {
  const access = await requireCatalogueRequest(req);
  if (access instanceof NextResponse) return access;
  const { pack, url } = access;

  const foilOnly = catalogueQueryFlag(url.searchParams, "foilOnly");
  const incompleteOnly = catalogueQueryFlag(url.searchParams, "incomplete");
  const missingArtOnly = catalogueQueryFlag(url.searchParams, "missingArt");
  const missingNameOnly = catalogueQueryFlag(url.searchParams, "missingName");
  const missingPriceOnly = catalogueQueryFlag(url.searchParams, "missingPrice");
  const borrowedArtOnly = catalogueQueryFlag(url.searchParams, "borrowedArt");
  const printedParam = url.searchParams.get("printed");
  const printed =
    printedParam === "printed" ||
    printedParam === "unprinted" ||
    printedParam === "all"
      ? printedParam
      : undefined;
  const preferLang = url.searchParams.get("lang") ?? undefined;
  const localesParam = url.searchParams.get("locales");
  const locales =
    localesParam === "all" || localesParam === "preferred"
      ? localesParam
      : undefined;

  const result = await listCatalogueCards({
    pack,
    foilOnly,
    incompleteOnly,
    missingArtOnly,
    missingNameOnly,
    missingPriceOnly,
    borrowedArtOnly,
    printed,
    ...catalogueListQuery(url.searchParams),
    preferLang,
    locales,
  });

  return NextResponse.json({
    ...result,
    cards: versionCatalogueRowUrls(
      attachCatalogueFaceFiles(pack, result.cards),
    ),
  });
}
