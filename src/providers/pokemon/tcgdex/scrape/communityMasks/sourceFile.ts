import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { httpGet } from "@/lib/http/httpClient";
import { packStagingDir } from "@/lib/packPaths";
import { POKEMON_PACK_ID } from "@/providers/pokemon/paths";

import { MASK_SOURCES } from "./communitySources";

export type MaskSource = keyof typeof MASK_SOURCES;

/** Fichier d'un dépôt, gardé dans `staging/` : sa version est figée. */
export async function sourceFile(
  source: MaskSource,
  name: string,
  signal?: AbortSignal,
): Promise<string | null> {
  const { files } = MASK_SOURCES[source];
  const version = /\/([0-9a-f]{40})\//.exec(files)![1]!;
  const file = path.join(
    packStagingDir(POKEMON_PACK_ID),
    "community-masks",
    source,
    version,
    name,
  );
  if (existsSync(file)) return file;
  let response: Awaited<ReturnType<typeof httpGet<ArrayBuffer>>>;
  try {
    response = await httpGet<ArrayBuffer>(files + encodeURIComponent(name), {
      responseType: "arraybuffer",
      timeout: 30_000,
      minIntervalMs: 0,
      signal,
      // Une carte absente du dépôt est une réponse, pas un échec.
      probe: true,
      validateStatus: (status) => status === 200,
    });
  } catch (error) {
    // Reçue ou retenue d'une Sync précédente, l'absence arrive en erreur 404.
    const { response: refused } = error as { response?: { status?: number } };
    if (refused?.status === 404) return null;
    throw error;
  }
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, Buffer.from(response.data));
  return file;
}
