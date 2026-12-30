/**
 * Copie de secours d'une source du catalogue : quand l'origine ne répond plus,
 * la Sync lit la copie relue du registre. Aucune recherche sur Archive.org
 * ici : sans copie connue, l'absence reste une absence.
 *
 * Réservé aux sources du catalogue (faces, pages, documents). Jamais pour un
 * prix : une vieille cote y passerait pour celle du jour.
 */
import { isAbortError } from "@/lib/http/abort";
import { createLog } from "@/lib/log";

import { archivedUrlKey } from "./archivePolicy";
import { readArchivedCopy } from "./archiveStore";
import { unwrapWaybackUrl } from "@/core/enrich/citations/publicCitationUrl";
import { readCopyBytes } from "./copyReader";

const copyLog = createLog("WebArchive");

export type ArchivedCopy = {
  bytes: Buffer;
  /** Lien ouvrable de la copie (provenance). */
  copyUrl: string;
  timestamp: string;
};

export async function readFromArchive(
  url: string,
  signal?: AbortSignal,
): Promise<ArchivedCopy | null> {
  const key = archivedUrlKey(url);
  const known = key ? readArchivedCopy(key) : null;
  const wrapped = known ? unwrapWaybackUrl(known.copyUrl) : null;
  if (!known || !wrapped) return null;
  try {
    const bytes = await readCopyBytes(
      wrapped.timestamp,
      wrapped.originalUrl,
      signal,
    );
    copyLog.info(`origine muette, copie lue : ${known.copyUrl}`);
    return { bytes, ...known };
  } catch (error) {
    if (isAbortError(error)) throw error;
    return null;
  }
}
