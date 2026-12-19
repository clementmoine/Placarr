/**
 * Fiches AJAX dbzcollection 2v2, archivées avant la refonte du site
 * (décembre 2026). Elles sont seules à porter les stats TCG (prix d'appel,
 * pouvoir, pouvoir caché…) : le nouveau catalogue ne les publie plus et
 * les anciennes URLs renvoient vers l'accueil. Ces fichiers ne se
 * re-dérivent plus du site : on les lit, on ne les réécrit pas.
 */
import { existsSync } from "node:fs";
import path from "node:path";

import { packDataDir } from "@/lib/packPaths";
import { readJsonFile } from "@/lib/fs/jsonFile";

import { DBS_JCC_PACK_ID } from "../pack";
import {
  dbzcCardDetailFromTile,
  type DbzcCardDetail,
  type DbzcCardTile,
} from "../parse/dbzcollection";

/** Staging de la moisson « Autres infos » : une fiche 2v2 par carte. */
export function dbsJccDbzcollectionContentsStagingDir(): string {
  return path.join(
    packDataDir(DBS_JCC_PACK_ID),
    "staging",
    "dbzcollection-contents",
  );
}

function readDetailFile(file: string): DbzcCardDetail | null {
  if (!existsSync(file)) return null;
  try {
    const row = readJsonFile<DbzcCardDetail>(file);
    return row && typeof row === "object" && row.cardId ? row : null;
  } catch {
    return null;
  }
}

/** Fiche 2v2 archivée d'une carte, ou `null`. */
export function readArchivedDbzcDetail(
  setCode: string,
  cardId: string,
  root = dbsJccDbzcollectionContentsStagingDir(),
): DbzcCardDetail | null {
  return readDetailFile(
    path.join(root, `${setCode.trim().toLowerCase()}_${cardId}.json`),
  );
}

/**
 * Fiche d'une tuile : la page série, plus l'archive 2v2 pour les stats.
 * `ownCache` (fiche déjà fusionnée par une moisson précédente) passe avant
 * l'archive commune.
 */
export function dbzcDetailForTile(
  setCode: string,
  tile: DbzcCardTile,
  opts: { ownCache?: string; archiveRoot?: string } = {},
): DbzcCardDetail {
  const archived =
    (opts.ownCache ? readDetailFile(opts.ownCache) : null) ??
    readArchivedDbzcDetail(setCode, tile.cardId, opts.archiveRoot);
  return dbzcCardDetailFromTile(tile, archived);
}
