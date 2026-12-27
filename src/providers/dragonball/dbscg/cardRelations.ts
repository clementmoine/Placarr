/**
 * Liens entre cartes Dragon Ball Super Masters (ADR-060).
 *
 * - **Même carte** : le numéro imprimé. `BT1-011` et `BT1-011_SPR` portent le
 *   même texte ; Bandai n'ajoute qu'un suffixe de version.
 * - **Personnage, trait, saga, couleur** : champs du cardlist Bandai, français
 *   et anglais. Pour les tirages que ce relevé ne couvre pas encore, le dépôt
 *   Masters Arena donne trait, saga et texte (il s'arrête avant BT30).
 * - **Cite** : le texte de la carte nomme un personnage (`<Frost>`) ou une
 *   carte (`{Spirit}`).
 */
import { readJsonFileIfExists } from "@/lib/fs/jsonFile";
import { slugify } from "@/lib/routing/slugs";
import {
  readSealedDecks,
  withSealedDecks,
} from "@/providers/shared/cardCatalogue/relationPrints";
import {
  createGlossary,
  createRelationGroups,
} from "@/providers/shared/cardCatalogue/relationGroups";
import {
  CARD_GROUP,
  CHARACTER_GROUP,
  type CardRelations,
  type LocalizedText,
  type RelationLink,
  type RelationProof,
  type RelationRef,
} from "@/types/cardRelations";

import {
  dbsCgFactsPath,
  type DbsCgFactsEntry,
  type DbsCgFactsFile,
} from "./harvest/buildMastersFacts";
import {
  readCardlistSeries,
  type DbsCardlistSeries,
} from "./harvest/cardlistSeries";
import { dbsCgBaseNumber, normalizeDbsCgNumber } from "./harvest/mastersFacts";
import {
  dbsCgCardFolder,
  dbsCgIndexObservedAt,
  loadDbsCgIndex,
  type DbsPrintRow,
  type DbsTitleRow,
  DBS_CG_PACK_ID,
} from "./indexStore";
import { dbsCitedNames, type DbsCardlistRelations } from "./parse/cardlist";

const MASTERS_URL =
  "https://github.com/vitorjcorreia/Dragon-Ball-Masters-Arena/blob/main/masters_superset.json";

const FACETS = [
  { kind: "color", label: { fr: "Couleur", en: "Color" } },
  { kind: "type", label: { fr: "Type", en: "Type" } },
  { kind: "trait", label: { fr: "Origine", en: "Special trait" } },
  { kind: "saga", label: { fr: "Saga", en: "Era" } },
] as const;

const CITES = {
  kind: "cites",
  label: { fr: "Cite", en: "Names" },
  reverseLabel: { fr: "Citée par", en: "Named by" },
};

/** Le cardlist écrit le type dans sa langue : une clé pour les deux. */
const CARD_TYPES: Record<string, { key: string; fr: string; en: string }> = {
  BATTLE: { key: "battle", fr: "Combat", en: "Battle" },
  COMBAT: { key: "battle", fr: "Combat", en: "Battle" },
  EXTRA: { key: "extra", fr: "Extra", en: "Extra" },
  LEADER: { key: "leader", fr: "Leader", en: "Leader" },
  UNISON: { key: "unison", fr: "Unisson", en: "Unison" },
  UNISSON: { key: "unison", fr: "Unisson", en: "Unison" },
  TOKEN: { key: "token", fr: "Jeton", en: "Token" },
  JETON: { key: "token", fr: "Jeton", en: "Token" },
};

/**
 * Au-delà, `{Son Goku}` ne désigne plus une carte mais toutes celles qui
 * portent le nom du personnage.
 */
const MAX_CARDS_PER_CITED_NAME = 4;

/** `COMBAT Z`, `Z-BATTLE` → la même clé. Un type inconnu ne donne rien. */
export function dbsCgCardType(
  raw: string | null | undefined,
): { key: string; label: LocalizedText } | null {
  const word = raw?.trim().toUpperCase() ?? "";
  const known = CARD_TYPES[word.replace(/^Z-|\sZ$/, "")];
  if (!known) return null;
  return /^Z-|\sZ$/.test(word)
    ? {
        key: `z-${known.key}`,
        label: { fr: `${known.fr} Z`, en: `Z-${known.en}` },
      }
    : { key: known.key, label: { fr: known.fr, en: known.en } };
}

/** `Raditz : Br` et `Raditz: Br` : la source hésite sur l'espace. */
const tidy = (word: string) =>
  word
    .replace(/\s*:\s*/, ": ")
    .replace(/\s+/g, " ")
    .trim();

const slashList = (value: string | null | undefined) =>
  (value ?? "").split("/").map(tidy).filter(Boolean);

/** `Blue/Yellow`, et `GreenYellow` quand la source oublie la barre. */
const colorList = (value: string | null | undefined) =>
  slashList(value?.replace(/(\p{Ll})(?=\p{Lu})/gu, "$1/"));

const cardKeyOf = (print: Pick<DbsPrintRow, "setCode" | "number">) =>
  `${print.setCode}-${print.number}`.toLowerCase();

type Listed = DbsCardlistRelations & { proof: RelationProof };

export type DbsCgRelationsInput = {
  observed: string;
  prints: readonly DbsPrintRow[];
  titles: readonly DbsTitleRow[];
  series: readonly DbsCardlistSeries[];
  facts: Pick<DbsCgFactsFile, "capturedAt" | "cards"> | null;
};

export function buildDbsCgRelations({
  observed,
  prints,
  titles,
  series,
  facts,
}: DbsCgRelationsInput): CardRelations {
  const titleOf = new Map(
    titles.map((title) => [`${title.printKey}|${title.lang}`, title]),
  );
  const listedOf = new Map<string, Listed>();
  for (const { lang, url, observed: observedAt, cards } of series) {
    const proof: RelationProof = {
      provider: "dbscg",
      basis: "source",
      observedAt,
      confidence: 0.95,
      url,
    };
    for (const [printKey, relations] of Object.entries(cards)) {
      const id = `${printKey}|${lang}`;
      if (!listedOf.has(id)) listedOf.set(id, { ...relations, proof });
    }
  }
  const factsOf = (print: DbsPrintRow): DbsCgFactsEntry | null => {
    const number = normalizeDbsCgNumber(
      `${print.setCode}-${dbsCgCardFolder(print)}`,
    );
    return (
      facts?.cards[number] ?? facts?.cards[dbsCgBaseNumber(number)] ?? null
    );
  };

  // ── Traductions : le même tirage, lu dans les deux langues ──
  const words = {
    [CHARACTER_GROUP]: createGlossary(),
    color: createGlossary(),
    trait: createGlossary(),
    saga: createGlossary(),
  };
  const toEnglish = {
    [CHARACTER_GROUP]: createGlossary(),
    trait: createGlossary(),
    saga: createGlossary(),
  };
  for (const print of prints) {
    const en = titleOf.get(`${print.printKey}|en`);
    const fr = titleOf.get(`${print.printKey}|fr`);
    if (en && fr) {
      const [enNames, frNames] = [
        slashList(en.character),
        slashList(fr.character),
      ];
      words[CHARACTER_GROUP].add(enNames, frNames);
      toEnglish[CHARACTER_GROUP].add(frNames, enNames);
      words.color.add(colorList(en.color), colorList(fr.color));
    }
    const enList = listedOf.get(`${print.printKey}|en`);
    const frList = listedOf.get(`${print.printKey}|fr`);
    if (!enList || !frList) continue;
    for (const [kind, field] of [
      ["trait", "traits"],
      ["saga", "eras"],
    ] as const) {
      words[kind].add(enList[field].map(tidy), frList[field].map(tidy));
      toEnglish[kind].add(frList[field].map(tidy), enList[field].map(tidy));
    }
  }
  const labelFor = (kind: keyof typeof words, word: string): LocalizedText => {
    const translated = words[kind].get(word);
    return translated ? { fr: translated, en: word } : { en: word };
  };
  /** Mot anglais d'une valeur française ; sans traduction sûre, rien. */
  const english = (kind: keyof typeof toEnglish, list: readonly string[]) =>
    list.flatMap((word) => toEnglish[kind].get(tidy(word)) ?? []);

  // ── Groupes ──
  const groups = createRelationGroups();
  const cardLabels = new Map<string, LocalizedText>();
  for (const print of [...prints].sort(
    (a, b) => Number(Boolean(a.grouping)) - Number(Boolean(b.grouping)),
  )) {
    const names = Object.fromEntries(
      ["fr", "en"].flatMap((lang) => {
        const name = titleOf.get(`${print.printKey}|${lang}`)?.fullName;
        return name ? [[lang, name]] : [];
      }),
    );
    const key = cardKeyOf(print);
    // Une version promo peut être seule à porter le nom dans une langue.
    cardLabels.set(key, { ...names, ...cardLabels.get(key) });
  }

  const cited = new Map<string, Map<string, RelationProof>>();
  const charactersOfCard = new Map<string, Set<string>>();
  const cardsByName = new Map<string, Set<string>>();
  for (const print of prints) {
    const key = cardKeyOf(print);
    const en = titleOf.get(`${print.printKey}|en`);
    const fr = titleOf.get(`${print.printKey}|fr`);
    const enList = listedOf.get(`${print.printKey}|en`);
    const frList = listedOf.get(`${print.printKey}|fr`);
    const masters = factsOf(print);
    const cardlist: RelationProof = (enList ?? frList)?.proof ?? {
      provider: "dbscg",
      basis: "source",
      observedAt: observed,
      confidence: 0.95,
      url: print.sourceUrl!,
    };
    const arena: RelationProof = {
      provider: "dbscg",
      basis: "source",
      observedAt: facts?.capturedAt ?? observed,
      confidence: 0.85,
      url: MASTERS_URL,
    };
    const join = (
      kind: string,
      label: LocalizedText,
      proof: RelationProof,
      groupKey = slugify(label.en),
    ) => groups.join({ kind, key: groupKey, label }, print.printKey, proof);

    join(CARD_GROUP, cardLabels.get(key) ?? {}, cardlist, key);
    for (const name of [
      en?.fullName,
      en?.awakenedName,
      masters?.name,
      masters?.back?.name,
    ]) {
      const slug = slugify(name);
      if (!slug) continue;
      cardsByName.set(slug, (cardsByName.get(slug) ?? new Set()).add(key));
    }

    const own = charactersOfCard.get(key) ?? new Set<string>();
    charactersOfCard.set(key, own);
    const listedNames = [
      ...slashList(en?.character),
      ...(enList?.characters.map(tidy) ?? []),
    ];
    const names = listedNames.length
      ? listedNames
      : english(CHARACTER_GROUP, [
          ...slashList(fr?.character),
          ...(frList?.characters ?? []),
        ]);
    for (const [list, proof] of [
      [names, cardlist],
      [
        [...(masters?.character ?? []), ...(masters?.back?.character ?? [])],
        arena,
      ],
    ] as const) {
      for (const name of list.map(tidy)) {
        const slug = slugify(name);
        if (!slug || (own.has(slug) && proof === arena)) continue;
        own.add(slug);
        join(CHARACTER_GROUP, labelFor(CHARACTER_GROUP, name), proof);
      }
    }

    const type = dbsCgCardType(print.cardType);
    if (type) join("type", type.label, cardlist, type.key);
    for (const color of colorList(en?.color ?? masters?.color)) {
      join("color", labelFor("color", color), en?.color ? cardlist : arena);
    }
    for (const [kind, field, fallback] of [
      ["trait", "traits", "traits"],
      ["saga", "eras", "era"],
    ] as const) {
      const listed = enList
        ? enList[field]
        : masters
          ? null
          : english(kind, frList?.[field] ?? []);
      const values = listed ?? [
        ...(masters?.[fallback] ?? []),
        ...(masters?.back?.[fallback] ?? []),
      ];
      for (const value of new Set(values.map(tidy))) {
        join(kind, labelFor(kind, value), listed ? cardlist : arena);
      }
    }

    const mentions = cited.get(key) ?? new Map<string, RelationProof>();
    cited.set(key, mentions);
    const text = `${masters?.skill ?? ""}\n${masters?.back?.skill ?? ""}`;
    for (const name of enList?.cited ?? dbsCitedNames(text)) {
      if (!mentions.has(name)) mentions.set(name, enList ? cardlist : arena);
    }
  }

  // ── Noms cités ──
  const links = new Map<string, RelationLink>();
  const targetsOf = (mention: string): RelationRef[] => {
    const inner = mention.slice(1, -1);
    const characters = inner
      .split("/")
      .map((name) => ({ kind: CHARACTER_GROUP, key: slugify(name) }))
      .filter((ref) => groups.has(ref));
    if (mention.startsWith("<")) return characters;
    const cards = [...(cardsByName.get(slugify(inner)) ?? [])];
    return cards.length > MAX_CARDS_PER_CITED_NAME
      ? characters
      : cards.map((key) => ({ kind: CARD_GROUP, key }));
  };
  for (const [key, mentions] of cited) {
    for (const [mention, proof] of mentions) {
      for (const to of targetsOf(mention)) {
        // « Évolue : <Son Goku> » sur un Son Goku n'apprend rien.
        const self =
          to.kind === CARD_GROUP
            ? to.key === key
            : charactersOfCard.get(key)!.has(to.key);
        if (self) continue;
        links.set(`${key}|${to.kind}|${to.key}`, {
          from: { kind: CARD_GROUP, key },
          to,
          kind: CITES.kind,
          proof,
        });
      }
    }
  }

  return {
    facets: FACETS,
    linkKinds: [CITES],
    groups: groups.list(),
    links: [...links.values()],
  };
}

/** Lit ce que la Sync vient d'écrire : catalogue, cardlist, faits Masters. */
export function loadDbsCgRelations(): CardRelations | null {
  const index = loadDbsCgIndex();
  const observed = dbsCgIndexObservedAt();
  if (!index?.prints.length || !observed) return null;
  return withSealedDecks(
    buildDbsCgRelations({
      observed,
      prints: index.prints.filter((print) => print.sourceUrl),
      titles: index.titles,
      series: readCardlistSeries(),
      facts: readJsonFileIfExists<DbsCgFactsFile>(dbsCgFactsPath()),
    }),
    {
      provider: "dbscg",
      observed: observed,
      decks: readSealedDecks(DBS_CG_PACK_ID),
      pageOf: (deck) => `https://www.dbscards.fr/products/decks/${deck.slug}`,
    },
  );
}
