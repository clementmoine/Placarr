/**
 * Récupère l'APK de Neuron (`jp.konami.YugiohOcgSupports`) dans son dossier
 * dédié `app-neuron/apks/`. La clé de déchiffrement en vient (`secrets.ts`) ;
 * elle ne change qu'avec la version de l'app, donc ce fetch est rare.
 *
 * Le pack Yu-Gi-Oh! récupère déjà un autre APK (Master Duel) via
 * `fetchStoreApksForPack`, câblé sur un seul paquet. Plutôt que de généraliser
 * ce flux (meta sous `logs/`, migration, signature — risque pour Master Duel),
 * on réutilise ici ses briques exportées (`probeStoreLatest`, `downloadToFile`,
 * `installApkArtifact`) dans un chemin séparé, avec la même vérification de
 * signature, épinglée au certificat Konami.
 */
import { existsSync } from "node:fs";
import {
  mkdtemp,
  readFile,
  readdir,
  rm,
  unlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { verifyApkSignature } from "@/lib/admin/apkSignature";
import {
  downloadToFile,
  installApkArtifact,
  probeStoreLatest,
} from "@/lib/admin/apkStoreFetch";
import { flareSolverrCookiesFor } from "@/lib/http/flareSolverr";
import { createLog } from "@/lib/log";

import { YUGIOH_PACK_ID } from "../../pack";
import { neuronStagingDir } from "./paths";

const log = createLog("Neuron");

const NEURON_PACKAGE = "jp.konami.YugiohOcgSupports";
/**
 * Certificat signataire de Konami (SHA-256), relevé sur l'APK officiel avec
 * `apksigner`. On refuse toute archive d'un autre signataire (anti-mirror).
 */
const KONAMI_SIGNER_SHA256 =
  "4bc0903c7521a7383400831b61936bb2fd586abd599189643613a01d91c1b652";

function neuronApksDir(): string {
  return path.join(neuronStagingDir(), "apks");
}
function versionStampPath(): string {
  return path.join(neuronApksDir(), ".apk-version");
}

export type NeuronApkResult = {
  status: "updated" | "up-to-date" | "unavailable";
  versionCode?: number;
};

/** Télécharge et installe l'APK Neuron si absent ou plus ancien. */
export async function fetchNeuronApk(
  opts: {
    force?: boolean;
    signal?: AbortSignal;
    onLog?: (line: string) => void;
  } = {},
): Promise<NeuronApkResult> {
  const onLog = opts.onLog ?? (() => {});
  const dir = neuronApksDir();

  const latest = await probeStoreLatest(NEURON_PACKAGE, opts.signal, onLog);
  if (!latest) return { status: "unavailable" };

  const haveApk =
    existsSync(dir) &&
    (await readdir(dir)).some((name) => name.toLowerCase().endsWith(".apk"));
  const stamp = await readFile(versionStampPath(), "utf8").catch(() => "");
  if (!opts.force && haveApk && stamp.trim() === String(latest.versionCode)) {
    return { status: "up-to-date", versionCode: latest.versionCode };
  }

  const tmp = await mkdtemp(path.join(tmpdir(), "placarr-neuron-apk-"));
  const artifact = path.join(tmp, `${NEURON_PACKAGE}.artifact`);
  try {
    let downloaded = false;
    for (const attempt of latest.attempts) {
      let cookie: string | undefined;
      let userAgent: string | undefined;
      if (attempt.flareCookiesReferer) {
        const solved = await flareSolverrCookiesFor(
          attempt.flareCookiesReferer,
          undefined,
          opts.signal,
        );
        if (!solved) continue;
        cookie = solved.cookie;
        userAgent = solved.userAgent;
      }
      onLog(`APK Neuron — téléchargement (${attempt.label})`);
      const result = await downloadToFile(attempt.url, artifact, {
        cookie,
        userAgent,
        signal: opts.signal,
      });
      if (result.ok) {
        downloaded = true;
        break;
      }
    }
    if (!downloaded) return { status: "unavailable" };

    const files = await installApkArtifact(
      YUGIOH_PACK_ID,
      artifact,
      NEURON_PACKAGE,
      dir,
    );
    const base = files.find((name) => name.toLowerCase().endsWith(".apk"));
    const sig = base
      ? verifyApkSignature(path.join(dir, base), KONAMI_SIGNER_SHA256)
      : null;
    if (!sig?.ok) {
      for (const name of files) {
        await unlink(path.join(dir, name)).catch(() => {});
      }
      log.warn(`APK Neuron refusé — signature : ${sig?.reason ?? "absente"}`);
      return { status: "unavailable" };
    }
    await writeFile(versionStampPath(), String(latest.versionCode));
    log.info(`APK Neuron installé (versionCode ${latest.versionCode})`);
    return { status: "updated", versionCode: latest.versionCode };
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}
