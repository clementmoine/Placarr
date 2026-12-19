import { NextResponse } from "next/server";

import { requireAdmin } from "@/lib/auth";
import { BACKGROUND_WORK_KIND } from "@/core/collect/jobs/workQueue";
import { readProviderItemAuditReport } from "@/core/catalog/providerItemAudit";
import {
  enqueueSingletonJob,
  openSingletonJob,
} from "@/lib/admin/singletonJob";

/** Dernier audit des sources sur des objets réels, et le job en cours. */
export async function GET() {
  const auth = await requireAdmin();
  if (auth instanceof NextResponse) return auth;

  return NextResponse.json({
    report: readProviderItemAuditReport(),
    job: await openSingletonJob(BACKGROUND_WORK_KIND.providerItemAudit),
  });
}

/** Met l'audit en file (un seul job ouvert à la fois). */
export async function POST() {
  const auth = await requireAdmin();
  if (auth instanceof NextResponse) return auth;

  const job = await enqueueSingletonJob(
    BACKGROUND_WORK_KIND.providerItemAudit,
    auth.user.id,
  );
  return NextResponse.json({ job }, { status: 202 });
}
