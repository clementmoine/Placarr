/**
 * Job d'admin sans objet ni pack (index IDF, audit des sources) : un seul
 * ouvert à la fois. Lecture de l'état et mise en file, communes aux routes.
 */
import {
  BACKGROUND_WORK_STATUS,
  enqueueBackgroundWorkJob,
  type BackgroundWorkKind,
} from "@/core/collect/jobs/workQueue";
import { prisma } from "@/lib/db/prisma";

export type SingletonJobState = { id: string; status: string } | null;

/** Le job de cette sorte en attente ou en cours, s'il y en a un. */
export async function openSingletonJob(
  kind: BackgroundWorkKind,
): Promise<SingletonJobState> {
  return prisma.backgroundWorkJob.findFirst({
    where: {
      kind,
      status: {
        in: [BACKGROUND_WORK_STATUS.pending, BACKGROUND_WORK_STATUS.running],
      },
    },
    orderBy: { createdAt: "desc" },
    select: { id: true, status: true },
  });
}

/** Motif d'échec du dernier job fini de cette sorte, `null` s'il a réussi. */
export async function lastSingletonJobError(
  kind: BackgroundWorkKind,
): Promise<string | null> {
  const last = await prisma.backgroundWorkJob.findFirst({
    where: {
      kind,
      status: {
        in: [BACKGROUND_WORK_STATUS.completed, BACKGROUND_WORK_STATUS.failed],
      },
    },
    orderBy: { finishedAt: "desc" },
    select: { status: true, error: true },
  });
  return last?.status === BACKGROUND_WORK_STATUS.failed ? last.error : null;
}

/** Met le job en file en remplaçant celui qui attendait déjà. */
export async function enqueueSingletonJob(
  kind: BackgroundWorkKind,
  userId: string,
): Promise<{ id: string; status: string }> {
  const job = await enqueueBackgroundWorkJob({
    kind,
    payload: {},
    userId,
    replaceOpenForKind: true,
  });
  return { id: job.id, status: job.status };
}
