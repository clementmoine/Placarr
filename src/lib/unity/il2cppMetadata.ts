/**
 * Constantes nommées d'un client compilé en natif (IL2CPP), lues dans
 * `global-metadata.dat`.
 *
 * Le compilateur y garde la valeur par défaut de chaque champ `const`, avec
 * son nom et sa classe. Les nombres écrits au fil du code n'y sont pas : ils
 * ne vivent que dans `libil2cpp.so`.
 */

const MAGIC = 0xfab11baf;
/** Seule version relue : les sections y portent décalage, taille et nombre. */
const SUPPORTED_VERSION = 39;

/** Rang des sections dans l'en-tête. */
const SECTION = {
  strings: 2,
  fieldDefaults: 7,
  defaultData: 8,
  fields: 11,
  types: 19,
} as const;

type Section = { offset: number; count: number; stride: number };

/**
 * Les constantes flottantes de `typeName` (espace de noms compris), par nom de
 * champ. `null` : fichier illisible, version inconnue ou classe absente.
 * L'appelant ne doit demander que des champs `float` : le type d'un champ
 * n'est décrit que dans la bibliothèque native.
 */
export function il2cppFloatConstants(
  bytes: Uint8Array,
  typeName: string,
): Record<string, number> | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 8 || view.getUint32(0, true) !== MAGIC) return null;
  if (view.getInt32(4, true) !== SUPPORTED_VERSION) return null;

  const section = (rank: number): Section => {
    const at = 8 + rank * 12;
    const size = view.getInt32(at + 4, true);
    const count = view.getInt32(at + 8, true);
    return {
      offset: view.getInt32(at, true),
      count,
      stride: count > 0 ? size / count : 0,
    };
  };
  const strings = section(SECTION.strings);
  const types = section(SECTION.types);
  const fields = section(SECTION.fields);
  const defaults = section(SECTION.fieldDefaults);
  const data = section(SECTION.defaultData);

  const decoder = new TextDecoder();
  const text = (index: number): string => {
    const start = strings.offset + index;
    return decoder.decode(bytes.subarray(start, bytes.indexOf(0, start)));
  };

  // Les index de type tiennent sur 2 ou 4 octets selon la taille du client.
  // Un champ, c'est un nom (4), un type et un jeton (4).
  const typeIndex = fields.stride - 8;
  // nom, espace de noms, trois types, conteneur générique, drapeaux, puis huit
  // débuts de liste (32), huit effectifs (16), drapeaux et jeton (8).
  const genericIndex = types.stride - (8 + 3 * typeIndex + 4 + 32 + 16 + 8);
  if (![typeIndex, genericIndex].every((n) => n === 1 || n === 2 || n === 4)) {
    return null;
  }
  const fieldStartAt = 8 + 3 * typeIndex + genericIndex + 4;
  const fieldCountAt = fieldStartAt + 32 + 4;

  for (let i = 0; i < types.count; i++) {
    const at = types.offset + i * types.stride;
    const name = text(view.getUint32(at, true));
    if (!typeName.endsWith(name)) continue;
    const namespace = text(view.getUint32(at + 4, true));
    if ((namespace ? `${namespace}.${name}` : name) !== typeName) continue;

    const first = view.getInt32(at + fieldStartAt, true);
    const count = view.getUint16(at + fieldCountAt, true);
    const out: Record<string, number> = {};
    for (let d = 0; d < defaults.count; d++) {
      const entry = defaults.offset + d * defaults.stride;
      const field = view.getInt32(entry, true);
      if (field < first || field >= first + count) continue;
      const value = view.getFloat32(
        data.offset + view.getInt32(entry + 4 + typeIndex, true),
        true,
      );
      const label = text(
        view.getUint32(fields.offset + field * fields.stride, true),
      );
      // La valeur courte que le source écrivait (0,7 et non 0,69999998…).
      if (Number.isFinite(value)) out[label] = Number(value.toPrecision(7));
    }
    return out;
  }
  return null;
}
