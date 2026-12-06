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

vi.mock("@/core/enrich/media/imageAssets", () => {
  // Chaque image a sa propre empreinte : seule une image se ressemble à elle-même.
  const perceptualHashForAsset = vi.fn(async (url: string) =>
    url.includes("page") ? "1".repeat(64) : "0".repeat(64),
  );
  return {
    perceptualHashForAsset,
    attachmentPerceptualHash: (attachment: { url: string }) =>
      perceptualHashForAsset(attachment.url),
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

describe("syncItemFieldsAfterMetadataStore — couverture choisie par le moteur", () => {
  beforeEach(() => itemUpdate.mockClear());

  it("suit la nouvelle couverture quand l'ancienne venait du moteur, même encore dans la galerie", async () => {
    await syncItemFieldsAfterMetadataStore({
      itemId: "item-1",
      item: {
        id: "item-1",
        imageUrl: "/uploads/page.jpg",
        coverMode: "auto",
        metadata: { id: "meta-1", imageUrl: "/uploads/page.jpg" },
      },
      metadata: { title: "Super Picsou Géant n°10" },
      type: "books",
      name: "Super Picsou Géant 10",
      croppedImageUrl: "/uploads/bdphile.webp",
      heroImageUrl: null,
      previousLocalCover: null,
      finalStorableAttachments: [
        { type: "cover", url: "/uploads/bdphile.webp", source: "bdphile" },
        { type: "cover", url: "/uploads/page.jpg", source: "booknode" },
      ],
      attachmentsForRanking: [],
      imageMetricsByUrl: new Map(),
    });
    expect(itemUpdate).toHaveBeenCalledWith({
      where: { id: "item-1" },
      data: { imageUrl: "/uploads/bdphile.webp" },
    });
  });

  it("en mode auto, rattrape un objet resté sur une ancienne image du moteur", async () => {
    await syncItemFieldsAfterMetadataStore({
      itemId: "item-1",
      item: {
        id: "item-1",
        imageUrl: "/uploads/page.jpg",
        coverMode: "auto",
        metadata: { id: "meta-1", imageUrl: "/uploads/bdphile.webp" },
      },
      metadata: { title: "Super Picsou Géant n°10" },
      type: "books",
      name: "Super Picsou Géant 10",
      croppedImageUrl: "/uploads/bdphile.webp",
      heroImageUrl: null,
      previousLocalCover: null,
      finalStorableAttachments: [
        { type: "cover", url: "/uploads/bdphile.webp", source: "bdphile" },
        { type: "cover", url: "/uploads/page.jpg", source: "booknode" },
      ],
      attachmentsForRanking: [],
      imageMetricsByUrl: new Map(),
    });
    expect(itemUpdate).toHaveBeenCalledWith({
      where: { id: "item-1" },
      data: { imageUrl: "/uploads/bdphile.webp" },
    });
  });

  const withoutEngineCover = (coverMode: string | null) => ({
    itemId: "item-1",
    item: {
      id: "item-1",
      imageUrl: "https://www.example.com/couv/shared.jpg",
      coverMode,
      metadata: { id: "meta-1", imageUrl: null },
    },
    metadata: { title: "Super Picsou Géant n°107" },
    type: "books" as const,
    name: "Super Picsou Géant 107",
    croppedImageUrl: null,
    heroImageUrl: null,
    previousLocalCover: null,
    finalStorableAttachments: [],
    attachmentsForRanking: [],
    imageMetricsByUrl: new Map(),
  });

  it("en mode auto, retire l'Affiche quand le moteur n'a plus aucune couverture", async () => {
    await syncItemFieldsAfterMetadataStore(withoutEngineCover("auto"));
    expect(itemUpdate).toHaveBeenCalledWith({
      where: { id: "item-1" },
      data: { imageUrl: null },
    });
  });

  it("en mode auto, retire l'Affiche quand il ne reste que l'image partagée", async () => {
    await syncItemFieldsAfterMetadataStore({
      ...withoutEngineCover("auto"),
      finalStorableAttachments: [
        {
          type: "cover",
          url: "https://www.example.com/couv/shared.jpg",
          source: "babelio",
          sharedWith: "Super Picsou Géant 101",
        },
      ],
    });
    expect(itemUpdate).toHaveBeenCalledWith({
      where: { id: "item-1" },
      data: { imageUrl: null },
    });
  });

  it("garde une Affiche épinglée même sans couverture du moteur", async () => {
    await syncItemFieldsAfterMetadataStore(withoutEngineCover("pinned"));
    expect(itemUpdate).not.toHaveBeenCalled();
  });
});
