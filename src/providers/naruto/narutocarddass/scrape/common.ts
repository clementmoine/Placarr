/**
 * Ce que partagent les moissonneurs de catalogues du Carddass : lignes de
 * progression brutes et racine du pack.
 */
import path from "node:path";

import { dataRoot } from "@/lib/runtimeData";
import { createLog } from "@/lib/log";

import { NARUTO_PACK_ID } from "../identity";

// Lignes de progression : sortie telle quelle (journal du job compris).
export const rawLog = createLog();

export function packRoot(dataDir?: string): string {
  return path.join(dataDir ?? dataRoot(), NARUTO_PACK_ID);
}
