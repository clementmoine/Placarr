import { NextResponse } from "next/server";
import { z } from "zod";

import { getProviderModule } from "@/core/catalog/catalog";
import { requireAdmin } from "@/lib/auth";
import { readJsonBody, requiredText } from "@/lib/http/requestBody";

type RouteContext = {
  params: Promise<{ providerId: string }>;
};

const completeLinkBody = z.object({
  returnUrl: requiredText("returnUrl requis"),
});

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
  const body = await readJsonBody(req, completeLinkBody, {
    errorBody: (reason) => ({ ok: false, reason }),
  });
  if (body instanceof NextResponse) return body;
  const result = await accountLink.complete(body.returnUrl);
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
