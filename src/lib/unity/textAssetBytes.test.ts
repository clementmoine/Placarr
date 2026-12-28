import { describe, expect, it } from "vitest";

import { type LoadedUnityFs, textAssetBytes } from "@/lib/unity/loadUnityFs";

function loadedWith(raw: Buffer, classID = 49): LoadedUnityFs {
  let at = 0;
  const reader = {
    seek: (offset: number) => {
      at = offset;
    },
    read: (size: number) => raw.subarray(at, at + size),
  };
  const file = {
    objects: [{ classID, offset: 2, size: raw.length - 2 }],
    getObjectUsingTreeJSON: () => "",
    reader,
  };
  return { assetFiles: [file], resourceBlobs: new Map() };
}

describe("octets d'un TextAsset", () => {
  // Nom de 5 lettres, 3 octets de bourrage, puis 4 octets non textuels.
  const content = Buffer.from([0x10, 0x59, 0xff, 0xd8]);
  const size = (n: number) => Buffer.from(Uint32Array.of(n).buffer);
  const raw = Buffer.concat([
    Buffer.alloc(2),
    size(5),
    Buffer.from("table\0\0\0"),
    size(content.length),
    content,
  ]);

  it("rend le contenu intact, sans passer par du texte", () => {
    expect(textAssetBytes(loadedWith(raw))).toEqual(content);
  });

  it("ne rend rien sans TextAsset", () => {
    expect(textAssetBytes(loadedWith(raw, 28))).toBeNull();
  });
});
