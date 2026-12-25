/**
 * Tirages Pokémon sans aucune face sur disque, dans leur langue : la cible des
 * sources qui ne servent qu'à combler les trous (CardNexus, pokemontcg.io).
 */
import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import { resolvePokemonArtFilename } from "../disk/faceChoice";
import { pokemonPaperCardDir } from "../disk/paperCardDisk";
import { tcgdexDbPath } from "../indexStore";

export type PokemonFaceGapTarget = {
  printKey: string;
  setId: string;
  localId: string;
  lang: string;
};

/** Prints that still lack any ranked face on disk (lang-first paper layout). */
export function listPokemonFaceGapTargets(opts?: {
  dbPath?: string;
  languages?: readonly string[];
  setIds?: readonly string[];
  limit?: number;
  /**
   * Écarte aussi les tirages que le catalogue montre déjà : une face TCG Live
   * est rangée set d'abord, hors du dossier papier regardé ici.
   */
  withoutCatalogueArt?: boolean;
}): PokemonFaceGapTarget[] {
  const pathToDb = opts?.dbPath ?? tcgdexDbPath();
  if (!existsSync(pathToDb)) return [];
  const langs = (opts?.languages ?? ["ja", "en", "fr"]).map((l) =>
    l.trim().toLowerCase(),
  );
  const db = new DatabaseSync(pathToDb, { readOnly: true });
  try {
    const setFilter = opts?.setIds?.length
      ? `AND lower(p.set_id) IN (${opts.setIds.map(() => "?").join(", ")})`
      : "";
    const shownFilter = opts?.withoutCatalogueArt
      ? `AND NOT EXISTS (
            SELECT 1 FROM print_assets a
             WHERE a.print_key = p.print_key AND a.lang = t.lang
               AND TRIM(COALESCE(a.art, '')) <> '')`
      : "";
    const langFilter = `AND lower(t.lang) IN (${langs.map(() => "?").join(", ")})`;
    const rows = db
      .prepare(
        `
        SELECT p.print_key AS printKey, p.set_id AS setId, p.local_id AS localId, t.lang AS lang
        FROM prints p
        JOIN print_titles t ON t.print_key = p.print_key
        WHERE 1=1
          ${langFilter}
          ${setFilter}
          ${shownFilter}
        ORDER BY t.lang, p.set_id, p.local_id
        `,
      )
      .all(
        ...langs,
        ...(opts?.setIds ?? []).map((s) => s.toLowerCase()),
      ) as Array<{
      printKey: string;
      setId: string;
      localId: string;
      lang: string;
    }>;

    const out: PokemonFaceGapTarget[] = [];
    for (const row of rows) {
      const lang = row.lang.trim().toLowerCase();
      const cardDir = pokemonPaperCardDir({
        setId: row.setId,
        lang,
        localId: row.localId,
      });
      if (resolvePokemonArtFilename(cardDir, lang)) continue;
      out.push({
        printKey: row.printKey,
        setId: row.setId,
        localId: row.localId,
        lang,
      });
      if (opts?.limit && out.length >= opts.limit) break;
    }
    return out;
  } finally {
    db.close();
  }
}
