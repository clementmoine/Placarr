/**
 * Clone lists Retool (`unexpectedpanda/retool-clonelists-metadata`, BSD-3) :
 * groupes, faits main, des noms No-Intro d'un même jeu selon les régions
 * (« Petz - Horsez 2 » ↔ « Pippa Funnell 2 - Farm Adventures »).
 *
 * Seuls les noms courts sont retenus (nom No-Intro sans les parenthèses de
 * région / langue) ; les motifs `regex`, compilations et supersets ne disent
 * pas « même jeu » et sont ignorés.
 */
export type RetoolCloneGroup = {
  group: string;
  titles: string[];
};

type RetoolTitle = { searchTerm?: unknown; nameType?: unknown };
type RetoolVariant = { group?: unknown; titles?: unknown };

/** Nom de système No-Intro d'une clone list (« … (No-Intro) » retiré). */
export function retoolCloneListSystemName(
  description: string | null | undefined,
): string | null {
  const name = description?.replace(/\s*\(No-Intro\)\s*$/i, "").trim();
  return name || null;
}

export function parseRetoolCloneList(json: string): {
  system: string | null;
  groups: RetoolCloneGroup[];
} {
  let parsed: {
    description?: { name?: unknown };
    variants?: unknown;
  };
  try {
    parsed = JSON.parse(json);
  } catch {
    return { system: null, groups: [] };
  }
  const system = retoolCloneListSystemName(
    typeof parsed.description?.name === "string"
      ? parsed.description.name
      : null,
  );
  const variants = Array.isArray(parsed.variants)
    ? (parsed.variants as RetoolVariant[])
    : [];
  const groups: RetoolCloneGroup[] = [];
  for (const variant of variants) {
    if (typeof variant.group !== "string" || !variant.group.trim()) continue;
    const titles = new Set<string>([variant.group.trim()]);
    for (const title of Array.isArray(variant.titles)
      ? (variant.titles as RetoolTitle[])
      : []) {
      if (typeof title.searchTerm !== "string") continue;
      if (title.nameType != null && title.nameType !== "short") continue;
      const term = title.searchTerm.trim();
      if (term) titles.add(term);
    }
    if (titles.size > 1) {
      groups.push({ group: variant.group.trim(), titles: [...titles] });
    }
  }
  return { system, groups };
}
