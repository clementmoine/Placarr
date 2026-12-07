import { describe, expect, it } from "vitest";

import { localImageCopyOnlySource } from "@/core/catalog/sourceTraits";
import { selectAttachmentsForLocalization } from "@/core/enrich/media/attachmentLocalization";

describe("AtariAge images are only shown from their local copy", () => {
  it("declares the trait", () => {
    expect(localImageCopyOnlySource("atariage")).toBe(true);
    expect(localImageCopyOnlySource("launchbox")).toBe(false);
  });

  it("is always downloaded, even past the localization cap", () => {
    const covers = Array.from({ length: 5 }, (_, index) => ({
      type: "cover" as const,
      url: `https://covers.example/${index}.jpg`,
      source: "launchbox",
    }));
    const end = {
      type: "image" as const,
      url: "https://atariage.com/2600/carts/c_RiverRaid_end.jpg",
      source: "atariage",
    };
    const selected = selectAttachmentsForLocalization([...covers, end], 3);
    expect(selected.map((attachment) => attachment.url)).toContain(end.url);
    expect(selected).toHaveLength(4);
  });
});
