import { describe, expect, it } from "vitest";

import { resolveMetadataCoverAndHero } from "@/core/enrich/media/resolveMetadataCoverHero";
import type { MetadataAttachment } from "@/types/metadataProvider";

const shared: MetadataAttachment = {
  type: "cover",
  url: "https://www.babelio.com/couv/CVT_18780_aj_m_1843.jpg",
  source: "babelio",
  sharedWith: "Super Picsou Géant 101",
};

const resolve = (
  attachments: MetadataAttachment[],
  previousLocalCover: string | null = null,
) =>
  resolveMetadataCoverAndHero({
    finalStorableAttachments: attachments,
    attachmentsForRanking: attachments,
    imageMetricsByUrl: new Map(),
    deferImageLocalization: true,
    formattedImageUrl: null,
    previousLocalCover,
  });

describe("resolveMetadataCoverAndHero — image partagée (ADR-042)", () => {
  it("ne choisit jamais une couverture marquée comme partagée", async () => {
    const photo: MetadataAttachment = {
      type: "cover",
      url: "https://i.ebayimg.com/images/g/abc/s-l1600.jpg",
      source: "ebay",
    };
    expect((await resolve([shared, photo])).croppedImageUrl).toBe(photo.url);
  });

  it("préfère aucune couverture à l'image partagée, même ancienne", async () => {
    expect((await resolve([shared], shared.url)).croppedImageUrl).toBeNull();
  });
});
