/**
 * Tuiles pkmcards.fr → sets source du crosswalk partagé (ADR-029).
 *
 * Le slug d'une tuile est `abbr-lang-num-<série>-<nom>` : l'abréviation seule
 * ne suffit pas (`sv` = Vainqueurs Suprêmes **et** promos Écarlate et Violet),
 * on regroupe donc par abréviation + libellé de série tiré du slug. Le
 * rattachement au set catalogue se fait ensuite par le contenu (numéro +
 * titre), jamais par l'abréviation.
 */
import { PKMCARDS_CARD_SITE } from "@/providers/shared/tcgcards/scrapeList";
import type { DbscardsIndexEntry } from "@/providers/shared/tcgcards/list";
import type {
  CrosswalkSourceCard,
  CrosswalkSourceSet,
} from "@/providers/shared/setCrosswalk/learnSetCrosswalk";

import { parsePkmcardsPokemonSlug } from "../faces";
import { foldCompatMarks } from "@/lib/text/fold";

/** Même forme que les slugs du site : sans accents, apostrophes ni points. */
function slugify(raw: string): string {
  return foldCompatMarks(raw)
    .toLowerCase()
    .replace(/['’.]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const SLUG_HEAD = /^[a-z0-9]+-[a-z-]+?-\d+[a-z]*-(.+)$/i;

/** Libellé de série d'une tuile (`platine-vainqueurs-supremes`), sinon `null`. */
export function pkmcardsTileSeriesLabel(
  slug: string,
  name: string,
): string | null {
  if (!parsePkmcardsPokemonSlug(slug)) return null;
  const rest = SLUG_HEAD.exec(slug.trim().toLowerCase())?.[1];
  if (!rest) return null;
  const tail = slugify(name);
  if (!tail) return null;
  if (rest.endsWith(`-${tail}`)) return rest.slice(0, -tail.length - 1) || null;
  return null;
}

type Tile = Pick<DbscardsIndexEntry, "slug" | "name">;

function tileUrl(slug: string): string {
  return `${PKMCARDS_CARD_SITE.origin}/cards/${slug}`;
}

/**
 * Regroupe les tuiles d'une langue par (abréviation, série). Une tuile dont
 * le nom ne se retrouve pas en fin de slug (`… (Reverse Holo)`) rejoint la
 * série la plus longue de son abréviation qui préfixe son slug.
 */
export function pkmcardsCrosswalkSourceSets(
  tiles: readonly Tile[],
  lang: string,
): CrosswalkSourceSet[] {
  const wanted = lang.trim().toLowerCase();
  const parsed = tiles.flatMap((tile) => {
    const slug = tile.slug?.trim();
    const ref = slug ? parsePkmcardsPokemonSlug(slug) : null;
    if (!slug || !ref || ref.lang !== wanted || !tile.name?.trim()) return [];
    const rest = SLUG_HEAD.exec(slug.toLowerCase())?.[1] ?? "";
    return [
      {
        slug,
        name: tile.name.trim(),
        abbr: ref.setAbbr,
        number: ref.number,
        rest,
        label: pkmcardsTileSeriesLabel(slug, tile.name),
      },
    ];
  });

  const labelsByAbbr = new Map<string, Set<string>>();
  for (const tile of parsed) {
    if (!tile.label) continue;
    const labels = labelsByAbbr.get(tile.abbr) ?? new Set<string>();
    labels.add(tile.label);
    labelsByAbbr.set(tile.abbr, labels);
  }

  const groups = new Map<
    string,
    CrosswalkSourceSet & { cards: CrosswalkSourceCard[] }
  >();
  for (const tile of parsed) {
    const label =
      tile.label ??
      [...(labelsByAbbr.get(tile.abbr) ?? [])]
        .filter((candidate) => tile.rest.startsWith(`${candidate}-`))
        .sort((a, b) => b.length - a.length)[0] ??
      null;
    const code = label ? `${tile.abbr}|${label}` : tile.abbr;
    const group = groups.get(code) ?? {
      code,
      name: label,
      aliases: [tile.abbr],
      url: tileUrl(tile.slug),
      cards: [],
    };
    group.cards.push({
      number: tile.number,
      title: tile.name,
      key: tile.slug,
      url: tileUrl(tile.slug),
    });
    groups.set(code, group);
  }
  return [...groups.values()].sort((a, b) => a.code.localeCompare(b.code));
}
