/**
 * NesCartDB → `MetadataResult` : pour chaque édition retenue, la photo du dessus
 * de la cartouche (`cart-end-<région>`). Sa photo de face n'est pas reprise :
 * son cadrage diffère de celui des autres sources, qui donnent déjà la face.
 *
 * Images copiées localement à l'enrichissement, chacune renvoie à sa fiche.
 */
import { imageRole } from "@/core/enrich/media/imageRoles";
import { normalizeVideoGamePlatformKey } from "@/core/enrich/media/platformKeyStamp";
import { moveTrailingSortArticleToFront } from "@/core/enrich/titles/sort";
import { titleComparisonKey } from "@/lib/text/fold";
import type {
  MetadataAttachment,
  MetadataResult,
} from "@/types/metadataProvider";

import {
  NESCARTDB_ORIGIN,
  fetchNesCartDbTopPhoto,
  nesCartDbProfileUrl,
  searchNesCartDb,
  type NesCartDbRow,
} from "./fetch";

export const NESCARTDB_ID = "nescartdb";

/** Éditions dont on lit la fiche (une page chacune, à la suite). */
const MAX_EDITIONS = 4;

/**
 * Régions du site vendues en cartouche NES, par préférence, et leur code dans
 * l'app. Le Japon n'y est pas : ce sont des Famicom, d'une autre forme.
 */
const REGION_CODE = new Map([
  ["Europe", "eu"],
  ["USA", "us"],
  ["France", "fr"],
  ["Germany", "de"],
  ["Spain", "sp"],
]);
const REGIONS = [...REGION_CODE.keys()];

/** Éditions NES du même titre, une par région, les plus proches d'abord. */
export function pickNesCartDbEditions(
  rows: readonly NesCartDbRow[],
  title: string,
): NesCartDbRow[] {
  const key = titleComparisonKey(moveTrailingSortArticleToFront(title));
  if (!key) return [];
  const same = rows.filter(
    (row) =>
      titleComparisonKey(moveTrailingSortArticleToFront(row.title)) === key,
  );
  return REGIONS.flatMap(
    (region) => same.find((row) => row.region === region) ?? [],
  ).slice(0, MAX_EDITIONS);
}

export function nesCartDbTopAttachment(
  row: NesCartDbRow,
  path: string,
  platformKey: string,
): MetadataAttachment {
  const edition = [row.publisher, row.catalogId].filter(Boolean).join(" · ");
  return {
    type: "image",
    url: NESCARTDB_ORIGIN + path,
    role: imageRole("cart-end", REGION_CODE.get(row.region ?? "")),
    title: [row.title, edition].filter(Boolean).join(" — "),
    source: NESCARTDB_ID,
    sourceUrl: nesCartDbProfileUrl(row.profileId),
    platformKey,
  };
}

export async function fetchFromNesCartDb(
  names: readonly string[],
  platform?: string | null,
): Promise<MetadataResult | null> {
  const platformKey = normalizeVideoGamePlatformKey(platform);
  if (platformKey !== "nes") return null;
  for (const name of names) {
    const query = name.trim();
    if (!query) continue;
    const rows = await searchNesCartDb(query);
    // Page refusée (challenge) : ne pas insister avec les autres titres.
    if (!rows) return null;
    const editions = pickNesCartDbEditions(rows, query);
    if (editions.length === 0) continue;
    const attachments: MetadataAttachment[] = [];
    // À la suite, une page à la fois : le site est petit et bénévole.
    for (const row of editions) {
      const path = await fetchNesCartDbTopPhoto(row.profileId);
      if (path === undefined) break;
      if (path)
        attachments.push(nesCartDbTopAttachment(row, path, platformKey));
    }
    if (attachments.length === 0) return null;
    return {
      title: moveTrailingSortArticleToFront(editions[0].title),
      platformKey,
      attachments,
      externalIds: { [NESCARTDB_ID]: editions[0].profileId },
    };
  }
  return null;
}
