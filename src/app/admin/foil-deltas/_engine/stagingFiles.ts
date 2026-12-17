/** Recherche de fichiers d'un client posé sous staging (côté serveur). */

import { readdirSync, statSync } from "node:fs";
import path from "node:path";

/** Premier fichier de ce nom sous un dossier (profondeur bornée). */
export function findFile(
  root: string,
  name: string,
  depth = 12,
): string | null {
  let entries: string[];
  try {
    entries = readdirSync(root);
  } catch {
    return null;
  }
  if (entries.includes(name)) return path.join(root, name);
  if (depth === 0) return null;
  for (const entry of entries) {
    const full = path.join(root, entry);
    let isDir = false;
    try {
      isDir = statSync(full).isDirectory();
    } catch {
      continue;
    }
    if (!isDir) continue;
    const found = findFile(full, name, depth - 1);
    if (found) return found;
  }
  return null;
}
