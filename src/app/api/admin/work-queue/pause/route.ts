import { NextResponse } from "next/server";

import {
  readPausedBackgroundWorkKinds,
  setPausedBackgroundWorkKinds,
} from "@/core/collect/jobs/workQueue";
import { requireAdmin } from "@/lib/auth";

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
  const body = (await req.json().catch(() => null)) as {
    kinds?: unknown;
  } | null;
  if (!Array.isArray(body?.kinds)) {
    return NextResponse.json(
      { error: "kinds must be a list" },
      { status: 400 },
    );
  }
  const kinds = await setPausedBackgroundWorkKinds(
    body.kinds.filter((kind): kind is string => typeof kind === "string"),
  );
  return NextResponse.json({ kinds });
}
