import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  assembleOfficialDataCarddassChecklist,
  harvestNaoYoshiSeesaa,
  mergeChecklistWithPrevious,
  writeOfficialDataCarddassChecklist,
} from "./harvest";

const httpGet = vi.hoisted(() => vi.fn());
vi.mock("@/lib/http/httpClient", async (original) => ({
  ...(await original<object>()),
  httpGet,
}));

const card = (printed: string, name: string, note?: string) => {
  const [prefix, number] = printed.split("-");
  return {
    printed,
    set: (prefix ?? "").toLowerCase(),
    number: number ?? "",
    name,
    nameJa: name,
    ...(note ? { note } : {}),
  };
};

describe("mergeChecklistWithPrevious", () => {
  it("keeps cards whose source was not re-read instead of shrinking", () => {
    // 2026-11-22 : `staging/official` (hand mirror) gone → Sync re-assembled
    // 125 cards and overwrote the 1 482-card checklist.
    const previous = {
      cards: [card("DN-001", "ナルト"), card("NF-002", "旧名")],
      sources: ["dn/battle_card.csv", "nf/nf1.php"],
    };
    const assembled = {
      cards: [card("NF-002", "うずまきナルト(疾風伝)", "suruga-ya GL411753")],
      byPrefix: { NF: 1 },
      sources: ["suruga-scan-gl411.json"],
    };

    const merged = mergeChecklistWithPrevious(assembled, previous);

    expect(merged.cards.map((c) => `${c.printed}:${c.name}`)).toEqual([
      "DN-001:ナルト",
      // A card read again this run wins over the stored one.
      "NF-002:うずまきナルト(疾風伝)",
    ]);
    expect(merged.byPrefix).toEqual({ DN: 1, NF: 1 });
    expect(merged.sources).toEqual([
      "dn/battle_card.csv",
      "nf/nf1.php",
      "suruga-scan-gl411.json",
    ]);
  });

  it("is the assembly itself when there is no previous checklist", () => {
    const assembled = {
      cards: [card("NX-001", "a")],
      byPrefix: { NX: 1 },
      sources: ["nx/cat69001.html"],
    };
    expect(mergeChecklistWithPrevious(assembled, null)).toEqual(assembled);
  });
});

describe("assembleOfficialDataCarddassChecklist — Suruga", () => {
  it("nomme par les annonces les seules cartes qu'aucune liste ne porte", () => {
    const { cards } = assembleOfficialDataCarddassChecklist({
      stagingRoot: mkdtempSync(path.join(tmpdir(), "dcd-suruga-")),
      hinokunianFacts: null,
      ebaySeed: [{ printed: "NX-175", nameJa: "我愛羅" }],
      surugaListings: [
        { id: "GL1", printed: "NX-174", title: "NARUTO/NX-174[N]：綱手" },
        { id: "GL2", printed: "NX-175", title: "NARUTO/NX-175[N]：autre" },
        { id: "GL3", printed: "NX-176" },
      ],
    });
    expect(cards.map((c) => [c.printed, c.name, c.note])).toEqual([
      ["NX-174", "綱手", "suruga-ya GL1"],
      ["NX-175", "我愛羅", "ebay seed"],
    ]);
  });
});

describe("assembleOfficialDataCarddassChecklist", () => {
  it("reads the DN table from the archived battle_card.shtml", () => {
    // The page's own CSV was never archived; the page carries the same table.
    const stagingRoot = mkdtempSync(path.join(tmpdir(), "dcd-assemble-"));
    const dn = path.join(stagingRoot, "official", "dn");
    mkdirSync(dn, { recursive: true });
    writeFileSync(
      path.join(dn, "battle_card.shtml"),
      Buffer.from(
        new TextEncoder().encode(
          '<table><tr><td align="center">DN-001T</td><td align="left">NARUTO</td></tr></table>',
        ),
      ),
    );
    const assembled = assembleOfficialDataCarddassChecklist({
      stagingRoot,
      hinokunianFacts: null,
      surugaListings: [],
    });
    expect(assembled.sources).toContain("dn/battle_card.shtml");
    expect(assembled.cards.map((c) => c.printed)).toContain("DN-001T");
  });
});

describe("assembleOfficialDataCarddassChecklist — hinokunian", () => {
  it("takes DN / DT from the live hinokunian harvest (cardbattle pages)", () => {
    const stagingRoot = mkdtempSync(path.join(tmpdir(), "dcd-hino-"));
    const assembled = assembleOfficialDataCarddassChecklist({
      stagingRoot,
      hinokunianFacts: {
        version: 1,
        source: "hinokunian",
        lang: "ja",
        capturedAt: "2026-08-19T22:27:29.613Z",
        releaseCount: 2,
        cardCount: 3,
        releases: [
          {
            path: "cardbattle4.html",
            label: "第四弾",
            cards: [
              {
                printed: "DT-001",
                name: "うずまきナルト",
                subtitle: null,
                rarity: null,
                editionNote: null,
                extra: [],
              },
              {
                printed: "DN-133T",
                name: "我愛羅",
                subtitle: null,
                rarity: null,
                editionNote: null,
                extra: [],
              },
            ],
          },
          {
            // Carddass JP release — not Data Carddass.
            path: "kan1.html",
            label: "巻ノ壱",
            cards: [
              {
                printed: "忍-1",
                name: "ナルト",
                subtitle: null,
                rarity: null,
                editionNote: null,
                extra: [],
              },
            ],
          },
        ],
      } as never,
    });
    const printed = assembled.cards.map((c) => c.printed);
    expect(printed).toEqual(expect.arrayContaining(["DN-133T", "DT-001"]));
    expect(printed).not.toContain("忍-1");
    expect(assembled.sources).toContain("hinokunian cardbattle");
  });
});

describe("relevés faits à la main, sans data/", () => {
  let root = "";
  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), "dcd-main-"));
    vi.stubEnv("PLACARR_DATA_DIR", path.join(root, "data"));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    rmSync(root, { recursive: true, force: true });
  });

  it("les annonces eBay nomment des cartes, même sans photo retenue", () => {
    const out = writeOfficialDataCarddassChecklist({
      stagingRoot: path.join(root, "staging"),
      outPath: path.join(root, "out.json"),
    });
    const printed = out.cards.map((c) => c.printed);
    expect(printed).toContain("NX-002");
    // Annonce sans `imageId` : la carte n'existe que par elle.
    expect(printed).toContain("DN-21T");
  });

  it("les trois articles refusés par le site restent au relevé", async () => {
    httpGet.mockRejectedValue(new Error("403"));
    const ledger = await harvestNaoYoshiSeesaa();
    expect(ledger.articles.map((a) => [a.id, a.rows])).toEqual([
      ["387082531", 112],
      ["387083386", 178],
      ["387083772", 251],
    ]);
    expect(ledger.rows).toHaveLength(541);
    expect(ledger.rows.find((r) => r.printed === "NF-003")).toEqual({
      printed: "NF-003",
      nameJa: "うずまきナルト",
      rarity: null,
      barcodeData: "NF5PX4963",
      cabinet: "nf",
      articleId: "387083386",
    });
  });
});
