/**
 * Lecture d'une source qui garde sa dernière bonne réponse sur disque : quand
 * la source ne répond pas, ou répond vide, la copie prend le relais et la
 * panne paraît dans le relevé de Sync.
 */
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { isAbortError } from "@/lib/http/abort";
import { reportSyncGap } from "@/lib/http/syncReport";

type Copy<T> = { source: string; observed: string; payload: T };

export async function readOrLastGood<T>(source: {
  /** Copie, sous `data/<pack>/sources/`. */
  file: string;
  /** Nom de la source dans le relevé de Sync. */
  label: string;
  url: string;
  /** Une réponse qui n'en est pas une (liste vide) ne remplace pas la copie. */
  isGood: (value: T) => boolean;
  read: () => Promise<T>;
}): Promise<{ value: T; error: string | null }> {
  let fresh: { value: T } | null = null;
  let failure: unknown = new Error("réponse vide");
  try {
    const value = await source.read();
    if (source.isGood(value)) {
      writeJsonFile(source.file, {
        source: source.url,
        observed: new Date().toISOString(),
        payload: value,
      } satisfies Copy<T>);
      return { value, error: null };
    }
    fresh = { value };
  } catch (error) {
    if (isAbortError(error)) throw error;
    failure = error;
  }
  const last = readJsonFileIfExists<Copy<T>>(source.file);
  if (!last) {
    if (fresh) return { value: fresh.value, error: null };
    throw failure;
  }
  const error = failure instanceof Error ? failure.message : String(failure);
  reportSyncGap(source.label, error);
  return { value: last.payload, error };
}
