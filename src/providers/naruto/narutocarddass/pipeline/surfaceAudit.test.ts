import { describe, expect, it } from "vitest";

import {
  collectorFromNarutoPrintKey,
  isNarutoPromoSurface,
  narutoFrPhantoms,
  narutoSurfaceAuditLines,
  padNarutoFrCollector,
} from "./surfaceAudit";

describe("padNarutoFrCollector", () => {
  it("pads the FR Carddass families to four digits", () => {
    expect(padNarutoFrCollector("TE107")).toBe("te0107");
    expect(padNarutoFrCollector("ni9")).toBe("ni0009");
    expect(padNarutoFrCollector("n1363")).toBe("n1363");
  });
});

describe("narutoFrPhantoms", () => {
  it("keeps site-only numbers that no paper checklist nor FR face backs", () => {
    expect(
      narutoFrPhantoms({
        htmlRefs: ["NI309", "TE107", "TA90", "CL1"],
        absentFromPrinted: ["CL1"],
        onPaperChecklist: (disk) => disk === "te0107",
        hasFrArt: (disk) => disk === "ta0090",
      }),
    ).toEqual(["ni0309"]);
  });
});

describe("collectorFromNarutoPrintKey", () => {
  it("rebuilds the collector of promo, prerelease and grouped prints", () => {
    expect(collectorFromNarutoPrintKey("naruto:s1-te0107")).toBe("te0107");
    expect(collectorFromNarutoPrintKey("naruto:promo-te0107")).toBe(
      "te0107-promo",
    );
    expect(collectorFromNarutoPrintKey("naruto:prerelease-ni0019")).toBe(
      "ni0019-prerelease",
    );
  });
});

describe("isNarutoPromoSurface", () => {
  it("recognises a promo by key, set or reference", () => {
    expect(isNarutoPromoSurface({ printKey: "naruto:promo-te0107" })).toBe(
      true,
    );
    expect(isNarutoPromoSurface({ setCode: "PROMO" })).toBe(true);
    expect(isNarutoPromoSurface({ reference: "TE-107 · promo" })).toBe(true);
    expect(
      isNarutoPromoSurface({ printKey: "naruto:s1-te0107", setCode: "s1" }),
    ).toBe(false);
  });
});

describe("narutoSurfaceAuditLines", () => {
  it("résume par sorte, avec quelques exemples", () => {
    const lines = narutoSurfaceAuditLines({
      frPhantoms: ["ni0309", "ta0090"],
      frPhantomLeaks: [],
      findings: [
        {
          kind: "index-unattested-promo-eu-title",
          printKey: "naruto:promo-te0107",
          detail: "fr «Byakugan»",
        },
        {
          kind: "index-unattested-promo-eu-title",
          printKey: "naruto:promo-te0108",
          detail: "fr «X»",
        },
      ],
    });
    expect(lines[0]).toBe(
      "── contrôle des surfaces FR : 2 numéros fantômes (aucun dans les check-lists), 2 constats",
    );
    expect(lines).toContain(
      "   index-unattested-promo-eu-title (2) : naruto:promo-te0107 fr «Byakugan» ; naruto:promo-te0108 fr «X»",
    );
  });

  it("dit quand tout est propre", () => {
    expect(
      narutoSurfaceAuditLines({
        frPhantoms: [],
        frPhantomLeaks: [],
        findings: [],
      }),
    ).toEqual([
      "── contrôle des surfaces FR : 0 numéro fantôme, aucun constat",
    ]);
  });
});
