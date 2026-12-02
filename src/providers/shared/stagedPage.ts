/**
 * Page gardée en staging (`data/<pack>/staging/…`) : un seul endroit pour
 * « télécharger seulement si absente (ou `force`), garder la copie, relire
 * hors ligne ». Un échec réseau garde l'ancienne copie — une Sync ratée ne
 * fait jamais disparaître une page déjà relevée.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export type StagedPageOptions = {
  /** Retélécharge même si la copie est là. */
  force?: boolean;
  /** Jamais de réseau : copie gardée ou rien. */
  offline?: boolean;
  /** Copie plus courte = page d'erreur, comptée comme absente. */
  minLength?: number;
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
  const kept = readKept(dest, opts.minLength ?? 1);
  if (opts.offline || (kept != null && !opts.force)) {
    return { text: kept, fetched: false };
  }
  const text = await download();
  if (!text) return { text: kept, fetched: false };
  mkdirSync(path.dirname(dest), { recursive: true });
  writeFileSync(dest, text, "utf8");
  return { text, fetched: true };
}
