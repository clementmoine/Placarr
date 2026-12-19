import { NextResponse } from "next/server";

import { requireAdmin } from "@/lib/auth";
import { BACKGROUND_WORK_KIND } from "@/core/collect/jobs/workQueue";
import { readTokenCorpusIndexSummary } from "@/core/enrich/titles/tokenCorpusRebuild";
import {
  enqueueSingletonJob,
  openSingletonJob,
} from "@/lib/admin/singletonJob";

/** Index IDF des titres : état du fichier et du job de reconstruction. */
export async function GET() {
  const auth = await requireAdmin();
  if (auth instanceof NextResponse) return auth;

  return NextResponse.json({
    index: readTokenCorpusIndexSummary(),
    job: await openSingletonJob(BACKGROUND_WORK_KIND.titleIdfRebuild),
  });
}

/** Met en file la reconstruction (un seul job ouvert à la fois). */
export async function POST() {
  const auth = await requireAdmin();
  if (auth instanceof NextResponse) return auth;

  const job = await enqueueSingletonJob(
    BACKGROUND_WORK_KIND.titleIdfRebuild,
    auth.user.id,
  );
  return NextResponse.json({ job }, { status: 202 });
}
