/**
 * Page gardée en staging (`data/<pack>/staging/…`) : un seul endroit pour
 * « télécharger seulement si absente (ou `force`), garder la copie, relire
 * hors ligne ». Un échec réseau garde l'ancienne copie — une Sync ratée ne
 * fait jamais disparaître une page déjà relevée. Sans copie gardée, une page
 * morte est relue depuis son archive (ADR-068).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { readFromArchive } from "@/providers/shared/wayback/archivedCopy";

export type StagedPageOptions = {
  /** Retélécharge même si la copie est là. */
  force?: boolean;
  /** Jamais de réseau : copie gardée ou rien. */
  offline?: boolean;
  /** Copie plus courte = page d'erreur, comptée comme absente. */
  minLength?: number;
  /** Adresse de la page : sa copie archivée remplace une origine muette. */
  sourceUrl?: string;
};

export type StagedPage = {
  /** Texte de la page (copie fraîche ou gardée), `null` si aucune. */
  text: string | null;
  /** La page vient d'être téléchargée. */
  fetched: boolean;
};

function readKept(dest: string, minLength: number): string | null {
  if (!existsSync(dest)) return null;
  const text = readFileSync(dest, "utf8");
  return text.length >= minLength ? text : null;
}

export async function stagedPage(
  dest: string,
  download: () => Promise<string | null>,
  opts: StagedPageOptions = {},
): Promise<StagedPage> {
  const minLength = opts.minLength ?? 1;
  const kept = readKept(dest, minLength);
  if (opts.offline || (kept != null && !opts.force)) {
    return { text: kept, fetched: false };
  }
  let text = await download();
  if (!text && kept == null && opts.sourceUrl) {
    const copy = await readFromArchive(opts.sourceUrl);
    const archived = copy?.bytes.toString("utf8") ?? "";
    text = archived.length >= minLength ? archived : null;
  }
  if (!text) return { text: kept, fetched: false };
  mkdirSync(path.dirname(dest), { recursive: true });
  writeFileSync(dest, text, "utf8");
  return { text, fetched: true };
}
