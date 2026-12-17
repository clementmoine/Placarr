/**
 * Aides pures de l'audit des écarts de foil Pokémon — « l'amont a ajouté X,
 * il manque sa correspondance ». Aucune lecture de dump ici.
 */

/** Foiled Live leaves that need a `SHARED_BY_FOIL` motif map for WebGL. */
export function liveLeavesMissingSharedMotifs(input: {
  foilNames: readonly string[];
  hasShared: (name: string) => boolean;
  skip?: ReadonlySet<string>;
}): string[] {
  const skip = input.skip ?? new Set(["NonFoil"]);
  const need = input.foilNames.filter((n) => !skip.has(n));
  return need.filter((n) => !input.hasShared(n)).sort();
}

/** Dump `.frag` stems not yet in `POKEMON_FOIL_NAMES`. */
export function extraLiveFragStems(
  dumpFrags: readonly string[],
  foilNames: readonly string[],
): string[] {
  const known = new Set(foilNames);
  return [...dumpFrags].filter((f) => !known.has(f)).sort();
}
