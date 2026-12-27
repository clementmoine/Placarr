/**
 * Personnages visibles sur les illustrations, nommés par les tags communautaires
 * de Scryfall. Le fichier du jour est lu par la Sync ; on n'en garde que la
 * branche « character » dans `data/mtg/sources/scryfall-characters.json`.
 */
import { gunzipSync } from "node:zlib";

import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { httpGet } from "@/lib/http/httpClient";
import { packSyncedSourcePath } from "@/lib/packPaths";

import { MTG_PACK_ID } from "../pack";
import { fetchScryfallBulkMeta, SCRYFALL_UA } from "./scryfallBulk";

const ROOT_SLUG = "character";

export type ScryfallTag = {
  id: string;
  label: string;
  slug: string;
  uri: string;
  child_ids?: string[];
  aliases?: string[];
  taggings?: { illustration_id: string; weight?: string }[];
};

export type MtgArtCharacter = {
  slug: string;
  label: string;
  aliases: string[];
  url: string;
  illustrations: string[];
};
export type MtgArtCharactersSource = {
  observed: string;
  updatedAt: string;
  characters: MtgArtCharacter[];
};

const sourcePath = () =>
  packSyncedSourcePath(MTG_PACK_ID, "scryfall-characters.json");

export const readMtgArtCharacters = () =>
  readJsonFileIfExists<MtgArtCharactersSource>(sourcePath());

/** Mot qui porte le nom : « the doctor » → « doctor ». */
const headWord = (label: string) =>
  label
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .find((word) => word && word !== "the");

/**
 * Tags sous « character ». Une variante (« jace beleren (phyrexian) ») rejoint
 * son personnage. Un tag qui range plusieurs autres personnages est une
 * famille (« planeswalker »), pas quelqu'un : il est laissé dehors. Une
 * étiquette `weak` dit que le personnage est à peine là.
 */
export function charactersFromTags(
  tags: readonly ScryfallTag[],
): MtgArtCharacter[] {
  const byId = new Map(tags.map((tag) => [tag.id, tag]));
  const root = tags.find((tag) => tag.slug === ROOT_SLUG);
  if (!root) return [];
  const isVariant = (parent: ScryfallTag, child: ScryfallTag) =>
    headWord(parent.label) === headWord(child.label);
  const childrenOf = (tag: ScryfallTag) =>
    (tag.child_ids ?? []).flatMap((id) => byId.get(id) ?? []);

  const branch = new Set<ScryfallTag>();
  const variants = new Set<ScryfallTag>();
  const queue = [root];
  for (let tag = queue.pop(); tag; tag = queue.pop()) {
    for (const child of childrenOf(tag)) {
      if (tag !== root && isVariant(tag, child)) variants.add(child);
      if (branch.has(child)) continue;
      branch.add(child);
      queue.push(child);
    }
  }

  return [...branch].flatMap((tag) => {
    if (variants.has(tag)) return [];
    const own = childrenOf(tag).filter((child) => isVariant(tag, child));
    if (childrenOf(tag).length - own.length > 1) return [];
    const illustrations = new Set(
      [tag, ...own]
        .flatMap((entry) => entry.taggings ?? [])
        .filter((tagging) => tagging.weight !== "weak")
        .map((tagging) => tagging.illustration_id),
    );
    if (!illustrations.size) return [];
    return [
      {
        slug: tag.slug,
        label: tag.label,
        aliases: tag.aliases ?? [],
        url: tag.uri,
        illustrations: [...illustrations],
      },
    ];
  });
}

/** Rend le nombre de personnages, ou `null` si le relevé est déjà du jour. */
export async function syncMtgArtCharacters(
  signal?: AbortSignal,
): Promise<number | null> {
  const meta = await fetchScryfallBulkMeta();
  const row = meta.find((entry) => entry.type === "art_tags");
  const url = row?.jsonl_download_uri;
  if (!row?.updated_at || !url) throw new Error("tags Scryfall introuvables");
  if (readMtgArtCharacters()?.updatedAt === row.updated_at) return null;

  const response = await httpGet<ArrayBuffer>(url, {
    headers: { "User-Agent": SCRYFALL_UA },
    responseType: "arraybuffer",
    timeout: 120_000,
    signal,
  });
  const tags = gunzipSync(Buffer.from(response.data))
    .toString("utf8")
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line) as ScryfallTag);
  const characters = charactersFromTags(tags);
  if (!characters.length) throw new Error("aucun personnage dans les tags");
  writeJsonFile(sourcePath(), {
    observed: new Date().toISOString(),
    updatedAt: row.updated_at,
    characters,
  } satisfies MtgArtCharactersSource);
  return characters.length;
}
