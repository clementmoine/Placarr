import Fuse from "fuse.js/basic";

import { foldLatinDiacritics, normalizeApostrophes } from "./fold";

function suggestionKey(value: string): string {
  return normalizeApostrophes(value.trim()).normalize("NFKC").toLowerCase();
}

export function findFuzzySuggestions<T>(
  candidates: readonly T[],
  input: string,
  labelFor: (candidate: T) => string,
): T[] {
  const query = foldLatinDiacritics(suggestionKey(input));
  if (Array.from(query).length < 3) return [];

  const entries = candidates.map((candidate) => ({
    candidate,
    key: foldLatinDiacritics(suggestionKey(labelFor(candidate))),
  }));
  return new Fuse(entries, {
    keys: ["key"],
    ignoreLocation: true,
    threshold: 0.32,
  })
    .search(query)
    .map(({ item }) => item.candidate);
}

/** Reorders existing suggestions for display while preserving every candidate. */
export function rankSuggestions(
  suggestions: readonly string[],
  input: string,
): readonly string[] {
  const query = suggestionKey(input);
  if (!query || suggestions.length < 2) return suggestions;

  const exact: string[] = [];
  const remaining: Array<{ label: string }> = [];
  for (const label of suggestions) {
    const key = suggestionKey(label);
    if (key === query) exact.push(label);
    else remaining.push({ label });
  }

  const matches = findFuzzySuggestions(remaining, query, ({ label }) => label);
  const matched = new Set(matches);
  return [
    ...exact,
    ...matches.map(({ label }) => label),
    ...remaining.flatMap((entry) => (matched.has(entry) ? [] : [entry.label])),
  ];
}
