import { describe, expect, it, afterEach } from "vitest";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import type { NikitaCardFacts } from "../parse/nikita";
import { mergeGgClassicTitlesIntoIndex } from "./narutocardgameGg";
import { loadNarutoCardsCaLedger } from "./narutocardsCa";
import { factsByDiskId } from "./nikita";
import { repairVintageNarutoNumbers } from "./vintage";
import {
  CARDGAMECLUB_IT_FACE_GIVE_UP_AFTER,
  cardgameclubItShouldAbortFaceDownloads,
} from "./cardgameclub";
import {
  hinokunianPages,
  loadHinokunianFacts,
  scrapeHinokunian,
} from "./hinokunian";

// —— scrapeHinokunian ——
{
  describe("hinokunianPages", () => {
    const pages = hinokunianPages();

    it("porte les 53 pages du relevé", () => {
      expect(pages).toHaveLength(53);
      expect(pages.every((p) => p.path.endsWith(".html"))).toBe(true);
      expect(pages.every((p) => p.label.length > 0)).toBe(true);
    });

    it("couvre les quinze volumes et les quatre vagues arcade", () => {
      const volumes = pages.filter((p) =>
        /^cardgamemakino\d+\.html$/.test(p.path),
      );
      expect(volumes).toHaveLength(15);
      const arcade = pages.filter((p) => /^cardbattle\d\.html$/.test(p.path));
      expect(arcade).toHaveLength(4);
    });

    it("ne déclare jamais deux fois le même chemin", () => {
      expect(new Set(pages.map((p) => p.path)).size).toBe(pages.length);
    });
  });

  describe("scrapeHinokunian", () => {
    const PAGE = `
    <img src="a.gif" alt="DN-001T うずまきナルト -影分身の術-【ノーマル】" width="43" height="64">
    <img src="b.gif" alt="DN-004T うずまきナルト -螺旋丸-【爆レア】" width="43" height="64">`;
    const dirs: string[] = [];
    const tmpRoot = () => {
      const dir = mkdtempSync(path.join(os.tmpdir(), "hinokunian-"));
      dirs.push(dir);
      return dir;
    };
    afterEach(() => {
      for (const dir of dirs.splice(0)) {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    it("écrit le relevé quand toutes les pages répondent", async () => {
      const root = tmpRoot();
      const seen: string[] = [];
      const result = await scrapeHinokunian({
        root,
        limit: 2,
        delayMs: 0,
        fetchPage: async (url) => {
          seen.push(url);
          return PAGE;
        },
      });
      expect(seen).toHaveLength(2);
      expect(seen[0]).toMatch(/^https:\/\/hinokunian\.konohashigure\.com\//);
      expect(result).toMatchObject({ releases: 2, cards: 4, failed: 0 });
      const facts = loadHinokunianFacts(root);
      expect(facts?.releaseCount).toBe(2);
      expect(facts?.releases[0]?.cards[0]?.printed).toBe("DN-001T");
    });

    it("garde le relevé précédent si une page ne répond pas", async () => {
      const root = tmpRoot();
      await scrapeHinokunian({
        root,
        limit: 2,
        delayMs: 0,
        fetchPage: async () => PAGE,
      });
      let calls = 0;
      const result = await scrapeHinokunian({
        root,
        limit: 2,
        delayMs: 0,
        fetchPage: async () => (calls++ === 0 ? null : PAGE),
      });
      expect(result.failed).toBe(1);
      expect(result.written).toBe(false);
      expect(loadHinokunianFacts(root)?.releaseCount).toBe(2);
    });
  });
}

// —— scrapeCardgameclubIt ——
{
  describe("cardgameclubItShouldAbortFaceDownloads", () => {
    it("gives up after a few consecutive Magento JPEG misses", () => {
      expect(cardgameclubItShouldAbortFaceDownloads(0)).toBe(false);
      expect(cardgameclubItShouldAbortFaceDownloads(2)).toBe(false);
      expect(
        cardgameclubItShouldAbortFaceDownloads(
          CARDGAMECLUB_IT_FACE_GIVE_UP_AFTER,
        ),
      ).toBe(true);
    });
  });
}

// —— scrapeNarutoCardGameGg ——
{
  describe("mergeGgClassicTitlesIntoIndex", () => {
    const prints = [
      {
        printKey: "naruto:nc-0001",
        setCode: "quest",
        number: "nc0001",
        cardType: "nc",
      },
      {
        printKey: "naruto:ex-0001",
        setCode: "promo",
        number: "ex0001",
        cardType: "ex",
      },
    ];

    it("fills EN names from GG slug when missing", () => {
      const merged = mergeGgClassicTitlesIntoIndex({
        prints,
        titles: [],
        cards: [
          {
            prefix: "nc",
            number: "nc0001",
            set: "quest-for-power",
            slug: "naruto-uzumaki",
            rawId: "nc001",
            line: "classic-ccg",
          },
          {
            prefix: "ex",
            number: "ex0001",
            set: "promo",
            slug: "naruto-uzumaki",
            rawId: "ex001",
            line: "classic-ccg",
          },
        ],
      });
      expect(merged.titled).toEqual(["naruto:ex-0001", "naruto:nc-0001"]);
      expect(
        merged.titles.find(
          (t) => t.printKey === "naruto:nc-0001" && t.lang === "en",
        )?.fullName,
      ).toBe("Naruto Uzumaki");
    });

    it("does not overwrite an existing EN title", () => {
      const merged = mergeGgClassicTitlesIntoIndex({
        prints,
        titles: [
          {
            printKey: "naruto:nc-0001",
            lang: "en",
            fullName: "Keep Me",
          },
        ],
        cards: [
          {
            prefix: "nc",
            number: "nc0001",
            set: "quest-for-power",
            slug: "naruto-uzumaki",
            rawId: "nc001",
            line: "classic-ccg",
          },
        ],
      });
      expect(merged.titled).toEqual([]);
      expect(
        merged.titles.find((t) => t.printKey === "naruto:nc-0001")?.fullName,
      ).toBe("Keep Me");
    });

    it("does not mint prints absent from the index", () => {
      const merged = mergeGgClassicTitlesIntoIndex({
        prints: [],
        titles: [],
        cards: [
          {
            prefix: "nc",
            number: "nc0001",
            set: "quest-for-power",
            slug: "naruto-uzumaki",
            rawId: "nc001",
            line: "classic-ccg",
          },
        ],
      });
      expect(merged.prints).toEqual([]);
      expect(merged.titled).toEqual([]);
    });
  });
}

// —— scrapeNarutoCardsCa ——
{
  const roots: string[] = [];
  afterEach(() => {
    for (const root of roots.splice(0)) {
      rmSync(root, { recursive: true, force: true });
    }
  });

  function stageLedger(cards: unknown[]): string {
    const packDir = mkdtempSync(path.join(os.tmpdir(), "narutocards-ca-"));
    roots.push(packDir);
    const dir = path.join(packDir, "staging", "narutocards-ca");
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "cards.json"), JSON.stringify({ cards }));
    return packDir;
  }

  describe("loadNarutoCardsCaLedger", () => {
    it("re-derives the number from the printedRef — a stale cache predates the prus convention", () => {
      const packDir = stageLedger([
        {
          number: "pr006-us",
          name: "Big Boss",
          setCode: "promo",
          printedRef: "PR-US006",
          usExclusive: true,
        },
        {
          number: "pr010",
          name: "Hoka Rocks",
          setCode: "promo",
          printedRef: "PR-010",
          usExclusive: false,
        },
      ]);
      const rows = loadNarutoCardsCaLedger(packDir);
      expect(rows.map((row) => row.number)).toEqual(["prus006", "pr010"]);
      expect(rows[0]?.usExclusive).toBe(true);
    });

    it("keeps the stored number when the printedRef is absent or unparsable", () => {
      const packDir = stageLedger([
        { number: "pr010", name: "Hoka Rocks", setCode: "promo" },
      ]);
      expect(loadNarutoCardsCaLedger(packDir)[0]?.number).toBe("pr010");
    });
  });
}

// —— scrapeNikitaCardlist ——
{
  function facts(over: Partial<NikitaCardFacts>): NikitaCardFacts {
    return {
      game: "nrt",
      nikitaKey: "N-001",
      number: "ni0001",
      printedRef: "忍-1",
      name: "うずまきナルト",
      cardType: "忍",
      setLabel: "巻ノ壱",
      setCode: "maki1",
      symbols: ["雷"],
      cost: 0,
      power: 1,
      support: 0,
      woundedPower: 3,
      woundedSupport: 1,
      traits: ["木ノ葉"],
      battleAttribute: "忍",
      target: null,
      effect: null,
      quote: null,
      ...over,
    };
  }

  describe("factsByDiskId", () => {
    it("keys on the disk id and drops what the catalogue does not mint", () => {
      const out = factsByDiskId([
        facts({}),
        facts({ number: null, printedRef: "N-999" }),
      ]);
      expect(Object.keys(out)).toEqual(["ni0001"]);
    });

    it("keeps a reprint whole when it says something different", () => {
      // 忍-1 is listed twice with a different flavour line: two printings, not
      // one row to fold away.
      const out = factsByDiskId([
        facts({ setLabel: "巻ノ壱", setCode: "maki1", quote: "オレってば…" }),
        facts({
          setLabel: "※確認中1",
          setCode: null,
          quote: "風雲姫は、オレが守る",
        }),
      ]);
      expect(out.ni0001?.quote).toBe("オレってば…");
      expect(out.ni0001?.variants).toHaveLength(1);
      expect(out.ni0001?.variants?.[0]?.quote).toBe("風雲姫は、オレが守る");
      // A real difference is not filed as a mere alternate label.
      expect(out.ni0001?.alsoListedIn).toBeUndefined();
    });

    it("separates a reworded reprint from a duplicate listing", () => {
      const out = factsByDiskId([
        facts({
          number: "te0146",
          setLabel: "巻ノ八",
          setCode: "maki8",
          effect: "目標は+2/±0を得る。",
        }),
        facts({
          number: "te0146",
          setLabel: "巻ノ十",
          setCode: "maki10",
          effect: "目標はターン中、+2/±0を得る。",
        }),
      ]);
      expect(out.te0146?.setLabel).toBe("巻ノ八");
      expect(out.te0146?.variants?.[0]?.setLabel).toBe("巻ノ十");
      expect(out.te0146?.variants?.[0]?.effect).toContain("ターン中");
    });

    it("prefers a confirmed volume over a ※確認中 bucket, whatever the order", () => {
      const unverifiedFirst = factsByDiskId([
        facts({ setLabel: "※確認中1", setCode: null }),
        facts({ setLabel: "巻ノ壱", setCode: "maki1" }),
      ]);
      expect(unverifiedFirst.ni0001?.setLabel).toBe("巻ノ壱");
      expect(unverifiedFirst.ni0001?.alsoListedIn).toEqual(["※確認中1"]);

      const volumeFirst = factsByDiskId([
        facts({ setLabel: "巻ノ壱", setCode: "maki1" }),
        facts({ setLabel: "※確認中1", setCode: null }),
        facts({ setLabel: "※確認中2", setCode: null }),
      ]);
      expect(volumeFirst.ni0001?.setLabel).toBe("巻ノ壱");
      expect(volumeFirst.ni0001?.alsoListedIn).toEqual([
        "※確認中1",
        "※確認中2",
      ]);
    });

    it("does not repeat the kept label in alsoListedIn", () => {
      const out = factsByDiskId([
        facts({ setLabel: "巻ノ壱", setCode: "maki1" }),
        facts({ setLabel: "巻ノ壱", setCode: "maki1" }),
      ]);
      expect(out.ni0001?.alsoListedIn).toBeUndefined();
    });
  });
}

// —— repairVintageNarutoNumbers ——
{
  describe("repairVintageNarutoNumbers", () => {
    let packDir: string;
    const put = (rel: string, body: string) => {
      const file = path.join(packDir, rel);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, body);
    };
    afterEach(() => rmSync(packDir, { recursive: true, force: true }));

    it("relit les numéros et range l'image une seule fois", () => {
      packDir = mkdtempSync(path.join(os.tmpdir(), "vintage-repair-"));
      const ledger = "staging/vintage-naruto-ccg/cards.json";
      put(
        "staging/collectors-comet/cards.json",
        JSON.stringify({
          cards: [
            {
              number: "n1465",
              name: "Kidomaru",
              setCode: "s25",
              printedRef: "N-1465",
            },
          ],
        }),
      );
      put(
        ledger,
        JSON.stringify({
          cards: [
            {
              vintageId: "ccg-1",
              setCode: "s25",
              slug: "kage-summit",
              name: "Kidomaru",
              rarity: "Common",
              displayNumber: "50/130",
              assetId: "x",
              faceUrl: "https://example.test/x.jpg",
              number: "n1373",
            },
          ],
        }),
      );
      put("cards/en/s1/n1373/art.vintage.jpg", "kidomaru");
      repairVintageNarutoNumbers(packDir);

      const right = path.join(packDir, "cards/en/s25/n1465/art.vintage.jpg");
      expect(readFileSync(right, "utf8")).toBe("kidomaru");
      expect(existsSync(path.join(packDir, "cards/en/s1/n1373"))).toBe(false);
      const after = readFileSync(path.join(packDir, ledger), "utf8");
      expect(JSON.parse(after)).toMatchObject({
        printedNumbers: true,
        cards: [{ number: "n1465" }],
      });

      repairVintageNarutoNumbers(packDir);
      expect(readFileSync(path.join(packDir, ledger), "utf8")).toBe(after);
    });
  });
}
