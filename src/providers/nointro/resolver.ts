/**
 * No-Intro Tier0 resolve — checksum-first (when known), else title FTS
 * (+ optional platform via DAT name). No covers; identify + catalogue facts only.
 */
import type { MetadataFact, MetadataResult } from "@/types/metadataProvider";
import type {
  MetadataAdapterContext,
  RomChecksums,
} from "@/types/providerModule";

import {
  METADATA_TITLE_ALIGN_FLOOR,
  catalogLabelSimilarity,
} from "@/core/enrich/titleMatching";
import { withMetadataPlatformKeys } from "@/core/enrich/media/platformKeyStamp";
import { detectVideoGamePlatformKey } from "@/core/identify/platforms/platforms";

import { stripNoIntroReleaseFlags } from "./parseDat";
import {
  PRODUCT_CODE_EXTERNAL_ID,
  productCodeFromContext,
} from "@/providers/shared/productCode";

import {
  ensureNoIntroIndex,
  listNoIntroCloneSiblings,
  lookupNoIntroGamesByChecksum,
  lookupNoIntroGamesByProductCode,
  searchNoIntroGamesByTitle,
  type NoIntroChecksumQuery,
  type NoIntroIndexedGame,
} from "./indexStore";

const TITLE_FLOOR = METADATA_TITLE_ALIGN_FLOOR;

function readExternalId(
  ids: Record<string, string | null | undefined> | null | undefined,
  key: string,
): string | undefined {
  if (!ids) return undefined;
  const direct = ids[key]?.trim();
  if (direct) return direct;
  const lower = key.toLowerCase();
  for (const [entryKey, value] of Object.entries(ids)) {
    if (entryKey.toLowerCase() === lower && value?.trim()) {
      return value.trim();
    }
  }
  return undefined;
}

/**
 * Build a checksum query from explicit `romChecksums` and/or externalIds
 * (`sha1` / `md5` / `crc` / `crc32`).
 */
export function romChecksumsFromMetadataContext(input: {
  romChecksums?: RomChecksums | null;
  externalIds?: Record<string, string | null | undefined> | null;
}): NoIntroChecksumQuery | null {
  const explicit = input.romChecksums;
  const ids = input.externalIds;
  const query: NoIntroChecksumQuery = {
    sha1: explicit?.sha1?.trim() || readExternalId(ids, "sha1"),
    md5: explicit?.md5?.trim() || readExternalId(ids, "md5"),
    crc:
      explicit?.crc?.trim() ||
      readExternalId(ids, "crc") ||
      readExternalId(ids, "crc32"),
  };
  if (!query.sha1 && !query.md5 && !query.crc) return null;
  return query;
}

export { stripNoIntroReleaseFlags };

function datMatchesPlatform(
  datName: string,
  platform?: string | null,
): boolean {
  if (!platform?.trim()) return true;
  const want = detectVideoGamePlatformKey(platform);
  if (!want) return true;
  const got = detectVideoGamePlatformKey(datName);
  return !got || got === want;
}

export function scoreNoIntroTitleMatch(
  query: string,
  game: NoIntroIndexedGame,
): number {
  const stripped = stripNoIntroReleaseFlags(game.name);
  return Math.max(
    catalogLabelSimilarity(query, game.name),
    catalogLabelSimilarity(query, stripped),
    game.description
      ? catalogLabelSimilarity(
          query,
          stripNoIntroReleaseFlags(game.description),
        )
      : 0,
  );
}

export function pickBestNoIntroGame(
  games: NoIntroIndexedGame[],
  query: string,
  platform?: string | null,
): NoIntroIndexedGame | null {
  const scoped = games.filter((game) =>
    datMatchesPlatform(game.datName, platform),
  );
  let best: NoIntroIndexedGame | null = null;
  let bestScore = TITLE_FLOOR;
  for (const game of scoped) {
    const score = scoreNoIntroTitleMatch(query, game);
    if (score > bestScore) {
      bestScore = score;
      best = game;
    }
  }
  return best;
}

export function mapNoIntroGameToMetadata(
  game: NoIntroIndexedGame,
  siblings: NoIntroIndexedGame[] = [],
): MetadataResult {
  const facts: MetadataFact[] = [
    {
      kind: "external-link",
      label: "No-Intro",
      value: game.datName,
      source: "nointro",
      confidence: 0.7,
      priority: 40,
    },
  ];

  if (game.cloneOf) {
    facts.push({
      kind: "edition",
      label: "Clone of",
      value: game.cloneOf,
      source: "nointro",
      confidence: 0.65,
      priority: 36,
    });
  }

  const primaryRom = game.roms[0];
  if (primaryRom?.crc) {
    facts.push({
      kind: "identifier",
      label: "CRC",
      value: primaryRom.crc,
      source: "nointro",
      confidence: 0.8,
      priority: 50,
    });
  }
  if (primaryRom?.md5) {
    facts.push({
      kind: "identifier",
      label: "MD5",
      value: primaryRom.md5,
      source: "nointro",
      confidence: 0.8,
      priority: 50,
    });
  }
  if (primaryRom?.sha1) {
    facts.push({
      kind: "identifier",
      label: "SHA1",
      value: primaryRom.sha1,
      source: "nointro",
      confidence: 0.8,
      priority: 50,
    });
  }

  if (game.languages?.length) {
    facts.push({
      kind: "languages",
      label: "Langues",
      value: game.languages.join(", "),
      source: "nointro",
      confidence: 0.75,
      priority: 42,
    });
  }

  // Titre court (sans région / langues) : c'est le nom que les autres
  // catalogues connaissent. Le nom complet du dump n'est pas un titre : il
  // reste un identifiant.
  const title = stripNoIntroReleaseFlags(game.name);
  if (game.name !== title) {
    facts.push({
      kind: "identifier",
      label: "Dump No-Intro",
      value: game.name,
      source: "nointro",
      confidence: 0.8,
      priority: 34,
    });
  }
  const aliases = Array.from(
    new Set(
      [game.cloneOf]
        .map((alias) => (alias ? stripNoIntroReleaseFlags(alias) : alias))
        .filter(
          (alias): alias is string =>
            Boolean(alias?.trim()) &&
            alias!.toLowerCase().trim() !== title.toLowerCase().trim(),
        ),
    ),
  );

  // Même jeu sous d'autres noms selon les régions (clone lists Retool).
  const seenRegional = new Set([title.toLowerCase()]);
  const regionalTitles: { region?: string; text: string }[] = [];
  for (const sibling of siblings) {
    const text = stripNoIntroReleaseFlags(sibling.name);
    if (seenRegional.has(text.toLowerCase())) continue;
    seenRegional.add(text.toLowerCase());
    regionalTitles.push({ region: sibling.region, text });
  }

  const externalIds: Record<string, string> = {
    nointro: String(game.id),
  };
  if (game.productCode) {
    externalIds[PRODUCT_CODE_EXTERNAL_ID] = game.productCode;
  }
  if (primaryRom?.crc) externalIds.crc = primaryRom.crc;
  if (primaryRom?.md5) externalIds.md5 = primaryRom.md5;
  if (primaryRom?.sha1) externalIds.sha1 = primaryRom.sha1;

  return withMetadataPlatformKeys({
    title,
    platformKey: detectVideoGamePlatformKey(game.datName) || undefined,
    description:
      game.description && game.description !== game.name
        ? game.description
        : undefined,
    aliases: aliases.length > 0 ? aliases : undefined,
    regionalTitles: regionalTitles.length > 0 ? regionalTitles : undefined,
    facts,
    externalIds,
  });
}

export async function fetchFromNoIntro(
  name: string,
  platform?: string | null,
): Promise<MetadataResult | null> {
  const query = name.trim();
  if (!query) return null;

  const db = await ensureNoIntroIndex();
  if (!db) return null;

  const candidates = searchNoIntroGamesByTitle(db, query, 24);
  const best = pickBestNoIntroGame(candidates, query, platform);
  return best
    ? mapNoIntroGameToMetadata(best, listNoIntroCloneSiblings(db, best))
    : null;
}

/** Sortie exacte désignée par son code produit, sur la plateforme demandée. */
export async function fetchFromNoIntroByProductCode(
  productCode: string,
  platform?: string | null,
): Promise<MetadataResult | null> {
  const db = await ensureNoIntroIndex();
  if (!db) return null;
  const hits = lookupNoIntroGamesByProductCode(db, productCode).filter((game) =>
    datMatchesPlatform(game.datName, platform),
  );
  // Préférer le dump de la cartouche d'origine aux rééditions (console
  // virtuelle…) qui reprennent le même code.
  const best =
    hits.find(
      (game) => !/\((?:[^)]*Virtual Console|Rev [^)]*)\)/i.test(game.name),
    ) ?? hits[0];
  return best
    ? mapNoIntroGameToMetadata(best, listNoIntroCloneSiblings(db, best))
    : null;
}

/** Checksum path when a ROM hash is known (file ingest / prior enrich). */
export async function fetchFromNoIntroByChecksum(
  checksum: NoIntroChecksumQuery,
  platform?: string | null,
): Promise<MetadataResult | null> {
  const db = await ensureNoIntroIndex();
  if (!db) return null;
  const hits = lookupNoIntroGamesByChecksum(db, checksum);
  if (hits.length === 0) return null;
  const scoped = hits.filter((game) =>
    datMatchesPlatform(game.datName, platform),
  );
  const best = scoped[0] ?? hits[0];
  return best
    ? mapNoIntroGameToMetadata(best, listNoIntroCloneSiblings(db, best))
    : null;
}

/**
 * Adapter entry: code produit (sortie exacte), puis empreinte ROM, puis
 * chaque titre connu de l'objet (nom saisi, puis titres appris).
 */
export async function resolveNoIntroMetadata(
  ctx: Pick<
    MetadataAdapterContext,
    | "name"
    | "platform"
    | "romChecksums"
    | "externalIds"
    | "match"
    | "lookupQueries"
  >,
): Promise<MetadataResult | null> {
  const productCode = productCodeFromContext(ctx);
  if (productCode) {
    const byCode = await fetchFromNoIntroByProductCode(
      productCode,
      ctx.platform,
    );
    if (byCode) return byCode;
  }

  const checksum = romChecksumsFromMetadataContext({
    romChecksums: ctx.romChecksums,
    externalIds: {
      ...(ctx.match?.externalIds ?? {}),
      ...(ctx.externalIds ?? {}),
    },
  });
  if (checksum) {
    const byHash = await fetchFromNoIntroByChecksum(checksum, ctx.platform);
    if (byHash) return byHash;
  }
  const seen = new Set<string>();
  for (const query of [ctx.name, ...(ctx.lookupQueries ?? [])]) {
    const key = query?.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const byTitle = await fetchFromNoIntro(query, ctx.platform);
    if (byTitle) return byTitle;
  }
  return null;
}
