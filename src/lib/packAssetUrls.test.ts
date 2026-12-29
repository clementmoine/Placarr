import { describe, expect, it } from "vitest";

import {
  assetsPackBase,
  assetsPrintFaceUrl,
  identifyMatchDisplayUrl,
  identifyMatchFaceUrl,
  isDiskCardArtUrl,
  isPrintRoleAssetUrl,
  pokemonCardTextureUrl,
  pokemonFaceFileFromTex,
  rewriteAssetPackUrl,
  rewriteAssetUrlForPrintKeyChange,
} from "./packAssetUrls";

describe("isPrintRoleAssetUrl / isDiskCardArtUrl", () => {
  it("distinguishes print roles from disk art paths", () => {
    expect(
      isPrintRoleAssetUrl("/assets/naruto/carddass/prints/s1-ni0017-fr/face"),
    ).toBe(true);
    expect(
      isDiskCardArtUrl(
        "/assets/naruto/carddass/cards/fr/s1/ni0017/art.carddass.jpg",
      ),
    ).toBe(true);
    expect(
      isPrintRoleAssetUrl(
        "/assets/naruto/carddass/cards/fr/s1/ni0017/art.carddass.jpg",
      ),
    ).toBe(false);
    expect(
      isDiskCardArtUrl("/assets/naruto/carddass/prints/s1-ni0017-fr/face"),
    ).toBe(false);
  });
});

describe("assetsPrintFaceUrl", () => {
  it("uses the shelf stem (set-id-lang) without the finish", () => {
    expect(
      assetsPrintFaceUrl("naruto/carddass", "naruto:s1-cl0001", "fr", "thumb"),
    ).toBe("/assets/naruto/carddass/prints/s1-cl0001-fr/thumb");
    expect(
      assetsPrintFaceUrl("naruto/carddass", "naruto:s5-ni0229", "fr", "thumb"),
    ).toBe("/assets/naruto/carddass/prints/s5-ni0229-fr/thumb");
    expect(
      assetsPrintFaceUrl(
        "naruto/carddass",
        "naruto:promo-te0107",
        "ja",
        "thumb",
      ),
    ).toBe("/assets/naruto/carddass/prints/promo-te0107-ja/thumb");
    expect(
      assetsPrintFaceUrl(
        "naruto/carddass",
        "naruto:s1-ni0019-prerelease",
        "fr",
      ),
    ).toBe("/assets/naruto/carddass/prints/prerelease-ni0019-fr/face");
  });

  it("keeps the characters a print key may carry (`.`, `!`, `?`)", () => {
    // Les effacer comme dans l'URL d'un objet rendait la clé introuvable : 404.
    expect(
      assetsPrintFaceUrl("naruto/kayou", "kayou:badge-nr.br.002", "en"),
    ).toBe("/assets/naruto/kayou/prints/badge-nr.br.002-en/face");
    expect(assetsPrintFaceUrl("pokemon", "pokemon:swsh10.5-004", "fr")).toBe(
      "/assets/pokemon/prints/swsh10.5-004-fr/face",
    );
    expect(assetsPrintFaceUrl("pokemon", "pokemon:exu-?", "en")).toBe(
      "/assets/pokemon/prints/exu-%3F-en/face",
    );
  });

  it("keeps the set on Mythos parallel stems (v / vv2)", () => {
    // Grouping-first `v-0104-fr` 404s — art lives under cards/fr/ks1promo/0104-v/.
    expect(
      assetsPrintFaceUrl(
        "naruto/mythos",
        "mythos:ks1promo-0104-v",
        "fr",
        "face",
      ),
    ).toBe("/assets/naruto/mythos/prints/ks1promo-0104-v-fr/face");
    expect(
      assetsPrintFaceUrl(
        "naruto/mythos",
        "mythos:ks1promo-0133-vv2",
        "fr",
        "thumb",
      ),
    ).toBe("/assets/naruto/mythos/prints/ks1promo-0133-vv2-fr/thumb");
  });
});

describe("identifyMatchFaceUrl", () => {
  it("serves the indexed file when the set code itself contains a hyphen", () => {
    // `pokemon:sv3-5-001` still parses as set sv3 / number 5 / grouping 001
    // (hyphen inside the real set code). The stem keeps set+number+grouping so
    // it round-trips; the disk folder is `sv3-5/001`, so callers with artRel
    // must prefer that path or the tile stays gray.
    expect(identifyMatchDisplayUrl("pokemon", "pokemon:sv3-5-001", "fr")).toBe(
      "/assets/pokemon/prints/sv3-5-001-fr/thumb",
    );
    expect(
      identifyMatchFaceUrl({
        pack: "pokemon",
        artRel: "cards/fr/sv3-5/001/art.webp",
        printKey: "pokemon:sv3-5-001",
        lang: "fr",
      }),
    ).toBe("/assets/pokemon/cards/fr/sv3-5/001/art.webp");
  });

  it("refuses an artRel that climbs out of the pack", () => {
    expect(
      identifyMatchFaceUrl({
        pack: "pokemon",
        artRel: "cards/../../etc/passwd",
        printKey: "pokemon:sv1-001",
        lang: "fr",
      }),
    ).toBe("/assets/pokemon/prints/sv1-001-fr/thumb");
  });
});

describe("assetsPackBackRoleUrl / assetsSetBackRoleUrl", () => {
  it("builds role back URLs without filenames", async () => {
    const { assetsPackBackRoleUrl, assetsSetBackRoleUrl } =
      await import("./packAssetUrls");
    expect(assetsPackBackRoleUrl("naruto/carddass", "fr")).toBe(
      "/assets/naruto/carddass/backs/fr",
    );
    expect(assetsSetBackRoleUrl("lorcana", "1", "en")).toBe(
      "/assets/lorcana/backs/en/sets/1",
    );
  });
});

describe("rewriteAssetPackUrl", () => {
  it("rewrites legacy dbs/jcc sealed URLs onto dragonball/jcc", () => {
    expect(
      rewriteAssetPackUrl(
        "/assets/dbs/jcc/products/part1-booster-1188/fr/art.dbzcollection.jpg",
      ),
    ).toBe(
      "/assets/dragonball/jcc/products/part1-booster-1188/fr/art.dbzcollection.jpg",
    );
    expect(assetsPackBase("dbs/jcc")).toBe("/assets/dragonball/jcc");
  });

  it("leaves canonical and unrelated URLs alone", () => {
    expect(
      rewriteAssetPackUrl(
        "/assets/dragonball/jcc/products/part1-booster-1188/fr/art.jpg",
      ),
    ).toBe("/assets/dragonball/jcc/products/part1-booster-1188/fr/art.jpg");
    expect(rewriteAssetPackUrl("https://cdn.example/x.jpg")).toBe(
      "https://cdn.example/x.jpg",
    );
  });
});

describe("rewriteAssetUrlForPrintKeyChange", () => {
  it("moves the card folder when an art letter is assigned", () => {
    expect(
      rewriteAssetUrlForPrintKeyChange(
        "/assets/dragonball/jcc/cards/fr/part1/d0050/art.dbzcollection.jpg",
        "dbsjcc:part1-d0050",
        "dbsjcc:part1-d0050a",
      ),
    ).toBe(
      "/assets/dragonball/jcc/cards/fr/part1/d0050a/art.dbzcollection.jpg",
    );
  });

  it("moves home set + letter for multi-set clones", () => {
    expect(
      rewriteAssetUrlForPrintKeyChange(
        "/assets/dragonball/jcc/cards/fr/part3/d0123/art.dbzcollection.jpg",
        "dbsjcc:part3-d0123",
        "dbsjcc:part2-d0123b",
      ),
    ).toBe(
      "/assets/dragonball/jcc/cards/fr/part2/d0123b/art.dbzcollection.jpg",
    );
  });
});

/**
 * Promo `bsp` sets name their foil layer `<set>_foil_<lang>_<num>` with no
 * `_wp_`. Resolved by spelling alone it fell through to `art.webp`, so 66
 * cards asked for their own artwork as a foil mask — the effect lit the whole
 * card instead of being cut out. The same bundle can also carry a stray
 * `_foil_` texture no variant claims, which must *not* become a mask: naming
 * by spelling would have overwritten 48 real masks with those.
 *
 * Mirrors `canonical_face_filename` in `unity/extract.py`, whose `as_mask`
 * carries the same decision on the writing side.
 */
describe("pokemonFaceFileFromTex — the role decides, not the spelling", () => {
  it("names a claimed foil layer as the mask", () => {
    expect(
      pokemonFaceFileFromTex("bwbsp_fr_050", "bwbsp_foil_fr_050", "mask"),
    ).toBe("mask.webp");
  });

  it("leaves an unclaimed foil texture out of the mask slot", () => {
    // `me1/it/187` declares `me1_wp_it_187` as its mask; the `_foil_` file
    // beside it belongs to no variant.
    expect(pokemonFaceFileFromTex("me1_it_187", "me1_foil_it_187")).toBe(
      "art.webp",
    );
  });

  it("still reads the `_wp_` family without being told", () => {
    expect(pokemonFaceFileFromTex("xy1_fr_001", "xy1_wp_fr_001")).toBe(
      "mask.webp",
    );
    expect(pokemonFaceFileFromTex("xy1_fr_001", "xy1_wp_ph_fr_001")).toBe(
      "mask-ph.webp",
    );
    expect(pokemonFaceFileFromTex("xy1_fr_001", "xy1_etch_fr_001")).toBe(
      "etch.webp",
    );
  });

  it("names a plate that is neither art nor mask as the extraction wrote it", () => {
    // Cold foil `_cf` (Mew 30ᵉ Anniversaire mini, Méga-Gardevoir-ex or) :
    // ni `_wp_` ni `_etch_`, l'extraction l'écrit `extra-<texture>.webp`.
    expect(
      pokemonFaceFileFromTex("me5-5m_en_001", "me5-5m_foil_en_001", "plate"),
    ).toBe("extra-me5-5m_foil_en_001.webp");
    expect(
      pokemonFaceFileFromTex("me1_fr_187", "me1_foil_fr_187", "plate"),
    ).toBe("extra-me1_foil_fr_187.webp");
    // Les familles nommées gardent leur fichier canonique.
    expect(
      pokemonFaceFileFromTex("me5-5m_en_001", "me5-5m_etch_en_001", "plate"),
    ).toBe("etch.webp");
  });

  it("keeps the card's own stem as art whatever the role", () => {
    // A bundle whose texture matches its stem is the face, even when the
    // caller is looking for a mask.
    expect(pokemonFaceFileFromTex("xy1_fr_001", "xy1_fr_001", "mask")).toBe(
      "art.webp",
    );
  });

  it("pokemonCardTextureUrl with role mask never returns art.webp for _foil_ stems", () => {
    // Stamped (smbsp) + Rainbow Amplify (bwbsp) — same promo naming trap.
    for (const [bundle, tex] of [
      ["smbsp_fr_078", "smbsp_foil_fr_078"],
      ["svbsp_fr_045", "svbsp_foil_fr_045"],
      ["bwbsp_fr_050", "bwbsp_foil_fr_050"],
    ] as const) {
      expect(pokemonCardTextureUrl(bundle, tex, "mask")).toMatch(
        /\/mask\.webp$/,
      );
      expect(pokemonCardTextureUrl(bundle, tex, "mask")).not.toMatch(
        /\/art\.webp$/,
      );
      // Default role still means "not a claimed mask" → art fallback.
      expect(pokemonCardTextureUrl(bundle, tex)).toMatch(/\/art\.webp$/);
    }
  });
});
