/**
 * Registre des masques posés, lu par l'app : où chaque carte brille, et d'où
 * vient chaque masque.
 */
import path from "node:path";

import { fileMtimeMs } from "@/lib/fs/dirs";
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { foilPackDir, packSyncedSourcePath } from "@/lib/packPaths";

import { MTG_PACK_ID } from "../pack";

export type UnderprintEntry = {
  /** Sous `data/mtg/foil/textures/underprint/`. */
  file: string;
  /** Adresse du masque d'illustration, et date du relevé. */
  source: string;
  observed: string;
  /** Empreintes des morceaux, pour ne refaire que ce qui change. */
  stamp: string;
};
export type UnderprintLedger = {
  observed: string;
  /** Version du client lue. */
  client: string;
  /** Surge foil : la carte entière brille. */
  surge: string[];
  masks: Record<string, UnderprintEntry>;
  /** Zones mesurées, faute de masque chez Magic Online. */
  measured?: Record<string, UnderprintEntry>;
};

const ASSETS = `/assets/${MTG_PACK_ID}`;
export const underprintDir = () =>
  path.join(foilPackDir(MTG_PACK_ID), "textures", "underprint");
const ledgerPath = () =>
  packSyncedSourcePath(MTG_PACK_ID, "mtgo-underprints.json");

export const readUnderprintLedger = (): UnderprintLedger =>
  readJsonFileIfExists<UnderprintLedger>(ledgerPath()) ?? {
    observed: "",
    client: "",
    surge: [],
    masks: {},
  };
export const writeUnderprintLedger = (ledger: UnderprintLedger) =>
  writeJsonFile(ledgerPath(), ledger);

let cache: { mtimeMs: number; urls: Map<string, string> } | null = null;

/** Date du registre des masques, pour invalider un cache qui s'en sert. */
export function mtgFoilMaskLedgerMtimeMs(): number {
  return fileMtimeMs(ledgerPath());
}

/** Masque du foil d'un tirage, `null` quand rien ne l'atteste. */
export function mtgFoilMaskUrl(printKey: string): string | null {
  const mtimeMs = fileMtimeMs(ledgerPath());
  if (cache?.mtimeMs !== mtimeMs) {
    const { surge, masks, measured } = readUnderprintLedger();
    cache = {
      mtimeMs,
      urls: new Map([
        ...surge.map((key) => [key, `${ASSETS}/full_foil_mask.webp`] as const),
        // L'officiel en dernier : il remplace une mesure du même tirage.
        ...[...Object.entries(measured ?? {}), ...Object.entries(masks)].map(
          ([key, { file }]) =>
            [key, `${ASSETS}/textures/underprint/${file}`] as const,
        ),
      ]),
    };
  }
  return cache.urls.get(printKey) ?? null;
}
