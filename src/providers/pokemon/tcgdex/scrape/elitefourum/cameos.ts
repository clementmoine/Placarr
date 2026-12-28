/**
 * Pokémon visibles sur une illustration sans être nommés par la carte, d'après
 * la liste tenue à la main par JoshsOddCollection sur Elite Fourum : cartes
 * anglaises, de 1999 à Crown Zenith (janvier 2023).
 *
 * Le forum sert le texte brut du premier message en une requête. La Sync en
 * garde les faits dans `data/pokemon/sources/elitefourum-cameos.json` ; un échec
 * ou une liste tronquée laisse le relevé précédent.
 */
import { existsSync } from "node:fs";

import { readJsonFile, writeJsonFile } from "@/lib/fs/jsonFile";
import { httpGet } from "@/lib/http/httpClient";
import { softRetryNull } from "@/lib/http/softRetry";
import { titleComparisonKey } from "@/lib/text/fold";
import { pokemonSyncedSourcePath } from "@/providers/pokemon/syncedSources";
import { crosswalkNumberKey } from "@/providers/shared/setCrosswalk/learnSetCrosswalk";

export const ELITEFOURUM_PROVIDER = "elitefourum";
const CAMEOS_FILE = "elitefourum-cameos.json";
const RAW_URL = "https://www.elitefourum.com/raw/31105/1";
/** Le message, à ouvrir pour vérifier. */
export const CAMEOS_URL =
  "https://www.elitefourum.com/t/list-of-all-pokemon-tcg-cameos-english/31105/1";
/** L'auteur la complète rarement : un relevé par mois suffit. */
const MAX_AGE_MS = 30 * 86_400_000;
/** Une liste plus courte que cela est une page tronquée, pas une correction. */
const MIN_KEPT_SHARE = 0.9;

export type PokemonCameo = {
  /** Titre de la section (`Base Set`), sans sa date. */
  set: string;
  number: string;
  pokemon: string[];
};
export type PokemonCameoLedger = {
  version: 1;
  observedAt: string;
  cards: PokemonCameo[];
};

/** Séries que la liste ne nomme pas comme TCGdex. */
const SET_IDS: Readonly<Record<string, readonly string[]>> = {
  Expedition: ["ecard1"],
  "Poke Card Creator Contest": ["ex5.5"],
  "EX Trainer Kit - Latias": ["tk-ex-latia"],
  "EX Trainer Kit - Latios": ["tk-ex-latio"],
  "EX Trainer Kit - Minun": ["tk-ex-m"],
  "EX Trainer Kit - Plusle": ["tk-ex-p"],
  "Diamond & Pearl Promos": ["dpp"],
  "Diamond & Pearl Trainer Kit - Lucario": ["tk-dp-l"],
  "Diamond & Pearl Trainer Kit - Manaphy": ["tk-dp-m"],
  Rumble: ["ru1"],
  "HeartGold & SoulSilver Promos": ["hgssp"],
  "HeartGold & SoulSilver": ["hgss1"],
  "HGSS Trainer Kit - Gyarados": ["tk-hs-g"],
  "HGSS Trainer Kit - Raichu": ["tk-hs-r"],
  "Black & White Promos": ["bwp"],
  "Black & White Trainer Kit Excadrill": ["tk-bw-e"],
  "Black & White Trainer Kit Zoroark": ["tk-bw-z"],
  "XY Promos": ["xyp"],
  "XY Trainer Kit - Noivern": ["tk-xy-n"],
  "XY Trainer Kit - Sylveon": ["tk-xy-sy"],
  "XY Trainer Kit - Latias": ["tk-xy-latia"],
  "XY Trainer Kit - Latios": ["tk-xy-latio"],
  "XY Trainer Kit - Pikachu Libre": ["tk-xy-p"],
  "XY Trainer Kit - Suicune": ["tk-xy-su"],
  "Sun & Moon Promos": ["smp"],
  "Sun & Moon Trainer Kit - Alolan Raichu": ["tk-sm-r"],
  "Sun & Moon Trainer Kit - Lycanroc": ["tk-sm-l"],
  "Hidden Fates": ["sm115", "sma"],
  "Sword & Shield Promos": ["swshp"],
  "Pokemon Futsal Promos 2020": ["fut2020"],
  "McDonald's Match Battle 2022": ["2022swsh"],
};
const setIdsByTitle = new Map(
  Object.entries(SET_IDS).map(([title, ids]) => [
    titleComparisonKey(title),
    ids,
  ]),
);

const SECTION = /^\*\*(.+?)\*\*$/;
const SECTION_DATE = / - \p{L}+,?(?: \d{1,2},)? \d{4}$/u;
const CARD_LINE = /^([A-Z]{0,5}\d+[a-z]?) - (.+)$/;
/** L'auteur hésite : ce n'est pas une preuve. */
const DOUBT = /\(maybe\)|\?/i;

export function parsePokemonCameos(raw: string): PokemonCameo[] {
  let set = "";
  return raw.split(/\r?\n/).flatMap((text): PokemonCameo[] => {
    const line = text.trim();
    const section = SECTION.exec(line)?.[1];
    if (section) {
      set = section.replace(SECTION_DATE, "").trim();
      return [];
    }
    const [, number, listed] = CARD_LINE.exec(line) ?? [];
    if (!set || !number || !listed) return [];
    const pokemon = listed
      .split(/,(?![^(]*\))/)
      .filter((entry) => !DOUBT.test(entry))
      .map((entry) => entry.replace(/\([^)]*\)/g, " ").trim())
      .filter(Boolean);
    return pokemon.length
      ? [{ set, number, pokemon: [...new Set(pokemon)] }]
      : [];
  });
}

/**
 * Tirage de chaque ligne. La série porte le même nom que chez TCGdex, ou figure
 * dans la table ci-dessus ; ses galeries (`swsh9tg`) prolongent son identifiant.
 */
export function matchCameoPrints(
  cards: readonly PokemonCameo[],
  sets: readonly { id: string; name: string }[],
  prints: readonly { printKey: string; setId: string; localId: string }[],
): { printKey: string; pokemon: string[] }[] {
  const byRef = new Map(
    prints.map(({ printKey, setId, localId }) => [
      `${setId.toLowerCase()}|${crosswalkNumberKey(localId)}`,
      printKey,
    ]),
  );
  const idsOf = (title: string): readonly string[] => {
    const key = titleComparisonKey(title);
    const known = setIdsByTitle.get(key);
    if (known) return known;
    const main = sets.find(({ name }) => titleComparisonKey(name) === key);
    if (!main) return [];
    const galleries = sets.filter(
      ({ id, name }) =>
        id !== main.id &&
        id.startsWith(main.id) &&
        titleComparisonKey(name).startsWith(`${key} `),
    );
    return [main.id, ...galleries.map(({ id }) => id)];
  };
  return cards.flatMap(({ set, number, pokemon }) => {
    const printKey = idsOf(set)
      .map((id) => byRef.get(`${id}|${crosswalkNumberKey(number)}`))
      .find(Boolean);
    return printKey ? [{ printKey, pokemon }] : [];
  });
}

export function readPokemonCameos(): PokemonCameoLedger | null {
  const file = pokemonSyncedSourcePath(CAMEOS_FILE);
  if (!existsSync(file)) return null;
  const ledger = readJsonFile<PokemonCameoLedger>(file);
  return ledger?.version === 1 ? ledger : null;
}

const fetchList = () =>
  softRetryNull(
    async () =>
      (
        await httpGet<string>(RAW_URL, {
          responseType: "text",
          timeout: 40_000,
        })
      ).data ?? null,
  );

/** Rend le nombre de cartes connues après la lecture. */
export async function syncPokemonCameos(
  opts: { fetchText?: () => Promise<string | null>; now?: Date } = {},
): Promise<number> {
  const now = opts.now ?? new Date();
  const previous = readPokemonCameos();
  const known = previous?.cards.length ?? 0;
  const age = now.getTime() - Date.parse(previous?.observedAt ?? "");
  if (known && age < MAX_AGE_MS) return known;
  const cards = parsePokemonCameos(
    (await (opts.fetchText ?? fetchList)()) ?? "",
  );
  if (!cards.length || cards.length < known * MIN_KEPT_SHARE) {
    throw new Error(`liste incomplète (${cards.length}) : relevé gardé`);
  }
  writeJsonFile(pokemonSyncedSourcePath(CAMEOS_FILE), {
    version: 1,
    observedAt: now.toISOString(),
    cards,
  } satisfies PokemonCameoLedger);
  return cards.length;
}
