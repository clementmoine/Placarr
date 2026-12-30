/**
 * Liens entre cartes Dragon Ball Super Fusion World (ADR-060).
 *
 * Tout vient de la fiche Bandai de chaque numéro (`facts.json`) : le numéro
 * fait la carte (`FB01-045` et `FB01-045_p1` ont la même fiche), le nom d'un
 * Leader ou d'une carte Combat est celui du personnage, et le texte cite les
 * autres par ce même nom (`<Son Goku>`).
 *
 * Les decks officiels ne disent pas combien d'exemplaires ils prennent : le
 * contrat demande ce nombre, ils restent dehors.
 */
import { readJsonFileIfExists } from "@/lib/fs/jsonFile";
import { dataPackPath } from "@/providers/shared/catalogCorpus";
import { slugify } from "@/lib/routing/slugs";
import { decodeHtmlLine } from "@/lib/text/html";
import {
  readSealedDecks,
  withSealedDecks,
} from "@/providers/shared/cardCatalogue/relationPrints";
import { createRelationGroups } from "@/providers/shared/cardCatalogue/relationGroups";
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
  DBS_FW_PACK_ID,
  loadDbsFwIndex,
  type DbsFwPrintRow,
  type DbsFwTitleRow,
} from "./indexStore";
import { dbsFwCardDetailUrl, type DbsFwCardDetail } from "./parse/cardDetail";

const FACETS = [
  { kind: "color", label: { fr: "Couleur", en: "Color" } },
  { kind: "type", label: { fr: "Type", en: "Type" } },
  { kind: "trait", label: { fr: "Origine", en: "Special trait" } },
] as const;

const CITES = {
  kind: "cites",
  label: { fr: "Cite", en: "Names" },
  reverseLabel: { fr: "Citée par", en: "Named by" },
};

/** Le site n'existe pas en français ; seuls ces mots de règle sont traduits. */
const FRENCH: Record<string, string> = {
  Red: "Rouge",
  Blue: "Bleu",
  Green: "Vert",
  Yellow: "Jaune",
  Black: "Noir",
  BATTLE: "Combat",
  LEADER: "Leader",
  EXTRA: "Extra",
  "ENERGY MARKER": "Marqueur d'énergie",
};
const CHARACTER_TYPES = new Set(["BATTLE", "LEADER"]);

const slashList = (value: string | null | undefined) =>
  decodeHtmlLine(value ?? "")
    .split("/")
    .map((part) => part.replace(/\s*:\s*/, ": ").trim())
    .filter(Boolean);

const rulesLabel = (word: string): LocalizedText =>
  FRENCH[word] ? { fr: FRENCH[word], en: word } : { en: word };

export type DbsFwRelationsInput = {
  prints: readonly DbsFwPrintRow[];
  titles: readonly DbsFwTitleRow[];
  facts: { capturedAt: string; cards: Record<string, DbsFwCardDetail> };
};

export function buildDbsFwRelations({
  prints,
  titles,
  facts,
}: DbsFwRelationsInput): CardRelations {
  const titleOf = new Map<string, string>();
  for (const { printKey, lang, fullName } of titles) {
    if (lang === "en" || !titleOf.has(printKey)) {
      titleOf.set(printKey, fullName);
    }
  }
  const groups = createRelationGroups();
  /** Fiche de chaque carte, sous sa clé de groupe. */
  const cards = new Map<
    string,
    { detail: DbsFwCardDetail; proof: RelationProof; characters: Set<string> }
  >();
  /** Cartes sans personnage (`Potara`), citées par leur nom. */
  const cardsByName = new Map<string, Set<string>>();

  for (const print of prints) {
    const number = `${print.setCode}-${print.number}`;
    const key = number.toLowerCase();
    const detail = facts.cards[number.toUpperCase()];
    // Une fiche en japonais ne rejoint les autres que par le nom du catalogue.
    const japanese = detail?.lang === "ja";
    const name = decodeHtmlLine(
      (japanese ? null : detail?.name) ??
        titleOf.get(print.printKey) ??
        number.toUpperCase(),
    );
    const proof: RelationProof = {
      provider: "dbsfw",
      basis: "source",
      observedAt: facts.capturedAt,
      confidence: 0.95,
      url: dbsFwCardDetailUrl(number.toUpperCase(), japanese ? "jp" : "en"),
    };
    const join = (kind: string, groupKey: string, label: LocalizedText) =>
      groups.join({ kind, key: groupKey, label }, print.printKey, proof);

    join(CARD_GROUP, key, { en: name });
    if (!detail) continue;
    const characters = CHARACTER_TYPES.has(detail.cardType ?? "")
      ? slashList(japanese ? name : detail.name)
      : [];
    for (const character of characters) {
      join(CHARACTER_GROUP, slugify(character), { en: character });
    }
    for (const color of slashList(detail.color)) {
      join("color", slugify(color), rulesLabel(color));
    }
    if (detail.cardType && FRENCH[detail.cardType]) {
      join("type", slugify(detail.cardType), rulesLabel(detail.cardType));
    }
    const traits = japanese ? [] : detail.specialTraits.flatMap(slashList);
    for (const trait of new Set(traits)) {
      // La page glisse ses avis d'errata sous les traits.
      if (/\berrata\b/i.test(trait)) continue;
      join("trait", slugify(trait), { en: trait });
    }
    cards.set(key, {
      detail,
      proof,
      characters: new Set(characters.map(slugify)),
    });
    if (!characters.length) {
      const slug = slugify(name);
      cardsByName.set(slug, (cardsByName.get(slug) ?? new Set()).add(key));
    }
  }

  const links = new Map<string, RelationLink>();
  for (const [key, { detail, proof, characters }] of cards) {
    const text = decodeHtmlLine(detail.skills.join(" "));
    for (const [, cited] of text.matchAll(/<([^<>]{2,60})>/g)) {
      for (const slug of slashList(cited).map(slugify)) {
        const character: RelationRef = { kind: CHARACTER_GROUP, key: slug };
        const targets = groups.has(character)
          ? [character]
          : [...(cardsByName.get(slug) ?? [])].map((card) => ({
              kind: CARD_GROUP,
              key: card,
            }));
        for (const to of targets) {
          if (to.key === key || characters.has(to.key)) continue;
          links.set(`${key}|${to.kind}|${to.key}`, {
            from: { kind: CARD_GROUP, key },
            to,
            kind: CITES.kind,
            proof,
          });
        }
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

/** Lit ce que la Sync vient d'écrire : catalogue et fiches Bandai. */
export function loadDbsFwRelations(): CardRelations | null {
  const index = loadDbsFwIndex();
  const facts = readJsonFileIfExists<DbsFwRelationsInput["facts"]>(
    dataPackPath(DBS_FW_PACK_ID, "facts.json"),
  );
  if (!index?.prints.length || !facts?.cards) return null;
  return withSealedDecks(buildDbsFwRelations({ ...index, facts }), {
    provider: "dbsfw",
    observed: facts.capturedAt,
    decks: readSealedDecks(DBS_FW_PACK_ID),
    pageOf: (deck) => `https://fw.dbscards.fr/products/decks/${deck.slug}`,
  });
}
