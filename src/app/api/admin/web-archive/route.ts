import { NextResponse } from "next/server";

import {
  BACKGROUND_WORK_KIND,
  cancelBackgroundWorkJobsOfKind,
} from "@/core/collect/jobs/workQueue";
import {
  enqueueSingletonJob,
  lastSingletonJobError,
  openSingletonJob,
} from "@/lib/admin/singletonJob";
import { requireAdmin } from "@/lib/auth";
import { readArchiveSummary } from "@/providers/shared/wayback/archiveStore";
import { savePageNowConfigured } from "@/providers/shared/wayback/savePageNow";

/** Où en est l'archivage des sources du catalogue. */
export async function GET() {
  const auth = await requireAdmin();
  if (auth instanceof NextResponse) return auth;

  const [job, error] = await Promise.all([
    openSingletonJob(BACKGROUND_WORK_KIND.webArchive),
    lastSingletonJobError(BACKGROUND_WORK_KIND.webArchive),
  ]);
  return NextResponse.json({
    configured: savePageNowConfigured(),
    summary: readArchiveSummary(),
    job,
    error: job ? null : error,
  });
}

/** Lance l'archivage ; il se poursuit par tranches jusqu'à l'arrêt. */
export async function POST() {
  const auth = await requireAdmin();
  if (auth instanceof NextResponse) return auth;

  if (!savePageNowConfigured()) {
    return NextResponse.json(
      { error: "Archive.org keys missing" },
      { status: 409 },
    );
  }
  const job = await enqueueSingletonJob(
    BACKGROUND_WORK_KIND.webArchive,
    auth.user.id,
  );
  return NextResponse.json({ job }, { status: 202 });
}

/** Arrête l'archivage ; ce qui est noté reste, un nouveau départ reprend. */
export async function DELETE() {
  const auth = await requireAdmin();
  if (auth instanceof NextResponse) return auth;

  const cancelled = await cancelBackgroundWorkJobsOfKind(
    BACKGROUND_WORK_KIND.webArchive,
  );
  return NextResponse.json({ cancelled });
}
