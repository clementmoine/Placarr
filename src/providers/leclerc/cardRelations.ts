/**
 * Liens entre cartes E.Leclerc (ADR-060).
 *
 * Aucune réédition ni aucun lien publié : reste le **personnage**, toujours
 * **déduit**. Les checklists mêlent personnages, véhicules et cartes de pouvoir
 * sans les typer ; un nom n'est donc retenu que s'il revient sur plusieurs
 * cartes de la même licence et ne désigne pas un objet, un lieu ou un groupe.
 */
import { statSync } from "node:fs";

import { packSyncedSourcePath } from "@/lib/packPaths";
import { decodeHtmlLine } from "@/lib/text/html";
import {
  nameKey,
  readCataloguePrints,
  relatePrints,
  type CataloguePrint,
  type RelatedCharacter,
} from "@/providers/shared/cardCatalogue/relationPrints";
import type { CardRelations } from "@/types/cardRelations";

import {
  LECLERC_ACTIVE_OPS,
  type LeclercFamilyId,
  type LeclercOpSpec,
} from "./pack";

/** Noms répétés des checklists qui ne sont pas des personnages. */
const NOT_CHARACTERS = new Set([
  "avengers",
  "avnegers",
  "chasseur-tie",
  "etoile-de-la-mort",
  "eternels",
  "faucon-millenium",
  "gant-de-l-infini",
  "mjolnir",
  "smash",
  "x-wing",
]);
/** « Rocket & Groot », « Anna et Elsa », « HULK , CORPS THOR ». */
const SEVERAL = /\s*(?:&|,|\bet\b)\s*/i;
/** « + 2 Courage », « Courage +5 », « J 15/18 » : cartes de jeu. */
const PLAY_CARD = /^(?:[\d-]*(?:courage|intelligence|puissance)|j-\d)/;

const plainName = (title: string) =>
  decodeHtmlLine(title)
    .replace(/^Fixeez\s*—\s*/, "")
    // « SPIDER - MAN » : trait d'union espacé à la saisie.
    .replace(/\s+-\s+/g, "-")
    // « Groot 2 » : deuxième carte du personnage. « 2099 » fait partie du nom.
    .replace(/\s+\d$/, "")
    .replace(/\bracoon\b/i, "Raccoon")
    .trim();

function characterKey(title: string): string {
  const key = nameKey(plainName(title)).replace(/^(?:les?|la|l)-/, "");
  return PLAY_CARD.test(key) || NOT_CHARACTERS.has(key) ? "" : key;
}

export function buildLeclercRelations({
  op,
  prints,
  family,
  observed,
}: {
  op: Pick<LeclercOpSpec, "providerId" | "family">;
  prints: readonly CataloguePrint[];
  /** Tirages de toutes les opérations de la licence, celle-ci comprise. */
  family: readonly CataloguePrint[];
  observed: string;
}): CardRelations {
  const names = new Map<string, { label: string; cards: Set<string> }>();
  for (const { printKey, titles } of family) {
    const title = titles.fr ?? titles.en;
    const key = title && !SEVERAL.test(title) ? characterKey(title) : "";
    if (!key) continue;
    const label = plainName(title!);
    const known = names.get(key) ?? { label, cards: new Set<string>() };
    // « Black Panther » plutôt que « BLACK PANTHER ».
    if (known.label === known.label.toUpperCase()) known.label = label;
    names.set(key, known);
    known.cards.add(printKey);
  }
  const person = (name: string): RelatedCharacter[] => {
    const key = characterKey(name);
    const known = names.get(key);
    return known && known.cards.size > 1
      ? [
          {
            key: `leclerc-${op.family}-${key}`,
            label: { fr: known.label },
            basis: "deduced",
            confidence: 0.75,
          },
        ]
      : [];
  };
  return relatePrints({
    provider: op.providerId,
    prints,
    describe: (print) => {
      if (!print.sourceUrl) return null;
      const title = print.titles.fr ?? print.titles.en ?? "";
      const parts = plainName(title).split(SEVERAL);
      const found = parts.flatMap(person);
      return {
        page: { url: print.sourceUrl, observed },
        card: {
          key: `leclerc-${print.setCode}-${print.number}`,
          label: title
            ? { fr: decodeHtmlLine(title) }
            : { fr: `N° ${print.number.toUpperCase()}` },
        },
        // Un nom inconnu dans le lot (« Bras Hulk ») : on ne relie rien.
        characters:
          found.length === parts.length
            ? [...new Map(found.map((one) => [one.key, one])).values()]
            : [],
      };
    },
  });
}

const familyPrints = (family: LeclercFamilyId) =>
  LECLERC_ACTIVE_OPS.filter((op) => op.family === family).flatMap((op) =>
    readCataloguePrints(op.packId),
  );

export function loadLeclercRelations(op: LeclercOpSpec): CardRelations | null {
  const prints = readCataloguePrints(op.packId);
  // La checklist ne porte pas de date : celle de sa dernière écriture en tient lieu.
  const checklist = statSync(
    packSyncedSourcePath("leclerc", `leclerc-${op.setCode}-checklist.json`),
    { throwIfNoEntry: false },
  );
  if (!prints.length || !checklist) return null;
  return buildLeclercRelations({
    op,
    prints,
    family: familyPrints(op.family),
    observed: checklist.mtime.toISOString(),
  });
}
