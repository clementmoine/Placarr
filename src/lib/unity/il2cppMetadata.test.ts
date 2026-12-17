import { describe, expect, it } from "vitest";

import { il2cppFloatConstants } from "./il2cppMetadata";

/** Un `global-metadata.dat` v39 minimal : deux classes, trois champs. */
function metadata(version = 39): Uint8Array {
  const names = ["", "Game.Fx", "Other", "Tilt", "SPEED", "_state", "SMOOTH"];
  const offsets = new Map<string, number>();
  let blob = "";
  for (const name of names) {
    offsets.set(name, blob.length);
    blob += `${name}\0`;
  }
  const at = (name: string) => offsets.get(name)!;
  const bytes = new Uint8Array(1024);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0xfab11baf, true);
  view.setInt32(4, version, true);
  let cursor = 8 + 31 * 12;
  const section = (rank: number, size: number, count: number): number => {
    view.setInt32(8 + rank * 12, cursor, true);
    view.setInt32(8 + rank * 12 + 4, size, true);
    view.setInt32(8 + rank * 12 + 8, count, true);
    const start = cursor;
    cursor += size;
    return start;
  };

  bytes.set(new TextEncoder().encode(blob), section(2, blob.length, 7));
  const defaults = section(7, 20, 2);
  [0, 2].forEach((field, i) => {
    view.setInt32(defaults + i * 10, field, true);
    view.setInt32(defaults + i * 10 + 6, i * 4, true);
  });
  const data = section(8, 8, 8);
  view.setFloat32(data, 1.5, true);
  view.setFloat32(data + 4, 0.1, true);
  const fields = section(11, 30, 3);
  ["SPEED", "_state", "SMOOTH"].forEach((name, i) =>
    view.setUint32(fields + i * 10, at(name), true),
  );
  const types = section(19, 152, 2);
  const type = (i: number, ns: string, name: string, count: number) => {
    view.setUint32(types + i * 76, at(name), true);
    view.setUint32(types + i * 76 + 4, at(ns), true);
    view.setInt32(types + i * 76 + 20, 0, true);
    view.setUint16(types + i * 76 + 56, count, true);
  };
  type(0, "Other", "Tilt", 0);
  type(1, "Game.Fx", "Tilt", 3);
  return bytes;
}

describe("il2cppFloatConstants", () => {
  it("lit les constantes d'une classe par leur nom", () => {
    expect(il2cppFloatConstants(metadata(), "Game.Fx.Tilt")).toEqual({
      SPEED: 1.5,
      SMOOTH: 0.1,
    });
  });

  it("ne confond pas deux classes de même nom", () => {
    expect(il2cppFloatConstants(metadata(), "Other.Tilt")).toEqual({});
  });

  it("rend null pour une classe absente, une autre version ou un autre fichier", () => {
    expect(il2cppFloatConstants(metadata(), "Game.Fx.Absent")).toBeNull();
    expect(il2cppFloatConstants(metadata(31), "Game.Fx.Tilt")).toBeNull();
    expect(il2cppFloatConstants(new Uint8Array(64), "Tilt")).toBeNull();
  });
});
