/** Mises en page que la Sync détoure elle-même (`curated/generated-foils.json`). */
import { createHash } from "node:crypto";

import { POKEMON_PACK_ID } from "@/providers/pokemon/paths";
import {
  cardSubjects,
  type SubjectOptions,
} from "@/providers/shared/cardFoilMask/cardSubjects";
import {
  type Ellipse,
  type MaskLayout,
  type PixelBox,
  SUBJECT_CHECK,
} from "@/providers/shared/cardFoilMask/foilMask";
import { SUBJECT_MODEL } from "@/providers/shared/cardFoilMask/subjectModel";

import type { TcgdexCardFact } from "../../cardFacts";
import generatedFoils from "../../curated/generated-foils.json";
import { setOfCard } from "./communitySources";

/** Mise en page d'une époque ; ce qui y reste mat dépend de la carte. */
export type EraLayout = Omit<MaskLayout, "matte"> & {
  banner?: { basic: PixelBox; evolved: PixelBox };
  badge?: Ellipse;
  portrait?: { names: string; zone: Ellipse };
};

type Era = EraLayout & {
  sets: readonly string[];
  /** Raretés TCGdex concernées ; `*` pour toute la série. */
  rarities?: readonly string[];
  cards?: readonly string[];
};

const ERAS = generatedFoils.eras as unknown as readonly Era[];

type FoilCard = Pick<
  TcgdexCardFact,
  "id" | "name" | "stage" | "category" | "rarity"
>;

export const isEvolved = ({ stage }: Pick<FoilCard, "stage">): boolean =>
  /^stage/i.test(stage ?? "");

/** Une carte citée passe avant la rareté de sa série. */
function eraOf({ id, rarity }: Pick<FoilCard, "id" | "rarity">): Era | null {
  const eras = ERAS.filter(({ sets }) => sets.includes(setOfCard(id)));
  return (
    eras.find(({ cards }) => cards?.includes(id)) ??
    eras.find(
      ({ rarities }) =>
        rarities?.includes("*") || (!!rarity && rarities?.includes(rarity)),
    ) ??
    null
  );
}

/** Holo dont le fond brille, dans une série que personne n'a masquée. */
export function isGeneratedHolo(card: FoilCard): boolean {
  return card.category === "Pokemon" && eraOf(card) !== null;
}

const REVIEWED = new Set<string>(generatedFoils.reviewed);

/** Le détourage d'une carte : modèle, contrôle, et relecture à l'œil. */
export const subjectMethod = (cardId: string): string =>
  JSON.stringify([SUBJECT_MODEL.version, SUBJECT_CHECK, REVIEWED.has(cardId)]);

/** Change avec le détourage ou la mise en page : la Sync refait le masque. */
export const generatedMethod = (
  card: FoilCard,
  era: EraLayout | null = eraOf(card),
): string =>
  createHash("md5")
    .update(JSON.stringify([subjectMethod(card.id), era]))
    .digest("hex")
    .slice(0, 12);

/** Ce qui brille sur cette carte-là, étiquette, pastille et portrait compris. */
export function layoutOfCard(
  card: Pick<FoilCard, "id" | "name" | "stage" | "rarity">,
  era: EraLayout = eraOf(card)!,
): MaskLayout {
  const evolved = isEvolved(card);
  const { zone, window, depicts, frame, banner, badge, portrait } = era;
  const label = evolved ? banner?.evolved : banner?.basic;
  return {
    zone,
    window,
    depicts,
    frame,
    matte: {
      boxes: label ? [label] : [],
      ellipses: [
        // Là où le Pokémon brille, une carte de base porte la pastille aussi.
        ...(badge && (evolved || zone === "subject") ? [badge] : []),
        ...(portrait && new RegExp(portrait.names).test(card.name)
          ? [portrait.zone]
          : []),
      ],
    },
  };
}

export const pokemonSubjects = (opts: SubjectOptions = {}) =>
  cardSubjects({ ...opts, packId: POKEMON_PACK_ID, reviewed: REVIEWED });
