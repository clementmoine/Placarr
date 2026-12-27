/**
 * Client Magic Online, lu là où il se met à jour : un premier fichier donne la
 * version en cours, un second la liste des fichiers et leur empreinte.
 */
import { httpGet } from "@/lib/http/httpClient";

const LIVE = "http://mtgo.patch.daybreakgames.com/patch/mtg/live";
const DEPLOYMENT_URL = `${LIVE}/client/MTGO.application`;

export const mtgoGraphicsUrl = (file: string) => `${LIVE}/Graphics/${file}`;

export type MtgoClient = {
  /** Dossier de la version, avec son numéro et sa date. */
  baseUrl: string;
  /** Chemin → empreinte publiée. */
  files: Map<string, string>;
};

export async function downloadMtgoFile(url: string): Promise<Buffer> {
  const response = await httpGet<ArrayBuffer>(url, {
    responseType: "arraybuffer",
    timeout: 60_000,
    noDedup: true,
    validateStatus: (status) => status === 200,
  });
  return Buffer.from(response.data);
}

export function clientManifestUrl(deployment: string): string {
  const relative = /codebase="([\w.]+\\MTGO\.exe\.manifest)"/.exec(
    deployment,
  )?.[1];
  if (!relative) throw new Error("MTGO : version en cours introuvable");
  return `${LIVE}/client/${relative.replaceAll("\\", "/")}`;
}

export function parseClientFiles(manifest: string): Map<string, string> {
  const files = new Map<string, string>();
  for (const block of manifest.split("<file ").slice(1)) {
    const name = /^name="([^"]+)"/.exec(block)?.[1];
    const digest = /<dsig:DigestValue>([^<]+)</.exec(block)?.[1];
    if (name && digest) files.set(name.replaceAll("\\", "/"), digest);
  }
  return files;
}

export async function readMtgoClient(): Promise<MtgoClient> {
  const deployment = await downloadMtgoFile(DEPLOYMENT_URL);
  const manifestUrl = clientManifestUrl(deployment.toString("utf8"));
  const manifest = await downloadMtgoFile(manifestUrl);
  return {
    baseUrl: manifestUrl.slice(0, manifestUrl.lastIndexOf("/")),
    files: parseClientFiles(manifest.toString("utf8")),
  };
}
