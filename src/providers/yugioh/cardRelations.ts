/**
 * Liens entre cartes de Yu-Gi-Oh! (ADR-060). La carte est son passcode. Un
 * tirage la rejoint par son code imprimé, lu chez YGOPRODeck puis Yugipedia ;
 * à défaut par son nom exact, et c'est dit « déduit ». Aucune source ne nomme
 * les personnages : la série (« Blue-Eyes ») en tient lieu, comme facette.
 */
import { textMatchKey } from "@/lib/text/fold";
import { getLocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";
import { createRelationGroups } from "@/providers/shared/cardCatalogue/relationGroups";
import {
  CARD_GROUP,
  type CardRelations,
  type LocalizedText,
  type RelationDeck,
  type RelationGroup,
  type RelationLink,
  type RelationProof,
} from "@/types/cardRelations";

import { YUGIOH_PACK_ID } from "./pack";
import { parseYugiohPrintedCode, yugiohPrintKey } from "./printKey";
import {
  readYugipedia,
  yugipediaUrl,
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

type CataloguePrint = { printKey: string; lang: string; fullName: string };

export function buildYugiohRelations(input: {
  ledger: YgoprodeckLedger;
  wiki: YugipediaSource | null;
  catalogue: readonly CataloguePrint[];
}): CardRelations {
  const { ledger, wiki, catalogue } = input;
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
  const keyOfCode = (code: string) => {
    const parsed = parseYugiohPrintedCode(code);
    return parsed && yugiohPrintKey(parsed.set, parsed.number);
  };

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
  const wikiCards = Object.entries(wiki?.cards ?? {});
  for (const [passcode, card] of wikiCards) {
    for (const code of card.codes ?? []) {
      join("yugipedia", keyOfCode(code), passcode);
    }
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
  for (const row of catalogue) {
    const passcode = byName.get(textMatchKey(row.fullName));
    if (passcode) join("name", row.printKey, passcode);
  }

  const groups: RelationGroup[] = [];
  const printsOf = new Map<string, string[]>();
  for (const [how, byCard] of Object.entries(members)) {
    for (const [passcode, prints] of byCard) {
      const card = wiki?.cards[passcode];
      const proof =
        how === "yugipedia"
          ? fromWiki(card!.title!, card!.observed)
          : fromYgoprodeck(cardUrl(passcode));
      groups.push({
        kind: CARD_GROUP,
        key: passcode,
        label: {
          en: ledger.enNames[passcode] ?? passcode,
          ...(ledger.frNames[passcode] ? { fr: ledger.frNames[passcode] } : {}),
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
    const card = facts[passcode];
    const frames = card?.frame?.split("_") ?? [];
    for (const frame of frames) {
      const label = FRAMES[frame];
      if (!label) continue;
      facet("frame", frame, label, fromYgoprodeck(listUrl("")), prints);
    }
    const attribute = card?.attribute?.toLowerCase() ?? "";
    if (ATTRIBUTES[attribute]) {
      const url = listUrl(`&attribute=${attribute}`);
      facet(
        "attribute",
        attribute,
        ATTRIBUTES[attribute],
        fromYgoprodeck(url),
        prints,
      );
    }
    // Une carte Compétence y range le nom de son duelliste.
    if (card?.race && RACES[card.race]) {
      const url = listUrl(`&race=${encodeURIComponent(card.race)}`);
      const label = { en: card.race, fr: RACES[card.race]! };
      facet("race", slug(card.race), label, fromYgoprodeck(url), prints);
    }
    if (card?.level) {
      const kind = frames.includes("link")
        ? "link-rating"
        : frames.includes("xyz")
          ? "rank"
          : "level";
      const param = kind === "link-rating" ? "link" : "level";
      const url = listUrl(`&${param}=${card.level}`);
      const value = String(card.level);
      facet(kind, value, { en: value }, fromYgoprodeck(url), prints);
    }
    const page = wiki?.cards[passcode];
    if (page?.title && page.series?.length) {
      for (const name of page.series) {
        const proof = fromWiki(name, page.observed);
        facet("archetype", slug(name), { en: name }, proof, prints);
      }
    } else if (card?.archetype) {
      const url = listUrl(`&archetype=${encodeURIComponent(card.archetype)}`);
      const label = { en: card.archetype };
      facet("archetype", slug(label.en), label, fromYgoprodeck(url), prints);
    }
  }
  groups.push(...facets.list());

  // Liens : Yugipedia nomme des pages, une page est une carte.
  const byTitle = new Map<string, string>();
  for (const [passcode, card] of wikiCards) {
    if (card.title && printsOf.has(passcode)) byTitle.set(card.title, passcode);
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
  const pages = wikiCards.flatMap(([passcode, card]) =>
    card.title && printsOf.has(passcode)
      ? [{ passcode, card, proof: fromWiki(card.title, card.observed) }]
      : [],
  );
  for (const { passcode, card, proof } of pages) {
    for (const title of card.materials ?? []) {
      link(MATERIAL.kind, passcode, byTitle.get(title), proof);
    }
    for (const title of card.materialFor ?? []) {
      link(MATERIAL.kind, byTitle.get(title), passcode, proof);
    }
    for (const title of card.ritual ?? []) {
      // Le champ est rempli des deux côtés : le monstre rituel est invoqué.
      const other = byTitle.get(title);
      const isSpell = facts[passcode]?.frame === "spell";
      const [monster, spell] = isSpell ? [other, passcode] : [passcode, other];
      link(RITUAL.kind, monster, spell, proof);
    }
  }
  for (const { passcode, card, proof } of pages) {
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

export function loadYugiohRelations(): CardRelations | null {
  const ledger = loadYgoprodeckLedger();
  const db = getLocalPrintsIndex(YUGIOH_PACK_ID).ensure();
  if (!ledger?.cards || !db) return null;
  const catalogue = db
    .prepare(
      "SELECT print_key AS printKey, lang, full_name AS fullName FROM print_titles ORDER BY print_key, lang",
    )
    .all() as CataloguePrint[];
  return catalogue.length
    ? buildYugiohRelations({ ledger, wiki: readYugipedia(), catalogue })
    : null;
}
