/**
 * Grille AnimeCollection d'Ultra Challenge, refaite par la Sync :
 * `data/naruto/ultra-challenge/sources/animecollection.json`.
 */
import { httpGet } from "@/lib/http/httpClient";
import { responseBodyText } from "@/lib/http/bodyText";
import { SAFARI_USER_AGENT } from "@/lib/http/userAgents";
import {
  defineSyncedLists,
  mergeListRows,
  syncedList,
} from "@/providers/shared/syncedLists";

import { NARUTO_ULTRA_PACK_ID } from "../pack";
import {
  ANIMECOLLECTION_ULTRA,
  ANIMECOLLECTION_ULTRA_FILE,
  parseAnimeCollectionUltraFaces,
  type AnimeCollectionFacesLedger,
} from "./faces";

async function fetchPage(url: string): Promise<string> {
  const res = await httpGet<ArrayBuffer>(url, {
    headers: { "User-Agent": SAFARI_USER_AGENT },
    responseType: "arraybuffer",
    timeout: 60_000,
    validateStatus: (status) => status === 200,
  });
  return responseBodyText(res.data, "windows-1252");
}

export async function refreshAnimeCollectionUltra(
  previous: AnimeCollectionFacesLedger | null,
  read: (url: string) => Promise<string> = fetchPage,
): Promise<AnimeCollectionFacesLedger | null> {
  const faces = parseAnimeCollectionUltraFaces(
    await read(ANIMECOLLECTION_ULTRA.url),
  );
  if (faces.length === 0) return null;
  return {
    ...previous,
    ...ANIMECOLLECTION_ULTRA,
    faces: mergeListRows(previous?.faces, faces, (face) => face.number),
  };
}

export const narutoUltraLists = defineSyncedLists(NARUTO_ULTRA_PACK_ID, [
  syncedList<AnimeCollectionFacesLedger>({
    file: ANIMECOLLECTION_ULTRA_FILE,
    label: "AnimeCollection Ultra Challenge",
    url: ANIMECOLLECTION_ULTRA.url,
    refresh: (previous) => refreshAnimeCollectionUltra(previous),
  }),
]);
