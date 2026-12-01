/**
 * GameTDB : une sortie précise par code produit (`YHZP`), avec son titre dans
 * chaque langue. Recherche par code produit d'abord (sortie exacte), sinon par
 * tous les titres régionaux. Jaquettes `art.gametdb.com`, vérifiées avant
 * d'être proposées (jamais d'image cassée).
 */
import type {
  MetadataAttachment,
  MetadataFact,
  MetadataResult,
} from "@/types/metadataProvider";
import type { MetadataAdapterContext } from "@/types/providerModule";

import { httpHead } from "@/lib/http/httpClient";
import {
  METADATA_TITLE_ALIGN_FLOOR,
  catalogLabelSimilarity,
} from "@/core/enrich/titleMatching";
import { franchiseSequelNumbersConflict } from "@/core/enrich/titles/franchiseSequel";
import { withMetadataPlatformKeys } from "@/core/enrich/media/platformKeyStamp";
import { detectVideoGamePlatformKey } from "@/core/identify/platforms/platforms";
import { LOCALE_LANGUAGE_ORDER } from "@/core/locale/preference";
import {
  PRODUCT_CODE_EXTERNAL_ID,
  productCodeFromContext,
} from "@/providers/shared/productCode";

import {
  ensureGameTdbIndex,
  lookupGameTdbByProductCode,
  searchGameTdbByTitle,
  type GameTdbIndexedGame,
} from "./indexStore";

const ART_BASE = "https://art.gametdb.com";
const SITE_BASE = "https://www.gametdb.com";

/** Segment de la fiche publique par dossier d'images. */
const SITE_SEGMENT: Record<string, string> = {
  ds: "DS",
  "3ds": "3DS",
  wii: "Wii",
  wiiu: "WiiU",
  switch: "Switch",
  ps3: "PS3",
};

/** Région d'affichage d'un titre localisé (les autres langues → alias). */
function titleRegion(
  lang: string,
  gameRegion: string | undefined,
): string | undefined {
  if (lang === "FR") return "fr";
  if (lang === "JA") return "jp";
  if (lang === "EN") {
    if (/NTSC-U/i.test(gameRegion ?? "")) return "us";
    if (/PAL/i.test(gameRegion ?? "")) return "eu";
    return "wor";
  }
  return undefined;
}

function primaryLocale(game: GameTdbIndexedGame) {
  return game.locales.find((locale) => locale.lang === "EN") ?? game.locales[0];
}

export function gameTdbPageUrl(game: Pick<GameTdbIndexedGame, "art" | "id">) {
  return `${SITE_BASE}/${SITE_SEGMENT[game.art] ?? game.art}/${game.id}`;
}

function platformMatches(
  game: GameTdbIndexedGame,
  platform?: string | null,
): boolean {
  if (!platform?.trim()) return true;
  const want = detectVideoGamePlatformKey(platform);
  if (!want) return true;
  const got = detectVideoGamePlatformKey(game.platform);
  return !got || got === want;
}

/** PAL d'abord quand l'objet est européen, NTSC-U sinon. */
function regionRank(game: GameTdbIndexedGame, isPal: boolean): number {
  const region = game.region ?? "";
  if (isPal) return /PAL/i.test(region) ? 0 : /NTSC-U/i.test(region) ? 1 : 2;
  return /NTSC-U/i.test(region) ? 0 : /PAL/i.test(region) ? 1 : 2;
}

export function scoreGameTdbTitleMatch(
  query: string,
  game: GameTdbIndexedGame,
): number {
  let best = 0;
  for (const locale of game.locales) {
    if (franchiseSequelNumbersConflict([query], locale.title)) continue;
    best = Math.max(best, catalogLabelSimilarity(query, locale.title));
  }
  return best;
}

export function pickBestGameTdbGame(
  games: GameTdbIndexedGame[],
  query: string,
  platform?: string | null,
  isPal = true,
): GameTdbIndexedGame | null {
  let best: GameTdbIndexedGame | null = null;
  let bestScore = METADATA_TITLE_ALIGN_FLOOR;
  for (const game of games) {
    if (!platformMatches(game, platform)) continue;
    const score = scoreGameTdbTitleMatch(query, game);
    if (
      score > bestScore + 1e-9 ||
      (best &&
        Math.abs(score - bestScore) <= 1e-9 &&
        regionRank(game, isPal) < regionRank(best, isPal))
    ) {
      best = game;
      bestScore = score;
    }
  }
  return best;
}

const artExists = new Map<string, { at: number; ok: boolean }>();
const ART_CACHE_MS = 24 * 60 * 60 * 1000;

async function artAvailable(url: string): Promise<boolean> {
  const cached = artExists.get(url);
  if (cached && Date.now() - cached.at < ART_CACHE_MS) return cached.ok;
  let ok = false;
  try {
    const response = await httpHead(url, {
      timeout: 5000,
      retries: 1,
      validateStatus: () => true,
    });
    ok = response.status >= 200 && response.status < 300;
  } catch {
    ok = false;
  }
  artExists.set(url, { at: Date.now(), ok });
  return ok;
}

/** Dossiers d'images où chercher selon la région de la sortie. */
function artLanguages(game: GameTdbIndexedGame): string[] {
  const region = game.region ?? "";
  if (/NTSC-U/i.test(region)) return ["US"];
  if (/NTSC-J/i.test(region)) return ["JA"];
  if (/NTSC-K/i.test(region)) return ["KO"];
  return LOCALE_LANGUAGE_ORDER.map((lang) => lang.toUpperCase());
}

function artRole(lang: string, game: GameTdbIndexedGame): string | undefined {
  if (lang === "US") return "us";
  if (lang === "KO") return undefined;
  return titleRegion(lang, game.region);
}

/** Recto (HQ sinon moyen) et disque, seulement s'ils existent. */
export async function gameTdbAttachments(
  game: GameTdbIndexedGame,
): Promise<MetadataAttachment[]> {
  const tasks = artLanguages(game).map(async (lang) => {
    const out: MetadataAttachment[] = [];
    const role = artRole(lang, game);
    const front = [
      `${ART_BASE}/${game.art}/coverHQ/${lang}/${game.id}.jpg`,
      `${ART_BASE}/${game.art}/coverM/${lang}/${game.id}.jpg`,
    ];
    for (const url of front) {
      if (await artAvailable(url)) {
        out.push({ type: "cover", url, role, source: "gametdb" });
        break;
      }
    }
    if (game.art === "wii" || game.art === "wiiu") {
      const disc = `${ART_BASE}/${game.art}/disc/${lang}/${game.id}.png`;
      if (await artAvailable(disc)) {
        out.push({
          type: "image",
          url: disc,
          role: role ? `disc-${role}` : "disc",
          source: "gametdb",
        });
      }
    }
    return out;
  });
  return (await Promise.all(tasks)).flat();
}

export async function mapGameTdbGameToMetadata(
  game: GameTdbIndexedGame,
  options: { withImages?: boolean } = {},
): Promise<MetadataResult> {
  const main = primaryLocale(game);
  const title = main?.title ?? game.dumpName ?? game.id;
  const pageUrl = gameTdbPageUrl(game);

  const regionalTitles: { region?: string; text: string }[] = [];
  const aliases = new Set<string>();
  for (const locale of game.locales) {
    if (locale.title === title) continue;
    const region = titleRegion(locale.lang, game.region);
    if (region) regionalTitles.push({ region, text: locale.title });
    else aliases.add(locale.title);
  }

  const facts: MetadataFact[] = [
    {
      kind: "identifier",
      label: "Code produit",
      value: game.productCode,
      url: pageUrl,
      source: "gametdb",
      confidence: 0.85,
      priority: 50,
    },
  ];
  if (game.developer) {
    facts.push({
      kind: "developer",
      label: "Développeur",
      value: game.developer,
      url: pageUrl,
      source: "gametdb",
      confidence: 0.64,
      priority: 44,
    });
  }
  if (game.genres.length) {
    facts.push({
      kind: "genre",
      label: "Genres",
      value: game.genres.slice(0, 5).join(" • "),
      url: pageUrl,
      source: "gametdb",
      confidence: 0.58,
      priority: 40,
    });
  }
  if (game.rating) {
    facts.push({
      kind: "age-rating",
      label: game.rating.type,
      value: game.rating.value,
      url: pageUrl,
      source: "gametdb",
      confidence: 0.62,
      priority: 48,
    });
  }
  if (game.players) {
    facts.push({
      kind: "players",
      label: "Joueurs max",
      value: String(game.players),
      url: pageUrl,
      source: "gametdb",
      confidence: 0.56,
      priority: 36,
    });
  }
  if (game.languages.length) {
    facts.push({
      kind: "languages",
      label: "Langues",
      value: game.languages.join(", "),
      url: pageUrl,
      source: "gametdb",
      confidence: 0.72,
      priority: 42,
    });
  }

  const attachments = options.withImages ? await gameTdbAttachments(game) : [];
  const description =
    main?.synopsis ?? game.locales.find((locale) => locale.synopsis)?.synopsis;

  return withMetadataPlatformKeys({
    title,
    platformKey: detectVideoGamePlatformKey(game.platform) || undefined,
    description,
    releaseDate: game.releaseDate,
    imageUrl: attachments.find((entry) => entry.type === "cover")?.url,
    publishers: game.publisher ? [{ name: game.publisher }] : undefined,
    attachments: attachments.length > 0 ? attachments : undefined,
    aliases: aliases.size > 0 ? [...aliases] : undefined,
    regionalTitles: regionalTitles.length > 0 ? regionalTitles : undefined,
    facts,
    externalIds: {
      gametdb: `${game.art}/${game.id}`,
      [PRODUCT_CODE_EXTERNAL_ID]: game.productCode,
    },
  });
}

/** Sortie GameTDB pour un objet : code produit, sinon chacun de ses titres. */
export async function findGameTdbGame(
  ctx: Pick<
    MetadataAdapterContext,
    "name" | "platform" | "lookupQueries" | "externalIds" | "match"
  >,
): Promise<GameTdbIndexedGame | null> {
  const db = await ensureGameTdbIndex();
  if (!db) return null;
  const isPal = ctx.match?.isPal ?? true;

  const productCode = productCodeFromContext(ctx);
  if (productCode) {
    const hits = lookupGameTdbByProductCode(db, productCode).filter((game) =>
      platformMatches(game, ctx.platform),
    );
    if (hits.length > 0) return hits[0];
  }

  const seen = new Set<string>();
  for (const query of [ctx.name, ...(ctx.lookupQueries ?? [])]) {
    const key = query?.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const best = pickBestGameTdbGame(
      searchGameTdbByTitle(db, query),
      query,
      ctx.platform,
      isPal,
    );
    if (best) return best;
  }
  return null;
}

export async function resolveGameTdbMetadata(
  ctx: Pick<
    MetadataAdapterContext,
    "name" | "platform" | "lookupQueries" | "externalIds" | "match"
  >,
): Promise<MetadataResult | null> {
  const game = await findGameTdbGame(ctx);
  return game ? mapGameTdbGameToMetadata(game, { withImages: true }) : null;
}
