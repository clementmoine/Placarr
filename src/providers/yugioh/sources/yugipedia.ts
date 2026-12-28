/**
 * Yugipedia (CC BY-SA) : codes imprimés de chaque carte dans toutes les
 * langues, séries, cartes citées, Matériels, et listes des decks vendus.
 *
 * Règles publiées sur `Yugipedia:API` : une requête par seconde au plus, pages
 * groupées, réponses gardées 30 jours. Le relevé vit dans
 * `data/yugioh/sources/yugipedia.json`.
 */
import { sleep } from "@/lib/async";
import { readJsonFileIfExists, writeJsonFile } from "@/lib/fs/jsonFile";
import { httpGet } from "@/lib/http/httpClient";
import { packSyncedSourcePath } from "@/lib/packPaths";
import { decodeHtmlEntities } from "@/lib/text/html";

import { YUGIOH_PACK_ID } from "../pack";

const API = "https://yugipedia.com/api.php";
const DELAY_MS = 1_100;
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
/** Plafond de MediaWiki pour un appel anonyme. */
const TITLES_PER_CALL = 50;
const SAVE_EVERY = 20;
const DECK_CATEGORIES = [
  "Category:TCG Structure Decks",
  "Category:TCG Starter Decks",
];
/** Une même liste existe par région ; l'anglais courant d'abord. */
const LIST_REGIONS = ["TCG-EN", "TCG-NA", "TCG-NA-UE", "TCG-NA-1E"];

export type YugipediaCard = {
  /** Titre de la page ; `null` quand le code de la carte n'y mène pas. */
  title: string | null;
  observed: string;
  konamiId?: number;
  /** Codes imprimés, toutes langues : `LDD-F005`. */
  codes?: string[];
  series?: string[];
  mentions?: string[];
  /** Titres des Matériels que cette carte demande, puis de celles qu'elle sert. */
  materials?: string[];
  materialFor?: string[];
  ritual?: string[];
  /** Code de carte imprimé ; absent d'un Jeton ou d'une Compétence. */
  passcode?: string;
  frName?: string;
  /** Duellistes d'une carte Compétence. */
  characters?: string[];
  /** `spell`, `token`, `skill`, `effect`, `fusion`… */
  frame?: string;
  attribute?: string;
  /** Type du monstre, ou sorte de Magie / Piège. */
  race?: string;
  level?: number;
};
export type YugipediaDeck = {
  title: string;
  name: string;
  observed: string;
  cards: { code: string; name: string; quantity: number | null }[];
};
export type YugipediaSource = {
  /** Par code de carte (passcode). */
  cards: Record<string, YugipediaCard>;
  decks: YugipediaDeck[];
  /** Carte de chaque code imprimé demandé ; `null` si le wiki l'ignore. */
  codes?: Record<string, { card: string | null; observed: string }>;
};

const sourcePath = () => packSyncedSourcePath(YUGIOH_PACK_ID, "yugipedia.json");
export const readYugipedia = () =>
  readJsonFileIfExists<YugipediaSource>(sourcePath());
export const yugipediaUrl = (title: string) =>
  `https://yugipedia.com/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;

/* ── Lecture du wikitexte ───────────────────────────────────────────────── */

/** Champs d'un modèle `{{CardTable2 | champ = valeur }}`. */
function templateFields(wikitext: string): Map<string, string> {
  const start = wikitext.indexOf("{{CardTable2");
  const fields = new Map<string, string>();
  if (start < 0) return fields;
  for (const part of wikitext
    .slice(start)
    .split(/\n\s*\|\s*/)
    .slice(1)) {
    const match = /^([\w/]+)\s*=([\s\S]*)$/.exec(part);
    if (match) fields.set(match[1]!, match[2]!.replace(/<!--[\s\S]*?-->/g, ""));
  }
  return fields;
}

const plain = (text: string) =>
  decodeHtmlEntities(text)
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1")
    .replace(/\{\{[^{}]*\}\}|\}\}/g, "")
    .replace(/_/g, " ")
    .trim();

/** Une valeur seule, ou une liste à puces. */
const values = (raw: string | undefined) => [
  ...new Set(
    (raw ?? "")
      .split("\n")
      .map((line) => plain(line.replace(/^\s*\*+\s*/, "")))
      .filter(Boolean),
  ),
];

const FRAME_TYPES = ["Skill", "Fusion", "Synchro", "Xyz", "Link", "Ritual"];

/** Sorte, attribut, type et niveau, dans les mots de YGOPRODeck. */
function parseFacts(
  fields: Map<string, string>,
): Pick<YugipediaCard, "frame" | "attribute" | "race" | "level"> {
  const one = (name: string) => plain(fields.get(name) ?? "") || undefined;
  const cardType = one("card_type")?.toLowerCase();
  const types = (one("types") ?? "").split("/").map((type) => type.trim());
  if (cardType === "spell" || cardType === "trap") {
    return { frame: cardType, race: one("property") };
  }
  if (types.includes("Skill")) return { frame: "skill" };
  const frame =
    cardType === "token"
      ? cardType
      : (FRAME_TYPES.find((type) => types.includes(type)) ??
        ["Effect", "Normal"].find((type) => types.includes(type)));
  const level = Number.parseInt(one("level") ?? one("rank") ?? "", 10);
  return {
    frame:
      frame &&
      `${frame.toLowerCase()}${types.includes("Pendulum") ? "_pendulum" : ""}`,
    attribute: one("attribute"),
    race: types[0] || undefined,
    level: level > 0 ? level : undefined,
  };
}

export function parseYugipediaCard(
  title: string,
  wikitext: string,
  observed: string,
): YugipediaCard | null {
  const fields = templateFields(wikitext);
  if (!fields.size) return null;
  const codes = [...fields]
    .filter(([name]) => /^\w{2}_sets$|^sets$/.test(name))
    .flatMap(([, raw]) => raw.split("\n"))
    .map((line) => line.split(";")[0]!.trim().toUpperCase())
    .filter((code) => /^[A-Z0-9]+-[A-Z0-9]+$/.test(code));
  const konamiId = Number.parseInt(fields.get("database_id") ?? "", 10);
  const lists = {
    codes: [...new Set(codes)],
    series: values(fields.get("archseries")).map((name) =>
      name.replace(/\s*\((?:archetype|series)\)$/i, ""),
    ),
    mentions: values(fields.get("mentions")),
    materials: ["fusion_material", "synchro_material", "xyz_material"].flatMap(
      (name) => values(fields.get(name)),
    ),
    materialFor: ["fm_for", "sm_for", "xm_for", "lm_for"].flatMap((name) =>
      values(fields.get(name)),
    ),
    ritual: values(fields.get("ritualcard")),
    characters: values(fields.get("character")).map((name) =>
      name.replace(/\s*\(character\)$/i, ""),
    ),
  };
  const passcode = Number.parseInt(fields.get("password") ?? "", 10);
  const frName = values(fields.get("fr_name"))[0];
  return {
    title,
    observed,
    ...(konamiId > 0 ? { konamiId } : {}),
    ...(passcode > 0 ? { passcode: String(passcode) } : {}),
    ...(frName ? { frName } : {}),
    ...Object.fromEntries(
      Object.entries(parseFacts(fields)).filter(([, value]) => value),
    ),
    ...Object.fromEntries(
      Object.entries(lists).filter(([, list]) => list.length > 0),
    ),
  };
}

/**
 * Listes `{{Set list|…}}` d'une page. Chaque ligne : `code; nom; rareté;
 * impression; quantité`. La quantité ne vaut que si la page en déclare une.
 */
export function parseYugipediaDecks(
  title: string,
  wikitext: string,
  observed: string,
): YugipediaDeck[] {
  const product = title
    .replace(/^Set Card Lists:/, "")
    .replace(/\s*\([^()]*\)$/, "");
  const decks: YugipediaDeck[] = [];
  let heading = "";
  const blocks = /^==+\s*(.*?)\s*==+\s*$|\{\{Set list\|([\s\S]*?)\n\}\}/gm;
  for (const match of wikitext.matchAll(blocks)) {
    if (match[1] != null) {
      heading = plain(match[1]);
      continue;
    }
    const [head = "", ...lines] = match[2]!.split("\n");
    const byDefault = /(?:^|\|)\s*qty\s*=\s*(\d+)/.exec(head)?.[1];
    const cards = lines.flatMap((line) => {
      const [entry = ""] = line.split("//");
      const cells = entry.split(";").map((cell) => cell.trim());
      const [code = "", name = ""] = cells;
      if (!/^[A-Z0-9]+-[A-Z0-9]+$/i.test(code) || !name) return [];
      const own = cells.slice(2).find((cell) => /^\d+$/.test(cell));
      const quantity = byDefault ? Number(own ?? byDefault) : null;
      return [{ code: code.toUpperCase(), name: plain(name), quantity }];
    });
    if (!cards.length) continue;
    const name = heading ? `${product} · ${heading}` : product;
    const known = decks.find((deck) => deck.name === name);
    if (known) known.cards.push(...cards);
    else decks.push({ title, name, observed, cards });
  }
  return decks;
}

/* ── Relevé ─────────────────────────────────────────────────────────────── */

type WikiPage = {
  title: string;
  missing?: unknown;
  revisions?: { slots?: { main?: { "*"?: string } } }[];
};
type WikiQuery = {
  redirects?: { from: string; to: string }[];
  normalized?: { from: string; to: string }[];
  pages?: Record<string, WikiPage>;
  categorymembers?: { ns: number; title: string }[];
};

async function query(
  params: Record<string, string>,
  signal?: AbortSignal,
): Promise<WikiQuery> {
  await sleep(DELAY_MS, signal);
  const search = new URLSearchParams({
    action: "query",
    format: "json",
    ...params,
  });
  const response = await httpGet<{ query?: WikiQuery }>(`${API}?${search}`, {
    headers: { Accept: "application/json" },
    timeout: 90_000,
    signal,
  });
  return response.data?.query ?? {};
}

/** Pages lues par titre ou par redirection, sous le titre demandé. */
export async function readYugipediaPages(
  titles: readonly string[],
  signal?: AbortSignal,
): Promise<Map<string, { title: string; text: string }>> {
  const found = await query(
    {
      prop: "revisions",
      rvprop: "content",
      rvslots: "main",
      redirects: "1",
      titles: titles.join("|"),
    },
    signal,
  );
  const next = new Map(
    [...(found.normalized ?? []), ...(found.redirects ?? [])].map(
      ({ from, to }) => [from, to] as const,
    ),
  );
  const texts = new Map(
    Object.values(found.pages ?? {}).flatMap((page) => {
      const text = page.revisions?.[0]?.slots?.main?.["*"];
      return text ? [[page.title, text] as const] : [];
    }),
  );
  const out = new Map<string, { title: string; text: string }>();
  for (const asked of titles) {
    let title = asked;
    for (let hop = 0; hop < 4 && next.has(title); hop++) {
      title = next.get(title)!;
    }
    const text = texts.get(title);
    if (text) out.set(asked, { title, text });
  }
  return out;
}

const chunks = <T>(list: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, index) =>
    list.slice(index * size, (index + 1) * size),
  );

export async function syncYugipedia(input: {
  /** Cartes à relever : passcode et nom anglais. */
  cards: readonly {
    passcode: string;
    name: string;
    konamiId?: number | null;
  }[];
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
}): Promise<{ read: number; cards: number; decks: number }> {
  const { signal } = input;
  const source = readYugipedia() ?? { cards: {}, decks: [] };
  const stale = (observed: string | undefined) =>
    !observed || Date.now() - Date.parse(observed) > MAX_AGE_MS;
  const save = () => writeJsonFile(sourcePath(), source);

  const due = input.cards.filter(({ passcode }) =>
    stale(source.cards[passcode]?.observed),
  );
  let read = 0;
  for (const [index, batch] of chunks(due, TITLES_PER_CALL).entries()) {
    const observed = new Date().toISOString();
    // Le code imprimé sur la carte est une redirection vers sa page.
    const byCode = await readYugipediaPages(
      batch.map((card) => card.passcode.padStart(8, "0")),
      signal,
    );
    const unknown: typeof batch = [];
    for (const card of batch) {
      const page = byCode.get(card.passcode.padStart(8, "0"));
      const parsed =
        page && parseYugipediaCard(page.title, page.text, observed);
      if (parsed) source.cards[card.passcode] = parsed;
      else unknown.push(card);
    }
    if (unknown.length) {
      // Sans code imprimé : le nom, si l'identifiant Konami le confirme.
      const byName = await readYugipediaPages(
        unknown.map((card) => card.name.replace(/[#<>[\]{}|]/g, "")),
        signal,
      );
      for (const card of unknown) {
        const page = byName.get(card.name.replace(/[#<>[\]{}|]/g, ""));
        const parsed =
          page && parseYugipediaCard(page.title, page.text, observed);
        source.cards[card.passcode] =
          parsed && card.konamiId && parsed.konamiId === card.konamiId
            ? parsed
            : { title: null, observed };
      }
    }
    read += batch.length;
    if ((index + 1) % SAVE_EVERY === 0) {
      save();
      input.onProgress?.(read, due.length);
    }
  }
  if (read) save();

  if (!source.decks.length || stale(source.decks[0]?.observed)) {
    const products: string[] = [];
    for (const cmtitle of DECK_CATEGORIES) {
      const { categorymembers = [] } = await query(
        { list: "categorymembers", cmtitle, cmlimit: "500", cmnamespace: "0" },
        signal,
      );
      products.push(...categorymembers.map((member) => member.title));
    }
    const decks: YugipediaDeck[] = [];
    let left = [...new Set(products)];
    for (const region of LIST_REGIONS) {
      const listOf = (product: string) =>
        `Set Card Lists:${product} (${region})`;
      const done = new Set<string>();
      for (const batch of chunks(left, TITLES_PER_CALL)) {
        const pages = await readYugipediaPages(batch.map(listOf), signal);
        for (const product of batch) {
          const page = pages.get(listOf(product));
          if (!page) continue;
          done.add(product);
          decks.push(
            ...parseYugipediaDecks(
              page.title,
              page.text,
              new Date().toISOString(),
            ),
          );
        }
      }
      left = left.filter((product) => !done.has(product));
    }
    if (decks.length) {
      source.decks = decks;
      save();
    }
  }
  return {
    read,
    cards: Object.values(source.cards).filter((card) => card.title).length,
    decks: source.decks.length,
  };
}

/**
 * Carte de chaque code imprimé que nos autres relevés ne relient à rien : le
 * wiki redirige `DUAD-FR056` vers la page de sa carte. Une page sans passcode
 * (Jeton, Compétence) est rangée sous son titre.
 */
export async function syncYugipediaCodes(input: {
  codes: readonly string[];
  signal?: AbortSignal;
}): Promise<{ asked: number; found: number }> {
  const source = readYugipedia() ?? { cards: {}, decks: [] };
  const codes = (source.codes ??= {});
  const due = input.codes.filter((code) => {
    const known = codes[code]?.observed;
    return !known || Date.now() - Date.parse(known) > MAX_AGE_MS;
  });
  let found = 0;
  for (const batch of chunks(due, TITLES_PER_CALL)) {
    const observed = new Date().toISOString();
    const pages = await readYugipediaPages(batch, input.signal);
    for (const code of batch) {
      const page = pages.get(code);
      const parsed =
        page && parseYugipediaCard(page.title, page.text, observed);
      const card = parsed ? (parsed.passcode ?? parsed.title) : null;
      if (parsed && card) {
        source.cards[card] = parsed;
        found += 1;
      }
      codes[code] = { card, observed };
    }
  }
  if (due.length) writeJsonFile(sourcePath(), source);
  return { asked: due.length, found };
}
