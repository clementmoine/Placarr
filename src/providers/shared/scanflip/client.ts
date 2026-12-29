/**
 * ScanFlip (scanflip.fr) — lecture commune des pages d'extension.
 *
 * L'explorateur de cartes n'affiche plus que 20 cartes et son appel interne ne
 * répond plus. Chaque page d'extension, elle, porte **toutes** ses cartes dans
 * son HTML : référence imprimée, nom, rareté, type, image. Le plan du site
 * liste les extensions.
 *
 * Chaque provider fournit son {@link ScanflipGameSpec} — ce module ne connaît
 * aucun jeu nommément. On n'invente jamais un titre.
 */
import { httpGet } from "@/lib/http/httpClient";
import { SAFARI_USER_AGENT } from "@/lib/http/userAgents";
import { sleep } from "@/lib/async";

export const SCANFLIP_ORIGIN = "https://www.scanflip.fr";

/** Un jeu sur ScanFlip — défini par le provider appelant. */
export type ScanflipGameSpec = {
  /** Plan du site qui liste les extensions, ex. `/sitemaps/<jeu>.xml`. */
  sitemap: string;
  /** Début du chemin d'une extension, ex. `/fr/<jeu>/expansion/`. */
  expansionPath: string;
};

export type ScanflipExpansion = {
  /** Code imprimé, en minuscules (`dr1`) : début de l'adresse. */
  code: string;
  url: string;
};

export type ScanflipCardRow = {
  id: string;
  slug: string;
  code: string;
  name: string;
  imageCdn: string | null;
  imageLowResCdn: string | null;
  expansionName: string | null;
  rarityCode: string | null;
  rarityName: string | null;
  version: string | null;
  formerName: string | null;
  generalType: string | null;
  releaseDate: string | null;
};

/** Chaîne entre guillemets, telle que le site l'écrit dans ses données. */
const TEXT = String.raw`"(?:[^"\\]|\\.)*"`;
const CARD_START = new RegExp(
  `\\{id:(${TEXT}),slug:(${TEXT}),code:(${TEXT}),name:(${TEXT})`,
  "g",
);

function decodeText(literal: string | undefined): string | null {
  if (!literal) return null;
  try {
    const value = JSON.parse(
      literal.replace(/\\x([0-9a-f]{2})/gi, "\\u00$1").replace(/\\'/g, "'"),
    ) as string;
    return value.trim() || null;
  } catch {
    return null;
  }
}

function field(record: string, name: string): string | null {
  return decodeText(
    new RegExp(`[,{]${name}:(${TEXT})`).exec(record)?.[1] ?? undefined,
  );
}

/** Cartes d'une page d'extension, dans l'ordre de la page. */
export function parseScanflipExpansionHtml(html: string): ScanflipCardRow[] {
  const starts = [...html.matchAll(CARD_START)];
  return starts.flatMap((start, i) => {
    const [head, id, slug, code, name] = start;
    const card = {
      id: decodeText(id),
      slug: decodeText(slug),
      code: decodeText(code),
      name: decodeText(name),
    };
    if (!card.id || !card.slug || !card.code || !card.name) return [];
    const from = start.index + head.length;
    // La dernière carte est suivie d'autre chose : on s'arrête à la fin de liste.
    const listEnd = html.indexOf("}]", from);
    const next = starts[i + 1]?.index ?? html.length;
    const record = html.slice(
      from,
      listEnd >= 0 ? Math.min(next, listEnd) : next,
    );
    const rarity = new RegExp(
      `[rR]arity:\\$R\\[\\d+\\]=\\{code:(${TEXT}),name:(${TEXT})`,
    ).exec(record);
    const type = new RegExp(
      `[cC]ardType:\\$R\\[\\d+\\]=\\{slug:(${TEXT})`,
    ).exec(record);
    return [
      {
        id: card.id,
        slug: card.slug,
        code: card.code,
        name: card.name,
        imageCdn: field(record, "imageCdn"),
        imageLowResCdn: field(record, "imageLowResCdn"),
        expansionName: null,
        rarityCode: decodeText(rarity?.[1]),
        rarityName: decodeText(rarity?.[2]),
        version: field(record, "version"),
        formerName: field(record, "formerName"),
        generalType: decodeText(type?.[1]),
        releaseDate: null,
      },
    ];
  });
}

/** Extensions listées par le plan du site. */
export function parseScanflipExpansions(
  xml: string,
  spec: ScanflipGameSpec,
): ScanflipExpansion[] {
  const prefix = `${SCANFLIP_ORIGIN}${spec.expansionPath}`;
  return [...xml.matchAll(/<loc>\s*([^<\s]+)/g)].flatMap(([, url]) => {
    if (!url?.startsWith(prefix)) return [];
    const code = url.slice(prefix.length).split("-")[0]?.toLowerCase();
    return code ? [{ code, url }] : [];
  });
}

/** Prefer full CDN scan; fall back to low-res when needed. */
export function scanflipFaceUrl(card: ScanflipCardRow): string | null {
  return card.imageCdn?.trim() || card.imageLowResCdn?.trim() || null;
}

async function fetchText(url: string): Promise<string> {
  const res = await httpGet<string>(url, {
    headers: {
      "User-Agent": SAFARI_USER_AGENT,
      Accept: "text/html,application/xml,*/*;q=0.8",
      "Accept-Language": "fr,en;q=0.8",
    },
    responseType: "text",
    timeout: 60_000,
    validateStatus: (s) => s === 200,
  });
  return typeof res.data === "string" ? res.data : String(res.data ?? "");
}

export type HarvestScanflipOptions = {
  /** Extensions à lire, d'après leur code ; toutes par défaut. */
  wanted?: (code: string) => boolean;
  /** Plafond d'extensions lues. */
  limit?: number;
  /** Pause entre deux pages : plus vite, le site refuse après ~40 pages. */
  delayMs?: number;
};

const PAGE_DELAY_MS = 1_500;

/** Lit les extensions voulues ; une page en échec n'arrête pas les autres. */
export async function harvestScanflipCards(
  spec: ScanflipGameSpec,
  opts: HarvestScanflipOptions = {},
): Promise<{ cards: ScanflipCardRow[]; expansions: number; failed: number }> {
  const listed = parseScanflipExpansions(
    await fetchText(`${SCANFLIP_ORIGIN}${spec.sitemap}`),
    spec,
  );
  if (!listed.length) {
    throw new Error(`ScanFlip : aucune extension dans ${spec.sitemap}`);
  }
  const wanted = listed
    .filter(({ code }) => opts.wanted?.(code) ?? true)
    .slice(0, opts.limit);
  const bySlug = new Map<string, ScanflipCardRow>();
  const delayMs = opts.delayMs ?? PAGE_DELAY_MS;
  let left = wanted;
  // Une page refusée est redemandée une fois, après toutes les autres.
  for (let pass = 0; pass < 2 && left.length; pass += 1) {
    const refused: ScanflipExpansion[] = [];
    for (const expansion of left) {
      await sleep(delayMs);
      try {
        const html = await fetchText(expansion.url);
        for (const card of parseScanflipExpansionHtml(html)) {
          bySlug.set(card.slug, card);
        }
      } catch {
        refused.push(expansion);
      }
    }
    left = refused;
  }
  return {
    cards: [...bySlug.values()].sort((a, b) =>
      a.code.localeCompare(b.code, "en"),
    ),
    expansions: wanted.length,
    failed: left.length,
  };
}
