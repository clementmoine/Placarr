import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { isCataloguePackId, resolveCataloguePackId } from "./cataloguePacks";

export async function requireCatalogueRequest(req: Request) {
  const auth = await requireAdmin();
  if (auth instanceof NextResponse) return auth;

  const url = new URL(req.url);
  const raw = url.searchParams.get("pack");
  const pack =
    resolveCataloguePackId(raw) ?? (isCataloguePackId(raw) ? raw : null);
  if (!pack) {
    return NextResponse.json(
      { error: "pack must be a Catalogue pack id" },
      { status: 400 },
    );
  }
  return { url, pack };
}

export function catalogueQueryFlag(params: URLSearchParams, name: string) {
  const value = params.get(name);
  return value === "1" || value === "true";
}

export function catalogueListQuery(params: URLSearchParams) {
  const offset = Number(params.get("offset") ?? "0");
  const limit = Number(params.get("limit") ?? "48");
  return {
    offset: Number.isFinite(offset) ? offset : 0,
    limit: Number.isFinite(limit) ? limit : 48,
    q: params.get("q") ?? undefined,
  };
}
