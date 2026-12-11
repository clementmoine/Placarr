/**
 * Rapport de la boîte noire du scan (`lib/client/scan/scanBlackBox.ts`) : les
 * dernières étapes d'une session de scan dont la page a été tuée (iOS, mémoire
 * dépassée). Une ligne JSON par rapport dans
 * `data/diagnostics/scan-crashes.jsonl`, pour savoir à quelle étape le scan
 * meurt sur un téléphone.
 */
import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { requireGuestOrHigher } from "@/lib/auth";
import { createLog } from "@/lib/log";
import { dataRoot } from "@/lib/runtimeData";

const log = createLog("ScanCrash");

const crumbSchema = z.object({
  at: z.number(),
  step: z.string().max(40),
  detail: z
    .record(
      z.string().max(40),
      z.union([z.string().max(200), z.number(), z.boolean(), z.null()]),
    )
    .optional(),
});

const reportSchema = z.object({
  startedAt: z.number(),
  open: z.boolean(),
  userAgent: z.string().max(400),
  crumbs: z.array(crumbSchema).max(40),
});

export async function POST(req: NextRequest) {
  const auth = await requireGuestOrHigher(req);
  if (auth instanceof NextResponse) return auth;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = reportSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid report" }, { status: 400 });
  }

  const report = parsed.data;
  const lastStep = report.crumbs.at(-1)?.step ?? null;
  const dir = path.join(dataRoot(), "diagnostics");
  await mkdir(dir, { recursive: true });
  await appendFile(
    path.join(dir, "scan-crashes.jsonl"),
    JSON.stringify({
      receivedAt: new Date().toISOString(),
      lastStep,
      ...report,
    }) + "\n",
  );
  log.warn(
    `Session de scan tuée après « ${lastStep} » (${report.crumbs.length} étapes, ${report.userAgent.slice(0, 80)})`,
  );
  return new NextResponse(null, { status: 204 });
}
