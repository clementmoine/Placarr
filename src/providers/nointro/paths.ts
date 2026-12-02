import { packCacheDir } from "@/lib/packPaths";

/** Dossier de travail No-Intro (`data/nointro`, ou `NOINTRO_CACHE_DIR`). */
export function nointroCacheDir(): string {
  return packCacheDir("nointro", "NOINTRO_CACHE_DIR");
}
