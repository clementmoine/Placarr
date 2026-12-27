/**
 * Connexion à l'index SQLite d'un catalogue local, gérée au même endroit pour
 * tous : ouverture paresseuse du fichier, refus d'un schéma périmé (table
 * `index_meta`, clé `schema_version`), fermeture avant remplacement, et index
 * en mémoire pour les tests.
 */
import { existsSync, mkdirSync, statSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

/**
 * Attente d'une lecture quand un Sync écrit dans le même fichier. Sans elle,
 * SQLite répond aussitôt « database is locked » pendant un simple COMMIT.
 */
const SQLITE_READ_TIMEOUT_MS = 5_000;

/** Ouvre un index en lecture seule, en patientant pendant une écriture. */
export function openSqliteReadOnly(file: string): DatabaseSync {
  return new DatabaseSync(file, {
    readOnly: true,
    timeout: SQLITE_READ_TIMEOUT_MS,
  });
}

export type SqliteIndexHandle = {
  /** Index courant (mémoire de test, connexion ouverte, ou fichier valide). */
  open(): DatabaseSync | null;
  /** Ferme la connexion (avant de remplacer le fichier). */
  close(): void;
  /** Ouvre le fichier qui vient d'être construit et le garde. */
  adopt(file: string): DatabaseSync;
  /** Tests : un index en mémoire remplace le fichier (null = retour au fichier). */
  useMemory(db: DatabaseSync | null): void;
};

export function readSqliteSchemaVersion(db: DatabaseSync): string | null {
  try {
    const row = db
      .prepare("SELECT value FROM index_meta WHERE key = 'schema_version'")
      .get() as { value?: string } | undefined;
    return row?.value ?? null;
  } catch {
    return null;
  }
}

type SqlitePrepare = {
  prepare: (sql: string) => { all: () => unknown[] };
};

/** Colonnes d'une table ; vide si la table manque ou ne se lit pas. */
export function sqliteTableColumns(
  db: SqlitePrepare,
  table: string,
): Set<string> {
  try {
    const rows = db.prepare(`PRAGMA table_info(${table})`).all() as {
      name?: unknown;
    }[];
    return new Set(
      rows.flatMap((row) => (typeof row.name === "string" ? [row.name] : [])),
    );
  } catch {
    return new Set();
  }
}

/**
 * Ajoute à une table les colonnes qu'un index plus ancien n'a pas encore.
 * Un index illisible est laissé tel quel : sa reconstruction le remplacera.
 */
export function addMissingSqliteColumns(
  db: DatabaseSync,
  table: string,
  columns: ReadonlyArray<{ name: string; ddl: string }>,
): void {
  const present = sqliteTableColumns(db, table);
  try {
    for (const column of columns) {
      if (present.has(column.name)) continue;
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column.name} ${column.ddl}`);
    }
  } catch {
    /* illisible */
  }
}

export type SqliteIndexHandleOptions = {
  file: () => string;
  label: string;
  /** Refuse un index dont `index_meta.schema_version` diffère (à reconstruire). */
  schemaVersion?: string;
  /** Connexion en lecture seule (catalogues réécrits par un Sync à part). */
  readOnly?: boolean;
  /**
   * Quand rouvrir une connexion déjà ouverte : `path` si le chemin change
   * (racine de données des tests), `mtime` aussi quand un Sync remplace le
   * fichier (rename atomique : l'ancienne connexion resterait sur l'ancien
   * inode). Sans valeur, la connexion ouverte sert jusqu'à `close()`.
   */
  reopen?: "path" | "mtime";
  /** Fichier absent : le crée avec ce schéma au lieu de rendre null. */
  create?: (db: DatabaseSync) => void;
  /** Avant chaque ouverture du fichier (migrations sur une connexion à part). */
  prepare?: (file: string) => void;
  /** Après chaque ouverture (pragmas, fonctions SQL, migration en place). */
  configure?: (db: DatabaseSync) => void;
  /** Refuse un fichier ouvert mais pas encore utilisable (tables absentes). */
  accept?: (db: DatabaseSync) => boolean;
};

function fileMtimeMs(file: string): number | null {
  try {
    return statSync(file).mtimeMs;
  } catch {
    return null;
  }
}

export function createSqliteIndexHandle(
  opts: SqliteIndexHandleOptions,
): SqliteIndexHandle {
  let active: DatabaseSync | null = null;
  let activePath: string | null = null;
  let activeMtimeMs: number | null = null;
  let memory: DatabaseSync | null = null;

  const openFile = (file: string) =>
    opts.readOnly
      ? openSqliteReadOnly(file)
      : new DatabaseSync(file, { timeout: SQLITE_READ_TIMEOUT_MS });

  const close = () => {
    if (!active) return;
    try {
      active.close();
    } catch {
      /* déjà fermée */
    }
    active = null;
    activePath = null;
    activeMtimeMs = null;
  };

  const keep = (db: DatabaseSync, file: string) => {
    opts.configure?.(db);
    active = db;
    activePath = file;
    activeMtimeMs = opts.reopen === "mtime" ? fileMtimeMs(file) : null;
    return db;
  };

  const stillCurrent = (file: string): boolean => {
    if (!opts.reopen) return true;
    if (activePath !== file) return false;
    if (opts.reopen === "path") return true;
    const mtimeMs = fileMtimeMs(file);
    return mtimeMs != null && mtimeMs === activeMtimeMs;
  };

  return {
    open() {
      if (memory) return memory;
      const file = opts.file();
      if (active) {
        if (stillCurrent(file)) return active;
        close();
      }
      if (!existsSync(file)) {
        if (!opts.create) return null;
        mkdirSync(path.dirname(file), { recursive: true });
        const db = new DatabaseSync(file);
        opts.create(db);
        return keep(db, file);
      }
      try {
        opts.prepare?.(file);
        const db = openFile(file);
        if (
          opts.schemaVersion != null &&
          readSqliteSchemaVersion(db) !== opts.schemaVersion
        ) {
          rawLog.info(
            `[${opts.label}] Index schema outdated — rebuild to v${opts.schemaVersion}`,
          );
          db.close();
          return null;
        }
        if (opts.accept && !opts.accept(db)) {
          db.close();
          return null;
        }
        return keep(db, file);
      } catch (error) {
        rawLog.warn(`[${opts.label}] Index illisible`, error);
        return null;
      }
    },
    close,
    adopt(file) {
      close();
      return keep(openFile(file), file);
    },
    useMemory(db) {
      memory = db;
      if (!db) close();
    },
  };
}
