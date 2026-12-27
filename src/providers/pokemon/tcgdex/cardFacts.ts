/**
 * Ce que TCGdex dit de chaque carte et qui la relie aux autres : Pokémon
 * représentés (`dexId`), évolution, type, stade, sorte de dresseur, et une
 * empreinte de son texte de jeu.
 *
 * Relevé par la Sync dans `data/pokemon/sources/tcgdex-card-facts.<lang>.json`.
 * Le point GraphQL rend mille fiches par requête : une soixantaine de requêtes
 * au lieu d'une par carte.
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";

import { sleep } from "@/lib/async";
import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";
import { httpPost } from "@/lib/http/httpClient";
import { trimmedStringList, trimmedStringOrNumber } from "@/lib/shared/coerce";

import { pokemonSyncedSourcePath } from "../syncedSources";
import { finishesFromVariants, type RawVariants } from "./fetch";

const GRAPHQL_URL = "https://api.tcgdex.net/v2/graphql";
const PAGE_SIZE = 1000;
/** Garde-fou : le plus gros catalogue tient en 24 pages. */
const MAX_PAGES = 100;
const DELAY_MS = 300;

export const CARD_FACT_LANGUAGES = ["en", "fr", "ja"] as const;
export type CardFactLanguage = (typeof CARD_FACT_LANGUAGES)[number];

export type TcgdexCardFact = {
  id: string;
  name: string;
  category?: string;
  dexId?: number[];
  types?: string[];
  stage?: string;
  /** Nom de la carte précédente, dans la langue du relevé. */
  evolveFrom?: string;
  trainerType?: string;
  rarity?: string;
  /** Finitions imprimées, au vocabulaire du catalogue ; relevé anglais seul. */
  finishes?: string[];
  /**
   * Foils des holos au format courant et sans tampon, `null` quand TCGdex ne le
   * nomme pas. Absent quand il n'en nomme aucun.
   */
  holoFoils?: (string | null)[];
  /** Empreinte du texte de jeu ; absente quand la fiche n'en a pas. */
  text?: string;
};
export type TcgdexCardFacts = {
  version: 1;
  observedAt: string;
  /** Champs demandés ; absent sur les relevés d'avant le 2026-12-26. */
  fields?: string;
  cards: TcgdexCardFact[];
};

type RawFact = Record<string, unknown> & {
  attacks?: (Record<string, unknown> | null)[] | null;
  abilities?: (Record<string, unknown> | null)[] | null;
  weaknesses?: (Record<string, unknown> | null)[] | null;
};

const FIELDS = `id name category dexId types stage evolveFrom trainerType hp
  retreat effect abilities{name effect} attacks{name cost damage effect}
  weaknesses{type}`;
const FOIL_FIELDS = "variants_detailed{type foil stamp size}";
/**
 * La rareté est déclarée obligatoire par le service, alors que 364 cartes
 * japonaises n'en ont pas : la demander y vide toute la fiche.
 */
const fieldsOf = (lang: CardFactLanguage) =>
  lang === "ja"
    ? FIELDS
    : lang === "en"
      ? `${FIELDS} rarity ${FOIL_FIELDS} variants{normal holo reverse}`
      : `${FIELDS} rarity ${FOIL_FIELDS}`;

const factsPath = (lang: CardFactLanguage) =>
  pokemonSyncedSourcePath(`tcgdex-card-facts.${lang}.json`);

export function readTcgdexCardFacts(
  lang: CardFactLanguage,
): TcgdexCardFacts | null {
  const file = factsPath(lang);
  if (!existsSync(file)) return null;
  const facts = readJsonFile<TcgdexCardFacts>(file);
  return facts?.version === 1 && facts.cards.length > 0 ? facts : null;
}

const plain = (value: unknown) =>
  (trimmedStringOrNumber(value) ?? "")
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, " ")
    .toLowerCase();

/**
 * Deux cartes de même empreinte se jouent pareil. Une fiche sans attaque, ni
 * talent, ni effet n'en a pas : son nom seul ne prouve rien.
 */
export function playTextOf(raw: RawFact): string | null {
  const list = (rows: RawFact["attacks"], fields: readonly string[]) =>
    (rows ?? []).flatMap((row) =>
      row
        ? [
            fields.map((field) =>
              Array.isArray(row[field])
                ? row[field].map(plain).sort()
                : plain(row[field]),
            ),
          ]
        : [],
    );
  const attacks = list(raw.attacks, ["name", "cost", "damage", "effect"]);
  const abilities = list(raw.abilities, ["name", "effect"]);
  const effect = plain(raw.effect);
  if (!attacks.length && !abilities.length && !effect) return null;
  // Une attaque que la fiche n'a pas su rendre : texte incomplet.
  if (raw.attacks?.includes(null) || raw.abilities?.includes(null)) return null;
  const text = JSON.stringify([
    plain(raw.hp),
    trimmedStringList(raw.types).sort(),
    effect,
    abilities,
    attacks,
    list(raw.weaknesses, ["type"]),
    plain(raw.retreat),
  ]);
  return createHash("sha1").update(text).digest("base64url").slice(0, 16);
}

function holoFoilsOf(variants: unknown): (string | null)[] {
  const lower = (value: unknown) =>
    trimmedStringOrNumber(value)?.toLowerCase() ?? null;
  const foils = (Array.isArray(variants) ? variants : []).flatMap((row) =>
    lower(row?.type) === "holo" &&
    lower(row.size) === "standard" &&
    !trimmedStringList(row.stamp).length
      ? [lower(row.foil)]
      : [],
  );
  return foils.some(Boolean) ? [...new Set(foils)] : [];
}

export function parseCardFact(raw: RawFact): TcgdexCardFact | null {
  const id = trimmedStringOrNumber(raw.id);
  const name = trimmedStringOrNumber(raw.name);
  if (!id || !name) return null;
  const dexId = (Array.isArray(raw.dexId) ? raw.dexId : []).filter(
    (value): value is number => Number.isInteger(value) && value > 0,
  );
  const types = trimmedStringList(raw.types);
  const fact: TcgdexCardFact = { id, name };
  if (dexId.length) fact.dexId = [...new Set(dexId)];
  if (types.length) fact.types = types;
  for (const field of [
    "category",
    "stage",
    "evolveFrom",
    "trainerType",
    "rarity",
  ] as const) {
    const value = trimmedStringOrNumber(raw[field]);
    if (value) fact[field] = value;
  }
  const finishes = finishesFromVariants(raw.variants as RawVariants | null);
  if (finishes.length) fact.finishes = finishes;
  const holoFoils = holoFoilsOf(raw.variants_detailed);
  if (holoFoils.length) fact.holoFoils = holoFoils;
  const text = playTextOf(raw);
  if (text) fact.text = text;
  return fact;
}

export type FetchFactPage = (
  lang: CardFactLanguage,
  page: number,
  signal?: AbortSignal,
) => Promise<(RawFact | null)[]>;

const fetchPage: FetchFactPage = async (lang, page, signal) => {
  const query = `{cards(filters:{name:""},pagination:{page:${page},itemsPerPage:${PAGE_SIZE}}) @locale(lang:"${lang}"){${fieldsOf(lang)}}}`;
  const { data } = await httpPost<{
    data?: { cards?: (RawFact | null)[] | null };
  }>(GRAPHQL_URL, { query }, { timeout: 60_000, signal });
  const cards = data?.data?.cards;
  if (!cards) throw new Error(`TCGdex GraphQL ${lang} page ${page} : vide`);
  return cards;
};

/**
 * Relit les fiches d'une langue quand le relevé a plus de `maxAgeMs`. Un relevé
 * interrompu n'écrit rien : le précédent reste.
 */
export async function syncTcgdexCardFacts(
  opts: {
    maxAgeMs?: number;
    signal?: AbortSignal;
    onProgress?: (message: string) => void;
    fetchPage?: FetchFactPage;
    delayMs?: number;
  } = {},
): Promise<void> {
  const load = opts.fetchPage ?? fetchPage;
  for (const lang of CARD_FACT_LANGUAGES) {
    const previous = readTcgdexCardFacts(lang);
    const age = Date.now() - Date.parse(previous?.observedAt ?? "");
    // Un relevé fait avec moins de champs se refait sans attendre son âge.
    const complete = previous?.fields === fieldsOf(lang);
    if (complete && age < (opts.maxAgeMs ?? 0)) continue;
    const cards = new Map<string, TcgdexCardFact>();
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      opts.signal?.throwIfAborted();
      const rows = await load(lang, page, opts.signal);
      for (const row of rows) {
        const fact = row && parseCardFact(row);
        if (fact) cards.set(fact.id, fact);
      }
      if (rows.length < PAGE_SIZE) break;
      await sleep(opts.delayMs ?? DELAY_MS, opts.signal);
    }
    // Un catalogue ne rétrécit pas de moitié : réponse tronquée.
    if (cards.size < (previous?.cards.length ?? 1) / 2) {
      throw new Error(`TCGdex ${lang} : ${cards.size} fiches, relevé gardé`);
    }
    writeJsonFile(factsPath(lang), {
      version: 1,
      observedAt: new Date().toISOString(),
      fields: fieldsOf(lang),
      cards: [...cards.values()],
    } satisfies TcgdexCardFacts);
    opts.onProgress?.(`${lang} : ${cards.size} fiches`);
  }
}
