/**
 * Logiqx / No-Intro (and Redump-compatible) DAT XML parser.
 * First cut: typed rows only — no SQLite index, registry, or scan wiring.
 */
export type NoIntroDatHeader = {
  name?: string;
  description?: string;
  version?: string;
  date?: string;
  author?: string;
  homepage?: string;
  url?: string;
};

export type NoIntroDatRom = {
  name: string;
  size?: number;
  crc?: string;
  md5?: string;
  sha1?: string;
  status?: string;
};

export type NoIntroDatGame = {
  name: string;
  description?: string;
  cloneOf?: string;
  /** Région de la sortie (`Europe`, `USA`…), DAT libretro. */
  region?: string;
  /** Langues déclarées (`English / French`), DAT libretro. */
  languages?: string[];
  /** Numéro de série / code produit (`YHZP`), DAT libretro. */
  serial?: string;
  roms: NoIntroDatRom[];
};

export type NoIntroDatFile = {
  header: NoIntroDatHeader;
  games: NoIntroDatGame[];
};

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) =>
      String.fromCharCode(Number.parseInt(hex, 16)),
    )
    .replace(/&amp;/g, "&");
}

function cleanText(value?: string | null): string | undefined {
  if (value == null) return undefined;
  const cleaned = decodeXmlEntities(value).replace(/\s+/g, " ").trim();
  return cleaned || undefined;
}

/**
 * Strip trailing No-Intro parentheticals (region, language, Rev, Proto…).
 * Nom court du jeu, celui des clone lists Retool.
 */
export function stripNoIntroReleaseFlags(name: string): string {
  let cleaned = name.trim();
  for (let i = 0; i < 8; i++) {
    const next = cleaned.replace(/\s*\([^)]*\)\s*$/u, "").trim();
    if (next === cleaned) break;
    cleaned = next;
  }
  return cleaned || name.trim();
}

function readTag(block: string, tag: string): string | undefined {
  const match = block.match(
    new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i"),
  );
  return cleanText(match?.[1]);
}

function readAttr(tagOpen: string, attr: string): string | undefined {
  const match = tagOpen.match(
    new RegExp(`\\b${attr}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"),
  );
  return cleanText(match?.[1] ?? match?.[2]);
}

function parsePositiveInt(raw?: string): number | undefined {
  if (!raw) return undefined;
  const value = Number(raw.replace(/[^\d]/g, ""));
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

/** Parse `<header>…</header>` from a Logiqx datafile. */
export function parseNoIntroDatHeader(xml: string): NoIntroDatHeader {
  const headerMatch = xml.match(/<header\b[^>]*>([\s\S]*?)<\/header>/i);
  const block = headerMatch?.[1] ?? "";
  return {
    name: readTag(block, "name"),
    description: readTag(block, "description"),
    version: readTag(block, "version"),
    date: readTag(block, "date"),
    author: readTag(block, "author"),
    homepage: readTag(block, "homepage"),
    url: readTag(block, "url"),
  };
}

function parseRomTags(block: string): NoIntroDatRom[] {
  const roms: NoIntroDatRom[] = [];
  for (const match of block.matchAll(/<rom\b([^>]*)\/?\s*>/gi)) {
    const attrs = match[1] ?? "";
    const name = readAttr(attrs, "name");
    if (!name) continue;
    roms.push({
      name,
      size: parsePositiveInt(readAttr(attrs, "size")),
      crc: readAttr(attrs, "crc")?.toLowerCase(),
      md5: readAttr(attrs, "md5")?.toLowerCase(),
      sha1: readAttr(attrs, "sha1")?.toLowerCase(),
      status: readAttr(attrs, "status")?.toLowerCase(),
    });
  }
  return roms;
}

/**
 * Parse one `<game>…</game>` (or self-closing open tag + body) block.
 * Accepts the full element including the opening `<game …>` tag.
 */
export function parseNoIntroDatGameBlock(block: string): NoIntroDatGame | null {
  const open = block.match(/<(?:game|machine)\b([^>]*)>/i);
  if (!open) return null;
  const name = readAttr(open[1] ?? "", "name");
  if (!name) return null;
  return {
    name,
    description: readTag(block, "description"),
    cloneOf: readAttr(open[1] ?? "", "cloneof"),
    roms: parseRomTags(block),
  };
}

/** Parse a full Logiqx / No-Intro / Redump-compatible DAT XML string. */
export function parseNoIntroDatXml(xml: string): NoIntroDatFile {
  const header = parseNoIntroDatHeader(xml);
  const games: NoIntroDatGame[] = [];
  for (const match of xml.matchAll(
    /<(?:game|machine)\b[^>]*>[\s\S]*?<\/(?:game|machine)>/gi,
  )) {
    const game = parseNoIntroDatGameBlock(match[0]);
    if (game) games.push(game);
  }
  return { header, games };
}

/** Valeur `clé "texte"` ou `clé mot` d'un bloc clrmamepro. */
function readClrMameField(block: string, key: string): string | undefined {
  const match = block.match(
    new RegExp(`(?:^|\\s)${key}\\s+(?:"((?:[^"\\\\]|\\\\.)*)"|([^\\s()]+))`),
  );
  return cleanText(match?.[1] ?? match?.[2]);
}

function parseClrMameRom(body: string): NoIntroDatRom | null {
  const name = readClrMameField(body, "name");
  if (!name) return null;
  return {
    name,
    size: parsePositiveInt(readClrMameField(body, "size")),
    crc: readClrMameField(body, "crc")?.toLowerCase(),
    md5: readClrMameField(body, "md5")?.toLowerCase(),
    sha1: readClrMameField(body, "sha1")?.toLowerCase(),
    status: readClrMameField(body, "status")?.toLowerCase(),
  };
}

/**
 * Bloc équilibré `mot ( … )` à partir de `start` (index de l'ouverture),
 * en ignorant les parenthèses dans les chaînes (« (Europe) » d'un nom).
 */
function balancedBlockEnd(text: string, open: number): number {
  let depth = 0;
  let inString = false;
  for (let i = open; i < text.length; i++) {
    const char = text[i];
    if (inString) {
      if (char === "\\") i++;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === "(") depth++;
    else if (char === ")") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** Blocs de premier niveau `kind ( … )` (corps sans les parenthèses). */
function clrMameBlocks(text: string): Array<{ kind: string; body: string }> {
  const blocks: Array<{ kind: string; body: string }> = [];
  const opener = /(^|\n)\s*([a-z_]+)\s*\(/gi;
  let match: RegExpExecArray | null;
  while ((match = opener.exec(text))) {
    const open = match.index + match[0].length - 1;
    const end = balancedBlockEnd(text, open);
    if (end < 0) break;
    blocks.push({
      kind: match[2].toLowerCase(),
      body: text.slice(open + 1, end),
    });
    opener.lastIndex = end + 1;
  }
  return blocks;
}

/** Retire les sous-blocs `rom ( … )` pour lire les champs du jeu seuls. */
function splitGameBody(body: string): { own: string; roms: string[] } {
  const roms: string[] = [];
  let own = "";
  let cursor = 0;
  const romOpen = /\brom\s*\(/g;
  let match: RegExpExecArray | null;
  while ((match = romOpen.exec(body))) {
    const open = match.index + match[0].length - 1;
    const end = balancedBlockEnd(body, open);
    if (end < 0) break;
    own += body.slice(cursor, match.index);
    roms.push(body.slice(open + 1, end));
    cursor = end + 1;
    romOpen.lastIndex = end + 1;
  }
  own += body.slice(cursor);
  return { own, roms };
}

/**
 * DAT au format clrmamepro (dépôt libretro-database) : mêmes jeux que les
 * DAT No-Intro, avec région, langues et numéro de série.
 */
export function parseClrMameProDat(text: string): NoIntroDatFile {
  const header: NoIntroDatHeader = {};
  const games: NoIntroDatGame[] = [];
  for (const block of clrMameBlocks(text)) {
    if (block.kind === "clrmamepro") {
      header.name = readClrMameField(block.body, "name");
      header.description = readClrMameField(block.body, "description");
      header.version = readClrMameField(block.body, "version");
      header.homepage = readClrMameField(block.body, "homepage");
      continue;
    }
    if (block.kind !== "game" && block.kind !== "machine") continue;
    const { own, roms } = splitGameBody(block.body);
    const name = readClrMameField(own, "name");
    if (!name) continue;
    const language = readClrMameField(own, "language");
    games.push({
      name,
      description: readClrMameField(own, "description"),
      cloneOf: readClrMameField(own, "cloneof"),
      region: readClrMameField(own, "region"),
      languages: language
        ? language
            .split("/")
            .map((entry) => entry.trim())
            .filter(Boolean)
        : undefined,
      serial: readClrMameField(own, "serial"),
      roms: roms
        .map(parseClrMameRom)
        .filter((rom): rom is NoIntroDatRom => rom != null),
    });
  }
  return { header, games };
}

/** Logiqx XML ou clrmamepro, selon le contenu. */
export function parseNoIntroDatText(text: string): NoIntroDatFile {
  return /^\s*</.test(text)
    ? parseNoIntroDatXml(text)
    : parseClrMameProDat(text);
}
