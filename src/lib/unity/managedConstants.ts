/**
 * Constantes de scène lues dans le code managé d'un client Unity (assemblage
 * .NET, ECMA-335), sans outil externe.
 *
 * Un client pose une partie de sa scène par script : un bloc de propriétés
 * par-dessus la fiche du matériau, des globaux de shader, les limites d'un
 * glisser. Ces valeurs ne sont dans aucun bundle ; elles sont des constantes
 * du code. Ce module les retrouve à partir des seuls noms d'uniformes que les
 * fragments extraits déclarent : il ne connaît aucune classe d'aucun client.
 *
 * Limite : un client compilé en natif (IL2CPP) n'a pas d'assemblage lisible
 * ainsi.
 */

export type ManagedMethod = {
  rid: number;
  name: string;
  type: string;
  /** Octets du corps IL, ou `null` (abstraite, externe). */
  code: Uint8Array | null;
};

/** Un champ sérialisé d'un script, dans l'ordre où Unity l'écrit. */
export type SerializedField = {
  name: string;
  kind:
    | { is: "bool" | "int" | "float" | "string" | "pptr" }
    /** Structure mathématique d'Unity : `count` flottants. */
    | { is: "floats"; count: number }
    /** Classe sérialisable du client, écrite sur place. */
    | { is: "inline"; fields: SerializedField[] }
    /** Type dont la forme n'est pas connue : la lecture s'arrête là. */
    | { is: "unknown" };
};

export type ManagedAssembly = {
  methods: ManagedMethod[];
  /**
   * Champs qu'Unity sérialise pour ce type, classes de base d'abord, ou
   * `null` si le type n'est pas dans cet assemblage.
   */
  serializedLayout(typeName: string): SerializedField[] | null;
  /** Ce type et ceux du même assemblage qui en dérivent. */
  typesDerivedFrom(typeName: string): string[];
  /** RID de champ → nom et type propriétaire. */
  fields: Map<number, { name: string; type: string }>;
  /** Décalage d'une chaîne littérale dans le tas `#US`, ou `null`. */
  userStringOffset(text: string): number | null;
};

/** Une constante posée par le code, et où elle a été lue. */
export type BlockConstant = {
  uniform: string;
  value: number | number[];
  /** `Type::Méthode` qui pose la constante. */
  source: string;
  /** Vrai si un autre appelant pose une valeur calculée à l'exécution. */
  overridable: boolean;
  /** Vrai pour une bascule (argument booléen) : un interrupteur, pas une mesure. */
  toggle: boolean;
};

export type GlobalConstant = {
  uniform: string;
  /** Période du repli (`% wrap`). */
  wrap: number;
  /** Vitesse initiale, quand le constructeur n'initialise qu'un flottant. */
  speed: number | null;
  source: string;
};

const TABLE = {
  module: 0,
  typeRef: 1,
  typeDef: 2,
  fieldPtr: 3,
  field: 4,
  methodPtr: 5,
  methodDef: 6,
  param: 8,
  interfaceImpl: 9,
  memberRef: 10,
  constant: 11,
  customAttribute: 12,
  declSecurity: 14,
  standAloneSig: 17,
  event: 20,
  property: 23,
  moduleRef: 26,
  typeSpec: 27,
  assembly: 32,
  assemblyRef: 35,
  file: 38,
  exportedType: 39,
  manifestResource: 40,
  genericParam: 42,
  methodSpec: 43,
  genericParamConstraint: 44,
} as const;

/** Structures d'Unity écrites comme une suite de flottants. */
const FLOAT_STRUCTS: Readonly<Record<string, number>> = {
  Vector2: 2,
  Vector3: 3,
  Vector4: 4,
  Quaternion: 4,
  Color: 4,
};

function findBytes(haystack: Uint8Array, needle: Uint8Array, from = 0): number {
  outer: for (let i = from; i <= haystack.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) continue outer;
    }
    return i;
  }
  return -1;
}

function token(table: number, rid: number): Uint8Array {
  return new Uint8Array([
    rid & 0xff,
    (rid >> 8) & 0xff,
    (rid >> 16) & 0xff,
    table,
  ]);
}

/** Toutes les positions d'un opcode suivi d'un jeton donné. */
function findCalls(
  code: Uint8Array,
  opcodes: readonly number[],
  target: Uint8Array,
): number[] {
  const out: number[] = [];
  let from = 0;
  for (;;) {
    const at = findBytes(code, target, from);
    if (at < 0) return out;
    if (at > 0 && opcodes.includes(code[at - 1]!)) out.push(at - 1);
    from = at + 1;
  }
}

function float32At(code: Uint8Array, offset: number): number {
  return new DataView(code.buffer, code.byteOffset + offset, 4).getFloat32(
    0,
    true,
  );
}

const LDC_R4 = 0x22;
const LDSTR = 0x72;
const NEWOBJ = 0x73;
const CALL = 0x28;
const CALLVIRT = 0x6f;
const STFLD = 0x7d;
const LDSFLD = 0x7e;
const STSFLD = 0x80;
const REM = 0x5d;
const LDC_I4_0 = 0x16;
const LDC_I4_1 = 0x17;

/**
 * L'argument constant d'un appel à un accesseur, lu juste avant l'appel :
 * un flottant, quatre flottants passés à un constructeur de vecteur, ou un
 * booléen. `null` : l'argument est calculé.
 */
export function constantArgumentBefore(
  code: Uint8Array,
  call: number,
): number | number[] | null {
  if (call >= 5 && code[call - 5] === LDC_R4) {
    return float32At(code, call - 4);
  }
  if (call >= 25 && code[call - 5] === NEWOBJ) {
    const values: number[] = [];
    for (let i = 0; i < 4; i++) {
      const at = call - 25 + i * 5;
      if (code[at] !== LDC_R4) return null;
      values.push(float32At(code, at + 1));
    }
    return values;
  }
  if (call >= 1 && code[call - 1] === LDC_I4_0) return 0;
  if (call >= 1 && code[call - 1] === LDC_I4_1) return 1;
  return null;
}

/** Ouvre un assemblage .NET : méthodes avec leur corps, champs, littéraux. */
export function readManagedAssembly(bytes: Uint8Array): ManagedAssembly | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 0x80 || view.getUint16(0, true) !== 0x5a4d) return null;
  const pe = view.getUint32(0x3c, true);
  if (view.getUint32(pe, true) !== 0x4550) return null;
  const sectionCount = view.getUint16(pe + 6, true);
  const optionalSize = view.getUint16(pe + 20, true);
  const optional = pe + 24;
  const directories =
    optional + (view.getUint16(optional, true) === 0x20b ? 112 : 96);
  const cliRva = view.getUint32(directories + 14 * 8, true);
  if (!cliRva) return null;

  const sections: { rva: number; size: number; raw: number }[] = [];
  for (let i = 0; i < sectionCount; i++) {
    const at = optional + optionalSize + i * 40;
    sections.push({
      rva: view.getUint32(at + 12, true),
      size: Math.max(
        view.getUint32(at + 8, true),
        view.getUint32(at + 16, true),
      ),
      raw: view.getUint32(at + 20, true),
    });
  }
  const fileOffset = (rva: number): number | null => {
    for (const s of sections) {
      if (rva >= s.rva && rva < s.rva + s.size) return rva - s.rva + s.raw;
    }
    return null;
  };

  const cli = fileOffset(cliRva);
  if (cli === null) return null;
  const root = fileOffset(view.getUint32(cli + 8, true));
  if (root === null || view.getUint32(root, true) !== 0x424a5342) return null;
  const versionLength = view.getUint32(root + 12, true);
  let cursor = root + 16 + versionLength;
  const streamCount = view.getUint16(cursor + 2, true);
  cursor += 4;
  const streams = new Map<string, { offset: number; size: number }>();
  for (let i = 0; i < streamCount; i++) {
    const offset = root + view.getUint32(cursor, true);
    const size = view.getUint32(cursor + 4, true);
    cursor += 8;
    let name = "";
    while (bytes[cursor] !== 0) name += String.fromCharCode(bytes[cursor++]!);
    cursor = (cursor + 4) & ~3;
    streams.set(name, { offset, size });
  }
  const tables = streams.get("#~") ?? streams.get("#-");
  const strings = streams.get("#Strings");
  const userStrings = streams.get("#US");
  if (!tables || !strings) return null;

  const heapSizes = bytes[tables.offset + 6]!;
  const valid =
    BigInt(view.getUint32(tables.offset + 8, true)) |
    (BigInt(view.getUint32(tables.offset + 12, true)) << BigInt(32));
  const rows: number[] = new Array<number>(64).fill(0);
  let at = tables.offset + 24;
  for (let i = 0; i < 64; i++) {
    if ((valid >> BigInt(i)) & BigInt(1)) {
      rows[i] = view.getUint32(at, true);
      at += 4;
    }
  }
  const stringIndex = heapSizes & 1 ? 4 : 2;
  const guidIndex = heapSizes & 2 ? 4 : 2;
  const blobIndex = heapSizes & 4 ? 4 : 2;
  const index = (table: number) => (rows[table]! > 0xffff ? 4 : 2);
  const coded = (members: readonly number[], bits: number) =>
    Math.max(...members.map((t) => rows[t]!)) < 1 << (16 - bits) ? 2 : 4;
  const resolutionScope = coded(
    [TABLE.module, TABLE.moduleRef, TABLE.assemblyRef, TABLE.typeRef],
    2,
  );
  const typeDefOrRef = coded([TABLE.typeDef, TABLE.typeRef, TABLE.typeSpec], 2);
  const rowSize: number[] = [
    2 + stringIndex + guidIndex * 3,
    resolutionScope + stringIndex * 2,
    4 +
      stringIndex * 2 +
      typeDefOrRef +
      index(TABLE.field) +
      index(TABLE.methodDef),
    index(TABLE.field),
    2 + stringIndex + blobIndex,
    index(TABLE.methodDef),
    8 + stringIndex + blobIndex + index(TABLE.param),
    index(TABLE.param),
    4 + stringIndex,
    index(TABLE.typeDef) + typeDefOrRef,
    coded(
      [
        TABLE.typeDef,
        TABLE.typeRef,
        TABLE.moduleRef,
        TABLE.methodDef,
        TABLE.typeSpec,
      ],
      3,
    ) +
      stringIndex +
      blobIndex,
    2 + coded([TABLE.field, TABLE.param, TABLE.property], 2) + blobIndex,
    0,
  ];
  const hasCustomAttribute = coded(
    [
      TABLE.methodDef,
      TABLE.field,
      TABLE.typeRef,
      TABLE.typeDef,
      TABLE.param,
      TABLE.interfaceImpl,
      TABLE.memberRef,
      TABLE.module,
      TABLE.declSecurity,
      TABLE.property,
      TABLE.event,
      TABLE.standAloneSig,
      TABLE.moduleRef,
      TABLE.typeSpec,
      TABLE.assembly,
      TABLE.assemblyRef,
      TABLE.file,
      TABLE.exportedType,
      TABLE.manifestResource,
      TABLE.genericParam,
      TABLE.genericParamConstraint,
      TABLE.methodSpec,
    ],
    5,
  );
  const customAttributeType = coded([TABLE.methodDef, TABLE.memberRef], 3);
  const memberRefParent = rowSize[TABLE.memberRef]! - stringIndex - blobIndex;
  rowSize[TABLE.customAttribute] =
    hasCustomAttribute + customAttributeType + blobIndex;
  const tableStart: number[] = [];
  for (let i = 0; i < rowSize.length; i++) {
    tableStart.push(at);
    at += rows[i]! * rowSize[i]!;
  }

  const readIndex = (offset: number, size: number) =>
    size === 4 ? view.getUint32(offset, true) : view.getUint16(offset, true);
  const readString = (offset: number): string => {
    let end = strings.offset + offset;
    while (bytes[end] !== 0) end++;
    return new TextDecoder().decode(
      bytes.subarray(strings.offset + offset, end),
    );
  };

  type TypeRow = {
    name: string;
    /** Jeton `TypeDefOrRef` de la classe de base. */
    extendsToken: number;
    fieldStart: number;
    methodStart: number;
  };
  const types: TypeRow[] = [];
  for (let i = 0; i < rows[TABLE.typeDef]!; i++) {
    const row = tableStart[TABLE.typeDef]! + i * rowSize[TABLE.typeDef]!;
    const lists = row + 4 + stringIndex * 2 + typeDefOrRef;
    types.push({
      name: readString(readIndex(row + 4, stringIndex)),
      extendsToken: readIndex(row + 4 + stringIndex * 2, typeDefOrRef),
      fieldStart: readIndex(lists, index(TABLE.field)),
      methodStart: readIndex(
        lists + index(TABLE.field),
        index(TABLE.methodDef),
      ),
    });
  }
  const ownerOf = (rid: number, key: "fieldStart" | "methodStart"): string => {
    let owner = "";
    for (const type of types) {
      if (type[key] > rid) break;
      owner = type.name;
    }
    return owner;
  };

  const fields = new Map<number, { name: string; type: string }>();
  for (let i = 0; i < rows[TABLE.field]!; i++) {
    const row = tableStart[TABLE.field]! + i * rowSize[TABLE.field]!;
    fields.set(i + 1, {
      name: readString(readIndex(row + 2, stringIndex)),
      type: ownerOf(i + 1, "fieldStart"),
    });
  }

  const methods: ManagedMethod[] = [];
  for (let i = 0; i < rows[TABLE.methodDef]!; i++) {
    const row = tableStart[TABLE.methodDef]! + i * rowSize[TABLE.methodDef]!;
    const rva = view.getUint32(row, true);
    const body = rva ? fileOffset(rva) : null;
    let code: Uint8Array | null = null;
    if (body !== null) {
      const first = bytes[body]!;
      if ((first & 3) === 2) {
        code = bytes.subarray(body + 1, body + 1 + (first >> 2));
      } else if ((first & 3) === 3) {
        const headerSize = (view.getUint16(body, true) >> 12) * 4;
        const codeSize = view.getUint32(body + 4, true);
        code = bytes.subarray(body + headerSize, body + headerSize + codeSize);
      }
    }
    methods.push({
      rid: i + 1,
      name: readString(readIndex(row + 8, stringIndex)),
      type: ownerOf(i + 1, "methodStart"),
      code,
    });
  }

  const blobs = streams.get("#Blob");
  const typeRefName = (rid: number): string => {
    const row =
      tableStart[TABLE.typeRef]! + (rid - 1) * rowSize[TABLE.typeRef]!;
    return readString(readIndex(row + resolutionScope, stringIndex));
  };
  /** Champs porteurs de l'attribut `SerializeField`. */
  const serializeField = new Set<number>();
  for (let i = 0; i < rows[TABLE.customAttribute]!; i++) {
    const row =
      tableStart[TABLE.customAttribute]! + i * rowSize[TABLE.customAttribute]!;
    const parent = readIndex(row, hasCustomAttribute);
    if ((parent & 31) !== 1) continue;
    const type = readIndex(row + hasCustomAttribute, customAttributeType);
    if ((type & 7) !== 3) continue;
    const member =
      tableStart[TABLE.memberRef]! +
      ((type >> 3) - 1) * rowSize[TABLE.memberRef]!;
    const owner = readIndex(member, memberRefParent);
    if ((owner & 7) === 1 && typeRefName(owner >> 3) === "SerializeField") {
      serializeField.add(parent >> 5);
    }
  }

  /** Entier compressé ECMA-335 : valeur et octets lus. */
  const compressed = (offset: number): [number, number] => {
    const first = bytes[offset]!;
    if ((first & 0x80) === 0) return [first, 1];
    if ((first & 0xc0) === 0x80) {
      return [((first & 0x3f) << 8) | bytes[offset + 1]!, 2];
    }
    return [
      ((first & 0x1f) << 24) |
        (bytes[offset + 1]! << 16) |
        (bytes[offset + 2]! << 8) |
        bytes[offset + 3]!,
      4,
    ];
  };

  const layoutOf = (typeIndex: number, depth: number): SerializedField[] => {
    const type = types[typeIndex]!;
    const out: SerializedField[] = [];
    // Classe de base du même assemblage : ses champs s'écrivent d'abord.
    if (
      (type.extendsToken & 3) === 0 &&
      type.extendsToken >> 2 > 0 &&
      depth < 8
    ) {
      out.push(...layoutOf((type.extendsToken >> 2) - 1, depth + 1));
    }
    const end =
      typeIndex + 1 < types.length
        ? types[typeIndex + 1]!.fieldStart
        : rows[TABLE.field]! + 1;
    for (let rid = type.fieldStart; rid < end; rid++) {
      const row = tableStart[TABLE.field]! + (rid - 1) * rowSize[TABLE.field]!;
      const flags = view.getUint16(row, true);
      const isStatic = (flags & 0x10) !== 0 || (flags & 0x40) !== 0;
      const notSerialized = (flags & 0x80) !== 0;
      const isPublic = (flags & 7) === 6;
      if (isStatic || notSerialized) continue;
      if (!isPublic && !serializeField.has(rid)) continue;
      const name = readString(readIndex(row + 2, stringIndex));
      out.push({ name, kind: fieldKind(row, depth) });
    }
    return out;
  };

  const fieldKind = (row: number, depth: number): SerializedField["kind"] => {
    if (!blobs) return { is: "unknown" };
    let at = blobs.offset + readIndex(row + 2 + stringIndex, blobIndex);
    at += compressed(at)[1];
    if (bytes[at] !== 0x06) return { is: "unknown" };
    const element = bytes[at + 1]!;
    if (element === 0x02) return { is: "bool" };
    if (element === 0x08 || element === 0x09) return { is: "int" };
    if (element === 0x0c) return { is: "float" };
    if (element === 0x0e) return { is: "string" };
    if (element !== 0x11 && element !== 0x12) return { is: "unknown" };
    const [coded] = compressed(at + 2);
    const rid = coded >> 2;
    if ((coded & 3) === 1) {
      const name = typeRefName(rid);
      const floats = FLOAT_STRUCTS[name];
      if (element === 0x11) {
        return floats ? { is: "floats", count: floats } : { is: "unknown" };
      }
      // Classe d'un autre assemblage : une référence d'objet Unity.
      return { is: "pptr" };
    }
    if ((coded & 3) !== 0 || rid < 1 || depth > 4) return { is: "unknown" };
    const target = types[rid - 1]!;
    const base = target.extendsToken;
    // Base générique (dictionnaire sérialisable…) : forme inconnue.
    if ((base & 3) === 2) return { is: "unknown" };
    if ((base & 3) === 1 && typeRefName(base >> 2) === "Enum") {
      return { is: "int" };
    }
    if (
      element === 0x11 ||
      ((base & 3) === 1 && typeRefName(base >> 2) === "Object")
    ) {
      return { is: "inline", fields: layoutOf(rid - 1, depth + 1) };
    }
    // Classe du client qui dérive d'un objet Unity : une référence.
    return { is: "pptr" };
  };

  return {
    methods,
    fields,
    serializedLayout(typeName: string) {
      const found = types.findIndex((type) => type.name === typeName);
      return found < 0 ? null : layoutOf(found, 0);
    },
    typesDerivedFrom(typeName: string) {
      const derives = (index: number, depth: number): boolean => {
        const type = types[index]!;
        if (type.name === typeName) return true;
        const base = type.extendsToken;
        if ((base & 3) !== 0 || base >> 2 < 1 || depth > 12) return false;
        return derives((base >> 2) - 1, depth + 1);
      };
      return types
        .filter((_type, index) => derives(index, 0))
        .map((type) => type.name);
    },
    userStringOffset(text: string) {
      if (!userStrings || text.length === 0 || text.length > 63) return null;
      const needle = new Uint8Array(text.length * 2 + 1);
      needle[0] = text.length * 2 + 1;
      for (let i = 0; i < text.length; i++) {
        needle[1 + i * 2] = text.charCodeAt(i) & 0xff;
        needle[2 + i * 2] = text.charCodeAt(i) >> 8;
      }
      const heap = bytes.subarray(
        userStrings.offset,
        userStrings.offset + userStrings.size,
      );
      let from = 0;
      for (;;) {
        const hit = findBytes(heap, needle, from);
        if (hit < 0) return null;
        // La chaîne s'arrête là : l'octet suivant est son marqueur de fin.
        if (heap[hit + needle.length]! <= 1) return hit;
        from = hit + 1;
      }
    },
  };
}

/** Méthodes dont le corps charge ce littéral. */
function methodsLoading(
  assembly: ManagedAssembly,
  text: string,
): { method: ManagedMethod; at: number }[] {
  const offset = assembly.userStringOffset(text);
  if (offset === null) return [];
  const load = new Uint8Array([LDSTR, ...token(0x70, offset)]);
  const out: { method: ManagedMethod; at: number }[] = [];
  for (const method of assembly.methods) {
    if (!method.code) continue;
    const at = findBytes(method.code, load);
    if (at >= 0) out.push({ method, at });
  }
  return out;
}

/**
 * Constantes que le code pose sur ces uniformes par un accesseur : la méthode
 * qui en pose le plus fait foi (la fabrique des valeurs par défaut).
 */
export function blockConstants(
  assembly: ManagedAssembly,
  uniforms: readonly string[],
): BlockConstant[] {
  const found: (BlockConstant & { caller: number })[] = [];
  const computed = new Set<string>();
  for (const uniform of uniforms) {
    const setters = methodsLoading(assembly, uniform).filter(({ method }) =>
      method.name.startsWith("set_"),
    );
    for (const { method: setter } of setters) {
      const target = token(0x06, setter.rid);
      for (const caller of assembly.methods) {
        if (!caller.code || caller.rid === setter.rid) continue;
        for (const call of findCalls(caller.code, [CALL, CALLVIRT], target)) {
          const value = constantArgumentBefore(caller.code, call);
          if (value === null) {
            computed.add(uniform);
            continue;
          }
          found.push({
            uniform,
            value,
            source: `${caller.type}::${caller.name}`,
            overridable: false,
            toggle:
              typeof value === "number" && caller.code[call - 5] !== LDC_R4,
            caller: caller.rid,
          });
        }
      }
    }
  }
  const perCaller = new Map<number, number>();
  for (const entry of found) {
    perCaller.set(entry.caller, (perCaller.get(entry.caller) ?? 0) + 1);
  }
  const factory = [...perCaller.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  return found
    .filter((entry) => entry.caller === factory)
    .map(({ caller: _caller, ...entry }) => ({
      ...entry,
      overridable: computed.has(entry.uniform),
    }));
}

/**
 * Globaux de shader : le littéral est rangé dans un champ statique, puis une
 * méthode relit ce champ pour poser la valeur. On y lit la période du repli,
 * et la vitesse quand le constructeur du type n'initialise qu'un flottant.
 */
export function globalConstants(
  assembly: ManagedAssembly,
  uniforms: readonly string[],
): GlobalConstant[] {
  const out: GlobalConstant[] = [];
  for (const uniform of uniforms) {
    for (const { method, at } of methodsLoading(assembly, uniform)) {
      if (method.name !== ".cctor" || !method.code) continue;
      const window = method.code.subarray(at + 5, at + 20);
      const store = window.indexOf(STSFLD);
      if (store < 0) continue;
      const fieldToken = window.subarray(store + 1, store + 5);
      if (fieldToken[3] !== 0x04) continue;

      let wrap: number | null = null;
      let source = `${method.type}::${method.name}`;
      for (const user of assembly.methods) {
        if (!user.code || user.type !== method.type) continue;
        if (findCalls(user.code, [LDSFLD], fieldToken).length === 0) continue;
        for (let i = 0; i + 5 < user.code.length; i++) {
          if (user.code[i] === LDC_R4 && user.code[i + 5] === REM) {
            wrap = float32At(user.code, i + 1);
            source = `${user.type}::${user.name}`;
          }
        }
      }

      const initialised: number[] = [];
      for (const ctor of assembly.methods) {
        if (!ctor.code || ctor.type !== method.type || ctor.name !== ".ctor") {
          continue;
        }
        for (let i = 0; i + 9 < ctor.code.length; i++) {
          if (
            ctor.code[i] === LDC_R4 &&
            ctor.code[i + 5] === STFLD &&
            ctor.code[i + 9] === 0x04
          ) {
            initialised.push(float32At(ctor.code, i + 1));
          }
        }
      }
      // Sans repli lu, la loi du global n'est pas connue : on ne l'invente pas.
      if (wrap === null) continue;
      out.push({
        uniform,
        wrap,
        speed: initialised.length === 1 ? initialised[0]! : null,
        source,
      });
    }
  }
  return out;
}

/**
 * Valeur flottante qu'un constructeur donne à un champ nommé. Quand plusieurs
 * types portent ce nom, `sibling` désigne un autre champ du même type.
 */
export function fieldInitialiser(
  assembly: ManagedAssembly,
  fieldName: string,
  sibling?: string,
): { value: number; source: string } | null {
  for (const [rid, field] of assembly.fields) {
    if (field.name !== fieldName) continue;
    if (
      sibling &&
      ![...assembly.fields.values()].some(
        (other) => other.name === sibling && other.type === field.type,
      )
    ) {
      continue;
    }
    const store = new Uint8Array([STFLD, ...token(0x04, rid)]);
    for (const method of assembly.methods) {
      if (!method.code || method.name !== ".ctor") continue;
      const at = findBytes(method.code, store);
      if (at >= 5 && method.code[at - 5] === LDC_R4) {
        return {
          value: float32At(method.code, at - 4),
          source: `${method.type}::${method.name} (${fieldName})`,
        };
      }
    }
  }
  return null;
}

/** Valeur flottante que le constructeur statique d'un type donne à un champ. */
export function staticInitialiser(
  assembly: ManagedAssembly,
  typeName: string,
  fieldName: string,
): { value: number; source: string } | null {
  for (const [rid, field] of assembly.fields) {
    if (field.name !== fieldName || field.type !== typeName) continue;
    const store = new Uint8Array([STSFLD, ...token(0x04, rid)]);
    for (const method of assembly.methods) {
      if (!method.code || method.name !== ".cctor") continue;
      const at = findBytes(method.code, store);
      if (at >= 5 && method.code[at - 5] === LDC_R4) {
        return {
          value: float32At(method.code, at - 4),
          source: `${method.type}::${method.name} (${fieldName})`,
        };
      }
    }
  }
  return null;
}

/** Valeur lue pour un champ sérialisé. */
export type SerializedValue =
  number | boolean | string | number[] | { [field: string]: SerializedValue };

/**
 * Lit les champs d'un `MonoBehaviour` brut dans l'ordre de sa forme. La
 * lecture s'arrête au premier champ de forme inconnue : ce qui précède est
 * sûr, ce qui suit n'est pas rendu.
 */
export function readSerializedFields(
  raw: Uint8Array,
  layout: readonly SerializedField[],
): Record<string, SerializedValue> {
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  // En-tête : objet (12), actif (1, aligné sur 4), script (12), nom.
  let at = 28;
  const align = () => {
    at = (at + 3) & ~3;
  };
  const text = (): string => {
    const length = view.getInt32(at, true);
    const value = new TextDecoder().decode(
      raw.subarray(at + 4, at + 4 + length),
    );
    at += 4 + length;
    align();
    return value;
  };
  text();

  const read = (
    fields: readonly SerializedField[],
    into: Record<string, SerializedValue>,
  ): boolean => {
    for (const field of fields) {
      const kind = field.kind;
      if (kind.is === "unknown" || at > raw.length - 1) return false;
      if (kind.is === "bool") {
        into[field.name] = raw[at] !== 0;
        at += 1;
        align();
      } else if (kind.is === "int") {
        into[field.name] = view.getInt32(at, true);
        at += 4;
      } else if (kind.is === "float") {
        into[field.name] = view.getFloat32(at, true);
        at += 4;
      } else if (kind.is === "string") {
        into[field.name] = text();
      } else if (kind.is === "pptr") {
        // Un index de fichier absurde : ce n'était pas une référence d'objet
        // (classe Unity écrite sur place), la forme n'est plus fiable.
        const file = view.getInt32(at, true);
        if (file < 0 || file > 255) return false;
        at += 12;
      } else if (kind.is === "floats") {
        const values: number[] = [];
        for (let i = 0; i < kind.count; i++) {
          values.push(view.getFloat32(at + i * 4, true));
        }
        into[field.name] = values;
        at += kind.count * 4;
      } else if (kind.is === "inline") {
        const nested: Record<string, SerializedValue> = {};
        const complete = read(kind.fields, nested);
        into[field.name] = nested;
        if (!complete) return false;
      }
    }
    return true;
  };
  const out: Record<string, SerializedValue> = {};
  read(layout, out);
  return out;
}

/**
 * Champ dont un appelant lit la valeur juste avant de la passer à un
 * accesseur (`ldfld champ ; call accesseur`) : c'est la valeur sérialisée qui
 * remplace la constante par défaut.
 */
export function overridingFields(
  assembly: ManagedAssembly,
  uniforms: readonly string[],
): BlockOverride[] {
  const out: BlockOverride[] = [];
  for (const uniform of uniforms) {
    const setters = methodsLoading(assembly, uniform).filter(({ method }) =>
      method.name.startsWith("set_"),
    );
    for (const { method: setter } of setters) {
      const target = token(0x06, setter.rid);
      for (const caller of assembly.methods) {
        if (!caller.code) continue;
        for (const call of findCalls(caller.code, [CALL, CALLVIRT], target)) {
          // `ldfld` (0x7B) suivi de son jeton de champ, juste avant l'appel.
          if (call < 5 || caller.code[call - 5] !== 0x7b) continue;
          if (caller.code[call - 1] !== 0x04) continue;
          const rid =
            caller.code[call - 4]! |
            (caller.code[call - 3]! << 8) |
            (caller.code[call - 2]! << 16);
          const field = assembly.fields.get(rid);
          if (field) out.push({ uniform, type: field.type, field: field.name });
        }
      }
    }
  }
  return out;
}

/** Les réglages distincts d'un script, avec le nombre d'instances de chacun. */
export type SerializedVariants = {
  instances: number;
  variants: { values: Record<string, SerializedValue>; count: number }[];
};

/** La valeur la plus fréquente d'un champ parmi les instances d'un script. */
export function majorityValue(
  type: SerializedVariants | undefined,
  field: string,
): { value: SerializedValue; count: number; instances: number } | null {
  if (!type) return null;
  const counts = new Map<string, { value: SerializedValue; count: number }>();
  for (const variant of type.variants) {
    const value = variant.values[field];
    if (value === undefined) continue;
    const key = JSON.stringify(value);
    const entry = counts.get(key) ?? { value, count: 0 };
    entry.count += variant.count;
    counts.set(key, entry);
  }
  const best = [...counts.values()].sort((a, b) => b.count - a.count)[0];
  return best ? { ...best, instances: type.instances } : null;
}

/** Champ sérialisé d'un script qui remplace une valeur du bloc. */
export type BlockOverride = { uniform: string; type: string; field: string };

/** `null` / `null` : le client calcule la valeur, rien de lu ne la donne. */
export type Proven<T> =
  { value: T; source: string } | { value: null; source: null };

export const UNPROVEN = { value: null, source: null } as const;

/**
 * La valeur du bloc que le client applique vraiment. Un booléen sérialisé
 * prime sur la constante du code (réglage le plus fréquent). Une bascule
 * recalculée à l'exécution sans champ sérialisé dépend de la carte : elle
 * n'est pas une mesure.
 */
export function resolveBlockConstant(
  constant: BlockConstant,
  overrides: readonly BlockOverride[],
  serialized: Readonly<Record<string, SerializedVariants>>,
): Proven<number | number[]> {
  const override = overrides.find(
    (entry) => entry.uniform === constant.uniform,
  );
  const real = override
    ? majorityValue(serialized[override.type], override.field)
    : null;
  if (override && real && typeof real.value === "boolean") {
    return {
      value: real.value ? 1 : 0,
      source: `${override.type}.${override.field}, sérialisé (${real.count} instances sur ${real.instances})`,
    };
  }
  if (constant.toggle && constant.overridable) return UNPROVEN;
  return { value: constant.value, source: constant.source };
}
