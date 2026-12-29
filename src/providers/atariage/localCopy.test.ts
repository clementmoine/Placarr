import { describe, expect, it } from "vitest";

import { localImageCopyOnlySource } from "@/core/catalog/sourceTraits";
import {
  copiesStillPending,
  selectAttachmentsForLocalization,
  withoutForbiddenRemoteImages,
} from "@/core/enrich/media/attachmentLocalization";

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

  it("n'enregistre jamais le lien direct avant la copie, et garde les copies faites", () => {
    const cover = {
      type: "cover" as const,
      url: "https://covers.example/1.jpg",
      source: "launchbox",
    };
    const end = {
      type: "image" as const,
      url: "https://atariage.com/2600/carts/c_Joust_Red_end.jpg",
      source: "atariage",
    };
    const copy = { ...end, url: "/uploads/joust-end.webp" };
    const otherCopy = { ...cover, url: "/uploads/cover.webp" };
    expect(
      withoutForbiddenRemoteImages([cover, end], [copy, otherCopy]),
    ).toEqual([cover, copy]);
    expect(withoutForbiddenRemoteImages([cover, end])).toEqual([cover]);
  });

  it("retente la copie d'un ancien lien quand la source n'a pas répondu", () => {
    const end = {
      type: "image" as const,
      url: "https://atariage.com/2600/carts/c_Hero_end.jpg",
      source: "atariage",
      role: "cart-end-us",
    };
    const cover = {
      type: "cover" as const,
      url: "https://covers.example/1.jpg",
      source: "launchbox",
    };
    const copy = { ...end, url: "/uploads/hero-end.webp" };
    expect(copiesStillPending([end, cover, copy], [cover])).toEqual([end]);
    // La source a répondu : sa nouvelle liste fait foi.
    const fresh = { ...end, url: "https://atariage.com/2600/carts/new.jpg" };
    expect(copiesStillPending([end], [fresh])).toEqual([]);
  });
});
