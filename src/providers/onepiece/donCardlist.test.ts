/**
 * Official DON!! cardlist → printKeys (no live download).
 */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { packCardDir } from "@/lib/packPaths";
import { createLocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";

import {
  DON_CARDLIST_FACE,
  installOnepieceDonCardlistFaces,
  buildDonCardlistPrintWrites,
  donCollectorId,
  normalizeDonProductSetCode,
  type DonCardlistLedger,
} from "./donCardlist";
import { ONEPIECE_PACK_ID } from "./pack";
import { onepiecePrintKey } from "./printIdentity";

describe("donCollectorId / printKey", () => {
  it("maps PDF order onto Bandai-shaped DON-NNN keys", () => {
    expect(donCollectorId(1)).toBe("DON-001");
    expect(donCollectorId(90)).toBe("DON-090");
    expect(onepiecePrintKey(donCollectorId(1))).toBe("onepiece:don-001");
    expect(onepiecePrintKey(donCollectorId(262))).toBe("onepiece:don-262");
  });
});

describe("normalizeDonProductSetCode", () => {
  it.each([
    ["PRB-01", "prb01"],
    ["OP14", "op14"],
    ["OP-01", "op01"],
    ["ST-10", "st10"],
    ["EB-02", "eb02"],
    [null, null],
    ["", null],
  ] as const)("%s → %s", (raw, expected) => {
    expect(normalizeDonProductSetCode(raw)).toBe(expected);
  });
});

describe("buildDonCardlistPrintWrites", () => {
  const ledger: DonCardlistLedger = {
    uniqueCards: 2,
    sourceUrl: "https://www.onepiece-cardgame.com/pdf/don-cardlist.pdf",
    cards: [
      {
        donIndex: 1,
        page: 1,
        slot: 1,
        labelJa: "通常デザイン",
        productCode: null,
        file: "cards/001.jpeg",
      },
      {
        donIndex: 33,
        page: 4,
        slot: 6,
        labelJa: "プレミアムブースター ONE PIECE CARD THE BEST【PRB-01】",
        productCode: "PRB-01",
        file: "cards/033_prb-01.jpeg",
      },
    ],
  };

  it("seeds DON!! category with ja product caption + en code title", () => {
    const writes = buildDonCardlistPrintWrites(ledger);
    expect(writes).toHaveLength(2);

    const base = writes.find((w) => w.printKey === "onepiece:don-001");
    expect(base).toMatchObject({
      setCode: "don",
      number: "001",
      category: "DON!!",
      cardType: "don",
    });
    expect(base?.setCodes).toBeUndefined();
    expect(base?.titles.find((t) => t.lang === "ja")?.fullName).toBe(
      "通常デザイン",
    );
    expect(base?.titles.find((t) => t.lang === "en")?.fullName).toBe("DON!!");

    const prb = writes.find((w) => w.printKey === "onepiece:don-033");
    expect(prb?.setCodes).toEqual(["don", "prb01"]);
    expect(prb?.titles.find((t) => t.lang === "en")).toMatchObject({
      fullName: "DON!! (PRB-01)",
      rarity: "PRB-01",
    });
    expect(prb?.titles.find((t) => t.lang === "ja")?.fullName).toContain(
      "PRB-01",
    );
  });
});

describe("installOnepieceDonCardlistFaces", () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(path.join(os.tmpdir(), "don-"));
    vi.stubEnv("PLACARR_DATA_DIR", root);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(root, { recursive: true, force: true });
  });

  it("range la face du PDF japonais en japonais seulement et retire les copies d'avant", async () => {
    const extractDir = path.join(root, "extrait");
    mkdirSync(extractDir, { recursive: true });
    const ledger: DonCardlistLedger = {
      uniqueCards: 1,
      cards: [
        {
          donIndex: 1,
          page: 1,
          slot: 1,
          labelJa: "通常デザイン",
          productCode: null,
          file: "001.png",
        },
      ],
    };
    writeFileSync(path.join(extractDir, "ledger.json"), JSON.stringify(ledger));
    await sharp({
      create: { width: 8, height: 8, channels: 3, background: "#0a0" },
    })
      .png()
      .toFile(path.join(extractDir, "001.png"));
    const index = createLocalPrintsIndex(ONEPIECE_PACK_ID);
    index.writePrints(buildDonCardlistPrintWrites(ledger));
    const printKey = "onepiece:don-001";
    const dir = (lang: string) =>
      packCardDir(ONEPIECE_PACK_ID, { set: "don", lang, card: "001" });
    for (const lang of ["en", "fr"]) {
      mkdirSync(dir(lang), { recursive: true });
      writeFileSync(path.join(dir(lang), DON_CARDLIST_FACE), "copie");
    }
    // Une vraie face française, d'une autre source, ne bouge pas.
    writeFileSync(path.join(dir("fr"), "art.opecards.webp"), "vraie");
    index.writeAssets([
      { printKey, lang: "en", art: DON_CARDLIST_FACE },
      { printKey, lang: "fr", art: "art.opecards.webp" },
    ]);

    const run = () => installOnepieceDonCardlistFaces(index, { extractDir });
    await expect(run()).resolves.toEqual({
      faces: 1,
      skip: 0,
      fail: 0,
      dropped: 2,
    });

    expect(existsSync(path.join(dir("ja"), DON_CARDLIST_FACE))).toBe(true);
    expect(existsSync(path.join(dir("en"), DON_CARDLIST_FACE))).toBe(false);
    expect(existsSync(path.join(dir("fr"), DON_CARDLIST_FACE))).toBe(false);
    expect(existsSync(path.join(dir("fr"), "art.opecards.webp"))).toBe(true);
    const art = (lang: string) => index.listRowsForLanguage(lang)[0]?.art;
    expect(art("ja")).toBe(DON_CARDLIST_FACE);
    expect(art("en")).toBeNull();
    expect(art("fr")).toBe("art.opecards.webp");
    await expect(run()).resolves.toMatchObject({ skip: 1, dropped: 0 });
  });
});
