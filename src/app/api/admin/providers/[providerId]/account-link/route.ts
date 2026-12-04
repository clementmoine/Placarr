import { NextResponse } from "next/server";

import { getProviderModule } from "@/core/catalog/catalog";
import { requireAdmin } from "@/lib/auth";

type RouteContext = {
  params: Promise<{ providerId: string }>;
};

async function accountLinkOf(context: RouteContext) {
  const { providerId } = await context.params;
  return getProviderModule(providerId)?.accountLink ?? null;
}

/** État du compte lié d'une source (voir `ProviderAccountLink`). */
export async function GET(_req: Request, context: RouteContext) {
  const auth = await requireAdmin();
  if (auth instanceof NextResponse) return auth;

  const accountLink = await accountLinkOf(context);
  if (!accountLink) {
    return NextResponse.json({ error: "no account link" }, { status: 404 });
  }
  return NextResponse.json(await accountLink.status());
}

/** Termine la liaison avec l'adresse d'arrivée collée après le consentement. */
export async function POST(req: Request, context: RouteContext) {
  const auth = await requireAdmin();
  if (auth instanceof NextResponse) return auth;

  const accountLink = await accountLinkOf(context);
  if (!accountLink) {
    return NextResponse.json({ error: "no account link" }, { status: 404 });
  }
  const body = (await req.json().catch(() => null)) as {
    returnUrl?: unknown;
  } | null;
  const returnUrl =
    typeof body?.returnUrl === "string" ? body.returnUrl.trim() : "";
  if (!returnUrl) {
    return NextResponse.json(
      { ok: false, reason: "returnUrl requis" },
      { status: 400 },
    );
  }
  const result = await accountLink.complete(returnUrl);
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
