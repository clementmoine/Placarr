import { NextRequest, NextResponse } from "next/server";

import { requireGuestOrHigher } from "@/lib/auth";
import {
  cancelAllBackgroundJobsForUser,
  listBackgroundJobsForUser,
} from "@/core/collect/jobs/backgroundJobs";
import { createLog } from "@/lib/log";

const backgroundJobsLog = createLog("background-jobs");

export async function GET(req: NextRequest) {
  const auth = await requireGuestOrHigher(req);
  if (auth instanceof NextResponse) return auth;

  if (auth.user.role === "guest") {
    return NextResponse.json({ jobs: [], count: 0 });
  }

  try {
    const jobs = await listBackgroundJobsForUser(auth.user.id);
    return NextResponse.json({
      count: jobs.length,
      jobs: jobs.map((job) => ({
        ...job,
        startedAt: job.startedAt.toISOString(),
      })),
    });
  } catch (error) {
    backgroundJobsLog.error("list failed", error);
    return NextResponse.json(
      { jobs: [], count: 0, error: "Failed to list background jobs" },
      { status: 500 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireGuestOrHigher(req);
  if (auth instanceof NextResponse) return auth;

  if (auth.user.role === "guest") {
    return NextResponse.json(
      { error: "Guests cannot cancel background jobs" },
      { status: 403 },
    );
  }

  const cancelled = await cancelAllBackgroundJobsForUser(auth.user.id);

  return NextResponse.json({ cancelled });
}
