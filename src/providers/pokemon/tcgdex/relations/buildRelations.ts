/**
 * Liens entre cartes Pokémon (ADR-060).
 *
 * - **Personnages** : numéro de Pokédex de la fiche TCGdex. Un dresseur est relié
 *   par son nom imprimé : « Iono's Bellibolt » et la carte « Iono ».
 * - **Évolutions** : champ `evolveFrom`, un nom résolu dans la même langue.
 * - **Rééditions** : aucune source ne donne d'identifiant commun. Deux tirages
 *   sont la même carte si le nom **et** tout le texte de jeu sont identiques, ou
 *   si nous avons mesuré la même illustration. C'est toujours un lien déduit.
 *
 * - **Apparitions** : Pokémon visibles sur l'illustration sans être nommés. C'est
 *   un lien, pas une appartenance au personnage : sinon « Évolue de Aspicot »
 *   listerait les cartes où Aspicot passe au fond du décor.
 *
 * Un nom identique seul ne relie rien : il existe huit Alakazam différents.
 */
import { POKEMON_OWN_NUMBERING_LOCALES } from "@/effects/pokemon/ownNumbering";
import { sharesCardNumbers } from "@/core/identify/localeNumbering";
import { slugify } from "@/lib/routing/slugs";
import {
  CARD_GROUP,
  CHARACTER_GROUP,
  type CardRelations,
  type LocalizedText,
  type RelationDeck,
  type RelationGroup,
  type RelationLink,
  type RelationProof,
  type RelationRef,
} from "@/types/cardRelations";

import {
  CARD_FACT_LANGUAGES,
  type CardFactLanguage,
  type TcgdexCardFact,
  type TcgdexCardFacts,
} from "../cardFacts";
import { createSpeciesIndex, nameKey } from "./species";

const API = "https://api.tcgdex.net/v2";
const PROVIDER = "tcgdex";
const CONFIDENCE = {
  /** Champ de la fiche. */
  field: 0.95,
  /** Nom de dresseur imprimé sur la carte. */
  printedName: 0.9,
  /** Relevé à l'œil par un collectionneur, relu par d'autres. */
  seenInArt: 0.8,
  /** Même nom, mêmes PV, attaques, talents, coûts et faiblesses. */
  sameText: 0.85,
  /** Évolution que toutes les autres cartes de l'espèce donnent. */
  sameSpecies: 0.8,
  /** Espèce lue dans le nom, sans numéro de Pokédex. */
  speciesName: 0.7,
} as const;

const FACETS = [
  { kind: "type", label: { fr: "Type", en: "Type" } },
  { kind: "stage", label: { fr: "Stade", en: "Stage" } },
  {
    kind: "trainer-type",
    label: { fr: "Carte Dresseur", en: "Trainer card" },
  },
] as const;

const EVOLVES = {
  kind: "evolves-from",
  label: { fr: "Évolue de", en: "Evolves from" },
  reverseLabel: { fr: "Évolue en", en: "Evolves into" },
};

const SHOWS = {
  kind: "shows",
  label: { fr: "Montre aussi", en: "Also shows" },
  reverseLabel: { fr: "Visible sur", en: "Also seen on" },
};

/** Stades qui n'évoluent de rien, ou d'une autre forme du même Pokémon. */
const EVOLUTION_STAGES = new Set(["Stage1", "Stage2"]);
/** « Ethan's Typhlosion » ; pas « Farfetch'd ». */
const OWNER = /^(\p{L}[\p{L}. ]*)'s (?=\S)/u;
const FRENCH_OWNER = / (?:de la |de |du |d')(\p{Lu}[^()]*?)(?: ex| \(.*)?$/u;

export type PokemonRelationPrint = {
  /** Marqué de sa langue si la clé est partagée (`numberedPrintRef`). */
  printKey: string;
  /** Identifiant TCGdex (`base1-4`). */
  providerId: string;
  names: Partial<Record<CardFactLanguage, string>>;
};
/** Même illustration, mesurée sur les images. */
export type MeasuredReprint = {
  printKey: string;
  sameAs: string;
  similarity: number;
  observedAt: string;
  url: string;
};
/** Pokémon visibles sur l'illustration d'un tirage, par leur nom anglais. */
export type PokemonCameoInput = {
  printKey: string;
  pokemon: readonly string[];
  provider: string;
  observedAt: string;
  url: string;
};
export type PokemonDeckInput = Omit<RelationDeck, "cards"> & {
  cards: readonly { printKey: string; quantity: number }[];
};
export type PokemonRelationsInput = {
  facts: Partial<Record<CardFactLanguage, TcgdexCardFacts>>;
  catalogue: readonly PokemonRelationPrint[];
  reprints?: readonly MeasuredReprint[];
  cameos?: readonly PokemonCameoInput[];
  decks?: readonly PokemonDeckInput[];
};

/** Cette langue numérote-t-elle ses cartes comme celles de ce tirage ? */
export const printNumberedIn = (
  print: Pick<PokemonRelationPrint, "names">,
  lang: CardFactLanguage,
) =>
  Object.keys(print.names).every((own) =>
    sharesCardNumbers(POKEMON_OWN_NUMBERING_LOCALES, own, lang),
  );

const ownerOf = (name: string) =>
  OWNER.exec(name.replace(/[‘’]/g, "'"))?.[1]?.trim() ?? null;

/** Ensembles de tirages, réunis de proche en proche. */
function createClusters(prints: readonly string[]) {
  const parent = new Map(prints.map((print) => [print, print]));
  const root = (print: string): string => {
    let at = print;
    while (parent.get(at) !== at) at = parent.get(at)!;
    parent.set(print, at);
    return at;
  };
  return {
    root,
    /** Le premier tirage du catalogue reste le représentant. */
    join: (a: string, b: string) => parent.set(root(b), root(a)),
  };
}

export function buildPokemonRelations({
  facts,
  catalogue,
  reprints = [],
  cameos = [],
  decks = [],
}: PokemonRelationsInput): CardRelations {
  const factById = Object.fromEntries(
    CARD_FACT_LANGUAGES.map((lang) => [
      lang,
      new Map(facts[lang]?.cards.map((card) => [card.id.toLowerCase(), card])),
    ]),
  ) as Record<CardFactLanguage, Map<string, TcgdexCardFact>>;
  const species = createSpeciesIndex(
    Object.fromEntries(
      CARD_FACT_LANGUAGES.map((lang) => [lang, facts[lang]?.cards ?? []]),
    ),
  );

  /** Mot anglais de chaque libellé français, lu sur les fiches jumelles. */
  const words = new Map<string, Map<string, number>>();
  const vote = (key: string, word: string | undefined) => {
    if (!word) return;
    const votes = words.get(key) ?? new Map<string, number>();
    words.set(key, votes.set(word, (votes.get(word) ?? 0) + 1));
  };
  const translated = (key: string) =>
    [...(words.get(key) ?? [])].sort((a, b) => b[1] - a[1])[0]?.[0];
  const facetWords = (fact: TcgdexCardFact): [string, string[]][] => [
    ["type", fact.types ?? []],
    ["stage", fact.stage ? [fact.stage] : []],
    ["trainer-type", fact.trainerType ? [fact.trainerType] : []],
  ];
  for (const [id, en] of factById.en) {
    const fr = factById.fr.get(id);
    if (!fr) continue;
    const target = facetWords(fr);
    facetWords(en).forEach(([kind, source], i) => {
      const twin = target[i]![1];
      if (source.length !== twin.length) return;
      source.forEach((word, at) => {
        vote(`fr|${kind}|${word}`, twin[at]);
        vote(`en|${kind}|${twin[at]}`, word);
      });
    });
  }

  type Card = PokemonRelationPrint & {
    lang: CardFactLanguage;
    fact: TcgdexCardFact | null;
    name: string;
    observedAt: string;
    url: string;
  };
  const cards = catalogue.flatMap((print): Card[] => {
    const id = print.providerId.toLowerCase();
    const known = CARD_FACT_LANGUAGES.find(
      (lang) => factById[lang].has(id) && printNumberedIn(print, lang),
    );
    const lang =
      known ?? CARD_FACT_LANGUAGES.find((candidate) => print.names[candidate]);
    if (!lang) return [];
    const fact = known ? factById[known].get(id)! : null;
    const name = fact?.name ?? print.names[lang];
    const observedAt = (facts[lang] ?? Object.values(facts)[0])?.observedAt;
    if (!name || !observedAt) return [];
    return [
      {
        ...print,
        lang,
        fact,
        name,
        observedAt,
        // Série que TCGdex ne publie pas : la liste des cartes de ce nom.
        url: fact
          ? `${API}/${lang}/cards/${encodeURIComponent(fact.id)}`
          : `${API}/${lang}/cards?name=eq:${encodeURIComponent(name)}`,
      },
    ];
  });

  const proof = (
    card: Pick<Card, "observedAt">,
    url: string,
    basis: RelationProof["basis"],
    confidence: number,
  ): RelationProof => ({
    provider: PROVIDER,
    basis,
    observedAt: card.observedAt,
    confidence,
    url,
  });

  const groups = new Map<string, RelationGroup & { prints: string[] }>();
  const join = (
    ref: RelationRef,
    label: () => LocalizedText,
    print: string,
    why: RelationProof,
  ) => {
    const id = [ref.kind, ref.key, why.basis, why.confidence, why.url].join(
      "|",
    );
    const group = groups.get(id);
    if (group) group.prints.push(print);
    else
      groups.set(id, { ...ref, label: label(), prints: [print], proof: why });
  };

  // ── La même carte ──
  const clusters = createClusters(cards.map((card) => card.printKey));
  const byText = new Map<string, string>();
  /** Tirages dont le texte au moins relie la carte à une autre. */
  const sharesText = new Set<string>();
  const joinText = (twin: string, printKey: string) => {
    clusters.join(twin, printKey);
    sharesText.add(twin).add(printKey);
  };
  for (const { printKey, lang, fact } of cards) {
    if (!fact?.text) continue;
    const key = `${lang}|${nameKey(fact.name)}|${fact.text}`;
    const twin = byText.get(key);
    if (twin) joinText(twin, printKey);
    else byText.set(key, printKey);
  }
  // Les tirages sans fiche anglaise rejoignent la carte par leur français.
  const frenchText = (card: Card) => {
    const fr = factById.fr.get(card.providerId.toLowerCase());
    return fr?.text ? `${nameKey(fr.name)}|${fr.text}` : null;
  };
  const byFrench = new Map<string, string>();
  for (const card of cards) {
    const key = card.lang === "en" ? frenchText(card) : null;
    if (key && !byFrench.has(key)) byFrench.set(key, card.printKey);
  }
  for (const card of cards) {
    const key = card.lang === "fr" ? frenchText(card) : null;
    const twin = key && byFrench.get(key);
    if (twin) joinText(twin, card.printKey);
  }
  // Une illustration peut resservir sur une autre carte : le nom doit suivre.
  const nameOf = new Map(
    cards.map((card) => [card.printKey, `${card.lang}|${nameKey(card.name)}`]),
  );
  const measured = reprints.filter(({ printKey, sameAs }) => {
    const name = nameOf.get(printKey);
    return name !== undefined && name === nameOf.get(sameAs);
  });
  for (const { printKey, sameAs } of measured) clusters.join(sameAs, printKey);

  const keyOf = (printKey: string) =>
    clusters
      .root(printKey)
      .slice(printKey.indexOf(":") + 1)
      .toLowerCase();
  const namesOf = (card: Card): LocalizedText => ({
    ...(card.names as Record<string, string>),
    ...(Object.keys(card.names).length ? {} : { [card.lang]: card.name }),
  });
  const labels = new Map(cards.map((card) => [card.printKey, namesOf(card)]));
  for (const card of cards) {
    const root = clusters.root(card.printKey);
    // Relié par l'illustration seule : la mesure ci-dessous le dit.
    if (root !== card.printKey && !sharesText.has(card.printKey)) continue;
    join(
      { kind: CARD_GROUP, key: keyOf(card.printKey) },
      () => labels.get(root)!,
      card.printKey,
      root === card.printKey
        ? proof(
            card,
            card.url,
            card.fact ? "source" : "deduced",
            CONFIDENCE.field,
          )
        : proof(card, card.url, "deduced", CONFIDENCE.sameText),
    );
  }
  for (const reprint of measured) {
    join(
      { kind: CARD_GROUP, key: keyOf(reprint.printKey) },
      () => labels.get(clusters.root(reprint.printKey))!,
      reprint.printKey,
      {
        provider: PROVIDER,
        basis: "deduced",
        observedAt: reprint.observedAt,
        confidence: Math.min(reprint.similarity, CONFIDENCE.field),
        url: reprint.url,
      },
    );
  }

  // ── Personnages, facettes ──
  const dexOf = new Map<string, number[]>();
  const characterRef = (dexId: number): RelationRef => ({
    kind: CHARACTER_GROUP,
    key: `dex-${dexId}`,
  });
  const speciesLabel = (dexId: number): LocalizedText =>
    Object.fromEntries(
      CARD_FACT_LANGUAGES.flatMap((lang) => {
        const name = species.label(lang, dexId);
        return name ? [[lang, name]] : [];
      }),
    );
  for (const card of cards) {
    const { fact, lang, printKey } = card;
    const isPokemon = !fact || /^pok/i.test(fact.category ?? "");
    const found = isPokemon ? species.of(lang, card.name, fact?.dexId) : null;
    if (found) {
      dexOf.set(printKey, found.dexIds);
      for (const dexId of found.dexIds) {
        join(
          characterRef(dexId),
          () => speciesLabel(dexId),
          printKey,
          found.attested
            ? proof(
                card,
                `${API}/${lang}/cards?dexId=eq:${dexId}`,
                "source",
                CONFIDENCE.field,
              )
            : proof(card, card.url, "deduced", CONFIDENCE.speciesName),
        );
      }
    }
    if (!fact) continue;
    for (const [kind, listed] of facetWords(fact)) {
      for (const word of listed) {
        const en = lang === "fr" ? translated(`en|${kind}|${word}`) : word;
        const key = slugify(en ?? "");
        if (!en || !key) continue;
        const fr = translated(`fr|${kind}|${en}`);
        const label: LocalizedText = {
          ...(fr ? { fr } : {}),
          // « Stage2 » s'imprime « Stage 2 ».
          en: en.replace(/(?<=\p{Ll})(?=\d)/u, " "),
        };
        const field = { type: "types", stage: "stage" }[kind] ?? "trainerType";
        join(
          { kind, key },
          () => label,
          printKey,
          proof(
            card,
            `${API}/${lang}/cards?${field}=eq:${encodeURIComponent(word)}`,
            "source",
            CONFIDENCE.field,
          ),
        );
      }
    }
  }

  // ── Dresseurs nommés sur les cartes : d'abord ceux qui ont un Pokémon ──
  const english = cards.filter((card) => card.lang === "en" && card.fact);
  const owners = new Set(
    english
      .filter((card) => dexOf.has(card.printKey))
      .flatMap((card) => ownerOf(card.name) ?? []),
  );
  const trainerLabel = new Map<string, LocalizedText>();
  // « Psykokwak d'Ondine » donne le nom français de « Misty's Psyduck ».
  for (const card of english) {
    const owner = ownerOf(card.name);
    const fr = card.names.fr?.replace(/[‘’]/g, "'").match(FRENCH_OWNER)?.[1];
    if (owner && fr) vote(`fr|owner|${owner}`, fr);
  }
  for (const owner of owners) {
    const fr = translated(`fr|owner|${owner}`);
    if (fr) trainerLabel.set(owner, { fr, en: owner });
  }
  for (const card of english) {
    if (card.fact!.trainerType && owners.has(card.name) && card.names.fr) {
      trainerLabel.set(card.name, { fr: card.names.fr, en: card.name });
    }
  }
  for (const card of english) {
    const owner = ownerOf(card.name) ?? card.name;
    if (!owners.has(owner)) continue;
    join(
      { kind: CHARACTER_GROUP, key: `trainer-${slugify(owner)}` },
      () => trainerLabel.get(owner) ?? { en: owner },
      card.printKey,
      proof(card, card.url, "source", CONFIDENCE.printedName),
    );
  }

  // ── Évolutions ──
  const cardsByName = new Map<string, Set<string>>();
  for (const card of cards) {
    const key = `${card.lang}|${nameKey(card.name)}`;
    const known = cardsByName.get(key) ?? new Set<string>();
    cardsByName.set(key, known.add(keyOf(card.printKey)));
  }
  const present = new Set([...dexOf.values()].flat());
  const targetsOf = (card: Card): RelationRef[] => {
    const from = card.fact?.evolveFrom;
    if (!from) return [];
    const dexIds = species.byExactName(card.lang, from);
    const own = dexOf.get(card.printKey) ?? [];
    if (dexIds?.length === 1 && !own.includes(dexIds[0]!)) {
      return present.has(dexIds[0]!) ? [characterRef(dexIds[0]!)] : [];
    }
    // « Dracaufeu V » pour un VMAX, ou un fossile : des cartes précises.
    return [...(cardsByName.get(`${card.lang}|${nameKey(from)}`) ?? [])].map(
      (key) => ({ kind: CARD_GROUP, key }),
    );
  };
  const links = new Map<string, RelationLink>();
  const link = (card: Card, to: RelationRef, why: RelationProof) => {
    const from = { kind: CARD_GROUP, key: keyOf(card.printKey) };
    if (to.kind === from.kind && to.key === from.key) return;
    const id = `${from.key}|${to.kind}|${to.key}`;
    if (links.get(id)?.proof.basis === "source") return;
    links.set(id, { from, to, kind: EVOLVES.kind, proof: why });
  };
  const previousOf = new Map<number, Set<string>>();
  const silent: Card[] = [];
  for (const card of cards) {
    const targets = targetsOf(card);
    for (const to of targets) {
      link(card, to, proof(card, card.url, "source", CONFIDENCE.field));
    }
    const own = dexOf.get(card.printKey);
    if (own?.length !== 1) continue;
    if (targets.length) {
      const known = previousOf.get(own[0]!) ?? new Set<string>();
      for (const to of targets) {
        if (to.kind === CHARACTER_GROUP) known.add(to.key);
      }
      previousOf.set(own[0]!, known);
    } else if (!card.fact?.evolveFrom) silent.push(card);
  }
  for (const card of silent) {
    const stage = card.fact?.stage ?? "";
    const word =
      card.lang === "fr" ? (translated(`en|stage|${stage}`) ?? "") : stage;
    const previous = previousOf.get(dexOf.get(card.printKey)![0]!);
    if (!EVOLUTION_STAGES.has(word) || previous?.size !== 1) continue;
    link(
      card,
      { kind: CHARACTER_GROUP, key: [...previous][0]! },
      proof(card, card.url, "deduced", CONFIDENCE.sameSpecies),
    );
  }

  // ── Apparitions : une illustration est celle d'un tirage, pas de la carte ──
  for (const { printKey, pokemon, provider, observedAt, url } of cameos) {
    const label = labels.get(printKey);
    if (!label) continue;
    const own = dexOf.get(printKey) ?? [];
    const seen = new Set(
      pokemon.flatMap((name) => {
        const dexIds = species.of("en", name)?.dexIds ?? [];
        return dexIds.length === 1 ? dexIds : [];
      }),
    );
    const why: RelationProof = {
      provider,
      basis: "source",
      observedAt,
      confidence: CONFIDENCE.seenInArt,
      url,
    };
    const scene = { kind: CHARACTER_GROUP, key: `scene-${printKey}` };
    const others = [...seen].filter(
      (dexId) => !own.includes(dexId) && present.has(dexId),
    );
    if (others.length) join(scene, () => label, printKey, why);
    for (const dexId of others) {
      links.set(`${scene.key}|${dexId}`, {
        from: scene,
        to: characterRef(dexId),
        kind: SHOWS.kind,
        proof: why,
      });
    }
  }

  return {
    facets: FACETS,
    linkKinds: [EVOLVES, SHOWS],
    groups: [...groups.values()],
    links: [...links.values()],
    decks: decks.flatMap(({ cards: listed, ...deck }): RelationDeck[] => {
      const quantities = new Map<string, number>();
      for (const { printKey, quantity } of listed) {
        if (!nameOf.has(printKey)) continue;
        const key = keyOf(printKey);
        quantities.set(key, (quantities.get(key) ?? 0) + quantity);
      }
      return quantities.size
        ? [
            {
              ...deck,
              cards: [...quantities].map(([card, quantity]) => ({
                card,
                quantity,
              })),
            },
          ]
        : [];
    }),
  };
}
