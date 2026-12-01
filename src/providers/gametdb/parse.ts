/**
 * Bases XML GameTDB (`dstdb.xml`, `wiitdb.xml`…) : un `<game>` par sortie,
 * repérée par son code produit (`<id>YHZP</id>`), avec ses titres et résumés
 * par langue (`<locale lang="FR">`), éditeur, développeur, date, genres,
 * classification et nombre de joueurs.
 */
import { decode as decodeHtmlEntities } from "html-entities";

export type GameTdbLocale = {
  lang: string;
  title: string;
  synopsis?: string;
};

export type GameTdbGame = {
  id: string;
  /** Nom du dump (`Mario Kart DS (Europe) (EN,FR,DE,ES,IT)`). */
  dumpName?: string;
  /** `DS`, `Wii`, `GameCube`, `WiiWare`, `3DS`… */
  type?: string;
  /** `PAL`, `NTSC-U`, `NTSC-J`, `NTSC-K`, `ALL`… */
  region?: string;
  languages: string[];
  locales: GameTdbLocale[];
  developer?: string;
  publisher?: string;
  /** `YYYY`, `YYYY-MM` ou `YYYY-MM-DD`. */
  releaseDate?: string;
  genres: string[];
  rating?: { type: string; value: string };
  players?: number;
};

function clean(value: string | undefined | null): string | undefined {
  if (value == null) return undefined;
  const text = decodeHtmlEntities(value).replace(/\s+/g, " ").trim();
  return text || undefined;
}

function cleanMultiline(value: string | undefined | null): string | undefined {
  if (value == null) return undefined;
  const text = decodeHtmlEntities(value)
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return text || undefined;
}

function tag(block: string, name: string): string | undefined {
  const match = block.match(
    new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"),
  );
  return match?.[1];
}

function attr(openTag: string, name: string): string | undefined {
  const match = openTag.match(new RegExp(`\\b${name}="([^"]*)"`, "i"));
  return match?.[1];
}

function pad(value: string | undefined): string | undefined {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? String(n).padStart(2, "0") : undefined;
}

function parseDate(block: string): string | undefined {
  const open = block.match(/<date\b[^>]*>/i)?.[0];
  if (!open) return undefined;
  const year = attr(open, "year");
  if (!year || !/^\d{4}$/.test(year)) return undefined;
  const month = pad(attr(open, "month"));
  const day = pad(attr(open, "day"));
  if (month && day) return `${year}-${month}-${day}`;
  if (month) return `${year}-${month}`;
  return year;
}

function parseLocales(block: string): GameTdbLocale[] {
  const locales: GameTdbLocale[] = [];
  for (const match of block.matchAll(
    /<locale\s+lang="([^"]+)"\s*>([\s\S]*?)<\/locale>/gi,
  )) {
    const title = clean(tag(match[2], "title"));
    if (!title) continue;
    locales.push({
      lang: match[1].trim().toUpperCase(),
      title,
      synopsis: cleanMultiline(tag(match[2], "synopsis")),
    });
  }
  return locales;
}

function parsePlayers(block: string): number | undefined {
  const open = block.match(/<input\b[^>]*>/i)?.[0];
  if (!open) return undefined;
  const values = [
    attr(open, "players"),
    attr(open, "players-multi-cart"),
    attr(open, "players-single-cart"),
  ]
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value) && value > 0);
  return values.length > 0 ? Math.max(...values) : undefined;
}

export function parseGameTdbGameBlock(block: string): GameTdbGame | null {
  const id = clean(tag(block, "id"));
  if (!id) return null;
  const open = block.match(/<game\b[^>]*>/i)?.[0] ?? "";
  const ratingOpen = block.match(/<rating\b[^>]*>/i)?.[0];
  const ratingType = ratingOpen ? attr(ratingOpen, "type") : undefined;
  const ratingValue = ratingOpen ? attr(ratingOpen, "value") : undefined;
  return {
    id: id.toUpperCase(),
    dumpName: clean(attr(open, "name")),
    type: clean(tag(block, "type")),
    region: clean(tag(block, "region")),
    languages: (clean(tag(block, "languages")) ?? "")
      .split(",")
      .map((entry) => entry.trim().toUpperCase())
      .filter(Boolean),
    locales: parseLocales(block),
    developer: clean(tag(block, "developer")),
    publisher: clean(tag(block, "publisher")),
    releaseDate: parseDate(block),
    genres: (clean(tag(block, "genre")) ?? "")
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean),
    rating:
      ratingType && ratingValue
        ? { type: ratingType, value: ratingValue }
        : undefined,
    players: parsePlayers(block),
  };
}

/** Tous les jeux d'une base GameTDB. */
export function parseGameTdbXml(xml: string): GameTdbGame[] {
  const games: GameTdbGame[] = [];
  for (const match of xml.matchAll(/<game\b[^>]*>[\s\S]*?<\/game>/gi)) {
    const game = parseGameTdbGameBlock(match[0]);
    if (game) games.push(game);
  }
  return games;
}

/**
 * Code produit d'une sortie GameTDB : DS/3DS gardent leur code à 4 lettres ;
 * Wii / GameCube / Wii U ajoutent 2 caractères d'éditeur (`RMCP01` → `RMCP`) ;
 * PS3 `BLES00001` → `BLES-00001`.
 */
export function gameTdbProductCode(id: string): string {
  const code = id.trim().toUpperCase();
  const sony = code.match(/^([A-Z]{4})(\d{5})$/);
  if (sony) return `${sony[1]}-${sony[2]}`;
  if (/^[A-Z0-9]{6}$/.test(code)) return code.slice(0, 4);
  return code;
}
