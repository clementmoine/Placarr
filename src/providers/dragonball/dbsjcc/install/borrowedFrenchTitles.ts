/**
 * Titres français empruntés : une ligne `fr` qui répète le nom anglais ou
 * japonais de la même carte vient d'une boutique, pas d'une source française.
 * Elle reprend le nom de la liste dbzcollection, relue à chaque Sync.
 */
import { existsSync } from "node:fs";

import { readJsonFile } from "@/lib/fs/jsonFile";
import type { LocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";

import { dbsJccDbzcollectionNamesLedgerPath } from "../harvest/dbzcollectionNames";
import { splitDbsjccNumber } from "../printKey";

type NamesLedger = {
  names?: Array<{ setCode: string; number: string; name: string }>;
};

/** Nom attesté par série et numéro ; `null` quand la liste en donne plusieurs. */
function attestedNames(): Map<string, string | null> {
  const file = dbsJccDbzcollectionNamesLedgerPath();
  const names = new Map<string, string | null>();
  if (!existsSync(file)) return names;
  for (const row of readJsonFile<NamesLedger>(file).names ?? []) {
    const name = row.name.trim();
    const base = splitDbsjccNumber(row.number)?.base;
    if (!name || !base) continue;
    const key = `${row.setCode.trim().toLowerCase()}:${base}`;
    const known = names.get(key);
    names.set(key, known === undefined || known === name ? name : null);
  }
  return names;
}

export function restoreBorrowedFrenchTitles(index: LocalPrintsIndex): {
  restored: number;
  removed: number;
} {
  const names = attestedNames();
  if (names.size === 0) return { restored: 0, removed: 0 };

  const db = index.openForWrite();
  let restored = 0;
  let removed = 0;
  try {
    const borrowed = db
      .prepare(
        `SELECT p.print_key AS printKey, p.set_code AS setCode, p.number,
                fr.full_name AS fullName,
                EXISTS (SELECT 1 FROM print_assets a
                         WHERE a.print_key = p.print_key
                           AND a.lang = 'fr' AND a.art IS NOT NULL) AS hasFrenchFace
           FROM prints p
           JOIN print_titles fr ON fr.print_key = p.print_key AND fr.lang = 'fr'
          WHERE EXISTS (SELECT 1 FROM print_titles o
                         WHERE o.print_key = p.print_key
                           AND o.lang IN ('en', 'ja')
                           AND o.full_name = fr.full_name)`,
      )
      .all() as Array<{
      printKey: string;
      setCode: string;
      number: string;
      fullName: string;
      hasFrenchFace: number;
    }>;
    const update = db.prepare(
      `UPDATE print_titles SET full_name = ? WHERE print_key = ? AND lang = 'fr'`,
    );
    const remove = db.prepare(
      `DELETE FROM print_titles WHERE print_key = ? AND lang = 'fr'`,
    );
    db.exec("BEGIN IMMEDIATE");
    try {
      for (const row of borrowed) {
        const base = splitDbsjccNumber(row.number)?.base ?? row.number;
        const name = names.get(`${row.setCode.toLowerCase()}:${base}`);
        if (name) {
          if (name === row.fullName) continue;
          update.run(name, row.printKey);
          restored += 1;
        } else if (name === undefined && !row.hasFrenchFace) {
          // Ni nom ni image en français : tirage connu des seules boutiques.
          // Deckcardmania repose ensuite la rareté quand elle est attestée.
          remove.run(row.printKey);
          removed += 1;
        }
      }
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  } finally {
    db.close();
    index.resetCache();
  }
  return { restored, removed };
}
