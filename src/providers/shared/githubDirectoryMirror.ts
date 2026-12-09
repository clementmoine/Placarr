/**
 * Copie locale d'un dossier d'un dépôt GitHub public (API `contents`), fichier
 * par fichier : seuls les fichiers dont le `sha` git a changé depuis la
 * dernière copie sont retéléchargés. Un appel d'API par Sync, puis un GET
 * `raw` par fichier modifié — rien au scan.
 */
import { existsSync, promises as fs } from "node:fs";
import path from "node:path";

import { httpGet } from "@/lib/http/httpClient";
import { readJsonFile } from "@/lib/fs/jsonFile";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

type GithubContentEntry = {
  name?: unknown;
  sha?: unknown;
  type?: unknown;
  download_url?: unknown;
};

export type GithubDirectoryMirrorResult = {
  /** Fichiers présents localement après la copie (chemins absolus, triés). */
  files: string[];
  /** Fichiers téléchargés pendant cette copie. */
  downloaded: number;
  /** Faux quand la liste distante n'a pas pu être lue (copie locale gardée). */
  listed: boolean;
};

const MANIFEST = "github-manifest.json";

function readManifest(dir: string): Record<string, string> {
  try {
    const file = path.join(dir, MANIFEST);
    if (!existsSync(file)) return {};
    const parsed = readJsonFile(file);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, string>)
      : {};
  } catch {
    return {};
  }
}

async function localFiles(dir: string, accept: RegExp): Promise<string[]> {
  try {
    const entries = await fs.readdir(dir);
    return entries
      .filter((entry) => accept.test(entry))
      .map((entry) => path.join(dir, entry))
      .sort((a, b) => a.localeCompare(b, "en"));
  } catch {
    return [];
  }
}

/**
 * @param apiUrl `https://api.github.com/repos/<owner>/<repo>/contents/<dir>`
 * @param destDir dossier local (créé au besoin)
 * @param accept noms de fichiers à copier
 */
export async function mirrorGithubDirectory(opts: {
  apiUrl: string;
  destDir: string;
  accept: RegExp;
  label: string;
  timeoutMs?: number;
}): Promise<GithubDirectoryMirrorResult> {
  await fs.mkdir(opts.destDir, { recursive: true });
  let entries: GithubContentEntry[];
  try {
    const response = await httpGet<GithubContentEntry[]>(opts.apiUrl, {
      headers: { Accept: "application/vnd.github+json" },
      timeout: opts.timeoutMs ?? 30_000,
      noDedup: true,
    });
    entries = Array.isArray(response.data) ? response.data : [];
  } catch (error) {
    rawLog.warn(
      `[${opts.label}] Liste distante illisible, copie locale gardée`,
      error,
    );
    return {
      files: await localFiles(opts.destDir, opts.accept),
      downloaded: 0,
      listed: false,
    };
  }

  const manifest = readManifest(opts.destDir);
  const next: Record<string, string> = {};
  let downloaded = 0;
  for (const entry of entries) {
    if (entry.type !== "file") continue;
    if (typeof entry.name !== "string" || !opts.accept.test(entry.name)) {
      continue;
    }
    if (typeof entry.sha !== "string" || typeof entry.download_url !== "string")
      continue;
    // Pas de chemin sortant du dossier, quel que soit le nom annoncé.
    const name = path.basename(entry.name);
    const target = path.join(opts.destDir, name);
    if (manifest[name] === entry.sha && existsSync(target)) {
      next[name] = entry.sha;
      continue;
    }
    try {
      const response = await httpGet<string>(entry.download_url, {
        responseType: "text",
        timeout: opts.timeoutMs ?? 60_000,
        noDedup: true,
      });
      await fs.writeFile(target, String(response.data ?? ""), "utf8");
      next[name] = entry.sha;
      downloaded += 1;
    } catch (error) {
      rawLog.warn(`[${opts.label}] ${name} non téléchargé`, error);
      if (manifest[name] && existsSync(target)) next[name] = manifest[name];
    }
  }
  await fs.writeFile(
    path.join(opts.destDir, MANIFEST),
    `${JSON.stringify(next, null, 2)}\n`,
    "utf8",
  );
  return {
    files: await localFiles(opts.destDir, opts.accept),
    downloaded,
    listed: true,
  };
}
