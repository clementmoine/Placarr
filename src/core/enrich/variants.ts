/**
 * Variants of an object, per copy.
 *
 * A variant is the *same object printed or packaged differently*: a foil card,
 * a reverse holo, eventually a cartridge without its box. It is a property of
 * the copy you own, not of the catalogue entry — recording it on the metadata
 * would claim every copy is foil, and giving it its own metadata entry would
 * produce two records for one card and double every count, price and gallery.
 *
 * That is the line this module holds:
 *
 * - a different **model / edition / printing** is a different object → identity
 *   (`Metadata`, `Item.printKey`), chosen when the item is added;
 * - a different **finish** is the same object → `Item.variant`.
 *
 * The available options are asked of the provider that owns the print (see
 * `lookupPrintCandidate`), never persisted: what a print exists as belongs to
 * the provider, and a stored copy would drift as sets get corrected. Core only
 * carries the values — the vocabulary stays the provider's, `None`/`Silver` for
 * Lorcana, `reverse`/`holo` for Pokémon, `nonfoil`/`etched` for Magic.
 */

/** Fold to a comparable form so two spellings of one finish are one option. */
function key(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * The offered options, in the order the provider declared them, deduplicated
 * case-insensitively and stripped of blanks.
 */
export function normalizeVariantOptions(
  options: readonly (string | null | undefined)[] | null | undefined,
): string[] {
  if (!options?.length) return [];

  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const option of options) {
    const value = option?.trim();
    if (!value) continue;
    if (seen.has(key(value))) continue;
    seen.add(key(value));
    normalized.push(value);
  }
  return normalized;
}

/**
 * Whether a copy may carry a variant at all. One option is not a choice — a
 * card that only exists in foil says nothing about the copy, so the UI should
 * neither ask nor record it.
 */
export function offersVariantChoice(
  options: readonly (string | null | undefined)[] | null | undefined,
): boolean {
  return normalizeVariantOptions(options).length > 1;
}

/**
 * Keep a stored variant only while it is still offered, and answer with the
 * declared spelling. Returns `null` rather than guessing a replacement: quietly
 * relabelling someone's copy is worse than showing no variant at all.
 */
export function resolveStoredVariant(
  variant: string | null | undefined,
  options: readonly (string | null | undefined)[] | null | undefined,
): string | null {
  const stored = variant?.trim();
  if (!stored) return null;
  return (
    normalizeVariantOptions(options).find(
      (option) => key(option) === key(stored),
    ) ?? null
  );
}

/**
 * Publisher spellings that mean "no foil treatment" when the provider has not
 * supplied `plainFinishes`. Prefer `plainFinishes` when the print lookup is
 * available — only the provider knows that Lorcana's `None` is plain while
 * every other finish is foil-priced.
 */
const FALLBACK_PLAIN_FINISH_KEYS = new Set([
  "none",
  "nonfoil",
  "normal",
  "non-foil",
  "sealed",
]);

/**
 * Finishes a copy with **no** stored variant should count as owning.
 *
 * Blank `Item.variant` is common on older adds (before the finish picker).
 * Pricing already treats blank as non-foil; master-set ownership must do the
 * same — otherwise a shelf full of unset copies shows 0 % against `None` /
 * `Silver` rows.
 *
 * - 0 finishes → nothing to map (caller keeps `printKey|`)
 * - 1 finish → that finish (no choice was ever offered)
 * - several → only the plain ones (`plainFinishes`, else common spellings)
 */
export function finishesOwnedByBlankVariant(
  finishes: readonly (string | null | undefined)[] | null | undefined,
  plainFinishes?: readonly (string | null | undefined)[] | null,
): string[] {
  const options = normalizeVariantOptions(finishes);
  if (options.length === 0) return [];
  if (options.length === 1) return [options[0]!];

  const plain = normalizeVariantOptions(plainFinishes);
  if (plain.length > 0) {
    const plainKeys = new Set(plain.map(key));
    return options.filter((option) => plainKeys.has(key(option)));
  }
  return options.filter((option) =>
    FALLBACK_PLAIN_FINISH_KEYS.has(key(option)),
  );
}

/**
 * Whether this copy's finish should read the market `foil` bucket (vs `new`).
 * Blank / unknown finish → non-foil market (honest default for unset copies).
 */
export function variantUsesFoilMarketPrice(
  variant: string | null | undefined,
  plainFinishes?: readonly (string | null | undefined)[] | null,
): boolean {
  const stored = variant?.trim();
  if (!stored) return false;

  const plain = normalizeVariantOptions(plainFinishes);
  if (plain.length > 0) {
    return !plain.some((option) => key(option) === key(stored));
  }

  return !FALLBACK_PLAIN_FINISH_KEYS.has(key(stored));
}

/**
 * One picker row per print×finish so the add modal can show finish tags and
 * add in a single click (no second “which foil?” step).
 */
export type PrintFinishRow<T> = T & {
  finish: string | null;
  rowKey: string;
};

export function expandPrintCandidatesByFinish<
  T extends {
    printKey: string;
    language?: string | null;
    setCode?: string | null;
    finishes?: readonly (string | null | undefined)[] | null;
  },
>(candidates: readonly T[]): PrintFinishRow<T>[] {
  const rows: PrintFinishRow<T>[] = [];
  for (const candidate of candidates) {
    const finishes = normalizeVariantOptions(candidate.finishes);
    const set = (candidate.setCode ?? "").trim().toLowerCase();
    const lang = candidate.language ?? "";
    if (finishes.length === 0) {
      rows.push({
        ...candidate,
        finish: null,
        rowKey: set
          ? `${candidate.printKey}||${lang}|${set}`
          : `${candidate.printKey}||${lang}`,
      });
      continue;
    }
    for (const finish of finishes) {
      rows.push({
        ...candidate,
        finish,
        rowKey: set
          ? `${candidate.printKey}|${finish}|${lang}|${set}`
          : `${candidate.printKey}|${finish}|${lang}`,
      });
    }
  }
  return rows;
}
