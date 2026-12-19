/**
 * Fichiers de `data/uploads` que plus rien ne cite (backlog P3, « Voir les
 * données inutilisées dans data/ ») : un diagnostic en lecture seule, jamais
 * une purge. Un fichier est « cité » quand son nom apparaît sous `/uploads/`
 * dans n'importe quelle colonne texte ou JSON de la base — pas de liste de
 * colonnes à tenir à jour, les faits, preuves et offres comptent aussi.
 */
import { readdirSync, statSync } from "node:fs";
import path from "node:path";

import { prisma } from "@/lib/db/prisma";
import { uploadsDir } from "@/lib/runtimeData";

export type UploadFile = { name: string; bytes: number; modifiedAt: number };

export type UploadOrphanReason =
  /** Cité nulle part. */
  | "unreferenced"
  /** Recadrage `<hash>_edited…` abandonné : l'original est encore cité. */
  | "derivedOfReferenced"
  /** Sidecar `.json` d'une image qui n'est plus citée. */
  | "sidecarOfUnreferenced";

export type UploadOrphan = UploadFile & { reason: UploadOrphanReason };

export type UploadsOrphansReport = {
  scannedAt: string;
  fileCount: number;
  totalBytes: number;
  referencedCount: number;
  orphanBytes: number;
  orphans: UploadOrphan[];
};

const UPLOAD_NAME = /\/uploads\/([^"'?#\s)\\<>]+)/g;

/** Noms de fichiers cités sous `/uploads/` dans un texte (URL ou JSON). */
export function uploadNamesInText(text: string): string[] {
  const names = new Set<string>();
  for (const match of text.matchAll(UPLOAD_NAME)) {
    const raw = match[1]!;
    let name = raw;
    try {
      name = decodeURIComponent(raw);
    } catch {
      // Un `%` isolé : on garde le nom tel qu'écrit.
    }
    names.add(name);
  }
  return [...names];
}

const stemOf = (name: string) => name.replace(/\.[^.]+$/, "");
/** `abc_edited-spine` → `abc` ; `null` hors recadrage. */
const originalStemOf = (stem: string) =>
  /^(.+?)_edited(?:-[a-z]+)?$/i.exec(stem)?.[1] ?? null;

/** Classe les fichiers du dossier selon les noms cités. */
export function classifyUploads(
  files: readonly UploadFile[],
  referenced: ReadonlySet<string>,
): { referencedCount: number; orphans: UploadOrphan[] } {
  const visible = files.filter((file) => !file.name.startsWith("."));
  const referencedStems = new Set<string>();
  let referencedCount = 0;
  for (const file of visible) {
    if (!referenced.has(file.name)) continue;
    referencedCount += 1;
    referencedStems.add(stemOf(file.name));
  }

  const orphans: UploadOrphan[] = [];
  for (const file of visible) {
    if (referenced.has(file.name)) continue;
    const stem = stemOf(file.name);
    if (file.name.endsWith(".json")) {
      if (referencedStems.has(stem)) continue;
      orphans.push({ ...file, reason: "sidecarOfUnreferenced" });
      continue;
    }
    const original = originalStemOf(stem);
    orphans.push({
      ...file,
      reason:
        original && referencedStems.has(original)
          ? "derivedOfReferenced"
          : "unreferenced",
    });
  }
  return { referencedCount, orphans };
}

/** Tous les noms cités sous `/uploads/`, toutes colonnes texte / JSON. */
async function collectUploadReferences(): Promise<Set<string>> {
  const columns = await prisma.$queryRaw<
    { table_name: string; column_name: string }[]
  >`
    SELECT table_name, column_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name NOT LIKE '\\_prisma%'
      AND (data_type IN ('text', 'character varying', 'json', 'jsonb')
        OR (data_type = 'ARRAY' AND udt_name IN ('_text', '_varchar')))
  `;
  const quote = (identifier: string) => `"${identifier.replace(/"/g, '""')}"`;
  const names = new Set<string>();
  for (const { table_name, column_name } of columns) {
    const column = `${quote(column_name)}::text`;
    const rows = await prisma.$queryRawUnsafe<{ value: string }[]>(
      `SELECT ${column} AS value FROM ${quote(table_name)} WHERE ${column} LIKE '%/uploads/%'`,
    );
    for (const row of rows) {
      for (const name of uploadNamesInText(row.value)) names.add(name);
    }
  }
  return names;
}

function readUploadFiles(dir: string): UploadFile[] {
  const files: UploadFile[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const stat = statSync(path.join(dir, entry.name));
    files.push({
      name: entry.name,
      bytes: stat.size,
      modifiedAt: stat.mtimeMs,
    });
  }
  return files;
}

/** Relevé du dossier contre la base ; les plus récents d'abord. */
export async function listUploadsOrphans(): Promise<UploadsOrphansReport> {
  const files = readUploadFiles(uploadsDir());
  const referenced = await collectUploadReferences();
  const { referencedCount, orphans } = classifyUploads(files, referenced);
  orphans.sort((a, b) => b.modifiedAt - a.modifiedAt);
  return {
    scannedAt: new Date().toISOString(),
    fileCount: files.length,
    totalBytes: files.reduce((sum, file) => sum + file.bytes, 0),
    referencedCount,
    orphanBytes: orphans.reduce((sum, file) => sum + file.bytes, 0),
    orphans,
  };
}
