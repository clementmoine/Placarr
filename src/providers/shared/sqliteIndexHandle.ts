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
