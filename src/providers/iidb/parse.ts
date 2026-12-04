/**
 * iiDB (base d'images de la communauté iiSU) : lecture de ses deux formats.
 *
 * - L'API JSON des plateformes (`/api/v1/platforms/search/enriched`).
 * - Les pages d'images d'une plateforme (`/platforms/{id}/logos`, `/icons`),
 *   rendues côté serveur : chaque image y est un objet littéral JS plat
 *   (`{type:"platform_logo",…,raw_url:"…",…}`) dans les données SvelteKit.
 *   Il n'existe pas d'endpoint JSON pour cette liste (le `__data.json` de la
 *   page est `clientOnly`), d'où la lecture du littéral.
 */

export const IIDB_BASE_URL = "https://iidb.iisu.network";

export type IidbPlatform = {
  id: number;
  name: string;
  consoleKey: string | null;
  gameCount: number;
  assetCount: number;
};

export type IidbPlatformAssetKind = "platform_logo" | "platform_icon";

export type IidbPlatformAsset = {
  id: number;
  kind: IidbPlatformAssetKind;
  platformId: number;
  rawUrl: string;
  previewUrl: string | null;
  width: number | null;
  height: number | null;
  tags: string[];
  author: string | null;
  credits: string | null;
  sourceUrl: string | null;
  createdAt: string | null;
  likeCount: number;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asText(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** Une page de `/api/v1/platforms/search/enriched`. */
export function parseIidbPlatforms(payload: unknown): IidbPlatform[] {
  if (!Array.isArray(payload)) return [];
  const platforms: IidbPlatform[] = [];
  for (const entry of payload) {
    const row = asRecord(entry);
    const id = asNumber(row?.id);
    const name = asText(row?.name);
    if (!row || id == null || !name || row.deleted_at) continue;
    platforms.push({
      id,
      name,
      consoleKey: asText(row.console_key),
      gameCount: asNumber(row.game_count) ?? 0,
      assetCount: asNumber(row.asset_count) ?? 0,
    });
  }
  return platforms;
}

/** Champ `clé:valeur` d'un littéral JS plat : chaîne, nombre, booléen, null. */
const LITERAL_FIELD_RE =
  /([A-Za-z_][A-Za-z0-9_]*):("(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?|true|false|null|void 0)/g;

function readLiteralObject(source: string): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  for (const match of source.matchAll(LITERAL_FIELD_RE)) {
    const [, key, raw] = match;
    if (!key || raw == null || key in fields) continue;
    if (raw.startsWith('"')) {
      try {
        fields[key] = JSON.parse(raw);
      } catch {
        fields[key] = null;
      }
    } else if (raw === "true" || raw === "false") {
      fields[key] = raw === "true";
    } else if (raw === "null" || raw === "void 0") {
      fields[key] = null;
    } else {
      fields[key] = Number(raw);
    }
  }
  return fields;
}

/** Objet d'image plat : ni accolade imbriquée, ni accolade dans une chaîne. */
const ASSET_OBJECT_RE = /\{type:"(platform_logo|platform_icon)"[^{}]*\}/g;

/**
 * Les images d'une plateforme dans une page `/platforms/{id}/logos|icons`.
 *
 * Une image d'une autre plateforme (relevée par erreur sur la page) est
 * écartée : elle ne dirait rien de celle-ci.
 */
export function parseIidbPlatformAssets(
  html: string,
  platformId: number,
): IidbPlatformAsset[] {
  const assets: IidbPlatformAsset[] = [];
  const seen = new Set<number>();
  for (const match of html.matchAll(ASSET_OBJECT_RE)) {
    const fields = readLiteralObject(match[0]);
    const id = asNumber(fields.id);
    const rawUrl = asText(fields.raw_url);
    if (id == null || !rawUrl || seen.has(id)) continue;
    if (fields.is_deleted === true) continue;
    if (asNumber(fields.platform_id) !== platformId) continue;
    seen.add(id);
    assets.push({
      id,
      kind: match[1] as IidbPlatformAssetKind,
      platformId,
      rawUrl,
      previewUrl: asText(fields.preview_url),
      width: asNumber(fields.resolution_width),
      height: asNumber(fields.resolution_height),
      tags: (asText(fields.tags) ?? "")
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean),
      author: asText(fields.username),
      credits: asText(fields.credits),
      sourceUrl: asText(fields.source_url),
      createdAt: asText(fields.created_at),
      likeCount: asNumber(fields.like_count) ?? 0,
    });
  }
  return assets;
}

/** Page publique où l'image est listée (lien de provenance). */
export function iidbPlatformAssetPageUrl(
  platformId: number,
  kind: IidbPlatformAssetKind,
): string {
  return `${IIDB_BASE_URL}/platforms/${platformId}/${kind === "platform_logo" ? "logos" : "icons"}`;
}
