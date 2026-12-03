import { beforeEach, describe, expect, it, vi } from "vitest";

const itemUpdate = vi.fn(async () => ({}));

vi.mock("@/lib/db/prisma", () => {
  // Tout autre appel Prisma répond vide : seul le premier écrit nous intéresse.
  const model = () =>
    new Proxy(
      {},
      {
        get: (_target, method) =>
          method === "update" ? itemUpdate : vi.fn(async () => null),
      },
    );
  return {
    prisma: new Proxy({}, { get: () => model() }),
  };
});

import { syncItemFieldsAfterMetadataStore } from "@/core/enrich/media/syncItemAfterMetadataStore";

function run(coverMode: string | null) {
  return syncItemFieldsAfterMetadataStore({
    itemId: "item-1",
    item: {
      id: "item-1",
      imageUrl: null,
      coverMode,
      metadata: { id: "meta-1", imageUrl: null },
    },
    metadata: { title: "Jeu" },
    type: "games",
    name: "Jeu",
    croppedImageUrl: "https://ex/cover.jpg",
    heroImageUrl: null,
    previousLocalCover: null,
    finalStorableAttachments: [],
    attachmentsForRanking: [],
    imageMetricsByUrl: new Map(),
  });
}

describe("syncItemFieldsAfterMetadataStore — Affiche", () => {
  beforeEach(() => itemUpdate.mockClear());

  it("marque l'Affiche écrite par le moteur comme automatique (jamais prise pour un choix)", async () => {
    await run(null);
    expect(itemUpdate).toHaveBeenCalledWith({
      where: { id: "item-1" },
      data: { imageUrl: "https://ex/cover.jpg", coverMode: "auto" },
    });
  });

  it("ne touche pas un mode déjà posé", async () => {
    await run("auto");
    expect(itemUpdate).toHaveBeenCalledWith({
      where: { id: "item-1" },
      data: { imageUrl: "https://ex/cover.jpg" },
    });
  });
});

describe("syncItemFieldsAfterMetadataStore — code-barres (ADR-032)", () => {
  beforeEach(() => itemUpdate.mockClear());

  it("n'écrit jamais le code trouvé par une source : il reste un candidat à confirmer", async () => {
    // Naruto 37 : Google Books, cherché par titre seul, rend l'ISBN de
    // l'édition allemande ; le titre s'aligne, l'édition n'est pas la bonne.
    await syncItemFieldsAfterMetadataStore({
      itemId: "item-1",
      item: {
        id: "item-1",
        imageUrl: "https://ex/cover.jpg",
        barcode: null,
        coverMode: "auto",
        metadata: { id: "meta-1", imageUrl: "https://ex/cover.jpg" },
      },
      metadata: { title: "Naruto 37", barcode: "9783646703771" },
      type: "books",
      name: "Naruto 37",
      croppedImageUrl: "https://ex/cover.jpg",
      heroImageUrl: null,
      previousLocalCover: null,
      finalStorableAttachments: [],
      attachmentsForRanking: [],
      imageMetricsByUrl: new Map(),
    });
    for (const call of itemUpdate.mock.calls as unknown as Array<
      [{ data: Record<string, unknown> }]
    >) {
      expect(call[0].data).not.toHaveProperty("barcode");
    }
  });
});
