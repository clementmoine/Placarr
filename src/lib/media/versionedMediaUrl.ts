/**
 * URL locale versionnée par la date du fichier (`?v=<mtime>`).
 *
 * Une Sync ou une réinstallation réécrit souvent une face sous le même nom
 * (`art.ebay.jpg`) : sans version, l'onglet déjà ouvert garde l'ancienne image
 * en mémoire. Le serveur d'assets ignore la query ; seule l'URL change.
 */
import { statSync } from "node:fs";

import { localMediaFilePath } from "@/lib/media/localMediaPath";

export function versionedLocalMediaUrl(url: string): string {
  const file = url ? localMediaFilePath(url) : null;
  if (!file) return url;
  let mtimeMs: number;
  try {
    mtimeMs = statSync(file).mtimeMs;
  } catch {
    return url;
  }
  const [base, query = ""] = url.split("#")[0]!.split("?");
  const params = new URLSearchParams(query);
  params.set("v", Math.round(mtimeMs).toString(36));
  return `${base}?${params.toString()}`;
}
