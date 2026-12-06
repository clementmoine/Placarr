import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";

vi.mock("@/lib/http/httpClient", () => ({ httpGet: vi.fn() }));

import { httpGet } from "@/lib/http/httpClient";

import { fetchWikidataShelfArt } from "./shelfArt";

const mockedGet = vi.mocked(httpGet);
const THUMB_URL = "https://thumb.wikimedia.org/logo.png";

async function png(isTransparent: boolean): Promise<Buffer> {
  return sharp({
    create: {
      width: 2,
      height: 2,
      channels: 4,
      background: isTransparent
        ? { r: 0, g: 0, b: 0, alpha: 0 }
        : { r: 0, g: 0, b: 0, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

function configureWikimedia({
  license = "Public domain",
  image,
}: {
  license?: string;
  image: Buffer;
}) {
  mockedGet.mockImplementation(async (url, options) => {
    const params = options?.params as Record<string, unknown> | undefined;
    if (params?.action === "wbsearchentities") {
      return {
        data: {
          search: [
            {
              id: "Q864",
              label: "Pokémon",
              description: "franchise médiatique",
              match: { text: "Pokémon" },
            },
            {
              id: "Q123",
              label: "Pokémon GO",
              description: "jeu vidéo",
              match: { text: "Pokémon GO" },
            },
          ],
        },
      } as never;
    }
    if (params?.action === "wbgetentities") {
      return {
        data: {
          entities: {
            Q864: {
              labels: { fr: { value: "Pokémon" } },
              descriptions: { fr: { value: "franchise médiatique" } },
              claims: {
                P154: [
                  {
                    mainsnak: {
                      datavalue: { value: "International Pokémon logo.svg" },
                    },
                  },
                ],
              },
            },
          },
        },
      } as never;
    }
    if (params?.action === "query") {
      return {
        data: {
          query: {
            pages: {
              "1": {
                title: "File:International Pokémon logo.svg",
                imageinfo: [
                  {
                    url: "https://commons.wikimedia.org/wiki/Special:FilePath/International_Pok%C3%A9mon_logo.svg",
                    thumburl: THUMB_URL,
                    width: 1000,
                    height: 400,
                    thumbwidth: 512,
                    thumbheight: 205,
                    descriptionurl:
                      "https://commons.wikimedia.org/wiki/File:International_Pok%C3%A9mon_logo.svg",
                    extmetadata: {
                      LicenseShortName: { value: license },
                      LicenseUrl: { value: "" },
                      Artist: { value: "Example author" },
                    },
                  },
                ],
              },
            },
          },
        },
      } as never;
    }
    if (url === THUMB_URL) return { data: image } as never;
    throw new Error(`Unexpected request: ${url}`);
  });
}

describe("fetchWikidataShelfArt", () => {
  beforeEach(() => {
    mockedGet.mockReset();
  });

  it("returns an exact-name, openly licensed logo only when its thumbnail has alpha", async () => {
    configureWikimedia({ image: await png(true) });

    const suggestions = await fetchWikidataShelfArt("Pokémon");

    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]).toMatchObject({
      url: THUMB_URL,
      previewUrl: THUMB_URL,
      kind: "logo",
      tags: ["transparent"],
      provider: "wikidata",
      providerLabel: "Wikidata",
      sourceUrl:
        "https://commons.wikimedia.org/wiki/File:International_Pok%C3%A9mon_logo.svg",
      author: "Example author",
      licenseName: "Public domain",
      licenseUrl: null,
    });
    expect(mockedGet).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        params: expect.objectContaining({ action: "wbsearchentities" }),
      }),
    );
  });

  it("rejects opaque images and licenses that do not permit reuse", async () => {
    configureWikimedia({ image: await png(false) });
    await expect(fetchWikidataShelfArt("Pokémon")).resolves.toEqual([]);

    mockedGet.mockReset();
    configureWikimedia({ image: await png(true), license: "CC BY-NC 4.0" });
    await expect(fetchWikidataShelfArt("Pokémon")).resolves.toEqual([]);
  });

  it("accepts Creative Commons attribution licenses", async () => {
    configureWikimedia({
      image: await png(true),
      license: "CC BY-SA 4.0",
    });

    await expect(fetchWikidataShelfArt("Pokémon")).resolves.toMatchObject([
      { licenseName: "CC BY-SA 4.0" },
    ]);
  });

  it("does not accept a merely similar Wikidata search result", async () => {
    mockedGet.mockImplementation(async (_url, options) => {
      const params = options?.params as Record<string, unknown> | undefined;
      if (params?.action === "wbsearchentities") {
        return {
          data: {
            search: [
              {
                id: "Q123",
                label: "Pokémon GO",
                match: { text: "Pokémon GO" },
              },
            ],
          },
        } as never;
      }
      throw new Error(
        "A non-exact hit must not trigger entity or image lookups",
      );
    });

    await expect(fetchWikidataShelfArt("Pokémon")).resolves.toEqual([]);
    expect(mockedGet).toHaveBeenCalledTimes(1);
  });
});
