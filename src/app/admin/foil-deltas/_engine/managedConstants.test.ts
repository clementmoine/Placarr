import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  blockConstants,
  constantArgumentBefore,
  fieldInitialiser,
  globalConstants,
  overridingFields,
  readManagedAssembly,
  readSerializedFields,
  type SerializedField,
} from "./managedConstants";
import { majorityValue, restBasis } from "./clientScenes";

/** `ldc.r4 <valeur>` en octets. */
function ldcR4(value: number): number[] {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setFloat32(0, value, true);
  return [0x22, ...bytes];
}

const CALLVIRT = [0x6f, 0x01, 0x00, 0x00, 0x06];
const NEWOBJ = [0x73, 0x02, 0x00, 0x00, 0x0a];

describe("constantArgumentBefore", () => {
  it("lit un flottant posé juste avant l'appel", () => {
    const code = new Uint8Array([0x25, ...ldcR4(0.7), ...CALLVIRT]);
    expect(constantArgumentBefore(code, 6)).toBeCloseTo(0.7, 6);
  });

  it("lit les quatre flottants d'un vecteur construit avant l'appel", () => {
    const code = new Uint8Array([
      ...ldcR4(0),
      ...ldcR4(0),
      ...ldcR4(-1),
      ...ldcR4(0),
      ...NEWOBJ,
      ...CALLVIRT,
    ]);
    expect(constantArgumentBefore(code, 25)).toEqual([0, 0, -1, 0]);
  });

  it("lit un booléen", () => {
    const code = new Uint8Array([0x25, 0x17, ...CALLVIRT]);
    expect(constantArgumentBefore(code, 2)).toBe(1);
  });

  it("rend null pour un argument calculé", () => {
    const code = new Uint8Array([
      0x02,
      0x7b,
      0x01,
      0x00,
      0x00,
      0x04,
      ...CALLVIRT,
    ]);
    expect(constantArgumentBefore(code, 6)).toBeNull();
  });
});

describe("readManagedAssembly", () => {
  it("refuse ce qui n'est pas un assemblage", () => {
    expect(readManagedAssembly(new Uint8Array(256))).toBeNull();
  });
});

/** Un `MonoBehaviour` brut : en-tête, nom, puis les octets des champs. */
function monoBehaviour(name: string, fields: number[]): Uint8Array {
  const text = [...new TextEncoder().encode(name)];
  while (text.length % 4 !== 0) text.push(0);
  const header = new Array<number>(28).fill(0);
  return new Uint8Array([...header, name.length, 0, 0, 0, ...text, ...fields]);
}

const int32 = (value: number) => [value & 0xff, (value >> 8) & 0xff, 0, 0];
const POINTER = new Array<number>(12).fill(0);

describe("readSerializedFields", () => {
  const layout: SerializedField[] = [
    { name: "target", kind: { is: "pptr" } },
    { name: "reversed", kind: { is: "bool" } },
    { name: "sensitivity", kind: { is: "int" } },
    { name: "depth", kind: { is: "float" } },
    {
      name: "setting",
      kind: { is: "inline", fields: [{ name: "preset", kind: { is: "int" } }] },
    },
    { name: "curve", kind: { is: "unknown" } },
    { name: "after", kind: { is: "float" } },
  ];

  it("lit les champs dans l'ordre, booléens alignés sur quatre octets", () => {
    const raw = monoBehaviour("Card", [
      ...POINTER,
      1,
      0,
      0,
      0,
      ...int32(3),
      ...ldcR4(1800).slice(1),
      ...int32(1),
      ...ldcR4(9).slice(1),
    ]);
    expect(readSerializedFields(raw, layout)).toEqual({
      reversed: true,
      sensitivity: 3,
      depth: 1800,
      setting: { preset: 1 },
    });
  });

  it("s'arrête à une référence d'objet invraisemblable", () => {
    const raw = monoBehaviour("Card", [0xff, 0xff, 0xff, 0x7f, ...POINTER]);
    expect(readSerializedFields(raw, layout)).toEqual({});
  });
});

describe("majorityValue", () => {
  it("rend la valeur la plus fréquente et son décompte", () => {
    const type = {
      instances: 16,
      variants: [
        { values: { shading: false, name: "a" }, count: 13 },
        { values: { shading: false, name: "b" }, count: 2 },
        { values: { shading: true, name: "b" }, count: 1 },
      ],
    };
    expect(majorityValue(type, "shading")).toEqual({
      value: false,
      count: 15,
      instances: 16,
    });
    expect(majorityValue(type, "absent")).toBeNull();
    expect(majorityValue(undefined, "shading")).toBeNull();
  });
});

describe("restBasis", () => {
  it("tourne la face vers sa lumière, u à droite et v en haut", () => {
    const basis = restBasis([0, 0, -1, 0]);
    expect(basis.normal).toEqual([0, 0, -1]);
    expect(basis.tangent[0]).toBeCloseTo(1);
    expect(basis.bitangent[1]).toBeCloseTo(1);
  });

  it("garde une base orthonormée pour une carte à plat", () => {
    const { tangent, bitangent, normal } = restBasis([0, 1, 0, 0]);
    const dot = (a: readonly number[], b: readonly number[]) =>
      a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
    expect(dot(tangent, normal)).toBeCloseTo(0);
    expect(dot(bitangent, normal)).toBeCloseTo(0);
    expect(dot(tangent, bitangent)).toBeCloseTo(0);
  });
});

/**
 * Lecture d'un vrai client, quand la Sync en a posé un sous `data/` : les
 * valeurs attendues sont celles du désassemblage fait à la main le 2026-12-16.
 */
const managedDir = path.join(
  process.cwd(),
  "data/pokemon/staging/desktop-client/Data/Managed",
);
const clientDll = path.join(managedDir, "TPCI.RainierClient.dll");

describe.skipIf(!existsSync(clientDll))("client posé sous data/", () => {
  const assembly = existsSync(clientDll)
    ? readManagedAssembly(new Uint8Array(readFileSync(clientDll)))
    : null;
  const uniforms = [
    "_LightDirection",
    "_ShadowDarknessLimit",
    "_OverallBrightness",
    "_UseCCFoil",
    "_GlobalHolofoilAnimTime",
  ];

  it("retrouve le bloc de propriétés par défaut", () => {
    const block = blockConstants(assembly!, uniforms);
    const byName = Object.fromEntries(block.map((c) => [c.uniform, c]));
    expect(byName._LightDirection?.value).toEqual([0, 0, -1, 0]);
    expect(byName._ShadowDarknessLimit?.value).toBeCloseTo(0.7, 6);
    expect(byName._OverallBrightness?.value).toBe(1);
    expect(byName._UseCCFoil?.toggle).toBe(true);
    expect(byName._UseCCFoil?.overridable).toBe(true);
  });

  it("retrouve le global de temps du foil et son repli", () => {
    const globals = globalConstants(assembly!, uniforms);
    expect(globals).toHaveLength(1);
    expect(globals[0]).toMatchObject({
      uniform: "_GlobalHolofoilAnimTime",
      wrap: 800,
      speed: 1,
    });
  });

  it("décrit la forme sérialisée d'un script, classes de base d'abord", () => {
    const names = (type: string) =>
      assembly!.serializedLayout(type)?.map((field) => field.name);
    expect(names("DragRotator")?.slice(0, 9)).toEqual([
      "viewportCamera",
      "rotatingObject",
      "reverseControls",
      "dragSensitivity",
      "dragResolution",
      "dragSlerpSpeed",
      "dragLimit",
      "invertLookVector",
      "returnSlerpDuration",
    ]);
    expect(names("Card3DGraphicLoader")).toEqual([
      "cardFrontMesh",
      "defaultMaterial",
      "loadingMaterial",
      "defaultCardFrontMeshShaderName",
      "_lightDirectionSetting",
      "_useCardEdgeShading",
    ]);
    expect(assembly!.serializedLayout("TypeQuiNExistePas")).toBeNull();
  });

  it("trouve le champ sérialisé qui remplace une valeur du bloc", () => {
    expect(overridingFields(assembly!, ["_CardLighting_On"])).toEqual([
      {
        uniform: "_CardLighting_On",
        type: "Card3DGraphicLoader",
        field: "_useCardEdgeShading",
      },
    ]);
  });

  it("retrouve les bornes du glisser", () => {
    expect(
      fieldInitialiser(assembly!, "dragLimit", "dragResolution")?.value,
    ).toBe(1000);
    expect(
      fieldInitialiser(assembly!, "dragResolution", "dragLimit")?.value,
    ).toBe(1200);
  });
});
