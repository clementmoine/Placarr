import { describe, expect, it } from "vitest";

import { parseYugipediaSetDate } from "./yugipediaSets";

const PAGE = `{{Infobox set
| prefix          = BLGG
| jp_release_date = April 25, 2026
| na_release_date = June 5, 2026
| eu_release_date = June 4, 2026<!-- https://example.test -->
| pt_release_date =
}}`;

describe("date d'une série chez Yugipedia", () => {
  it("garde la première sortie du TCG, pas celle du Japon", () => {
    expect(parseYugipediaSetDate("BLGG", PAGE)).toBe("2026-06-04");
  });

  it("accepte un préfixe imprimé par langue", () => {
    const page = `| en_prefix = LON-EN\n| na_release_date = March 1, 2003\n| eu_release_date = March 2004`;
    expect(parseYugipediaSetDate("lon", page)).toBe("2003-03-01");
  });

  it("refuse une page d'une autre série, ou sans jour précis", () => {
    expect(parseYugipediaSetDate("MRL", PAGE)).toBeNull();
    expect(
      parseYugipediaSetDate(
        "X1",
        "| prefix = X1\n| eu_release_date = August 2026",
      ),
    ).toBeNull();
    expect(
      parseYugipediaSetDate(
        "25TH",
        "| prefix = 25TH\n| jp_release_date = January 25, 2022",
      ),
    ).toBeNull();
  });
});
