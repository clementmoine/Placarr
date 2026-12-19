import { describe, expect, it } from "vitest";

import {
  ccgtraderCardImagesApiUrl,
  parseCcgtraderCardImages,
} from "./cardImages";
import { CCGTRADER_API_ORIGIN } from "./site";

describe("ccgtraderCardImagesApiUrl", () => {
  it("lists every card of a game with its legacy id and default image", () => {
    const url = ccgtraderCardImagesApiUrl("naruto-ccg");
    expect(url).toContain(`${CCGTRADER_API_ORIGIN}/items/card?`);
    expect(url).toContain(
      "filter%5Bset_id%5D%5Bseries_id%5D%5Bgame_id%5D%5Bslug%5D%5B_eq%5D=naruto-ccg",
    );
    expect(url).toContain(
      "fields=old_id,default_variant_id.image_file,default_variant_id.image_url",
    );
    expect(url).toContain("limit=-1");
  });
});

describe("parseCcgtraderCardImages", () => {
  it("maps the legacy card id to the api2 asset URL", () => {
    const images = parseCcgtraderCardImages([
      {
        old_id: 278401,
        default_variant_id: {
          image_file: "01a1e661-c799-7918-9ca5-e2791077d3af",
          image_url: null,
        },
      },
      {
        old_id: "278402",
        default_variant_id: {
          image_file: null,
          image_url: "https://cdn.example/face.jpg",
        },
      },
      { old_id: 278403, default_variant_id: null },
      { old_id: null, default_variant_id: { image_file: "orphan" } },
    ]);
    expect([...images]).toEqual([
      [
        278401,
        `${CCGTRADER_API_ORIGIN}/assets/01a1e661-c799-7918-9ca5-e2791077d3af`,
      ],
      [278402, "https://cdn.example/face.jpg"],
    ]);
  });
});
