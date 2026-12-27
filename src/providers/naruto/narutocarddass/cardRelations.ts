/**
 * Liens entre cartes Naruto Carddass et CCG (ADR-060).
 *
 * - **Même carte** : le numéro imprimé (`忍-1`, `N-001`), quel que soit le
 *   produit. `NI-001` et `N-001` restent deux cartes : rien n'atteste le
 *   contraire. Le préfixe `carddass-` évite de fondre un numéro avec celui
 *   d'une autre ligne du jeu `naruto`.
 * - **Personnage** : nom d'une carte ninja, client ou chevalier. Duos, formes
 *   (« (Enfant) ») et promos sans type imprimé : lien **déduit**.
 * - **Produit** : les sorties japonaises où 火の国庵 relève le numéro, à
 *   condition que le nom concorde.
 * - **Decks** : starters français, quantités relevées sur carddass.fr.
 */
import {
  nameCards,
  nameKey,
  readCataloguePrints,
  readSealedDecks,
  withSealedDecks,
  type CataloguePrint,
  type SealedDeck,
} from "@/providers/shared/cardCatalogue/relationPrints";
import { createRelationGroups } from "@/providers/shared/cardCatalogue/relationGroups";
import { createNarutoCharacters } from "@/providers/naruto/shared/characterNames";
import {
  CARD_GROUP,
  CHARACTER_GROUP,
  type CardRelations,
  type LocalizedText,
  type RelationProof,
} from "@/types/cardRelations";

import { NARUTO_PACK_ID, parseNarutoCollector } from "./identity";
import { ensureNarutoCcgIndex } from "./indexStore";
import { hinokunianPageUrl } from "./parse/hinokunian";
import {
  loadHinokunianFacts,
  type HinokunianFactsFile,
} from "./scrape/hinokunian";
import { readNarutoCarddassSyncedSourceIfPresent } from "./syncedSources";

const PROVIDER_ID = "narutocarddass";

const FACETS = [
  { kind: "type", label: { fr: "Type de carte", en: "Card type" } },
  {
    kind: "release",
    label: { fr: "Sortie japonaise", en: "Japanese release" },
  },
] as const;

const FAMILY_LABELS: Record<string, LocalizedText> = {
  ninja: { fr: "Ninja", en: "Ninja", ja: "忍" },
  jutsu: { fr: "Technique", en: "Jutsu", ja: "術" },
  mission: { fr: "Tactique", en: "Mission", ja: "作戦" },
  client: { fr: "Client", en: "Client", ja: "依頼人" },
  knight: { fr: "Chevalier", en: "Knight", ja: "騎士" },
};
/** Numéros promo dont le préfixe dit la famille : `PR-忍-1` est un ninja. */
const PROMO_FAMILIES: Record<string, string> = {
  prni: "ninja",
  opni: "ninja",
  prte: "jutsu",
  prta: "mission",
  prcl: "client",
  prki: "knight",
};
const CHARACTER_FAMILIES = new Set(["ninja", "client", "knight"]);
const PRINTED_PREFIXES: Record<string, string> = {
  忍: "ni",
  術: "te",
  作: "ta",
  依: "cl",
  騎: "ki",
  PR忍: "prni",
};

/** `ni0012-promo` → `ni0012` : le numéro sans son estampille de tirage. */
const printedNumber = (number: string) =>
  number
    .toLowerCase()
    .split("-")[0]!
    .replace(/^([a-z]+)0*(\d+)$/, (_, prefix: string, digits: string) => {
      return `${prefix}${digits.padStart(4, "0")}`;
    });

type Page = { url: string; observed: string };
export type NarutoCarddassPages = {
  /** Page de la checklist officielle d'un numéro, par série puis sans. */
  cards: ReadonlyMap<string, Page>;
  /** Relevés à page unique : tout le CCG américain, tout le Carddass. */
  ccg: Page | null;
  carddass: Page | null;
  fanset: Page | null;
};
/** Page d'où vient la liste : carddass.fr (copie Wayback), Coleka pour `s11`. */
const DECK_PAGES: Record<string, string> = {
  s11: "https://www.coleka.com/fr/cartes-de-collection/cartes-anime-manga/naruto-cartes-a-jouer-et-a-collectionner/deck-special-naruto-la-tempete-approche-rampage-tornado_r16963",
  s1: "https://web.archive.org/web/20071218164526/http://www.carddass.fr/naruto/catalogue_s1.htm",
  s2: "https://web.archive.org/web/20071209092906/http://www.carddass.fr/naruto/catalogue_s2.htm",
  s3: "https://web.archive.org/web/20071209092917/http://www.carddass.fr/naruto/catalogue_s3.htm",
  s4: "https://web.archive.org/web/20071210235850/http://www.carddass.fr/naruto/catalogue_s4.htm",
  s5: "https://web.archive.org/web/20081227043636/http://www.carddass.fr/naruto/liste_cartes_s5.htm",
};

export type NarutoCarddassRelationsInput = {
  observed: string;
  prints: readonly CataloguePrint[];
  pages: NarutoCarddassPages;
  hinokunian: HinokunianFactsFile | null;
  decks: readonly SealedDeck[];
};

const familyOf = (print: CataloguePrint) =>
  PROMO_FAMILIES[print.cardType ?? ""] ??
  parseNarutoCollector(print.number)?.family ??
  null;
const isCharacterCard = (print: CataloguePrint) =>
  CHARACTER_FAMILIES.has(familyOf(print) ?? "");

/** Les cartes du Carddass qui nomment un personnage, pour les lignes voisines. */
export function loadNarutoCarddassCharacterTitles(): CataloguePrint["titles"][] {
  return readCataloguePrints(NARUTO_PACK_ID, ensureNarutoCcgIndex())
    .filter(isCharacterCard)
    .map((print) => print.titles);
}

export function buildNarutoCarddassRelations({
  observed,
  prints,
  pages,
  hinokunian,
  decks,
}: NarutoCarddassRelationsInput): CardRelations {
  const releases = new Map<string, { path: string; label: string }[]>();
  const releaseNames = new Map<string, string | null>();
  for (const { path, label, cards } of hinokunian?.releases ?? []) {
    for (const { printed, name } of cards) {
      const [, prefix, digits] = /^(\D+?)-?(\d+)$/.exec(printed) ?? [];
      const latin = PRINTED_PREFIXES[prefix ?? ""];
      if (!latin) continue;
      const number = printedNumber(`${latin}${digits}`);
      releases.set(number, [...(releases.get(number) ?? []), { path, label }]);
      releaseNames.set(`${path}|${number}`, name);
    }
  }
  const proofOf = (
    page: Page,
    confidence: number,
    basis: RelationProof["basis"] = "source",
  ): RelationProof => ({
    provider: PROVIDER_ID,
    basis,
    observedAt: page.observed,
    confidence,
    url: page.url,
  });
  const pageOf = (print: CataloguePrint, number: string): Page | null => {
    const listed =
      pages.cards.get(`${print.setCode}|${number}`) ?? pages.cards.get(number);
    if (listed) return listed;
    if (print.sourceUrl) return { url: print.sourceUrl, observed };
    if (print.setCode === "fanset") return pages.fanset;
    const release = releases.get(number)?.[0];
    if (release && hinokunian) {
      return {
        url: hinokunianPageUrl(release.path),
        observed: hinokunian.capturedAt,
      };
    }
    return print.titles.ja ? pages.carddass : pages.ccg;
  };

  const characters = createNarutoCharacters(
    prints.filter(isCharacterCard).map((print) => print.titles),
  );
  // Le tirage sans estampille passe d'abord : c'est lui qui nomme la carte.
  const ordered = [...prints].sort(
    (a, b) =>
      Number(a.number.includes("-")) - Number(b.number.includes("-")) ||
      a.printKey.localeCompare(b.printKey),
  );
  const cardOf = nameCards(ordered, (print) => printedNumber(print.number));
  const groups = createRelationGroups();
  for (const print of ordered) {
    const number = printedNumber(print.number);
    const page = pageOf(print, number);
    if (!page) continue;
    const proof = proofOf(page, 0.95);
    const join = (
      kind: string,
      key: string,
      label: LocalizedText,
      why: RelationProof = proof,
    ) => groups.join({ kind, key, label }, print.printKey, why);

    const { key, label } = cardOf(print);
    join(CARD_GROUP, `carddass-${key}`, label);
    const family = familyOf(print);
    if (family && FAMILY_LABELS[family]) {
      join("type", family, FAMILY_LABELS[family]);
    }
    const people = isCharacterCard(print)
      ? characters.of(print.titles)
      : family === "promo"
        ? characters.named(print.titles)
        : [];
    for (const { key: name, label: names, basis, confidence } of people) {
      join(CHARACTER_GROUP, name, names, proofOf(page, confidence, basis));
    }
    if (!hinokunian || !print.titles.ja || /^s\d+$/.test(print.setCode)) {
      continue;
    }
    for (const { path, label: release } of releases.get(number) ?? []) {
      const name = releaseNames.get(`${path}|${number}`);
      if (nameKey(name) !== nameKey(print.titles.ja)) continue;
      join(
        "release",
        path.replace(/\.html$/, ""),
        { ja: release },
        proofOf(
          { url: hinokunianPageUrl(path), observed: hinokunian.capturedAt },
          0.9,
        ),
      );
    }
  }

  return withSealedDecks(
    { facets: FACETS, groups: groups.list() },
    {
      provider: PROVIDER_ID,
      observed,
      decks,
      // La série se lit sur les cartes : `setCode` manque sur les starters.
      pageOf: (deck) =>
        DECK_PAGES[
          /^naruto:([^-]+)-/.exec(
            deck.guaranteedPrints?.[0]?.printKey ?? "",
          )?.[1] ?? ""
        ],
    },
  );
}

type Ledger = {
  url?: string;
  source?: string;
  observed?: string;
  cards?: { number?: string; setCode?: string; url?: string }[];
};

const observedAt = (date: string | undefined, fallback: string) =>
  date && !Number.isNaN(Date.parse(date))
    ? new Date(date).toISOString()
    : fallback;

function readPages(observed: string): NarutoCarddassPages {
  const read = (file: string) =>
    readNarutoCarddassSyncedSourceIfPresent<Ledger>(file);
  const cards = new Map<string, Page>();
  for (const file of [
    "carddas-jp-cardlist.json",
    "bandaicg-en-cardlist.json",
  ]) {
    const ledger = read(file);
    for (const { number, setCode, url } of ledger?.cards ?? []) {
      if (!number || !url) continue;
      const page = { url, observed: observedAt(ledger?.observed, observed) };
      const key = printedNumber(number);
      cards.set(`${setCode}|${key}`, page);
      if (!cards.has(key)) cards.set(key, page);
    }
  }
  const single = (file: string): Page | null => {
    const ledger = read(file);
    const url = ledger?.url ?? ledger?.source;
    return url && /^https?:\/\//.test(url)
      ? { url, observed: observedAt(ledger?.observed, observed) }
      : null;
  };
  return {
    cards,
    ccg: single("narutocardgame-gg.json"),
    carddass: single("noihjp-carddass.json"),
    fanset: single("naruto-ccg-fansets-drive.json"),
  };
}

/** Lit ce que la Sync vient d'écrire : catalogue, relevés, produits. */
export function loadNarutoCarddassRelations(): CardRelations | null {
  const db = ensureNarutoCcgIndex();
  const prints = readCataloguePrints(NARUTO_PACK_ID, db);
  if (!db || !prints.length) return null;
  const { value } = (db
    .prepare("SELECT value FROM meta WHERE key = 'generatedAt'")
    .get() ?? {}) as { value?: string };
  if (!value) return null;
  return buildNarutoCarddassRelations({
    observed: value,
    prints,
    pages: readPages(value),
    hinokunian: loadHinokunianFacts(),
    decks: readSealedDecks(NARUTO_PACK_ID),
  });
}
