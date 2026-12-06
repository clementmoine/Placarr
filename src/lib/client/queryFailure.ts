/**
 * Ce qu'une page doit montrer quand la requête de son objet principal
 * (étagère, objet) n'a pas de données à afficher.
 *
 * Seul le serveur peut dire « introuvable » (404, 403, ou réponse vide) ; un
 * 500 ou une coupure réseau est un échec passager qu'on propose de réessayer.
 * Des données déjà affichées le restent quand un rafraîchissement échoue.
 */
import axios from "axios";

export type PageQueryFailure = "notFound" | "failed";

const NOT_FOUND_STATUSES = [403, 404];

export function isHttpStatus(error: unknown, status: number): boolean {
  return axios.isAxiosError(error) && error.response?.status === status;
}

export function pageQueryFailure(input: {
  /** La requête a abouti au moins une fois (succès ou échec). */
  settled: boolean;
  hasData: boolean;
  error: unknown;
}): PageQueryFailure | null {
  if (input.hasData || !input.settled) return null;
  if (!input.error) return "notFound";
  return NOT_FOUND_STATUSES.some((status) => isHttpStatus(input.error, status))
    ? "notFound"
    : "failed";
}
