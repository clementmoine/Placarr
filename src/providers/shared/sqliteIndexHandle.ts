/**
 * Connexion à l'index SQLite d'un catalogue local, gérée au même endroit pour
 * tous : ouverture paresseuse du fichier, refus d'un schéma périmé (table
 * `index_meta`, clé `schema_version`), fermeture avant remplacement, et index
 * en mémoire pour les tests.
 */
import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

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

export function createSqliteIndexHandle(opts: {
  file: () => string;
  schemaVersion: string;
  label: string;
}): SqliteIndexHandle {
  let active: DatabaseSync | null = null;
  let memory: DatabaseSync | null = null;

  const close = () => {
    if (!active) return;
    try {
      active.close();
    } catch {
      /* déjà fermée */
    }
    active = null;
  };

  return {
    open() {
      if (memory) return memory;
      if (active) return active;
      const file = opts.file();
      if (!existsSync(file)) return null;
      try {
        const db = new DatabaseSync(file);
        if (readSqliteSchemaVersion(db) !== opts.schemaVersion) {
          db.close();
          return null;
        }
        active = db;
        return db;
      } catch (error) {
        console.warn(`[${opts.label}] Index illisible`, error);
        return null;
      }
    },
    close,
    adopt(file) {
      close();
      active = new DatabaseSync(file);
      return active;
    },
    useMemory(db) {
      memory = db;
      if (!db) close();
    },
  };
}
