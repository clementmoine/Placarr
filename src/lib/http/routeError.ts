import { NextResponse } from "next/server";

/**
 * Échec inattendu d'une route : l'erreur va au journal de la route (avec son
 * contexte), le client reçoit un 500 et un message fixe, jamais le détail.
 */
export function internalServerError(
  log: { error: (message: unknown, ...details: unknown[]) => void },
  error: unknown,
  opts?: { context?: string; message?: string },
): NextResponse<{ error: string }> {
  log.error(opts?.context ?? "", error);
  return NextResponse.json(
    { error: opts?.message ?? "Internal server error" },
    { status: 500 },
  );
}
