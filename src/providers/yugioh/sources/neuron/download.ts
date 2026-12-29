/**
 * Auto-téléchargement de la base Konami. Le point public `downloadList/<region>`
 * (sans compte) donne, dans `newFullDataDictionary`, la version courante et de
 * quoi bâtir l'URL de l'archive complète sur le CDN :
 *
 *   <url><region>/<path>/android.zip     (base SQLite + commun, toutes langues)
 *
 * On ne récupère que l'archive « android » : elle porte la base de cartes, d'où
 * viennent les textes. Les images haute/basse (plusieurs centaines de Mo) ne
 * sont pas tirées — décision « art EN/JA : pas d'images ».
 */
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  renameSync,
  statSync,
} from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";

import { httpGet } from "@/lib/http/httpClient";
import { createLog } from "@/lib/log";

import type { NeuronRegion } from "./archives";

const log = createLog("Neuron");

const DOWNLOADLIST_BASE =
  "https://yocg-ap.cs.konami.net/neuron_rest/downloadList";

export type NeuronFullData = {
  size_android: number;
  size_high: number;
  size_low: number;
  lasted_version: string;
  path: string;
  url: string;
};
export type NeuronDownloadList = {
  newFullDataDictionary?: NeuronFullData;
};

/** URL de l'archive « android » complète (base de cartes) d'une région. */
export function neuronFullAndroidUrl(
  full: NeuronFullData,
  region: NeuronRegion,
): string {
  return `${full.url}${region}/${full.path}/android.zip`;
}

/** Lit `downloadList/<region>` (public, sans compte). */
export async function fetchNeuronDownloadList(
  region: NeuronRegion,
): Promise<NeuronDownloadList> {
  const res = await httpGet<NeuronDownloadList>(
    `${DOWNLOADLIST_BASE}/${region}`,
    { hostProfile: "api" },
  );
  return res.data;
}

/**
 * S'assure que l'archive android de la région est sur le disque (téléchargée si
 * absente ou de taille différente). Rend son chemin, ou `null` si la liste ne
 * donne pas d'archive complète.
 */
export async function ensureNeuronAndroidArchive(
  region: NeuronRegion,
  archivesDir: string,
): Promise<string | null> {
  const full = (await fetchNeuronDownloadList(region)).newFullDataDictionary;
  if (!full?.path || !full.url) {
    log.warn(`downloadList ${region} : pas de dictionnaire complet`);
    return null;
  }
  mkdirSync(archivesDir, { recursive: true });
  const dest = path.join(
    archivesDir,
    `${region}_android_${full.lasted_version}.zip`,
  );
  if (existsSync(dest) && statSync(dest).size === full.size_android) {
    return dest;
  }
  const url = neuronFullAndroidUrl(full, region);
  log.info(
    `base Konami ${region} ${full.lasted_version} — téléchargement ${Math.round(
      full.size_android / 1e6,
    )} Mo`,
  );
  const res = await httpGet<NodeJS.ReadableStream>(url, {
    responseType: "stream",
    timeout: 300_000,
  });
  const part = `${dest}.part`;
  await pipeline(res.data, createWriteStream(part));
  renameSync(part, dest);
  return dest;
}
