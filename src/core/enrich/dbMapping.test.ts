import { describe, expect, it } from "vitest";
import { formatMetadataFromStorage } from "@/core/enrich/dbMapping";

type StoredInput = Parameters<typeof formatMetadataFromStorage>[0];

function stored(attachmentIds: string[]): StoredInput {
  return {
    title: "Objet",
    attachments: attachmentIds.map((id) => ({
      id,
      type: "cover",
      url: `/uploads/${id}.webp`,
    })),
  } as unknown as StoredInput;
}

describe("formatMetadataFromStorage", () => {
  it("rend les pièces jointes dans un ordre stable, quel que soit l'ordre lu en base", () => {
    const urls = (ids: string[]) =>
      formatMetadataFromStorage(stored(ids)).attachments?.map((a) => a.url);
    expect(urls(["cb", "ca", "cc"])).toEqual(urls(["cc", "ca", "cb"]));
    expect(urls(["cb", "ca", "cc"])).toEqual([
      "/uploads/ca.webp",
      "/uploads/cb.webp",
      "/uploads/cc.webp",
    ]);
  });
});
