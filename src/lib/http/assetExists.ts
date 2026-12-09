/**
 * Une image (ou tout fichier) distante existe-t-elle ? Requête HEAD, réponse
 * gardée en mémoire : avant de proposer une jaquette, on vérifie qu'elle
 * s'ouvre — jamais d'image cassée.
 */
import { LRUCache } from "lru-cache";
import { httpHead } from "@/lib/http/httpClient";

const DEFAULT_CACHE_MS = 24 * 60 * 60 * 1000;
// Bornée : une vérification par URL d'image, dans un processus qui dure.
const known = new LRUCache<string, { at: number; ok: boolean }>({
  max: 5_000,
});

export async function remoteAssetExists(
  url: string,
  opts: {
    headers?: Record<string, string>;
    timeoutMs?: number;
    cacheMs?: number;
  } = {},
): Promise<boolean> {
  const cacheMs = opts.cacheMs ?? DEFAULT_CACHE_MS;
  const cached = known.get(url);
  if (cached && Date.now() - cached.at < cacheMs) return cached.ok;
  let ok = false;
  try {
    const response = await httpHead(url, {
      headers: opts.headers,
      timeout: opts.timeoutMs ?? 5000,
      retries: 1,
      validateStatus: () => true,
    });
    ok = response.status >= 200 && response.status < 300;
  } catch {
    ok = false;
  }
  known.set(url, { at: Date.now(), ok });
  return ok;
}

export function __resetRemoteAssetExistsForTests(): void {
  known.clear();
}
