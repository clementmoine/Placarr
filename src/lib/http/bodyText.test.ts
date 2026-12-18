import { describe, expect, it } from "vitest";

import { responseBodyText } from "./bodyText";

describe("responseBodyText", () => {
  it("garde un texte déjà décodé", () => {
    expect(responseBodyText("Pailletées", "windows-1252")).toBe("Pailletées");
  });

  it("décode l'UTF-8 par défaut (Buffer, ArrayBuffer)", () => {
    const bytes = Buffer.from("Pailletées 30€", "utf8");
    expect(responseBodyText(bytes)).toBe("Pailletées 30€");
    expect(
      responseBodyText(
        bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
      ),
    ).toBe("Pailletées 30€");
  });

  it("décode le Windows-1252 servi (accents, €)", () => {
    // Paninimania, Babelio, Esprit Jeu : pages annoncées en ISO-8859-1.
    const bytes = Uint8Array.from([
      0x50, 0x61, 0x69, 0x6c, 0x6c, 0x65, 0x74, 0xe9, 0x65, 0x73, 0x20, 0x33,
      0x30, 0x80,
    ]);
    expect(responseBodyText(bytes, "windows-1252")).toBe("Pailletées 30€");
  });
});
