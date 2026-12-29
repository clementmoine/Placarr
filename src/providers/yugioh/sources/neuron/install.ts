/**
 * Étape de Sync Neuron (`data/yugioh/staging/app-neuron/`) : extrait la clé de
 * l'APK, s'assure que l'archive android est à jour (`download.ts`, via
 * `downloadList`), déchiffre la base de cartes officielle et écrit les fichiers
 * de faits par langue (`cardFacts.ts`).
 *
 * Elle récupère d'abord l'APK (`fetchApk.ts`, d'où vient la clé) et l'archive,
 * puis déchiffre. Chaque étape est tolérante : si l'app n'est pas disponible,
 * l'étape ne fait rien plutôt que d'échouer.
 */
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { createLog } from "@/lib/log";

import { readNeuronDatabase } from "./archives";
import { buildNeuronFacts, writeNeuronFacts } from "./cardFacts";
import { ensureNeuronAndroidArchive } from "./download";
import { fetchNeuronApk } from "./fetchApk";
import { neuronStagingDir } from "./paths";
import { extractNeuronSecretsFromApk } from "./secrets";

const log = createLog("Neuron");

function findFile(dir: string, pick: (name: string) => boolean): string | null {
  if (!existsSync(dir)) return null;
  const name = readdirSync(dir).sort().find(pick);
  return name ? path.join(dir, name) : null;
}

export type NeuronInstallResult = {
  /** Nombre de cartes par langue, ou vide si l'app n'est pas récupérée. */
  languages: Record<string, number>;
};

/** Déchiffre la base et écrit les faits par langue. Sans l'app : no-op silencieux. */
export async function installNeuronCardFacts(): Promise<NeuronInstallResult> {
  const base = neuronStagingDir();

  try {
    const apkRes = await fetchNeuronApk({ onLog: (line) => log.info(line) });
    if (apkRes.status !== "unavailable") {
      log.info(
        `APK Neuron ${apkRes.status}` +
          (apkRes.versionCode ? ` (versionCode ${apkRes.versionCode})` : ""),
      );
    }
  } catch (err) {
    log.warn(`fetch APK Neuron — ${err instanceof Error ? err.message : err}`);
  }

  const apk =
    findFile(
      path.join(base, "apks"),
      (n) => n.endsWith(".apk") && n.includes("YugiohOcgSupports"),
    ) ?? findFile(path.join(base, "apks"), (n) => n.endsWith(".apk"));
  if (!apk) {
    log.warn("APK Neuron absent — étape ignorée");
    return { languages: {} };
  }

  const archivesDir = path.join(base, "archives");
  let android: string | null = null;
  try {
    android = await ensureNeuronAndroidArchive("tcg", archivesDir);
  } catch (err) {
    log.warn(
      `downloadList indisponible — ${err instanceof Error ? err.message : err}`,
    );
  }
  android ??= findFile(
    archivesDir,
    (n) => n.includes("tcg_android") && n.endsWith(".zip"),
  );
  if (!android) {
    log.warn("archive tcg_android absente — étape ignorée");
    return { languages: {} };
  }

  const secrets = extractNeuronSecretsFromApk(apk);
  const db = await readNeuronDatabase(secrets, android);
  if (!db) {
    log.warn("base SQLite absente de l'archive — étape ignorée");
    return { languages: {} };
  }

  const dbPath = path.join(base, "neuron-cards.sqlite");
  writeFileSync(dbPath, db);
  const payloads = buildNeuronFacts(dbPath, new Date().toISOString());
  const languages = writeNeuronFacts(payloads);
  log.info(
    `faits Konami écrits — ${
      Object.entries(languages)
        .map(([lang, n]) => `${lang} ${n}`)
        .join(", ") || "aucun"
    }`,
  );
  return { languages };
}
