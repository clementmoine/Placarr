import { NextResponse } from "next/server";
import { z } from "zod";

import {
  readPausedBackgroundWorkKinds,
  setPausedBackgroundWorkKinds,
} from "@/core/collect/jobs/workQueue";
import { requireAdmin } from "@/lib/auth";
import { readJsonBody } from "@/lib/http/requestBody";

const pauseBody = z.object({
  kinds: z
    .array(z.unknown(), { error: "kinds must be a list" })
    .transform((kinds) =>
      kinds.filter((kind): kind is string => typeof kind === "string"),
    ),
});

/** Types de jobs en pause (la file ne les réclame plus). */
export async function GET() {
  const auth = await requireAdmin();
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json({ kinds: await readPausedBackgroundWorkKinds() });
}

/** Remplace la liste des types en pause ; une liste vide relance tout. */
export async function PUT(req: Request) {
  const auth = await requireAdmin();
  if (auth instanceof NextResponse) return auth;
  const body = await readJsonBody(req, pauseBody);
  if (body instanceof NextResponse) return body;
  const kinds = await setPausedBackgroundWorkKinds(body.kinds);
  return NextResponse.json({ kinds });
}
