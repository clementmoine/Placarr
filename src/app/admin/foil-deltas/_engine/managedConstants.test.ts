import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  blockConstants,
  constantArgumentBefore,
  fieldInitialiser,
  globalConstants,
  readManagedAssembly,
} from "./managedConstants";
import { restBasis } from "./clientScenes";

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

  it("retrouve les bornes du glisser", () => {
    expect(
      fieldInitialiser(assembly!, "dragLimit", "dragResolution")?.value,
    ).toBe(1000);
    expect(
      fieldInitialiser(assembly!, "dragResolution", "dragLimit")?.value,
    ).toBe(1200);
  });
});
