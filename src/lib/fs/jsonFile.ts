/**
 * Fichiers JSON sur disque (ledgers, staging, meta de harvest, caches) : un
 * seul endroit qui lit et écrit. Écriture indentée (2 espaces) avec saut de
 * ligne final et dossier parent créé ; lecture UTF-8 qui lève sur un fichier
 * corrompu — un ledger illisible ne doit jamais passer pour vide.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

/** Contenu JSON d'un fichier (lève si absent ou corrompu). */
export function readJsonFile<T = unknown>(file: string): T {
  return JSON.parse(readFileSync(file, "utf8")) as T;
}

/** Contenu JSON d'un fichier, `null` s'il n'existe pas (lève si corrompu). */
export function readJsonFileIfExists<T = unknown>(file: string): T | null {
  return existsSync(file) ? readJsonFile<T>(file) : null;
}

/** Écrit `value` en JSON indenté + saut de ligne final, dossier parent créé. */
export function writeJsonFile(file: string, value: unknown): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}
