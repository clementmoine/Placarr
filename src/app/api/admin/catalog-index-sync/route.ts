import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { requireAdmin } from "@/lib/auth";
import { consumeRateLimit } from "@/lib/http/rateLimit";
import { readJsonBody } from "@/lib/http/requestBody";
import { catalogModuleForLegacyWorkKind } from "@/core/catalog/catalog";
import {
  BACKGROUND_WORK_KIND,
  enqueueBackgroundWorkJob,
} from "@/core/collect/jobs/workQueue";

export const maxDuration = 30;

const indexSyncBody = z.object({
  kind: z.string().nullish(),
  target: z.string().nullish(),
  providerId: z.string().nullish(),
});

/** Provider visé par la demande, ou `null` quand `kind` ne désigne rien. */
function syncTarget(
  kind: string,
  providerId: string | undefined,
): { providerId: string; label: string; hint: string } | null {
  if (kind === BACKGROUND_WORK_KIND.catalogProviderSync) {
    if (!providerId) return null;
    return {
      providerId,
      label: `Catalogue Sync (${providerId})`,
      hint: "Unified Sync via ProviderModule.catalog.refresh",
    };
  }
  const legacy = catalogModuleForLegacyWorkKind(kind);
  if (!legacy) return null;
  return {
    providerId: legacy.info.id,
    label: legacy.info.label,
    hint: `Unified Sync (catalogProviderSync → ${legacy.info.id}.catalog.refresh)`,
  };
}

/**
 * Admin: enqueue a local-index rebuild / catalog tick on the catalog worker.
 *
 * Preferred path (unified Sync): `{ kind: "catalogProviderSync", providerId }`
 * for modules with `catalog` hooks (LaunchBox, …).
 *
 * Legacy kinds still accepted and remapped when the module declares
 * `catalog.legacyWorkKind`.
 */
export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth instanceof NextResponse) return auth;

  const throttle = consumeRateLimit(`catalog-index-sync:${auth.user.id}`, {
    limit: 6,
    windowMs: 60_000,
  });
  if (!throttle.allowed) {
    return NextResponse.json(
      { error: "Too many sync requests" },
      { status: 429 },
    );
  }

  const body = await readJsonBody(req, indexSyncBody);
  if (body instanceof NextResponse) return body;

  const kind = (body.kind || body.target || "").trim();
  const target = syncTarget(kind, body.providerId?.trim());
  if (!target) {
    return NextResponse.json(
      { error: "kind must be catalogProviderSync, with a providerId" },
      { status: 400 },
    );
  }

  const { providerId, label, hint } = target;
  const job = await enqueueBackgroundWorkJob({
    kind: BACKGROUND_WORK_KIND.catalogProviderSync,
    userId: auth.user.id,
    payload: { providerId, allowDownload: true, source: "admin" },
    // Une Sync par catalogue : ne pas annuler celles des autres providers.
    replaceOpenForKind: true,
    replaceOpenPayloadMatch: { path: ["providerId"], equals: providerId },
  });
  return NextResponse.json({
    ok: true,
    jobId: job.id,
    kind: BACKGROUND_WORK_KIND.catalogProviderSync,
    providerId,
    label,
    hint,
  });
}
