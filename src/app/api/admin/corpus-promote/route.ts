import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { requireAdmin } from "@/lib/auth";
import { consumeRateLimit } from "@/lib/http/rateLimit";
import { readJsonBody } from "@/lib/http/requestBody";
import {
  decideCorpusPromoteCandidate,
  enqueueCorpusPromoteCandidate,
  listCorpusPromoteCandidates,
} from "@/core/catalog/corpusPromote";

export const maxDuration = 30;

const promoteBody = z.object({
  itemId: z.string().nullish(),
  id: z.string().nullish(),
  status: z.string().nullish(),
  note: z.string().nullish(),
});

/** List pending (or filtered) promote candidates. */
export async function GET(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth instanceof NextResponse) return auth;

  const statusRaw = req.nextUrl.searchParams.get("status")?.trim();
  const status =
    statusRaw === "accepted" ||
    statusRaw === "rejected" ||
    statusRaw === "applied" ||
    statusRaw === "pending"
      ? statusRaw
      : "pending";

  const rows = await listCorpusPromoteCandidates({ status });
  return NextResponse.json({
    ok: true,
    count: rows.length,
    candidates: rows.map((row) => ({
      id: row.id,
      itemId: row.itemId,
      dataPack: row.dataPack,
      printKey: row.printKey,
      barcode: row.barcode,
      title: row.title,
      status: row.status,
      note: row.note,
      createdAt: row.createdAt.toISOString(),
    })),
  });
}

/**
 * Enqueue a shelf item for corpus promotion, or accept/reject a candidate.
 * Body: `{ itemId }` | `{ id, status: "accepted"|"rejected", note? }`
 */
export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth instanceof NextResponse) return auth;

  const throttle = consumeRateLimit(`corpus-promote:${auth.user.id}`, {
    limit: 30,
    windowMs: 60_000,
  });
  if (!throttle.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const body = await readJsonBody(req, promoteBody);
  if (body instanceof NextResponse) return body;

  if (body.id && (body.status === "accepted" || body.status === "rejected")) {
    try {
      const result = await decideCorpusPromoteCandidate(
        body.id.trim(),
        body.status,
        body.note?.trim() || null,
      );
      return NextResponse.json({
        ok: true,
        id: result.id,
        status: result.status,
        appliedToCorpus: result.appliedToCorpus,
        ...(result.reason ? { reason: result.reason } : {}),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return NextResponse.json({ error: message }, { status: 400 });
    }
  }

  const itemId = body.itemId?.trim();
  if (!itemId) {
    return NextResponse.json(
      { error: "itemId required (or id + status accept/reject)" },
      { status: 400 },
    );
  }

  try {
    const result = await enqueueCorpusPromoteCandidate(itemId);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
