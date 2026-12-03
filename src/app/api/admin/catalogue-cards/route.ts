import { NextResponse } from "next/server";

import { requireAdmin } from "@/lib/auth";
import {
  attachCatalogueFaceFiles,
  versionCatalogueRowUrls,
} from "@/lib/admin/catalogueCardFaces";
import { listCatalogueCards } from "@/lib/admin/catalogueCards";
import {
  isCataloguePackId,
  resolveCataloguePackId,
} from "@/lib/admin/cataloguePacks";

export async function GET(req: Request) {
  const auth = await requireAdmin();
  if (auth instanceof NextResponse) return auth;

  const url = new URL(req.url);
  const pack =
    resolveCataloguePackId(url.searchParams.get("pack")) ??
    (isCataloguePackId(url.searchParams.get("pack"))
      ? url.searchParams.get("pack")
      : null);
  if (!pack || !isCataloguePackId(pack)) {
    return NextResponse.json(
      { error: "pack must be a Catalogue pack id" },
      { status: 400 },
    );
  }

  const foilOnly =
    url.searchParams.get("foilOnly") === "1" ||
    url.searchParams.get("foilOnly") === "true";
  const incompleteOnly =
    url.searchParams.get("incomplete") === "1" ||
    url.searchParams.get("incomplete") === "true";
  const missingArtOnly =
    url.searchParams.get("missingArt") === "1" ||
    url.searchParams.get("missingArt") === "true";
  const missingNameOnly =
    url.searchParams.get("missingName") === "1" ||
    url.searchParams.get("missingName") === "true";
  const missingPriceOnly =
    url.searchParams.get("missingPrice") === "1" ||
    url.searchParams.get("missingPrice") === "true";
  const borrowedArtOnly =
    url.searchParams.get("borrowedArt") === "1" ||
    url.searchParams.get("borrowedArt") === "true";
  const printedParam = url.searchParams.get("printed");
  const printed =
    printedParam === "printed" ||
    printedParam === "unprinted" ||
    printedParam === "all"
      ? printedParam
      : undefined;
  const offset = Number(url.searchParams.get("offset") ?? "0");
  const limit = Number(url.searchParams.get("limit") ?? "48");
  const q = url.searchParams.get("q") ?? undefined;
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
    offset: Number.isFinite(offset) ? offset : 0,
    limit: Number.isFinite(limit) ? limit : 48,
    q,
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
