/**
 * Liens entre cartes de Yu-Gi-Oh! (ADR-060). La carte est son passcode. Un
 * tirage la rejoint par son code imprimé, lu chez YGOPRODeck puis Yugipedia ;
 * à défaut par son nom exact, et c'est dit « déduit ». Seules les cartes
 * Compétence nomment leur duelliste ; ailleurs la série (« Blue-Eyes ») tient
 * lieu de personnage, comme facette.
 */
import { textMatchKey } from "@/lib/text/fold";
import { getLocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";
import { createRelationGroups } from "@/providers/shared/cardCatalogue/relationGroups";
import {
  CARD_GROUP,
  CHARACTER_GROUP,
  type CardRelations,
  type LocalizedText,
  type RelationDeck,
  type RelationGroup,
  type RelationLink,
  type RelationProof,
} from "@/types/cardRelations";

import { YUGIOH_PACK_ID } from "./pack";
import {
  formatYugiohReference,
  parseYugiohPrintedCode,
  yugiohPrintKey,
} from "./printKey";
import {
  readYugipedia,
  syncYugipediaCodes,
  yugipediaUrl,
  type YugipediaCard,
  type YugipediaSource,
} from "./sources/yugipedia";
import {
  loadYgoprodeckLedger,
  YGOPRODECK_CARDINFO,
  type YgoprodeckLedger,
} from "./ygoprodeck";

const DEDUCED_CONFIDENCE = 0.6;
/** Decks de démarrage à plusieurs listes : en dessous, un bonus du coffret. */
const MIN_DECK_SIZE = 16;

/** Mots imprimés sur les cartes françaises et anglaises. */
const FRAMES: Record<string, LocalizedText> = {
  normal: { fr: "Monstre Normal", en: "Normal Monster" },
  effect: { fr: "Monstre à Effet", en: "Effect Monster" },
  ritual: { fr: "Rituel", en: "Ritual" },
  fusion: { fr: "Fusion", en: "Fusion" },
  synchro: { fr: "Synchro", en: "Synchro" },
  xyz: { fr: "Xyz", en: "Xyz" },
  link: { fr: "Lien", en: "Link" },
  pendulum: { fr: "Pendule", en: "Pendulum" },
  spell: { fr: "Magie", en: "Spell" },
  trap: { fr: "Piège", en: "Trap" },
  token: { fr: "Jeton", en: "Token" },
  skill: { fr: "Compétence", en: "Skill" },
};
const ATTRIBUTES: Record<string, LocalizedText> = {
  dark: { fr: "TÉNÈBRES", en: "DARK" },
  light: { fr: "LUMIÈRE", en: "LIGHT" },
  earth: { fr: "TERRE", en: "EARTH" },
  water: { fr: "EAU", en: "WATER" },
  fire: { fr: "FEU", en: "FIRE" },
  wind: { fr: "VENT", en: "WIND" },
  divine: { fr: "DIVIN", en: "DIVINE" },
};
const RACES: Record<string, string> = {
  Aqua: "Aqua",
  Beast: "Bête",
  "Beast-Warrior": "Bête-Guerrier",
  "Creator-God": "Dieu Créateur",
  Cyberse: "Cyberse",
  Dinosaur: "Dinosaure",
  "Divine-Beast": "Bête Divine",
  Dragon: "Dragon",
  Fairy: "Elfe",
  Fiend: "Démon",
  Fish: "Poisson",
  Illusion: "Illusion",
  Insect: "Insecte",
  Machine: "Machine",
  Plant: "Plante",
  Psychic: "Psychique",
  Pyro: "Pyro",
  Reptile: "Reptile",
  Rock: "Rocher",
  "Sea Serpent": "Serpent de Mer",
  Spellcaster: "Magicien",
  Thunder: "Tonnerre",
  Warrior: "Guerrier",
  "Winged Beast": "Bête Ailée",
  Wyrm: "Wyrm",
  Zombie: "Zombie",
  // Sortes de Magie et de Piège, rangées au même endroit par la source.
  Continuous: "Continue",
  Counter: "Contre",
  Equip: "Équipement",
  Field: "Terrain",
  Normal: "Normale",
  "Quick-Play": "Jeu-Rapide",
  Ritual: "Rituelle",
};

const FACETS = [
  { kind: "frame", label: { fr: "Sorte", en: "Kind" } },
  { kind: "attribute", label: { fr: "Attribut", en: "Attribute" } },
  { kind: "race", label: { fr: "Type", en: "Type" } },
  { kind: "level", label: { fr: "Niveau", en: "Level" } },
  { kind: "rank", label: { fr: "Rang", en: "Rank" } },
  { kind: "link-rating", label: { fr: "Lien", en: "Link" } },
  { kind: "archetype", label: { fr: "Série", en: "Archetype" } },
];
const CITES = {
  kind: "cites",
  label: { fr: "Cite", en: "Mentions" },
  reverseLabel: { fr: "Citée par", en: "Mentioned by" },
};
const MATERIAL = {
  kind: "material",
  label: { fr: "Demande comme Matériel", en: "Lists as material" },
  reverseLabel: { fr: "Matériel de", en: "Material for" },
};
const RITUAL = {
  kind: "ritual",
  label: { fr: "Invoquée par", en: "Summoned by" },
  reverseLabel: { fr: "Invoque", en: "Summons" },
};

const slug = (text: string) => textMatchKey(text).replace(/ /g, "-");

type CataloguePrint = {
  printKey: string;
  setCode: string;
  number: string;
  /** Vide quand aucune source ne nomme ce tirage. */
  fullName: string;
};

type RelationInput = {
  ledger: YgoprodeckLedger;
  wiki: YugipediaSource | null;
  catalogue: readonly CataloguePrint[];
};

const keyOfCode = (code: string) => {
  const parsed = parseYugiohPrintedCode(code);
  return parsed && yugiohPrintKey(parsed.set, parsed.number);
};

/** Carte de chaque tirage, et ce qui l'a dit. */
function linkPrints({ ledger, wiki, catalogue }: RelationInput) {
  // Un tirage, une carte : le premier témoin qui lit le code l'emporte.
  const inCatalogue = new Set(catalogue.map((row) => row.printKey));
  const cardOf = new Map<string, string>();
  const members = {
    ygoprodeck: new Map<string, string[]>(),
    yugipedia: new Map<string, string[]>(),
    name: new Map<string, string[]>(),
  };
  const join = (
    how: keyof typeof members,
    printKey: string | null,
    passcode: string,
  ) => {
    if (!printKey || cardOf.has(printKey) || !inCatalogue.has(printKey)) return;
    cardOf.set(printKey, passcode);
    const known = members[how].get(passcode);
    if (known) known.push(printKey);
    else members[how].set(passcode, [printKey]);
  };
  for (const row of ledger.prints) {
    join(
      "ygoprodeck",
      yugiohPrintKey(row.setCode, row.number),
      String(row.passcode),
    );
  }
  const pages = new Map<string, YugipediaCard & { title: string }>();
  const cardOfPage = new Map<string, string>();
  const unlisted: [string, YugipediaCard & { title: string }][] = [];
  for (const [id, page] of Object.entries(wiki?.cards ?? {})) {
    if (!page.title) continue;
    const titled = { ...page, title: page.title };
    if (!ledger.cards?.[id]) {
      unlisted.push([id, titled]);
      continue;
    }
    pages.set(id, titled);
    cardOfPage.set(id, id);
  }
  // Une page dont YGOPRODeck ignore le passcode (Compétence : il lui invente un
  // numéro) est la carte sans page qui porte déjà l'un de ses codes imprimés.
  for (const [id, page] of unlisted) {
    const holder = page.codes
      ?.map((code) => cardOf.get(keyOfCode(code) ?? ""))
      .find((card) => card && !pages.has(card));
    const card = holder ?? id;
    pages.set(card, page);
    cardOfPage.set(id, card);
  }
  for (const [card, page] of pages) {
    for (const code of page.codes ?? []) {
      join("yugipedia", keyOfCode(code), card);
    }
  }
  for (const [code, { card }] of Object.entries(wiki?.codes ?? {})) {
    const known = card && cardOfPage.get(card);
    if (known) join("yugipedia", keyOfCode(code), known);
  }
  const byName = new Map<string, string | null>();
  for (const names of [ledger.enNames, ledger.frNames]) {
    for (const [passcode, name] of Object.entries(names)) {
      const key = textMatchKey(name);
      const known = byName.get(key);
      // Deux cartes du même nom : le nom ne tranche pas.
      byName.set(
        key,
        known === undefined || known === passcode ? passcode : null,
      );
    }
  }
  // Le wiki ignore ce code : c'est une carte conseil, qui porte parfois le nom
  // de la carte dont elle parle.
  const notACard = new Set(
    Object.entries(wiki?.codes ?? {}).flatMap(([code, { card }]) =>
      card ? [] : [keyOfCode(code)],
    ),
  );
  for (const row of catalogue) {
    const name = textMatchKey(row.fullName);
    const passcode = name && byName.get(name);
    if (passcode && !notACard.has(row.printKey)) {
      join("name", row.printKey, passcode);
    }
  }
  return { cardOf, members, pages };
}

/** Codes imprimés qu'aucune source ne relie encore à une carte. */
export function unattestedYugiohCodes(input: RelationInput): string[] {
  const { cardOf, members } = linkPrints(input);
  const byName = new Set([...members.name.values()].flat());
  return [
    ...new Set(
      input.catalogue
        .filter(({ printKey }) => !cardOf.has(printKey) || byName.has(printKey))
        .map(({ setCode, number }) => formatYugiohReference(setCode, number)),
    ),
  ];
}

export function buildYugiohRelations(input: RelationInput): CardRelations {
  const { ledger, wiki } = input;
  const observedAt = new Date(ledger.observed).toISOString();
  const facts = ledger.cards ?? {};
  const listUrl = (filter: string) =>
    `${YGOPRODECK_CARDINFO}?format=tcg&num=100&offset=0${filter}`;
  const fromYgoprodeck = (url: string): RelationProof => ({
    provider: "ygoprodeck",
    basis: "source",
    observedAt,
    confidence: 1,
    url,
  });
  const fromWiki = (title: string, observed: string): RelationProof => ({
    provider: "yugipedia",
    basis: "source",
    observedAt: observed,
    confidence: 0.95,
    url: yugipediaUrl(title),
  });
  const cardUrl = (passcode: string) =>
    facts[passcode]?.url ?? `${YGOPRODECK_CARDINFO}?id=${passcode}`;

  const { cardOf, members, pages } = linkPrints(input);

  const groups: RelationGroup[] = [];
  const printsOf = new Map<string, string[]>();
  for (const [how, byCard] of Object.entries(members)) {
    for (const [passcode, prints] of byCard) {
      const page = pages.get(passcode);
      const frName = ledger.frNames[passcode] ?? page?.frName;
      const proof =
        how === "yugipedia"
          ? fromWiki(page!.title, page!.observed)
          : fromYgoprodeck(cardUrl(passcode));
      groups.push({
        kind: CARD_GROUP,
        key: passcode,
        label: {
          en: ledger.enNames[passcode] ?? page?.title ?? passcode,
          ...(frName ? { fr: frName } : {}),
        },
        prints,
        proof:
          how === "name"
            ? { ...proof, basis: "deduced", confidence: DEDUCED_CONFIDENCE }
            : proof,
      });
      printsOf.set(passcode, [...(printsOf.get(passcode) ?? []), ...prints]);
    }
  }

  // Facettes.
  const facets = createRelationGroups();
  const facet = (
    kind: string,
    key: string,
    label: LocalizedText,
    proof: RelationProof,
    prints: readonly string[],
  ) => facets.join({ kind, key, label }, prints, proof);
  for (const [passcode, prints] of printsOf) {
    const page = pages.get(passcode);
    const known = facts[passcode];
    const card = known ?? page;
    // Une carte absente de YGOPRODeck prend ses faits sur sa page du wiki.
    const listed = (filter: string) =>
      known || !page
        ? fromYgoprodeck(listUrl(filter))
        : fromWiki(page.title, page.observed);
    const frames = card?.frame?.split("_") ?? [];
    for (const frame of frames) {
      const label = FRAMES[frame];
      if (!label) continue;
      facet("frame", frame, label, listed(""), prints);
    }
    const attribute = card?.attribute?.toLowerCase() ?? "";
    if (ATTRIBUTES[attribute]) {
      facet(
        "attribute",
        attribute,
        ATTRIBUTES[attribute],
        listed(`&attribute=${attribute}`),
        prints,
      );
    }
    // Une carte Compétence y range le nom de son duelliste.
    if (card?.race && RACES[card.race]) {
      const proof = listed(`&race=${encodeURIComponent(card.race)}`);
      const label = { en: card.race, fr: RACES[card.race]! };
      facet("race", slug(card.race), label, proof, prints);
    }
    if (card?.level) {
      const kind = frames.includes("link")
        ? "link-rating"
        : frames.includes("xyz")
          ? "rank"
          : "level";
      const param = kind === "link-rating" ? "link" : "level";
      const proof = listed(`&${param}=${card.level}`);
      const value = String(card.level);
      facet(kind, value, { en: value }, proof, prints);
    }
    for (const name of page?.characters ?? []) {
      const proof = fromWiki(page!.title, page!.observed);
      facet(CHARACTER_GROUP, slug(name), { en: name }, proof, prints);
    }
    if (page?.series?.length) {
      for (const name of page.series) {
        const proof = fromWiki(name, page.observed);
        facet("archetype", slug(name), { en: name }, proof, prints);
      }
    } else if (known?.archetype) {
      const url = listUrl(`&archetype=${encodeURIComponent(known.archetype)}`);
      const label = { en: known.archetype };
      facet("archetype", slug(label.en), label, fromYgoprodeck(url), prints);
    }
  }
  groups.push(...facets.list());

  // Liens : Yugipedia nomme des pages, une page est une carte.
  const byTitle = new Map<string, string>();
  for (const [passcode, page] of pages) {
    if (printsOf.has(passcode)) byTitle.set(page.title, passcode);
  }
  const links = new Map<string, RelationLink>();
  const linkedPairs = new Set<string>();
  const link = (
    kind: string,
    from: string | undefined,
    to: string | undefined,
    proof: RelationProof,
  ) => {
    if (!from || !to || from === to || links.has(`${kind} ${from} ${to}`)) {
      return;
    }
    // Un Matériel est toujours cité : la citation n'ajoute rien.
    if (kind === CITES.kind && linkedPairs.has(`${from} ${to}`)) return;
    linkedPairs.add(`${from} ${to}`);
    links.set(`${kind} ${from} ${to}`, {
      kind,
      from: { kind: CARD_GROUP, key: from },
      to: { kind: CARD_GROUP, key: to },
      proof,
    });
  };
  const read = [...pages].flatMap(([passcode, card]) =>
    printsOf.has(passcode)
      ? [{ passcode, card, proof: fromWiki(card.title, card.observed) }]
      : [],
  );
  for (const { passcode, card, proof } of read) {
    for (const title of card.materials ?? []) {
      link(MATERIAL.kind, passcode, byTitle.get(title), proof);
    }
    for (const title of card.materialFor ?? []) {
      link(MATERIAL.kind, byTitle.get(title), passcode, proof);
    }
    for (const title of card.ritual ?? []) {
      // Le champ est rempli des deux côtés : le monstre rituel est invoqué.
      const other = byTitle.get(title);
      const isSpell = (facts[passcode] ?? card).frame === "spell";
      const [monster, spell] = isSpell ? [other, passcode] : [passcode, other];
      link(RITUAL.kind, monster, spell, proof);
    }
  }
  for (const { passcode, card, proof } of read) {
    for (const title of card.mentions ?? []) {
      link(CITES.kind, passcode, byTitle.get(title), proof);
    }
  }

  const decks = (wiki?.decks ?? []).flatMap((deck): RelationDeck[] => {
    const cards = new Map<string, number | null>();
    for (const { code, name, quantity } of deck.cards) {
      const card = cardOf.get(keyOfCode(code) ?? "") ?? byTitle.get(name);
      if (!card) continue;
      const known = cards.get(card);
      cards.set(
        card,
        known == null || quantity == null ? quantity : known + quantity,
      );
    }
    if (cards.size < MIN_DECK_SIZE) return [];
    const proof = fromWiki(deck.title, deck.observed);
    return [
      {
        key: `yugipedia-${slug(`${deck.title} ${deck.name}`)}`,
        name: { en: deck.name },
        url: proof.url,
        cards: [...cards].map(([card, quantity]) => ({ card, quantity })),
        proof,
      },
    ];
  });

  return {
    facets: FACETS,
    linkKinds: [MATERIAL, RITUAL, CITES],
    groups,
    links: [...links.values()],
    decks,
  };
}

function loadInput(): RelationInput | null {
  const ledger = loadYgoprodeckLedger();
  const db = getLocalPrintsIndex(YUGIOH_PACK_ID).ensure();
  if (!ledger?.cards || !db) return null;
  const catalogue = db
    .prepare(
      `SELECT p.print_key AS printKey, p.set_code AS setCode, p.number,
              COALESCE(t.full_name, '') AS fullName
         FROM prints p LEFT JOIN print_titles t ON t.print_key = p.print_key
        ORDER BY p.print_key, t.lang`,
    )
    .all() as CataloguePrint[];
  return catalogue.length
    ? { ledger, wiki: readYugipedia() ?? null, catalogue }
    : null;
}

export function loadYugiohRelations(): CardRelations | null {
  const input = loadInput();
  return input && buildYugiohRelations(input);
}

/** Demande à Yugipedia les codes du catalogue que rien n'atteste. */
export async function syncYugiohPrintCodes(signal?: AbortSignal) {
  const input = loadInput();
  return input
    ? syncYugipediaCodes({ codes: unattestedYugiohCodes(input), signal })
    : null;
}
