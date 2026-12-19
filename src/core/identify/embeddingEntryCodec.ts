/**
 * Forme compacte d'une entrée d'index visuel (cartes, produits) : sur disque,
 * `art` (le seul nom de fichier) remplace `artRel` quand le chemin est le
 * chemin standard de l'entrée ; un chemin hors norme reste entier. Chaque
 * index déclare ses champs d'identité, dans l'ordre du disque, et son chemin
 * standard.
 */

type Identity<Field extends string> = { [K in Field]: string };

export type EmbeddingEntry<Field extends string> = Identity<Field> & {
  artRel: string;
  /** Row index into the Float32 matrix. */
  row: number;
  /** Face file fingerprint the vector was computed from. */
  fp?: string;
};

export type EmbeddingEntryWire<Field extends string> = Identity<Field> & {
  row: number;
  art?: string;
  artRel?: string;
  fp?: string;
};

function cleanPath(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/\\/g, "/") : "";
}

export function embeddingEntryCodec<Field extends string>(spec: {
  /** Champs d'identité, dans l'ordre où ils sont écrits sur disque. */
  fields: readonly Field[];
  standardArtRel: (identity: Identity<Field>, artFile: string) => string;
}) {
  const identityOf = (raw: Partial<Record<Field, unknown>>) => {
    const identity = {} as Identity<Field>;
    for (const field of spec.fields) {
      const value = raw[field];
      const text = typeof value === "string" ? value.trim() : "";
      if (!text) return null;
      identity[field] = text;
    }
    return identity;
  };

  const expand = (
    raw: EmbeddingEntryWire<Field> | EmbeddingEntry<Field>,
  ): EmbeddingEntry<Field> | null => {
    const identity = identityOf(raw as Partial<Record<Field, unknown>>);
    if (!identity) return null;
    if (
      typeof raw.row !== "number" ||
      !Number.isFinite(raw.row) ||
      raw.row < 0
    ) {
      return null;
    }
    const wire = raw as EmbeddingEntryWire<Field>;
    let artRel = cleanPath(wire.artRel);
    if (!artRel) {
      const art = cleanPath(wire.art);
      if (!art || art.includes("/")) return null;
      artRel = spec.standardArtRel(identity, art);
    }
    const entry = {
      ...identity,
      artRel,
      row: Math.floor(raw.row),
    } as EmbeddingEntry<Field>;
    if (typeof wire.fp === "string" && wire.fp.trim()) {
      entry.fp = wire.fp.trim();
    }
    return entry;
  };

  const compact = (entry: EmbeddingEntry<Field>): EmbeddingEntryWire<Field> => {
    const artFile = entry.artRel.split(/[/\\]/).pop() ?? "";
    const identity = {} as Identity<Field>;
    for (const field of spec.fields) identity[field] = entry[field];
    const standard = spec.standardArtRel(identity, artFile);
    const wire = { ...identity, row: entry.row } as EmbeddingEntryWire<Field>;
    if (artFile && entry.artRel.replace(/\\/g, "/") === standard) {
      wire.art = artFile;
    } else {
      wire.artRel = entry.artRel;
    }
    if (entry.fp) wire.fp = entry.fp;
    return wire;
  };

  return { expand, compact };
}
