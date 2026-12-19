import { describe, expect, it } from "vitest";

import { detectPlatformKeysInText } from "./attachmentPlatformGate";

describe("detectPlatformKeysInText", () => {
  it("relit les plateformes d'un texte à l'identique d'un appel à l'autre", () => {
    const text = "Cover Nintendo DS front systemeid=15";
    const first = [...detectPlatformKeysInText(text)].sort();
    expect(first.length).toBeGreaterThan(0);
    expect([...detectPlatformKeysInText(text)].sort()).toEqual(first);
  });

  it("rend un ensemble neuf : le modifier ne touche pas l'appel suivant", () => {
    const text = "Super Nintendo box art";
    const keys = detectPlatformKeysInText(text);
    const before = [...keys].sort();
    keys.clear();
    keys.add("ps5" as never);
    expect([...detectPlatformKeysInText(text)].sort()).toEqual(before);
  });
});
