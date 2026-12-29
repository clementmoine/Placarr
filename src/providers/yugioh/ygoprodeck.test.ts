import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { packCardDir } from "@/lib/packPaths";
import { createLocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";

import { YUGIOH_PACK_ID } from "./pack";
import {
  dropYgoprodeckFacesFiledAsFrench,
  expandYgoprodeckCardPrints,
  primaryYgoprodeckImageUrl,
  type YgoprodeckCard,
} from "./ygoprodeck";

describe("ygoprodeck expand", () => {
  const sample: YgoprodeckCard = {
    id: 46986414,
    name: "Dark Magician",
    card_sets: [
      { set_code: "LOB-EN005", set_rarity: "Ultra Rare" },
      { set_code: "LDD-F005", set_rarity: "Ultra Rare" },
      { set_code: "bad" },
    ],
    card_images: [
      {
        id: 46986414,
        image_url: "https://images.ygoprodeck.com/images/cards/46986414.jpg",
      },
    ],
  };

  it("expands valid set codes into printKeys", () => {
    const rows = expandYgoprodeckCardPrints(sample);
    expect(rows.map((r) => r.printKey)).toEqual([
      "yugioh:lob-en005",
      "yugioh:ldd-f005",
    ]);
    expect(rows[0]?.passcode).toBe(46986414);
  });

  it("reads primary image URL", () => {
    expect(primaryYgoprodeckImageUrl(sample)).toContain("46986414.jpg");
  });
});

describe("dropYgoprodeckFacesFiledAsFrench", () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(path.join(os.tmpdir(), "ygoprodeck-"));
    vi.stubEnv("PLACARR_DATA_DIR", root);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(root, { recursive: true, force: true });
  });

  it("retire l'image anglaise du dossier français, garde l'originale et les vrais scans", () => {
    const index = createLocalPrintsIndex(YUGIOH_PACK_ID);
    const art = "art.ygoprodeck.webp";
    const faces = [
      { number: "en033", lang: "en", art },
      { number: "fr033", lang: "fr", art },
      { number: "fr001", lang: "fr", art: "art.scanflip.webp" },
    ];
    const file = (face: (typeof faces)[number]) =>
      path.join(
        packCardDir(YUGIOH_PACK_ID, {
          set: "dr2",
          lang: face.lang,
          card: face.number,
        }),
        face.art,
      );
    index.writePrints(
      faces.map(({ number, lang }) => ({
        printKey: `yugioh:dr2-${number}`,
        setCode: "dr2",
        number,
        cardType: "dr2",
        titles: [{ lang, fullName: number }],
      })),
    );
    for (const face of faces) {
      mkdirSync(path.dirname(file(face)), { recursive: true });
      writeFileSync(file(face), "image");
    }
    index.writeAssets(
      faces.map((face) => ({
        printKey: `yugioh:dr2-${face.number}`,
        lang: face.lang,
        art: face.art,
      })),
    );

    expect(dropYgoprodeckFacesFiledAsFrench(index)).toBe(1);
    expect(faces.map((face) => existsSync(file(face)))).toEqual([
      true,
      false,
      true,
    ]);
    expect(
      Object.fromEntries(
        index.listRowsForLanguage("fr").map((row) => [row.number, row.art]),
      ),
    ).toEqual({ fr033: null, fr001: "art.scanflip.webp" });
    expect(dropYgoprodeckFacesFiledAsFrench(index)).toBe(0);
  });
});
