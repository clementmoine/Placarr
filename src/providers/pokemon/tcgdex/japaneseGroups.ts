/**
 * Série japonaise du catalogue → série TCGplayer (catégorie Japon). Elle atteste
 * que la série existe, donne le nom anglais des cartes et les finitions vendues.
 *
 * Les numéros ne suffisent pas : trois decks de vingt cartes ont les mêmes. Les
 * titres départagent. Le lexique japonais → anglais s'apprend sur les séries
 * elles-mêmes, et une série n'est jamais jugée sur ce qu'elle y a mis.
 */
import { textMatchKey } from "@/lib/text/fold";
import { crosswalkNumberKey } from "@/providers/shared/setCrosswalk/learnSetCrosswalk";
import type {
  TcgplayerGroup,
  TcgplayerGroupCard,
} from "@/providers/shared/tcgplayerCatalogue/groupIndex";

const DAY_MS = 86_400_000;
/** Écart relevé entre la date japonaise et celle de TCGplayer. */
const MAX_RELEASE_GAP_MS = 45 * DAY_MS;
/** Part des numéros de la plus petite liste présents dans l'autre. */
const MIN_NUMBER_SHARE = 0.8;
/** Part des titres traduisibles qui concordent. */
const MIN_TITLE_SHARE = 0.75;
/** En dessous, la concordance des titres ne prouve rien. */
const MIN_KNOWN_TITLES = 4;
/** Titres trop discordants pour croire des numéros identiques. */
const MAX_WRONG_SHARE = 0.25;
const SAME_DAY_MS = 7 * DAY_MS;

export type JapaneseSet = {
  setId: string;
  /** Code imprimé, sans tiret ni suffixe (`bw1w`, `svp`). */
  code: string;
  releasedAt: string | null;
  cards: readonly { localId: string; title: string }[];
};

export type JapaneseGroup = {
  groupId: number;
  /** Produit de base de chaque carte, par `localId`. */
  products: ReadonlyMap<string, TcgplayerGroupCard>;
  /**
   * `localId` que plusieurs produits de même titre se partagent (cartes
   * tamponnées) : la finition leur est commune, le prix non.
   */
  sharedNumbers: ReadonlySet<string>;
};

type Candidate = {
  set: JapaneseSet;
  group: TcgplayerGroup;
  pairs: ({ localId: string; title: string } & BaseProduct)[];
  sameCode: boolean;
  /** Mêmes numéros exactement, sortie la même semaine. */
  sameList: boolean;
};

/** `Lapras ex - 002/M-P (GYM)` → `Lapras ex`. */
export function tcgplayerTitle(title: string): string {
  return title
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/\s+-\s+\S*\/\S*$/, "")
    .trim();
}

const titleKey = (product: TcgplayerGroupCard) =>
  textMatchKey(tcgplayerTitle(product.title));

/** Un parallèle porte sa version entre parenthèses : `Pikachu (Mirror)`. */
const isBase = (product: TcgplayerGroupCard) =>
  !/\([^)]*\)/.test(product.title);

type BaseProduct = { product: TcgplayerGroupCard; shared: boolean };

/** Une seule carte de base par numéro, sinon le numéro ne dit rien. */
function baseProducts(group: TcgplayerGroup): Map<string, BaseProduct | null> {
  const out = new Map<string, BaseProduct | null>();
  const byNumber = Map.groupBy(group.cards, ({ number }) =>
    crosswalkNumberKey(number),
  );
  for (const [number, products] of byNumber) {
    const bases = products.filter(isBase);
    const [first, ...others] = bases.length > 0 ? bases : products;
    const same = others.every((other) => titleKey(other) === titleKey(first!));
    out.set(
      number,
      same ? { product: first!, shared: others.length > 0 } : null,
    );
  }
  return out;
}

const codeKey = (value: string | null) =>
  (value ?? "").toLowerCase().replace(/[^a-z0-9+]/g, "");

function candidates(
  sets: readonly JapaneseSet[],
  groups: readonly TcgplayerGroup[],
): Candidate[] {
  const indexed = groups.map((group) => ({
    group,
    products: baseProducts(group),
  }));
  return sets.flatMap((set) => {
    const released = Date.parse(set.releasedAt ?? "");
    return indexed.flatMap(({ group, products }): Candidate[] => {
      if (products.size === 0) return [];
      const sameCode = codeKey(group.abbreviation) === codeKey(set.code);
      const gap = Math.abs(Date.parse(group.releasedAt ?? "") - released);
      if (!sameCode && !(gap <= MAX_RELEASE_GAP_MS)) return [];
      const pairs = set.cards.flatMap((card) => {
        const key = crosswalkNumberKey(card.localId);
        const base = products.get(key);
        return base === undefined ? [] : [{ card, base }];
      });
      const smaller = Math.min(set.cards.length, products.size);
      if (pairs.length < smaller * MIN_NUMBER_SHARE) return [];
      return [
        {
          set,
          group,
          sameCode,
          sameList:
            gap <= SAME_DAY_MS &&
            pairs.length === set.cards.length &&
            pairs.length === products.size,
          pairs: pairs.flatMap(({ card, base }) =>
            base ? [{ ...card, ...base }] : [],
          ),
        },
      ];
    });
  });
}

/** Titre japonais → titres anglais, et les séries qui l'ont montré. */
function learnTitles(
  found: readonly Candidate[],
): Map<string, Map<string, Set<string>>> {
  const out = new Map<string, Map<string, Set<string>>>();
  for (const { set, pairs } of found) {
    for (const { title, product } of pairs) {
      const ja = textMatchKey(title);
      const en = titleKey(product);
      const seen = out.get(ja) ?? new Map<string, Set<string>>();
      seen.set(en, (seen.get(en) ?? new Set()).add(set.setId));
      out.set(ja, seen);
    }
  }
  return out;
}

/** Concordance des titres d'une paire, jugée sur les autres séries. */
function titleShare(
  { set, pairs }: Candidate,
  lexicon: ReturnType<typeof learnTitles>,
): { share: number; known: number } {
  let known = 0;
  let agreed = 0;
  for (const { title, product } of pairs) {
    const votes = [...(lexicon.get(textMatchKey(title)) ?? [])]
      .map(([en, sets]) => ({
        en,
        votes: sets.size - Number(sets.has(set.setId)),
      }))
      .filter((row) => row.votes > 0)
      .sort((a, b) => b.votes - a.votes);
    if (votes.length === 0) continue;
    known += 1;
    if (votes[0]!.en === titleKey(product)) agreed += 1;
  }
  return { share: known > 0 ? agreed / known : 0, known };
}

export function matchJapaneseGroups(
  sets: readonly JapaneseSet[],
  groups: readonly TcgplayerGroup[],
): Map<string, JapaneseGroup> {
  const found = candidates(sets, groups);
  // Le lexique part des séries reconnues à leur code, plus sûres.
  const lexicon = learnTitles(found.filter((row) => row.sameCode));
  const out = new Map<string, JapaneseGroup>();
  for (const [setId, rows] of Map.groupBy(found, ({ set }) => set.setId)) {
    const judged = rows.map((row) => ({ ...row, ...titleShare(row, lexicon) }));
    const byTitles = judged
      .filter(
        ({ share, known }) =>
          share >= MIN_TITLE_SHARE && known >= MIN_KNOWN_TITLES,
      )
      .sort(
        (a, b) =>
          Number(b.sameCode) - Number(a.sameCode) || score(b) - score(a),
      );
    // Titres japonais inconnus ou mal traduits : une seule liste identique
    // sortie la même semaine suffit.
    const byList = judged.filter(
      ({ sameList, share, known }) =>
        sameList && !(known >= MIN_KNOWN_TITLES && share < MAX_WRONG_SHARE),
    );
    const [best, second] = byTitles.length > 0 ? byTitles : byList;
    if (!best) continue;
    const tied =
      second &&
      (byTitles.length === 0 ||
        (second.sameCode === best.sameCode && score(second) === score(best)));
    if (tied) continue;
    out.set(setId, {
      groupId: best.group.groupId,
      products: new Map(
        best.pairs.map(({ localId, product }) => [localId, product]),
      ),
      sharedNumbers: new Set(
        best.pairs.flatMap(({ localId, shared }) => (shared ? [localId] : [])),
      ),
    });
  }
  return out;
}

const score = (row: { share: number; pairs: readonly unknown[] }) =>
  row.share * row.pairs.length;

/** Une série au même code, sortie à la même date, atteste au moins la série. */
export function sameCodeGroup(
  set: Pick<JapaneseSet, "code" | "releasedAt">,
  groups: readonly TcgplayerGroup[],
): TcgplayerGroup | null {
  const released = Date.parse(set.releasedAt ?? "");
  return (
    groups.find(
      (group) =>
        codeKey(group.abbreviation) === codeKey(set.code) &&
        Math.abs(Date.parse(group.releasedAt ?? "") - released) <= SAME_DAY_MS,
    ) ?? null
  );
}
