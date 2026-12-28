/**
 * Listes d'un pack que la Sync refait depuis leur source
 * (`data/<pack>/sources/<fichier>`).
 *
 * Un pack déclare chaque liste avec l'adresse lue et sa lecture ; tout le
 * reste est commun : une liste absente est refaite, une relecture ajoute ou
 * met à jour mais n'efface jamais une ligne, une source en panne garde la
 * dernière bonne liste, n'arrête qu'elle-même et paraît dans le relevé de
 * Sync. La garde `syncedListsGuard` lit ces déclarations : une liste lue par
 * le code sans étape qui l'écrit est refusée.
 */
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { isAbortError } from "@/lib/http/abort";
import { reportSyncGap } from "@/lib/http/syncReport";
import { createLog } from "@/lib/log";
import { packSyncedSourcePath } from "@/lib/packPaths";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

export type SyncedList<T = unknown> = {
  /** Nom du fichier sous `data/<pack>/sources/`. */
  file: string;
  /** Nom de la source dans le journal et le relevé de Sync. */
  label: string;
  /** Page lue (lien profond). */
  url: string;
  /**
   * Relit la source et rend la liste entière, fusionnée avec `previous`
   * ({@link mergeListRows}) ; `null` = la source n'a rien rendu d'utile.
   */
  refresh: (previous: T | null) => Promise<T | null>;
};

export type SyncedListOutcome = {
  file: string;
  label: string;
  /** `kept` : source en échec, ancienne liste gardée ; `missing` : aucune. */
  status: "written" | "unchanged" | "kept" | "missing";
  error?: string;
};

export type SyncedLists = {
  packId: string;
  files: readonly string[];
  refresh: () => Promise<SyncedListOutcome[]>;
};

/** Déclare une liste en gardant le type de son contenu. */
export function syncedList<T>(list: SyncedList<T>): SyncedList {
  return list as unknown as SyncedList;
}

/**
 * Lignes déjà connues ∪ lignes relues : l'ordre connu est gardé, les
 * nouvelles suivent. Une valeur vide relue ne remplace pas une valeur connue.
 */
export function mergeListRows<Row extends object>(
  previous: readonly Row[] | null | undefined,
  fresh: readonly Row[],
  keyOf: (row: Row) => string,
): Row[] {
  const byKey = new Map<string, Row>();
  for (const row of previous ?? []) byKey.set(keyOf(row), row);
  for (const row of fresh) {
    const key = keyOf(row);
    const known = byKey.get(key);
    const read = Object.fromEntries(
      Object.entries(row).filter(([, value]) => value != null),
    );
    byKey.set(key, known ? ({ ...known, ...read } as Row) : row);
  }
  return [...byKey.values()];
}

/** Contenu comparé sans sa date de lecture (`observed`, au premier niveau). */
function comparable(value: unknown): string {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return JSON.stringify(value);
  }
  const { observed: _date, ...rest } = value as Record<string, unknown>;
  return JSON.stringify(rest);
}

async function refreshList(
  packId: string,
  list: SyncedList,
): Promise<SyncedListOutcome> {
  const target = packSyncedSourcePath(packId, list.file);
  const base = { file: list.file, label: list.label };
  let known = true;
  try {
    // Une liste illisible lève ici : elle n'est ni lue comme vide ni écrasée.
    const previous = readJsonFileIfExists(target);
    known = previous != null;
    const next = await list.refresh(previous);
    if (next == null) throw new Error("rien d'utile dans la page lue");
    if (known && comparable(previous) === comparable(next)) {
      return { ...base, status: "unchanged" };
    }
    writeJsonFile(target, next);
    return { ...base, status: "written" };
  } catch (err) {
    if (isAbortError(err)) throw err;
    const error = err instanceof Error ? err.message : String(err);
    reportSyncGap(list.label, error);
    return { ...base, status: known ? "kept" : "missing", error };
  }
}

const STATUS_LABEL: Record<SyncedListOutcome["status"], string> = {
  written: "écrite",
  unchanged: "à jour",
  kept: "source en échec, ancienne liste gardée",
  missing: "source en échec, aucune liste",
};

export function defineSyncedLists(
  packId: string,
  lists: readonly SyncedList[],
): SyncedLists {
  return {
    packId,
    files: lists.map((list) => list.file),
    async refresh() {
      const out: SyncedListOutcome[] = [];
      for (const list of lists) {
        const row = await refreshList(packId, list);
        const line = `── liste ${row.label} — ${STATUS_LABEL[row.status]}${row.error ? ` (${row.error})` : ""}`;
        if (row.error) rawLog.warn(line);
        else rawLog.info(line);
        out.push(row);
      }
      return out;
    },
  };
}
