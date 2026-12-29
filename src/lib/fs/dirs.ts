import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

/** Le chemin est un dossier (faux s'il n'existe pas). */
export function isDirectory(abs: string): boolean {
  try {
    return statSync(abs).isDirectory();
  } catch {
    return false;
  }
}

/** Noms des sous-dossiers, triés (vide si le dossier n'existe pas). */
export function listSubdirectories(dir: string): string[] {
  if (!existsSync(dir)) return [];
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
  } catch {
    return [];
  }
}

/** Nombre de fichiers sous un dossier, récursivement, fichiers cachés exclus. */
export function countFilesRecursive(dir: string): number {
  if (!existsSync(dir)) return 0;
  let count = 0;
  for (const name of readdirSync(dir)) {
    if (name.startsWith(".")) continue;
    const abs = path.join(dir, name);
    if (statSync(abs).isDirectory()) count += countFilesRecursive(abs);
    else count += 1;
  }
  return count;
}

/**
 * Date de la dernière écriture d'une base SQLite, journal compris : en mode
 * WAL, une Sync écrit dans `-wal` et le fichier principal garde sa date
 * jusqu'au report. À préférer à {@link fileMtimeMs} pour dater un cache.
 */
export function sqliteMtimeMs(filePath: string): number {
  const main = fileMtimeMs(filePath);
  return main && Math.max(main, fileMtimeMs(`${filePath}-wal`));
}

/** Date de modification d'un fichier en ms, 0 s'il n'existe pas. */
export function fileMtimeMs(filePath: string): number {
  try {
    return existsSync(filePath) ? statSync(filePath).mtimeMs : 0;
  } catch {
    return 0;
  }
}
