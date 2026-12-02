import { describe, expect, it } from "vitest";

import { PROVIDERS } from "@/core/catalog/catalog";
import { shouldResolveProviderForGallery } from "@/core/enrich/metadataFetchGating";

const shop = PROVIDERS.find((provider) => provider.movieGallerySource);

describe("shouldResolveProviderForGallery — films", () => {
  it("réveille une boutique de jaquettes quand seules des affiches de cinéma sont là", () => {
    expect(shop).toBeDefined();
    expect(
      shouldResolveProviderForGallery(
        "movies",
        shop!,
        null,
        [
          {
            title: "Anastasia",
            attachments: [
              {
                type: "cover",
                url: "https://img.example/poster.jpg",
                source: "tmdb",
              },
            ],
          },
        ],
        "",
      ),
    ).toBe(true);
  });
});
