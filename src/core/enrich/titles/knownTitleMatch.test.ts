import { describe, expect, it } from "vitest";

import { pickBestKnownTitleMatch } from "./knownTitleMatch";

// Résultats d'une recherche par titre français sur un catalogue anglophone :
// trois épisodes de la même série, dont le bon.
const SERIES_HITS = [
  { name: "Professor Layton and the Diabolical Box" },
  { name: "Professor Layton and the Last Specter" },
  { name: "Professor Layton and the Unwound Future" },
];
const FR_TITLE = "Professeur Layton et la boîte de Pandore";

describe("pickBestKnownTitleMatch", () => {
  it("picks the hit that matches a title already known for the object", () => {
    // Le titre anglais vient d'une autre source (catalogue local) via MatchContext.
    const pick = pickBestKnownTitleMatch(SERIES_HITS, (hit) => hit.name, [
      FR_TITLE,
      "Professor Layton and the Diabolical Box",
    ]);
    expect(pick?.name).toBe("Professor Layton and the Diabolical Box");
  });

  it("is order-independent: the right hit wins wherever it sits", () => {
    const pick = pickBestKnownTitleMatch(
      [...SERIES_HITS].reverse(),
      (hit) => hit.name,
      [FR_TITLE, "Professor Layton and the Diabolical Box"],
    );
    expect(pick?.name).toBe("Professor Layton and the Diabolical Box");
  });

  it("returns null when nothing aligns with any known title", () => {
    expect(
      pickBestKnownTitleMatch(
        [{ name: "Tetris" }, { name: "Dr. Mario" }],
        (hit) => hit.name,
        [FR_TITLE],
      ),
    ).toBeNull();
  });

  it("breaks exact ties with the caller's preference", () => {
    const pick = pickBestKnownTitleMatch(
      [
        { name: "Hades", verified: false },
        { name: "Hades", verified: true },
      ],
      (hit) => hit.name,
      ["Hades"],
      { preferOnTie: (a, b) => Number(b.verified) - Number(a.verified) },
    );
    expect(pick?.verified).toBe(true);
  });
});
