import { NextResponse } from "next/server";

import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import {
  BACKGROUND_WORK_KIND,
  BACKGROUND_WORK_STATUS,
  enqueueBackgroundWorkJob,
} from "@/core/collect/jobs/workQueue";
import { readTokenCorpusIndexSummary } from "@/core/enrich/titles/tokenCorpusRebuild";

/** Index IDF des titres : état du fichier et du job de reconstruction. */
export async function GET() {
  const auth = await requireAdmin();
  if (auth instanceof NextResponse) return auth;

  const job = await prisma.backgroundWorkJob.findFirst({
    where: {
      kind: BACKGROUND_WORK_KIND.titleIdfRebuild,
      status: {
        in: [BACKGROUND_WORK_STATUS.pending, BACKGROUND_WORK_STATUS.running],
      },
    },
    orderBy: { createdAt: "desc" },
    select: { id: true, status: true },
  });
  return NextResponse.json({
    index: readTokenCorpusIndexSummary(),
    job: job ?? null,
  });
}

/** Met en file la reconstruction (un seul job ouvert à la fois). */
export async function POST() {
  const auth = await requireAdmin();
  if (auth instanceof NextResponse) return auth;

  const job = await enqueueBackgroundWorkJob({
    kind: BACKGROUND_WORK_KIND.titleIdfRebuild,
    payload: {},
    userId: auth.user.id,
    replaceOpenForKind: true,
  });
  return NextResponse.json(
    { job: { id: job.id, status: job.status } },
    { status: 202 },
  );
}
