/**
 * Runtime data roots under ``data/`` (not ``public/``, not ``cache/``).
 * Override with ``PLACARR_DATA_DIR``.
 *
 * Pack render kit: ``data/<pack>/foil/`` served under ``/assets/<pack>/…``
 * (catalogue faces live in ``data/<pack>/cards/``).
 * ``PLACARR_EFFECTS_DIR`` overrides the data-root used for pack assets only
 * (layout still ``<root>/<pack>/foil`` + ``<root>/<pack>/cards``).
 */
import path from "node:path";
import { readEnv } from "@/lib/env";

export function dataRoot(): string {
  const override = readEnv("PLACARR_DATA_DIR");
  if (override) return path.resolve(override);
  return path.join(process.cwd(), "data");
}

/** Relevés de diagnostic écrits par l'app : `data/diagnostics`. */
export function diagnosticsDir(): string {
  return path.join(dataRoot(), "diagnostics");
}

/** Modèles téléchargés, communs à tous les packs : `data/models`. */
export function modelsDir(): string {
  return path.join(dataRoot(), "models");
}

export function uploadsDir(): string {
  return path.join(dataRoot(), "uploads");
}

/** Data-root for pack assets (``PLACARR_EFFECTS_DIR`` or ``dataRoot()``). */
export function foilDataRoot(): string {
  const override = readEnv("PLACARR_EFFECTS_DIR");
  if (override) return path.resolve(override);
  return dataRoot();
}

/** Render kit for a pack — ``data/<pack>/foil``. */
export function foilPackDir(pack: string): string {
  return path.join(foilDataRoot(), pack, "foil");
}

/** Domain staging for a pack — ``data/<pack>`` (last-run, staging, logs, …). */
export function foilPackDataDir(pack: string): string {
  return path.join(dataRoot(), pack);
}

export function titleIdfDir(): string {
  return (
    readEnv("TOKEN_CORPUS_CACHE_DIR") ||
    path.join(dataRoot(), "indexes", "title-idf")
  );
}
