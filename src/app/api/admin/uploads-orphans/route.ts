import { NextResponse } from "next/server";

import { requireAdmin } from "@/lib/auth";
import { listUploadsOrphans } from "@/lib/admin/uploadsOrphans";
import { internalServerError } from "@/lib/http/routeError";
import { createLog } from "@/lib/log";

const log = createLog("UploadsOrphans");

/** Fichiers de `data/uploads` que la base ne cite plus — lecture seule. */
export async function GET() {
  const auth = await requireAdmin();
  if (auth instanceof NextResponse) return auth;
  try {
    return NextResponse.json(await listUploadsOrphans());
  } catch (error) {
    return internalServerError(log, error, { context: "Uploads scan:" });
  }
}
