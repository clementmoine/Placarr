/**
 * Archives zip des catalogues locaux (LaunchBox, No-Intro, GameTDB, Redump) :
 * un seul endroit qui appelle `unzip`.
 */
import { spawn } from "node:child_process";
import { createWriteStream, promises as fs } from "node:fs";
import { createLog } from "@/lib/log";

// Lignes de progression : sortie telle quelle (journal du job compris).
const rawLog = createLog();

function runUnzip(
  args: string[],
  label: string,
  onStdout?: (chunk: Buffer) => void,
  stdoutTarget?: NodeJS.WritableStream,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const unzip = spawn("unzip", args, { stdio: ["ignore", "pipe", "pipe"] });
    if (stdoutTarget) unzip.stdout.pipe(stdoutTarget);
    else if (onStdout) unzip.stdout.on("data", onStdout);
    else unzip.stdout.resume();
    unzip.stderr.on("data", (chunk) => {
      rawLog.warn(`[${label}] unzip:`, String(chunk));
    });
    unzip.on("error", reject);
    unzip.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`unzip exited with code ${code}`));
    });
  });
}

/** Contenu texte des entrées correspondant au motif (`*.xml`…), ou `null`. */
export async function readZipText(
  zipFile: string,
  label: string,
  entryPattern?: string,
): Promise<string | null> {
  const chunks: Buffer[] = [];
  try {
    await runUnzip(
      ["-p", zipFile, ...(entryPattern ? [entryPattern] : [])],
      label,
      (chunk) => chunks.push(chunk),
    );
    return Buffer.concat(chunks).toString("utf8");
  } catch (error) {
    rawLog.warn(`[${label}] ${zipFile} illisible`, error);
    return null;
  }
}

/** Une entrée de l'archive écrite dans un fichier. */
export async function extractZipEntryToFile(
  zipFile: string,
  entry: string,
  target: string,
  label: string,
): Promise<void> {
  const output = createWriteStream(target);
  await runUnzip(["-p", zipFile, entry], label, undefined, output);
  await new Promise<void>((resolve) => {
    if (output.writableFinished) resolve();
    else output.on("finish", () => resolve());
  });
}

/** Toute l'archive extraite dans un dossier (écrase l'existant). */
export async function extractZipToDir(
  zipFile: string,
  destDir: string,
  label: string,
): Promise<void> {
  await fs.mkdir(destDir, { recursive: true });
  await runUnzip(["-o", zipFile, "-d", destDir], label);
}

/** Noms des membres de l'archive, un par ligne (`unzip -Z1`). */
export async function zipEntryNames(
  zipFile: string,
  label: string,
): Promise<string[]> {
  const chunks: Buffer[] = [];
  await runUnzip(["-Z1", zipFile], label, (chunk) => chunks.push(chunk));
  return Buffer.concat(chunks)
    .toString("utf8")
    .split("\n")
    .map((name) => name.trim())
    .filter(Boolean);
}
