/**
 * Outils communs aux `cardRelations.ts` (ADR-060) : réunir des tirages en
 * groupes, retrouver la traduction d'un mot.
 */
import type {
  LocalizedText,
  RelationGroup,
  RelationProof,
  RelationRef,
} from "@/types/cardRelations";

export type RelationGroups = {
  /** Ajoute un ou des tirages à un groupe ; clé vide = ignoré. */
  join: (
    group: RelationRef & { label: LocalizedText },
    prints: string | readonly string[],
    proof: RelationProof,
  ) => void;
  /** Un groupe de cette sorte et de cette clé existe-t-il ? */
  has: (ref: RelationRef) => boolean;
  list: () => RelationGroup[];
};

/**
 * Deux preuves différentes d'un même groupe restent deux déclarations. Le
 * premier libellé donné pour une preuve est gardé.
 */
export function createRelationGroups(): RelationGroups {
  const groups = new Map<
    string,
    Omit<RelationGroup, "prints"> & { prints: Set<string> }
  >();
  const refs = new Set<string>();
  const refId = (ref: RelationRef) => JSON.stringify([ref.kind, ref.key]);
  return {
    join({ kind, key, label }, prints, proof) {
      const added = typeof prints === "string" ? [prints] : prints;
      if (!key || !added.length) return;
      const id = JSON.stringify([
        kind,
        key,
        proof.provider,
        proof.basis,
        proof.observedAt,
        proof.confidence,
        proof.url,
      ]);
      let group = groups.get(id);
      if (!group) {
        group = { kind, key, label, proof, prints: new Set() };
        groups.set(id, group);
        refs.add(refId(group));
      }
      for (const print of added) group.prints.add(print);
    },
    has: (ref) => refs.has(refId(ref)),
    list: () =>
      [...groups.values()].map((group) => ({
        ...group,
        prints: [...group.prints],
      })),
  };
}

/** Traduction la plus fréquente de chaque mot, lue sur des listes jumelles. */
export function createGlossary() {
  const votes = new Map<string, Map<string, number>>();
  return {
    add(source: readonly string[], target: readonly string[]): void {
      // Listes de tailles différentes : on ne sait plus qui traduit quoi.
      if (source.length !== target.length) return;
      source.forEach((word, index) => {
        const row = votes.get(word) ?? new Map<string, number>();
        const translated = target[index]!;
        row.set(translated, (row.get(translated) ?? 0) + 1);
        votes.set(word, row);
      });
    },
    get(word: string): string | null {
      const best = [...(votes.get(word) ?? [])].sort((a, b) => b[1] - a[1])[0];
      return best?.[0] ?? null;
    },
  };
}
