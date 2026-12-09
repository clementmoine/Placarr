import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { replaceSqliteLiveFile } from "../sqliteLiveReplace";

function preventEmptyReplacement(
  dbPath: string,
  label: string,
  printCount: number,
) {
  if (printCount || !existsSync(dbPath)) return;

  const prior = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const printsTable = prior
      .prepare(
        "SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'prints'",
      )
      .get();
    if (!printsTable) return;
    const { n: priorCount } = prior
      .prepare("SELECT COUNT(*) AS n FROM prints")
      .get() as { n: number };
    if (priorCount > 0) {
      throw new Error(
        `Refusing to replace ${label} catalogue (${priorCount} prints) with an empty write — ${dbPath}`,
      );
    }
  } finally {
    prior.close();
  }
}

export function rebuildPrintCatalogueSqlite({
  dbPath,
  label,
  printCount,
  createSchema,
  write,
}: {
  dbPath: string;
  label: string;
  printCount: number;
  createSchema: (db: DatabaseSync) => void;
  write: (db: DatabaseSync) => void;
}): { dbPath: string; printCount: number } {
  preventEmptyReplacement(dbPath, label, printCount);
  mkdirSync(path.dirname(dbPath), { recursive: true });
  const dir = mkdtempSync(path.join(path.dirname(dbPath), ".catalogue-build-"));
  const buildPath = path.join(dir, path.basename(dbPath));
  try {
    const db = new DatabaseSync(buildPath);
    try {
      createSchema(db);
      db.exec("BEGIN");
      write(db);
      db.exec("COMMIT");
    } finally {
      db.close();
    }
    preventEmptyReplacement(dbPath, label, printCount);
    replaceSqliteLiveFile(dbPath, buildPath);
    return { dbPath, printCount };
  } finally {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Preserve the original build or publish error.
    }
  }
}
