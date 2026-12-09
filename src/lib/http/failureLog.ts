import { isAbortError } from "@/lib/http/abort";
import { CIRCUIT_OPEN_CODE } from "@/lib/http/httpClient";
import { createLog } from "@/lib/log";

const rawLog = createLog();

function isDeliberateStop(error: unknown): boolean {
  if (isAbortError(error)) return true;
  return (error as { code?: unknown } | null)?.code === CIRCUIT_OPEN_CODE;
}

function summarize(error: unknown): string {
  const status = (error as { response?: { status?: unknown } } | null)?.response
    ?.status;
  if (typeof status === "number") return `HTTP ${status}`;
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  return String(error);
}

/**
 * Journal d'échec d'une requête de source. Un arrêt voulu — délai de la file
 * (la file le journalise déjà), job annulé, circuit ouvert — n'est pas un
 * échec et reste muet. Un vrai échec tient en une ligne : statut HTTP ou
 * message, jamais la pile d'un `AbortController`. Le contexte arrive déjà
 * préfixé (`[Source] action`), d'où le journal sans contexte.
 */
export function logHttpFailure(context: string, error: unknown): void {
  if (isDeliberateStop(error)) return;
  rawLog.error(`${context}: ${summarize(error)}`);
}
