import { describe, expect, it } from "vitest";

import type { PrintCandidate } from "@/types/providerModule";

import {
  catalogLinkItemPatch,
  decideCatalogLink,
  deriveItemCatalogOrigin,
  MAX_TITLE_PROPOSALS,
  parseCatalogIdentitySnapshot,
} from "./catalogLink";
import { textMatchKey } from "@/lib/text/fold";

function print(
  printKey: string,
  title: string,
  extra: Partial<PrintCandidate> = {},
): PrintCandidate {
  return { printKey, title, reference: "1/100", ...extra };
}

describe("textMatchKey", () => {
  it("ignores case, accents and punctuation", () => {
    expect(textMatchKey("Élsa — Esprit de l'hiver")).toBe(
      textMatchKey("elsa esprit de l hiver"),
    );
  });
});

describe("decideCatalogLink", () => {
  it("links automatically on a unique barcode in the synced pack", () => {
    const decision = decideCatalogLink({
      itemName: "Display",
      sealedByBarcode: {
        confidence: "sure",
        productKey: "packa::display-1",
        packId: "packa",
      },
      sealedPackId: "packa",
      titleCandidates: [],
    });
    expect(decision).toMatchObject({
      action: "link",
      method: "barcode",
      target: { kind: "sealed", key: "packa::display-1" },
    });
  });

  it("proposes the matching Japanese title across widths while retaining voicing", () => {
    const decision = decideCatalogLink({
      itemName: "ｶﾞﾝﾀﾞﾑ ０２",
      sealedByBarcode: null,
      titleCandidates: [
        print("wrong-voice", "カンダム 02"),
        print("wrong-number", "ガンダム 03"),
        print("correct", "ガンダム 02"),
      ],
    });
    expect(decision).toMatchObject({
      action: "propose",
      method: "title",
      targets: [expect.objectContaining({ key: "correct" })],
    });
  });

  it("waits for the owning pack Sync when the barcode belongs elsewhere", () => {
    const decision = decideCatalogLink({
      itemName: "Display",
      sealedByBarcode: {
        confidence: "sure",
        productKey: "packb::display-1",
        packId: "packb",
      },
      sealedPackId: "packa",
      titleCandidates: [],
    });
    expect(decision.action).toBe("none");
  });

  it("only proposes when a barcode is shared by several products", () => {
    const decision = decideCatalogLink({
      itemName: "Display",
      sealedByBarcode: {
        confidence: "doubt",
        hits: [
          { packId: "packa", productKey: "packa::x" },
          { packId: "packb", productKey: "packb::y" },
        ],
      },
      titleCandidates: [],
    });
    expect(decision).toMatchObject({ action: "propose", method: "barcode" });
    if (decision.action === "propose") {
      expect(decision.targets.map((t) => t.key)).toEqual([
        "packa::x",
        "packb::y",
      ]);
    }
  });

  it("never links on a title alone, only proposes exact title matches", () => {
    const decision = decideCatalogLink({
      itemName: "Chiot dalmatien",
      sealedByBarcode: null,
      titleCandidates: [
        print("game:1-1", "Chiot dalmatien"),
        print("game:1-2", "Chiot dalmatien - Pongo"),
        print("game:2-1", "chiot dalmatien"),
      ],
    });
    expect(decision).toMatchObject({ action: "propose", method: "title" });
    if (decision.action === "propose") {
      expect(decision.targets.map((t) => t.key)).toEqual([
        "game:1-1",
        "game:2-1",
      ]);
    }
  });

  it("skips candidates printed in another language than the copy", () => {
    const decision = decideCatalogLink({
      itemName: "Pikachu",
      itemLanguage: "fr",
      sealedByBarcode: null,
      titleCandidates: [
        print("game:1", "Pikachu", { language: "en" }),
        print("game:2", "Pikachu", { language: "fr" }),
      ],
    });
    expect(decision.action === "propose" && decision.targets).toHaveLength(1);
  });

  it("stays silent when a title is too ambiguous", () => {
    const decision = decideCatalogLink({
      itemName: "Pikachu",
      sealedByBarcode: null,
      titleCandidates: Array.from({ length: MAX_TITLE_PROPOSALS + 1 }, (_, i) =>
        print(`game:${i}`, "Pikachu"),
      ),
    });
    expect(decision.action).toBe("none");
  });

  it("never re-proposes or re-links what the user refused or undid", () => {
    expect(
      decideCatalogLink({
        itemName: "Display",
        sealedByBarcode: {
          confidence: "sure",
          productKey: "packa::display-1",
          packId: "packa",
        },
        titleCandidates: [print("game:1", "Display")],
        blockedKeys: new Set(["packa::display-1", "game:1"]),
      }).action,
    ).toBe("none");
  });
});

describe("catalogLinkItemPatch", () => {
  const current = {
    kind: "object",
    printKey: null,
    skuKey: null,
    skuName: null,
    setCode: null,
  };

  it("adds the sealed identity without touching the user's title", () => {
    expect(
      catalogLinkItemPatch(current, {
        kind: "sealed",
        key: "packa::display-1",
        packId: "packa",
        title: "Display S1",
        imageUrl: null,
      }),
    ).toEqual({
      kind: "sealed",
      skuKey: "packa::display-1",
      skuName: "Display S1",
    });
  });

  it("keeps a set code the user already chose", () => {
    expect(
      catalogLinkItemPatch(
        { ...current, setCode: "s5" },
        {
          kind: "print",
          key: "game:1",
          providerId: "p",
          title: "X",
          reference: null,
          imageUrl: null,
          setCode: "s1",
        },
      ),
    ).toEqual({ kind: "card", printKey: "game:1", setCode: "s5" });
  });
});

describe("parseCatalogIdentitySnapshot", () => {
  it("round-trips a snapshot and rejects garbage", () => {
    const snap = {
      kind: "object",
      printKey: null,
      skuKey: null,
      skuName: null,
      setCode: "s1",
    };
    expect(parseCatalogIdentitySnapshot(JSON.stringify(snap))).toEqual(snap);
    expect(parseCatalogIdentitySnapshot("not json")).toBeNull();
    expect(parseCatalogIdentitySnapshot(null)).toBeNull();
  });
});

describe("deriveItemCatalogOrigin", () => {
  const at = new Date("2026-11-29T10:00:00Z");

  it("reports a catalogue item added from the catalogue", () => {
    expect(deriveItemCatalogOrigin({ printKey: "game:1" }, [])).toEqual({
      kind: "catalogue",
    });
  });

  it("reports an automatic link with its date and method", () => {
    expect(
      deriveItemCatalogOrigin({ skuKey: "packa::x" }, [
        {
          id: "l1",
          status: "linked",
          method: "barcode",
          targetKey: "packa::x",
          createdAt: at,
          decidedAt: at,
        },
      ]),
    ).toEqual({
      kind: "linked",
      linkId: "l1",
      method: "barcode",
      linkedAt: at,
    });
  });

  it("reports a manual item and its pending proposals", () => {
    expect(
      deriveItemCatalogOrigin({ metadataId: "m1" }, [
        {
          id: "l1",
          status: "proposed",
          method: "title",
          targetKey: "game:1",
          createdAt: at,
        },
        {
          id: "l2",
          status: "rejected",
          method: "title",
          targetKey: "game:2",
          createdAt: at,
        },
      ]),
    ).toEqual({ kind: "manual", enriched: true, pendingProposals: 1 });
  });
});
