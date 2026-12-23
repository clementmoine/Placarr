import { foldDiacritics } from "@/lib/text/fold";
import { escapeRegExp } from "@/lib/text/regex";
/**
 * Canonical video-game platform list — **client-safe** (no ScreenScraper /
 * LaunchBox JSON snapshots). Import from here for key membership / labels;
 * `@/core/identify/platforms/platforms` adds source-index maps on top.
 */

export type CoverProjectPlatformSpec = {
  folder: string;
  prefix: string;
};

type VideoGamePlatformDefinition = {
  key: string;
  label: string;
  aliases: readonly string[];
  launchBoxNames?: readonly string[];
  theGamesDbId?: number;
  screenScraperSystemId?: number;
  coverProject?: readonly CoverProjectPlatformSpec[];
  /**
   * Marketplace titles naming this platform as a type signal (see
   * `detectVideoGameSignal`). Low = token is ambiguous outside game listings.
   */
  listingTypeSignalPrecision?: "low" | "high";
  /**
   * Physical retail release (cartridge/disc). False for PC/digital store shelves
   * — used when filtering web-only catalog hits on console-targeted fetches.
   */
  physicalMediaRelease?: boolean;
  /**
   * Circular optical retail media (CD / DVD / Blu-ray / GC / Wii / UMD…).
   * False/omitted for cartridges and game cards — loose shelf tiles stay
   * rectangular instead of a fake disc.
   */
  opticalDiscMedia?: boolean;
  /**
   * Cartouche / carte de jeu au détail (DS, Switch, GBA, Mega Drive…).
   * Absent = on ne sait pas ; ce n'est **pas** l'inverse de `opticalDiscMedia`.
   */
  cartridgeMedia?: boolean;
  /**
   * Disque optique vendu dans une coque fermée (UMD) : un disque pour les
   * images et les formats, mais montré comme sa coque, pas comme un disque nu.
   */
  discInShell?: boolean;
};

export const VIDEO_GAME_PLATFORMS = [
  {
    key: "xboxseries",
    label: "Xbox Series",
    aliases: [
      "xbox series x",
      "xbox series s",
      "xbox series",
      "xbox sx",
      "xbox s/x",
      "xbox series s/x",
    ],
    launchBoxNames: ["Microsoft Xbox Series X/S"],
    theGamesDbId: 4981,
    screenScraperSystemId: 34,
    opticalDiscMedia: true,
  },
  {
    key: "xboxone",
    label: "Xbox One",
    aliases: ["xbox one", "xboxone"],
    launchBoxNames: ["Microsoft Xbox One"],
    theGamesDbId: 4920,
    screenScraperSystemId: 34,
    opticalDiscMedia: true,
  },
  {
    key: "xbox360",
    label: "Xbox 360",
    aliases: ["xbox 360", "xbox360"],
    launchBoxNames: ["Microsoft Xbox 360"],
    theGamesDbId: 15,
    screenScraperSystemId: 33,
    coverProject: [{ folder: "xbox_360", prefix: "xbox360_" }],
    opticalDiscMedia: true,
  },
  {
    key: "xbox",
    label: "Xbox",
    aliases: ["xbox original", "original xbox", "xbox"],
    launchBoxNames: ["Microsoft Xbox"],
    theGamesDbId: 14,
    screenScraperSystemId: 32,
    coverProject: [{ folder: "xbox", prefix: "xbox_" }],
    opticalDiscMedia: true,
  },
  {
    key: "ps5",
    label: "PlayStation 5",
    aliases: ["playstation 5", "ps5"],
    launchBoxNames: ["Sony Playstation 5", "Sony PlayStation 5"],
    theGamesDbId: 4980,
    screenScraperSystemId: 284,
    coverProject: [{ folder: "playstation_5", prefix: "ps5_" }],
    opticalDiscMedia: true,
  },
  {
    key: "ps4",
    label: "PlayStation 4",
    aliases: ["playstation 4", "ps4"],
    launchBoxNames: ["Sony Playstation 4", "Sony PlayStation 4"],
    theGamesDbId: 4919,
    screenScraperSystemId: 60,
    coverProject: [{ folder: "playstation_4", prefix: "ps4_" }],
    opticalDiscMedia: true,
  },
  {
    key: "ps3",
    label: "PlayStation 3",
    aliases: ["playstation 3", "ps3"],
    launchBoxNames: ["Sony Playstation 3", "Sony PlayStation 3"],
    theGamesDbId: 12,
    screenScraperSystemId: 59,
    coverProject: [{ folder: "playstation_3", prefix: "ps3_" }],
    opticalDiscMedia: true,
  },
  {
    key: "ps2",
    label: "PlayStation 2",
    aliases: ["playstation 2", "ps2"],
    launchBoxNames: ["Sony Playstation 2", "Sony PlayStation 2"],
    theGamesDbId: 11,
    screenScraperSystemId: 58,
    coverProject: [{ folder: "playstation_2", prefix: "ps2_" }],
    opticalDiscMedia: true,
  },
  {
    key: "psp",
    label: "PlayStation Portable",
    aliases: ["playstation portable", "psp"],
    launchBoxNames: ["Sony PSP"],
    theGamesDbId: 13,
    screenScraperSystemId: 61,
    opticalDiscMedia: true,
    discInShell: true,
  },
  {
    key: "psvita",
    label: "PlayStation Vita",
    aliases: ["playstation vita", "ps vita", "vita", "psvita"],
    launchBoxNames: ["Sony Playstation Vita", "Sony PlayStation Vita"],
    theGamesDbId: 39,
    screenScraperSystemId: 62,
    cartridgeMedia: true,
  },
  {
    key: "ps1",
    label: "PlayStation",
    aliases: ["playstation 1", "ps1", "psone", "ps one", "playstation"],
    launchBoxNames: ["Sony Playstation", "Sony PlayStation"],
    theGamesDbId: 10,
    screenScraperSystemId: 57,
    coverProject: [
      { folder: "playstation", prefix: "ps_" },
      { folder: "playstation_1", prefix: "ps1_" },
    ],
    opticalDiscMedia: true,
  },
  {
    key: "wiiu",
    label: "Wii U",
    aliases: ["wii u", "wiiu"],
    launchBoxNames: ["Nintendo Wii U"],
    theGamesDbId: 38,
    screenScraperSystemId: 18,
    coverProject: [
      { folder: "nintendo_wii_u", prefix: "wiiu_" },
      { folder: "wii_u", prefix: "wiiu_" },
    ],
    opticalDiscMedia: true,
  },
  {
    key: "wii",
    label: "Wii",
    aliases: ["wii"],
    launchBoxNames: ["Nintendo Wii"],
    theGamesDbId: 9,
    screenScraperSystemId: 16,
    coverProject: [{ folder: "nintendo_wii", prefix: "wii_" }],
    opticalDiscMedia: true,
  },
  {
    key: "switch",
    label: "Nintendo Switch",
    aliases: ["nintendo switch", "switch"],
    launchBoxNames: ["Nintendo Switch"],
    theGamesDbId: 4971,
    screenScraperSystemId: 225,
    coverProject: [{ folder: "nintendo_switch", prefix: "switch_" }],
    cartridgeMedia: true,
  },
  {
    key: "switch2",
    label: "Nintendo Switch 2",
    aliases: ["nintendo switch 2", "switch 2", "switch2"],
    launchBoxNames: ["Nintendo Switch 2"],
    screenScraperSystemId: 296,
    cartridgeMedia: true,
  },
  {
    key: "gamecube",
    label: "GameCube",
    aliases: ["nintendo gamecube", "gamecube", "game cube", "gcn"],
    launchBoxNames: ["Nintendo GameCube"],
    theGamesDbId: 2,
    screenScraperSystemId: 13,
    coverProject: [
      { folder: "gamecube", prefix: "gc_" },
      { folder: "nintendo_gamecube", prefix: "gc_" },
    ],
    opticalDiscMedia: true,
  },
  {
    key: "n64",
    label: "Nintendo 64",
    aliases: ["nintendo 64", "n64"],
    launchBoxNames: ["Nintendo 64"],
    theGamesDbId: 3,
    screenScraperSystemId: 14,
    coverProject: [{ folder: "nintendo_64", prefix: "n64_" }],
    cartridgeMedia: true,
  },
  {
    key: "snes",
    label: "Super Nintendo",
    aliases: [
      "super nintendo entertainment system",
      "super nintendo",
      "super nes",
      "snes",
    ],
    launchBoxNames: ["Super Nintendo Entertainment System"],
    theGamesDbId: 6,
    screenScraperSystemId: 4,
    coverProject: [{ folder: "super_nintendo", prefix: "snes_" }],
    cartridgeMedia: true,
  },
  {
    key: "nes",
    label: "Nintendo Entertainment System",
    aliases: ["nintendo entertainment system", "nintendo nes", "nes"],
    launchBoxNames: ["Nintendo Entertainment System"],
    theGamesDbId: 7,
    screenScraperSystemId: 3,
    coverProject: [{ folder: "nintendo", prefix: "nes_" }],
    cartridgeMedia: true,
  },
  {
    key: "3ds",
    label: "Nintendo 3DS",
    aliases: ["nintendo 3ds", "3ds"],
    launchBoxNames: ["Nintendo 3DS"],
    theGamesDbId: 4912,
    screenScraperSystemId: 17,
    coverProject: [{ folder: "nintendo_3ds", prefix: "3ds_" }],
    cartridgeMedia: true,
  },
  {
    key: "ds",
    label: "Nintendo DS",
    aliases: ["nintendo ds", "nds", "ds"],
    launchBoxNames: ["Nintendo DS"],
    theGamesDbId: 8,
    screenScraperSystemId: 15,
    coverProject: [{ folder: "nintendo_ds", prefix: "ds_" }],
    cartridgeMedia: true,
  },
  {
    key: "gba",
    label: "Game Boy Advance",
    aliases: ["game boy advance", "gameboy advance", "gba"],
    launchBoxNames: ["Nintendo Game Boy Advance"],
    theGamesDbId: 5,
    screenScraperSystemId: 12,
    coverProject: [{ folder: "gameboy_advance", prefix: "gba_" }],
    cartridgeMedia: true,
  },
  {
    key: "gbc",
    label: "Game Boy Color",
    aliases: ["game boy color", "gameboy color", "gbc"],
    launchBoxNames: ["Nintendo Game Boy Color"],
    theGamesDbId: 41,
    screenScraperSystemId: 10,
    coverProject: [{ folder: "gameboy_color", prefix: "gbc_" }],
    cartridgeMedia: true,
  },
  {
    key: "gb",
    label: "Game Boy",
    aliases: ["game boy", "gameboy", "gb"],
    launchBoxNames: ["Nintendo Game Boy"],
    theGamesDbId: 4,
    screenScraperSystemId: 9,
    coverProject: [{ folder: "gameboy", prefix: "gb_" }],
    cartridgeMedia: true,
  },
  {
    key: "gameandwatch",
    label: "Game & Watch",
    aliases: [
      "nintendo game & watch",
      "nintendo game and watch",
      "game & watch",
      "game and watch",
      "game-&-watch",
      "game'n'watch",
      "gameandwatch",
      "g&w",
      "gw",
    ],
    launchBoxNames: ["Nintendo Game & Watch"],
    screenScraperSystemId: 52,
  },
  {
    key: "pc",
    label: "PC",
    aliases: ["pc windows", "pc", "windows", "microsoft windows"],
    launchBoxNames: ["Microsoft Windows", "Windows"],
    screenScraperSystemId: 138,
    listingTypeSignalPrecision: "low",
    physicalMediaRelease: false,
  },
  {
    key: "dreamcast",
    label: "Dreamcast",
    aliases: ["sega dreamcast", "dreamcast"],
    launchBoxNames: ["Sega Dreamcast"],
    theGamesDbId: 16,
    screenScraperSystemId: 23,
    opticalDiscMedia: true,
  },
  {
    key: "megadrive",
    label: "Mega Drive",
    aliases: [
      "sega mega drive",
      "mega drive",
      "megadrive",
      "sega genesis",
      "genesis",
    ],
    launchBoxNames: ["Sega Genesis", "Sega Mega Drive"],
    theGamesDbId: 36,
    screenScraperSystemId: 1,
    cartridgeMedia: true,
  },
  {
    key: "mastersystem",
    label: "Master System",
    aliases: ["sega master system", "master system", "mastersystem"],
    launchBoxNames: ["Sega Master System"],
    theGamesDbId: 35,
    screenScraperSystemId: 2,
    cartridgeMedia: true,
  },
  {
    key: "gamegear",
    label: "Game Gear",
    aliases: ["sega game gear", "game gear", "gamegear"],
    launchBoxNames: ["Sega Game Gear"],
    theGamesDbId: 20,
    screenScraperSystemId: 21,
    cartridgeMedia: true,
  },
  {
    key: "neogeo",
    label: "Neo Geo",
    // Cartouches (AES, MVS) ; le Neo Geo CD, sur disque, est `neogeocd`.
    // AES / MVS appear in marketplace titles ("… sur NEOGEO AES+") and
    // must strip as trailing platform suffixes — not unexplained leftovers.
    aliases: [
      "neo geo",
      "neogeo",
      "neo geo aes",
      "neogeo aes",
      "neo geo mvs",
      "neogeo mvs",
    ],
    launchBoxNames: ["SNK Neo Geo AES", "SNK Neo Geo MVS"],
    theGamesDbId: 24,
    screenScraperSystemId: 142,
    cartridgeMedia: true,
  },
  {
    key: "neogeocd",
    label: "Neo Geo CD",
    aliases: [
      "neo geo cd",
      "neogeo cd",
      "neogeocd",
      "neo geo cdz",
      "neogeo cdz",
    ],
    launchBoxNames: ["SNK Neo Geo CD"],
    screenScraperSystemId: 70,
    opticalDiscMedia: true,
  },
  {
    key: "atari2600",
    label: "Atari 2600",
    aliases: ["atari 2600", "atari2600"],
    launchBoxNames: ["Atari 2600"],
    theGamesDbId: 22,
    screenScraperSystemId: 26,
    cartridgeMedia: true,
  },
  {
    key: "atari5200",
    label: "Atari 5200",
    aliases: ["atari 5200", "atari5200"],
    launchBoxNames: ["Atari 5200"],
    theGamesDbId: 26,
    screenScraperSystemId: 40,
    cartridgeMedia: true,
  },
  {
    key: "atari7800",
    label: "Atari 7800",
    aliases: ["atari 7800", "atari7800"],
    launchBoxNames: ["Atari 7800"],
    theGamesDbId: 27,
    screenScraperSystemId: 41,
    cartridgeMedia: true,
  },
  {
    key: "saturn",
    label: "Saturn",
    aliases: ["sega saturn", "saturn"],
    launchBoxNames: ["Sega Saturn"],
    theGamesDbId: 17,
    screenScraperSystemId: 22,
    opticalDiscMedia: true,
  },
] as const satisfies readonly VideoGamePlatformDefinition[];

export type VideoGamePlatformKey = (typeof VIDEO_GAME_PLATFORMS)[number]["key"];

type VideoGamePlatform = VideoGamePlatformDefinition & {
  key: VideoGamePlatformKey;
};

const VIDEO_GAME_PLATFORM_DEFINITIONS =
  VIDEO_GAME_PLATFORMS as readonly VideoGamePlatform[];

export function normalizeVideoGamePlatformText(value: string): string {
  return foldDiacritics(value)
    .toLowerCase()
    .replace(/[._/-]+/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const PLATFORM_BY_KEY = new Map<VideoGamePlatformKey, VideoGamePlatform>(
  VIDEO_GAME_PLATFORM_DEFINITIONS.map((platform) => [platform.key, platform]),
);

const DETECTION_ALIASES = VIDEO_GAME_PLATFORM_DEFINITIONS.flatMap((platform) =>
  platform.aliases.map((alias) => ({
    key: platform.key,
    alias: normalizeVideoGamePlatformText(alias),
  })),
)
  .filter((entry) => entry.alias.length > 0)
  .sort((a, b) => b.alias.length - a.alias.length);

export function isVideoGamePlatformKey(
  value: string | null | undefined,
): value is VideoGamePlatformKey {
  return Boolean(value && PLATFORM_BY_KEY.has(value as VideoGamePlatformKey));
}

export function getVideoGamePlatform(
  key: VideoGamePlatformKey | string | null | undefined,
): VideoGamePlatform | null {
  if (!isVideoGamePlatformKey(key)) return null;
  return PLATFORM_BY_KEY.get(key) || null;
}

/** True when retail copies ship as a circular optical disc (not cart / card). */
/**
 * Média de vente de la plateforme, seulement s'il est déclaré :
 * `optical`, `cartridge`, sinon `null` (inconnu).
 */
export function platformRetailMedia(
  key: VideoGamePlatformKey | string | null | undefined,
): "optical" | "cartridge" | null {
  const platform = getVideoGamePlatform(key);
  if (platform?.opticalDiscMedia === true) return "optical";
  if (platform?.cartridgeMedia === true) return "cartridge";
  return null;
}

/** Disque optique sous coque fermée (UMD), déclaré par la plateforme. */
export function platformDiscInShell(
  key: VideoGamePlatformKey | string | null | undefined,
): boolean {
  return getVideoGamePlatform(key)?.discInShell === true;
}

export function platformHasOpticalDiscMedia(
  key: VideoGamePlatformKey | string | null | undefined,
): boolean {
  return getVideoGamePlatform(key)?.opticalDiscMedia === true;
}

function detectVideoGamePlatformKeyInNormalizedText(
  normalized: string,
): VideoGamePlatformKey | null {
  if (!normalized) return null;
  const padded = ` ${normalized} `;

  for (const entry of DETECTION_ALIASES) {
    if (padded.includes(` ${entry.alias} `)) {
      return entry.key;
    }
  }

  return null;
}

/**
 * Vrai quand `name` désigne **exactement** cette plateforme : son libellé, un
 * de ses alias ou un de ses noms LaunchBox, à la casse et aux accents près.
 *
 * Plus strict que `detectVideoGamePlatformKey`, qui trouve « Neo Geo » dans
 * « Neo Geo Pocket Color » : pour rattacher la fiche d'une plateforme d'un
 * autre catalogue, il faut le nom entier, pas un nom qui le contient.
 */
export function isVideoGamePlatformName(
  key: VideoGamePlatformKey | string | null | undefined,
  name: string | null | undefined,
): boolean {
  const platform = getVideoGamePlatform(key);
  const normalized = normalizeVideoGamePlatformText(name ?? "");
  if (!platform || !normalized) return false;
  return [
    platform.label,
    ...platform.aliases,
    ...(platform.launchBoxNames ?? []),
  ]
    .map(normalizeVideoGamePlatformText)
    .includes(normalized);
}

/** Canonical key from a free-text platform / shelf / title fragment. */
export function detectVideoGamePlatformKey(
  value?: string | null,
): VideoGamePlatformKey | null {
  if (!value?.trim()) return null;

  // Marketplace titles often carry the SKU platform in parentheses, e.g.
  // "Shock Troopers Neo Geo (PC)". Prefer that over body text such as "Neo Geo".
  const parentheticalMatches = [...value.matchAll(/\(([^)]+)\)/g)];
  for (let index = parentheticalMatches.length - 1; index >= 0; index -= 1) {
    const fromGroup = detectVideoGamePlatformKeyInNormalizedText(
      normalizeVideoGamePlatformText(parentheticalMatches[index]?.[1] ?? ""),
    );
    if (fromGroup) return fromGroup;
  }

  return detectVideoGamePlatformKeyInNormalizedText(
    normalizeVideoGamePlatformText(value),
  );
}

export const VIDEO_GAME_PLATFORM_KEYS = VIDEO_GAME_PLATFORMS.map(
  (platform) => platform.key,
) as VideoGamePlatformKey[];

export const VIDEO_GAME_PLATFORM_TERMS = Array.from(
  new Set(
    VIDEO_GAME_PLATFORMS.flatMap((platform) =>
      platform.aliases.map((alias) => normalizeVideoGamePlatformText(alias)),
    ),
  ),
).filter(Boolean);

/**
 * Alias de plateforme qu'aucun titre n'emploie comme mot courant : à plusieurs
 * mots (« playstation 2 »), porteurs d'un chiffre (« ps4 », « 3ds ») ou égaux
 * au nom propre de la plateforme — sa clé ou son libellé (« dreamcast »,
 * « playstation »). Un alias d'un seul mot ordinaire (« vita », « windows »)
 * en est exclu : « La Dolce Vita » n'est pas un jeu PS Vita. Sert à retirer
 * une plateforme n'importe où dans une requête de recherche.
 */
export const VIDEO_GAME_PLATFORM_DISTINCT_TERMS = Array.from(
  new Set(
    VIDEO_GAME_PLATFORMS.flatMap((platform) =>
      platform.aliases
        .map((alias) => normalizeVideoGamePlatformText(alias))
        .filter(
          (alias) =>
            alias.includes(" ") ||
            /\d/.test(alias) ||
            alias === platform.key ||
            alias === normalizeVideoGamePlatformText(platform.label),
        ),
    ),
  ),
).filter(Boolean);

export const VIDEO_GAME_PLATFORM_TOKEN_TERMS = Array.from(
  new Set([
    ...VIDEO_GAME_PLATFORM_KEYS,
    "playstation",
    "xbox",
    "nintendo",
    "wii",
    "wiiu",
    "switch",
    "switch2",
    "ds",
    "3ds",
    "pc",
    "windows",
  ]),
);

function platformTermPattern(term: string): string {
  return term.split(/\s+/).map(escapeRegExp).join("[\\s._/-]+");
}

/** Longest-first alternation of registry platform terms (for embedding in larger regexes). */
export function videoGamePlatformTermAlternation(): string {
  return (
    [...VIDEO_GAME_PLATFORM_TERMS]
      .sort((a, b) => b.length - a.length)
      .map(platformTermPattern)
      .join("|") || "a^"
  );
}

export function createVideoGamePlatformMatcher(flags = "gi"): RegExp {
  return new RegExp(`\\b(?:${videoGamePlatformTermAlternation()})\\b`, flags);
}

/**
 * Trailing marketplace platform suffix, optionally preceded by sur/on/for
 * ("… sur PS5", "… Xbox One"). Optional trailing `+` covers SKUs like
 * "NEOGEO AES+".
 */
export function createTrailingVideoGamePlatformSuffixMatcher(
  flags = "i",
): RegExp {
  return new RegExp(
    `\\s+(?:(?:sur|on|for)\\s+)?(?:${videoGamePlatformTermAlternation()})(?:\\s*[+*])?\\s*$`,
    flags,
  );
}

/** Sequel number immediately before a platform tag ("Borderlands 3 PS4"). */
export function createSequelNumberBeforePlatformMatcher(flags = "gi"): RegExp {
  return new RegExp(
    `\\b(\\d{1,2})\\s+(?:(?:sur|on|for)\\s+)?(?:${videoGamePlatformTermAlternation()})\\b`,
    flags,
  );
}

const SCREEN_SCRAPER_SYSTEM_TO_PLATFORM_KEY = new Map<
  number,
  VideoGamePlatformKey
>();
const THEGAMESDB_PLATFORM_TO_PLATFORM_KEY = new Map<
  number,
  VideoGamePlatformKey
>();
for (const platform of VIDEO_GAME_PLATFORM_DEFINITIONS) {
  if (platform.theGamesDbId) {
    THEGAMESDB_PLATFORM_TO_PLATFORM_KEY.set(
      platform.theGamesDbId,
      platform.key,
    );
  }
  if (platform.screenScraperSystemId) {
    // Some source systems are shared (e.g. Xbox Series uses the Xbox One id).
    // Later canonical entries win for reverse lookups.
    SCREEN_SCRAPER_SYSTEM_TO_PLATFORM_KEY.set(
      platform.screenScraperSystemId,
      platform.key,
    );
  }
}

export function getTheGamesDbPlatformId(
  key: VideoGamePlatformKey | string | null | undefined,
): number | null {
  return getVideoGamePlatform(key)?.theGamesDbId ?? null;
}

export function getPlatformKeyByTheGamesDbPlatformId(
  platformId?: number | null,
): VideoGamePlatformKey | null {
  if (!platformId) return null;
  return THEGAMESDB_PLATFORM_TO_PLATFORM_KEY.get(platformId) ?? null;
}

export function getScreenScraperSystemId(
  key: VideoGamePlatformKey | string | null | undefined,
): number | null {
  return getVideoGamePlatform(key)?.screenScraperSystemId ?? null;
}

export function getPlatformKeyByScreenScraperSystemId(
  systemId?: number | null,
): VideoGamePlatformKey | null {
  if (!systemId) return null;
  return SCREEN_SCRAPER_SYSTEM_TO_PLATFORM_KEY.get(systemId) ?? null;
}

export function getCoverProjectPlatformSpecs(
  key: VideoGamePlatformKey | string | null | undefined,
): readonly CoverProjectPlatformSpec[] {
  return getVideoGamePlatform(key)?.coverProject ?? [];
}

/** 0 or 1 — whether a detected platform in a listing title signals "video game". */
export function videoGamePlatformListingTypeSignal(
  key: VideoGamePlatformKey | null,
): number {
  if (!key) return 0;
  const platform = getVideoGamePlatform(key);
  if (!platform) return 0;
  return platform.listingTypeSignalPrecision === "low" ? 0 : 1;
}

/** True when metadata fetch should target a physical retail release (not PC/digital). */
export function videoGamePlatformTargetsPhysicalMedia(
  key: VideoGamePlatformKey | string | null | undefined,
): boolean {
  if (!key || !isVideoGamePlatformKey(key)) return false;
  const platform = getVideoGamePlatform(key);
  if (!platform) return false;
  return platform.physicalMediaRelease !== false;
}

/**
 * Rewrite the longest registry alias span to the platform's canonical label.
 * Hardware residual matching can then treat regional SKUs (Genesis ≡ Mega Drive)
 * as the same console without inventing FR↔EN word lists.
 */
export function canonicalizeVideoGamePlatformAliasSpan(title: string): string {
  const trimmed = title.trim();
  if (!trimmed) return title;

  const key = detectVideoGamePlatformKey(trimmed);
  if (!key) return title;
  const platform = getVideoGamePlatform(key);
  if (!platform) return title;

  const aliases = [...platform.aliases]
    .map((alias) => alias.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);

  for (const alias of aliases) {
    const pattern = alias
      .split(/\s+/)
      .map((part) => escapeRegExp(part))
      .join("\\s+");
    const re = new RegExp(pattern, "i");
    if (!re.test(trimmed)) continue;
    return trimmed.replace(re, platform.label);
  }

  return title;
}
