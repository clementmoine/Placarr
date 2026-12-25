/**
 * Séries que la source principale d'un pack ne connaît pas encore, reconnues
 * par **deux sources indépendantes** (ADR-059).
 *
 * Une source seule ne crée jamais de série : elle peut lister des jumbos, un
 * calendrier ou un fourre-tout de promos. Deux preuves sont admises :
 * - deux listes de cartes qui concordent presque entièrement, dans les deux
 *   sens, au même numéro et au même titre ;
 * - un code de série imprimé sur les cartes d'une source, qu'une autre source
 *   enregistre avec son nom et sa date.
 *
 * Aucune I/O ici : le provider fournit les listes, ce module décide.
 */
import {
  crosswalkNumberKey,
  crosswalkTitleKey,
  crosswalkTitlesAgree,
  type CrosswalkCatalogueSet,
  type CrosswalkSourceCard,
  type CrosswalkSourceSet,
} from "./learnSetCrosswalk";

/** En dessous, une concordance peut être un hasard ou un simple lot. */
export const DISCOVERY_MIN_CARDS = 10;
/** Part de la **plus grande** des deux listes qui doit concorder. */
export const DISCOVERY_MIN_SHARE = 0.9;
/** Part d'une liste qu'un set du catalogue explique : elle y est déjà. */
const KNOWN_SHARE = 0.5;

export type WitnessSet = CrosswalkSourceSet & {
  /** `YYYY-MM-DD` ou ISO ; `null` = la source ne le dit pas. */
  releasedAt?: string | null;
};

export type SetListWitness = {
  sourceId: string;
  lang: string;
  observedAt: string;
  sets: readonly WitnessSet[];
};

export type SetRegistryWitness = {
  sourceId: string;
  lang: string;
  observedAt: string;
  sets: readonly {
    code: string;
    name: string;
    url: string;
    releasedAt?: string | null;
  }[];
};

export type DiscoveredCard = {
  /** Numéro tel qu'imprimé, sans le total. */
  number: string;
  titles: Record<string, string>;
  /** Clé de la carte chez chaque source. */
  keys: Record<string, string>;
};

export type DiscoveredSet = {
  code: string;
  names: Record<string, string>;
  releasedAt: string;
  cards: DiscoveredCard[];
  evidence: {
    sourceId: string;
    code: string;
    url: string;
    observedAt: string;
  }[];
};

function isReleased(
  releasedAt: string | null | undefined,
  today: Date,
): releasedAt is string {
  const time = releasedAt ? Date.parse(releasedAt) : Number.NaN;
  return Number.isFinite(time) && time <= today.getTime();
}

function printedNumber(raw: string): string {
  return (raw.split("/")[0] ?? "").trim();
}

/** Cartes par numéro, ou `null` si un numéro manque ou se répète. */
function byUniqueNumber(
  cards: readonly CrosswalkSourceCard[],
): Map<string, CrosswalkSourceCard> | null {
  const out = new Map<string, CrosswalkSourceCard>();
  for (const card of cards) {
    const key = crosswalkNumberKey(card.number);
    if (!key || out.has(key)) return null;
    out.set(key, card);
  }
  return out;
}

/** Deux listes décrivent la même série (même langue des deux côtés). */
export function sameSetContent(
  a: readonly { number: string; title: string }[],
  b: readonly { number: string; title: string }[],
): boolean {
  const titles = new Map(
    b.map((card) => [crosswalkNumberKey(card.number), card.title]),
  );
  const agreed = a.filter((card) => {
    const other = titles.get(crosswalkNumberKey(card.number));
    return other != null && crosswalkTitlesAgree(card.title, other);
  }).length;
  const larger = Math.max(a.length, b.length);
  return larger > 0 && agreed / larger >= DISCOVERY_MIN_SHARE;
}

type CatalogueIndex = Map<string, { setId: string; title: string }[]>;

function indexCatalogue(
  sets: readonly CrosswalkCatalogueSet[],
): CatalogueIndex {
  const out: CatalogueIndex = new Map();
  for (const set of sets) {
    for (const card of set.cards) {
      const key = crosswalkNumberKey(card.localId);
      const list = out.get(key) ?? [];
      list.push({ setId: set.setId, title: card.title });
      out.set(key, list);
    }
  }
  return out;
}

function isInCatalogue(set: WitnessSet, catalogue: CatalogueIndex): boolean {
  const agreed = new Map<string, number>();
  for (const card of set.cards) {
    const sameNumber = catalogue.get(crosswalkNumberKey(card.number)) ?? [];
    const setIds = new Set(
      sameNumber
        .filter((entry) => crosswalkTitlesAgree(card.title, entry.title))
        .map((entry) => entry.setId),
    );
    for (const setId of setIds) agreed.set(setId, (agreed.get(setId) ?? 0) + 1);
  }
  return Math.max(0, ...agreed.values()) >= set.cards.length * KNOWN_SHARE;
}

/**
 * Séries absentes du catalogue que `left` et `right` listent toutes les deux.
 * Le code et les numéros retenus sont ceux de `left`.
 */
export function discoverSetsByTwoLists(opts: {
  left: SetListWitness;
  right: SetListWitness;
  /** Tous les sets connus, toutes langues confondues. */
  catalogueSets: readonly CrosswalkCatalogueSet[];
  /** Titres de la langue de `right` pour un titre de `left`. */
  translate?: (title: string) => readonly string[];
  today?: Date;
}): DiscoveredSet[] {
  const { left, right } = opts;
  if (left.sourceId === right.sourceId) return [];
  const today = opts.today ?? new Date();
  const catalogue = indexCatalogue(opts.catalogueSets);
  const candidates = (witness: SetListWitness) =>
    witness.sets.flatMap((set) => {
      if (set.cards.length < DISCOVERY_MIN_CARDS) return [];
      const cards = byUniqueNumber(set.cards);
      return cards && !isInCatalogue(set, catalogue) ? [{ set, cards }] : [];
    });
  const rights = candidates(right);

  const pairs = candidates(left).flatMap((a) =>
    rights.flatMap((b) => {
      const larger = Math.max(a.cards.size, b.cards.size);
      const cards = [...a.cards].flatMap(([key, card]): DiscoveredCard[] => {
        const twin = b.cards.get(key);
        if (!twin) return [];
        const titles = [card.title, ...(opts.translate?.(card.title) ?? [])];
        if (!titles.some((title) => crosswalkTitlesAgree(title, twin.title))) {
          return [];
        }
        return [
          {
            number: printedNumber(card.number),
            titles: { [right.lang]: twin.title, [left.lang]: card.title },
            keys: { [left.sourceId]: card.key, [right.sourceId]: twin.key },
          },
        ];
      });
      return cards.length / larger >= DISCOVERY_MIN_SHARE
        ? [{ a: a.set, b: b.set, cards }]
        : [];
    }),
  );

  return pairs.flatMap(({ a, b, cards }) => {
    // Deux séries possibles d'un côté ou de l'autre : rien ne tranche.
    if (pairs.filter((p) => p.a === a || p.b === b).length !== 1) return [];
    const releasedAt = a.releasedAt ?? b.releasedAt;
    if (!isReleased(releasedAt, today)) return [];
    return [
      {
        code: a.code,
        names: {
          [right.lang]: b.name ?? b.code,
          [left.lang]: a.name ?? a.code,
        },
        releasedAt: releasedAt.slice(0, 10),
        cards,
        evidence: [
          {
            sourceId: left.sourceId,
            code: a.code,
            url: a.url,
            observedAt: left.observedAt,
          },
          {
            sourceId: right.sourceId,
            code: b.code,
            url: b.url,
            observedAt: right.observedAt,
          },
        ],
      },
    ];
  });
}

/**
 * Séries absentes du catalogue dont le code est imprimé sur les cartes de
 * `list` et enregistré par `registry`.
 */
export function discoverSetsByPrintedCode(opts: {
  list: SetListWitness;
  registry: SetRegistryWitness;
  /** Codes déjà au catalogue, en minuscules. */
  knownCodes: ReadonlySet<string>;
  /** Code et numéro imprimés ; `null` = pas une carte de cette langue. */
  parse: (printed: string) => { code: string; number: string } | null;
  today?: Date;
}): DiscoveredSet[] {
  const { list, registry } = opts;
  if (list.sourceId === registry.sourceId) return [];
  const today = opts.today ?? new Date();
  const registered = new Map(
    registry.sets.map((set) => [set.code.trim().toLowerCase(), set]),
  );

  const found = list.sets.flatMap((set): DiscoveredSet[] => {
    const parsed = set.cards.flatMap((card) => {
      const printed = opts.parse(card.number);
      return printed ? [{ card, printed }] : [];
    });
    const code = parsed[0]?.printed.code;
    const entry = code && registered.get(code.toLowerCase());
    if (!entry || opts.knownCodes.has(code.toLowerCase())) return [];
    const own = parsed.filter(({ printed }) => printed.code === code);
    if (own.length / set.cards.length < DISCOVERY_MIN_SHARE) return [];

    // Un numéro peut sortir en plusieurs raretés, jamais sous deux titres.
    const byNumber = new Map<string, typeof own>();
    for (const row of own) {
      const rows = byNumber.get(row.printed.number) ?? [];
      byNumber.set(row.printed.number, [...rows, row]);
    }
    const cards = [...byNumber].flatMap(([number, rows]): DiscoveredCard[] => {
      const titles = new Set(rows.map((r) => crosswalkTitleKey(r.card.title)));
      if (titles.size !== 1) return [];
      const plain = rows.find((r) => !r.card.title.includes("(")) ?? rows[0]!;
      return [
        {
          number,
          titles: {
            [list.lang]: plain.card.title.replace(/\s*\([^)]*\)\s*$/, ""),
          },
          keys: { [list.sourceId]: plain.card.key },
        },
      ];
    });
    const releasedAt = entry.releasedAt ?? set.releasedAt;
    if (cards.length < DISCOVERY_MIN_CARDS || !isReleased(releasedAt, today)) {
      return [];
    }
    return [
      {
        code,
        names: { [registry.lang]: entry.name, [list.lang]: set.name ?? code },
        releasedAt: releasedAt.slice(0, 10),
        cards: cards.sort((x, y) => x.number.localeCompare(y.number)),
        evidence: [
          {
            sourceId: list.sourceId,
            code: set.code,
            url: set.url,
            observedAt: list.observedAt,
          },
          {
            sourceId: registry.sourceId,
            code: entry.code,
            url: entry.url,
            observedAt: registry.observedAt,
          },
        ],
      },
    ];
  });
  // Deux groupes pour un même code imprimé : aucun n'est la série entière.
  return found.filter(
    (set) => found.filter((other) => other.code === set.code).length === 1,
  );
}
