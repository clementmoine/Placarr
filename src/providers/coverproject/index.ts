import { rawProbe } from "@/lib/dev/mappingProbe";
import {
  mappingRawKeysFromFetch,
  probeContextOrDefault,
} from "@/lib/dev/mappingRawKeys";
import { teardownMetadataWhen } from "@/core/catalog/teardownHelpers";
import { defineProvider } from "@/providers/shared/defineProvider";

import type { MetadataResult } from "@/types/metadataProvider";

import { fetchCoverFromCoverProject, fetchFromCoverProject } from "./resolver";

export const coverprojectModule = defineProvider({
  info: {
    id: "coverproject",
    label: "Cover Project",
    // Static CDN listing pages — two in flight is polite enough.
    maxConcurrentRequests: 2,
    types: ["games"],
    capabilities: ["cover"],
    auth: { kind: "scrape" },
    supplyMode: "scrape_cache",
    canonical: true,
    isRealBoxCover: true,
    // Covers are full front+back wraps, so the display scorer penalises them and
    // ranks them below standard 2D/3D fronts.
    fullWrapCover: true,
    // Scans de jaquettes complètes, toujours à plat.
    flatCoverScans: true,
    platformAgnosticMetadata: true,
    websiteUrl: "https://www.thecoverproject.net/",
    notes: "Jaquettes custom haute qualité (souvent PAL/EU).",
  },
  evidence: {
    label: "Cover Project",
    sourceWeight: 0.41,
    canonical: true,
  },
  createMetadataAdapter: () => ({
    id: "coverproject",
    async resolve({ name, platform }) {
      return (await fetchFromCoverProject(
        name,
        platform,
      )) as MetadataResult | null;
    },
  }),
  // kind `cover` + label custom — pas le défaut metadata.
  testHandlers: {
    "coverproject-metadata": {
      label: "The Cover Project - Covers",
      kind: "cover",
      run: (query, type) =>
        fetchCoverFromCoverProject(
          query,
          type === "games" ? "Nintendo Switch" : "",
        ),
    },
  },
  buildTeardownMetadataTasks(ctx) {
    return teardownMetadataWhen(
      ctx,
      "TheCoverProject",
      async () => {
        const coverUrl = await fetchCoverFromCoverProject(
          ctx.name,
          ctx.platform || "",
        );
        if (!coverUrl) return null;
        return {
          title: ctx.name,
          imageUrl: coverUrl,
          attachments: [
            { type: "cover", url: coverUrl, source: "coverproject" },
          ],
        };
      },
      "games",
    );
  },
  mappingProbe: {
    sampleInput: "The Legend of Zelda: Skyward Sword (Wii)",
    context: {
      name: "The Legend of Zelda: Skyward Sword",
      platform: "Nintendo Wii",
    },
  },
  runMappingProbe: async () => {
    const title = "The Legend of Zelda: Skyward Sword";
    const url = await fetchCoverFromCoverProject(title, "Nintendo Wii");
    if (!url) return null;
    return rawProbe({ url, title });
  },
  collectMappingRawKeys: async (context) => {
    const ctx = probeContextOrDefault(context, {
      name: "The Legend of Zelda: Skyward Sword",
      platform: "Nintendo Wii",
    });
    return mappingRawKeysFromFetch(async () => {
      const url = await fetchCoverFromCoverProject(
        ctx.name,
        ctx.platform || "Nintendo Wii",
      );
      return url ? { title: ctx.name, imageUrl: url } : null;
    });
  },
});

export { fetchCoverFromCoverProject, fetchFromCoverProject } from "./resolver";
export {
  buildCoverProjectCdnCandidates,
  fetchCoverFromCoverProjectCdn,
  slugCoverProjectTitle,
} from "./cdnLookup";
