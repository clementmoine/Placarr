/**
 * Corps rendu par le solver (Byparr / FlareSolverr) : un navigateur, qui
 * affiche une réponse JSON dans sa vue texte au lieu de la rendre telle quelle.
 */
import { decodeHtmlEntities } from "@/lib/text/html";

/**
 * Corps d'une réponse JSON telle que le navigateur du solver l'affiche : sa
 * vue texte met tout le document dans un seul `<pre>` (entités échappées). Une
 * page dont le `<body>` contient autre chose qu'un `<pre>` reste du HTML.
 */
function browserPlainTextView(body: string): string | null {
  const match = body.match(
    /<body[^>]*>\s*<pre[^>]*>([\s\S]*?)<\/pre>\s*(?:<\/body>|$)/i,
  );
  return match ? decodeHtmlEntities(match[1]!).trim() : null;
}

function parseJsonText(text: string): unknown {
  if (!text.startsWith("{") && !text.startsWith("[")) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * Le JSON d'un corps rendu par le solver, brut ou affiché dans la vue texte du
 * navigateur ; `undefined` quand le corps n'est pas du JSON.
 */
export function solverJsonBody(body: string): unknown {
  const trimmed = body.trim();
  const direct = parseJsonText(trimmed);
  if (direct !== undefined) return direct;
  const viewed = browserPlainTextView(trimmed);
  return viewed == null ? undefined : parseJsonText(viewed);
}
