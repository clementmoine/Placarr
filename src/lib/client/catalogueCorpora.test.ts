import { describe, expect, it } from "vitest";

import {
  catalogueCorporaForMediaType,
  catalogueGameCorpora,
  type CatalogueCorpusRow,
} from "@/lib/client/catalogueCorpora";

function corpus(
  providerId: string,
  types: CatalogueCorpusRow["types"],
  capabilities: CatalogueCorpusRow["capabilities"] = [],
): CatalogueCorpusRow {
  return {
    providerId,
    label: providerId,
    dataPack: providerId,
    supplyMode: "local_catalog",
    types,
    capabilities,
    previewAvailable: false,
    status: {
      empty: false,
      stale: false,
      lastSyncAt: null,
    },
  };
}

describe("catalogue corpus groups", () => {
  it("keeps TCG corpora under cards and game corpora under games", () => {
    const corpora = [
      corpus("lorcana", ["tcg"]),
      corpus("launchbox", ["games"]),
      corpus("icollect", ["games", "hardware"]),
      corpus("iidb", ["games"], ["shelfArt"]),
      corpus("myludo", ["boardgames"]),
    ];

    expect(
      catalogueCorporaForMediaType(corpora, "tcg").map(
        ({ providerId }) => providerId,
      ),
    ).toEqual(["lorcana"]);
    expect(
      catalogueGameCorpora(corpora).map(({ providerId }) => providerId),
    ).toEqual(["launchbox", "icollect", "iidb"]);
  });
});
