import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("@/lib/http/httpClient", () => ({
  httpGet: vi.fn(),
}));

import { httpGet } from "@/lib/http/httpClient";
import { packCardDir } from "@/lib/packPaths";
import { softbanRemainingMs } from "@/providers/shared/softban";

import {
  DBS_MASTERS_DECKPLANET_BASE,
  DBS_MASTERS_GITHUB_PAGES_BASE,
  bandaiFaceUrl,
  dbsMastersFaceUrls,
  fetchDbsCgFaces,
  isNotWhatTheSourceServes,
  isWebpBuffer,
  resolveDbsArtFilename,
} from "./fetchFaces";
import {
  DBS_CG_PACK_ID,
  exportDbsCgCardsIndexJson,
  resetDbsCgDbCache,
  writeDbsCgIndex,
} from "../indexStore";
import { readJsonFile } from "@/lib/fs/jsonFile";

const mockedGet = vi.mocked(httpGet);

/*
  A real encode, not a stub header: the faces pass measures what it stored to
  rank the sources, so a buffer sharp cannot read would exercise the wrong
  path. Built once — encoding is the slow part.
*/
let tinyWebpCache: Buffer | null = null;
let tinyPngCache: Buffer | null = null;

beforeAll(async () => {
  const { default: sharp } = await import("sharp");
  tinyWebpCache = await sharp({
    // Big enough to clear MIN_WEBP_BYTES; noise so it does not compress to
    // nothing.
    create: {
      width: 40,
      height: 56,
      channels: 3,
      background: "#808080",
      noise: { type: "gaussian", mean: 128, sigma: 60 },
    },
  })
    .webp()
    .toBuffer();
  // The same picture: a held face is compared with Bandai's.
  tinyPngCache = await sharp(tinyWebpCache).png().toBuffer();
});

function tinyWebp(): Buffer {
  if (!tinyWebpCache) throw new Error("tinyWebp not initialised");
  return tinyWebpCache;
}

/** Bandai's cardlist serves PNG: a held Bandai face is a `.png`. */
function tinyPng(): Buffer {
  if (!tinyPngCache) throw new Error("tinyPng not initialised");
  return tinyPngCache;
}

function artPath(lang = "fr"): string {
  return path.join(
    packCardDir(DBS_CG_PACK_ID, { set: "bt1", lang, card: "001" }),
    "art.webp",
  );
}

describe("dbsMastersFaceUrls", () => {
  it("points at Deckplanet then GitHub Pages", () => {
    expect(dbsMastersFaceUrls("bt1", "BT1-001")).toEqual([
      `${DBS_MASTERS_DECKPLANET_BASE}/BT1-001.webp`,
      `${DBS_MASTERS_GITHUB_PAGES_BASE}/BT1/BT1-001.webp`,
    ]);
    expect(dbsMastersFaceUrls("bt1", "BT1-011_SPR")[0]).toBe(
      `${DBS_MASTERS_DECKPLANET_BASE}/BT1-011_SPR.webp`,
    );
  });

  it("recognises a RIFF/WEBP header", () => {
    expect(isWebpBuffer(tinyWebp())).toBe(true);
    expect(isWebpBuffer(Buffer.from("<html>"))).toBe(false);
  });

  it("points Bandai EN faces at /images/cardlist/, not /en/images/cartes/", () => {
    expect(bandaiFaceUrl("BT1-001", "fr")).toBe(
      "https://www.dbs-cardgame.com/europe-fr/images/cartes/cardimg/BT1-001.png",
    );
    expect(bandaiFaceUrl("BT1-001", "en")).toBe(
      "https://www.dbs-cardgame.com/images/cardlist/cardimg/BT1-001.png",
    );
  });
});

describe("isNotWhatTheSourceServes", () => {
  const bandai = [
    "https://www.dbs-cardgame.com/europe-fr/images/cartes/cardimg/BT1-001.png",
  ];

  it("flags a file whose format no URL of its source names", () => {
    expect(isNotWhatTheSourceServes("art.bandai.webp", bandai)).toBe(true);
    expect(isNotWhatTheSourceServes("art.bandai.png", bandai)).toBe(false);
  });

  it("reads jpeg and jpg as one format, and ignores a query string", () => {
    expect(
      isNotWhatTheSourceServes("art.bandai.jpg", ["https://x.test/a.JPEG?v=2"]),
    ).toBe(false);
  });

  it("says nothing when a URL names no format, or there is none", () => {
    expect(
      isNotWhatTheSourceServes("art.bandai.webp", [
        ...bandai,
        "https://x.test/image/123",
      ]),
    ).toBe(false);
    expect(isNotWhatTheSourceServes("art.bandai.webp", [])).toBe(false);
  });

  it("accepts any of the formats a source's URLs name", () => {
    expect(
      isNotWhatTheSourceServes("art.dbscards.webp", [
        "https://x.test/a.png",
        "https://x.test/a.webp",
      ]),
    ).toBe(false);
  });
});

describe("exportDbsCgCardsIndexJson local art", () => {
  let tmp: string;
  let prevData: string | undefined;
  let prevDb: string | undefined;

  beforeEach(() => {
    tmp = mkdtempSync(path.join(os.tmpdir(), "dbscg-faces-"));
    prevData = process.env.PLACARR_DATA_DIR;
    prevDb = process.env.PLACARR_DBSCG_DB;
    process.env.PLACARR_DATA_DIR = tmp;
    process.env.PLACARR_DBSCG_DB = path.join(
      tmp,
      "dragonball/cg/catalog.sqlite",
    );
    resetDbsCgDbCache();
  });

  afterEach(() => {
    resetDbsCgDbCache();
    if (prevData === undefined) delete process.env.PLACARR_DATA_DIR;
    else process.env.PLACARR_DATA_DIR = prevData;
    if (prevDb === undefined) delete process.env.PLACARR_DBSCG_DB;
    else process.env.PLACARR_DBSCG_DB = prevDb;
    rmSync(tmp, { recursive: true, force: true });
  });

  const print = {
    printKey: "dbscg:bt1-001",
    setCode: "bt1",
    number: "001",
  };
  const asset = {
    printKey: "dbscg:bt1-001",
    lang: "fr",
    imageUrl:
      "https://www.dbs-cardgame.com/europe-fr/images/cartes/cardimg/BT1-001.png",
  };

  it("keeps Bandai artUrl when no local file exists", () => {
    const out = path.join(tmp, "cards-index.json");
    exportDbsCgCardsIndexJson([print], [], [asset], out);
    const json = readJsonFile<{
      cards: Record<
        string,
        { langs: { fr?: { art?: string; artUrl?: string } } }
      >;
    }>(out);
    expect(json.cards["dbscg:bt1-001"]?.langs.fr?.art).toBeUndefined();
    expect(json.cards["dbscg:bt1-001"]?.langs.fr?.artUrl).toContain(
      "BT1-001.png",
    );
  });

  it("still reads a legacy art.webp, from before the decision file", () => {
    mkdirSync(path.dirname(artPath()), { recursive: true });
    writeFileSync(artPath(), tinyWebp());
    const out = path.join(tmp, "cards-index.json");
    exportDbsCgCardsIndexJson([print], [], [asset], out);
    const json = readJsonFile<{
      cards: Record<
        string,
        { langs: { fr?: { art?: string; artUrl?: string } } }
      >;
    }>(out);
    expect(json.cards["dbscg:bt1-001"]?.langs.fr?.art).toBe("art.webp");
    expect(json.cards["dbscg:bt1-001"]?.langs.fr?.artUrl).toContain(
      "BT1-001.png",
    );
  });

  it("writes both locale names onto langs.*.name", () => {
    const out = path.join(tmp, "cards-index.json");
    exportDbsCgCardsIndexJson(
      [print],
      [
        {
          printKey: "dbscg:bt1-001",
          lang: "fr",
          fullName: "Champa",
        },
        {
          printKey: "dbscg:bt1-001",
          lang: "en",
          fullName: "Champa",
          awakenedName: "God of Destruction Champa",
        },
      ],
      [
        asset,
        {
          printKey: "dbscg:bt1-001",
          lang: "en",
          imageUrl:
            "https://www.dbs-cardgame.com/images/cardlist/cardimg/BT1-001.png",
        },
      ],
      out,
    );
    const json = readJsonFile<{
      cards: Record<
        string,
        {
          name?: string;
          langs: {
            fr?: { name?: string; artUrl?: string };
            en?: { name?: string; artUrl?: string };
          };
        }
      >;
    }>(out);
    const entry = json.cards["dbscg:bt1-001"];
    expect(entry?.name).toBe("Champa");
    expect(entry?.langs.fr?.name).toBe("Champa");
    expect(entry?.langs.en?.name).toBe("Champa");
    expect(entry?.langs.en?.artUrl).toContain("/images/cardlist/cardimg/");
  });

  it("fills a nameless locale from a sibling title with nameSource", () => {
    const out = path.join(tmp, "cards-index.json");
    exportDbsCgCardsIndexJson(
      [print],
      [{ printKey: "dbscg:bt1-001", lang: "en", fullName: "Champa" }],
      [
        asset,
        {
          printKey: "dbscg:bt1-001",
          lang: "en",
          imageUrl:
            "https://www.dbs-cardgame.com/images/cardlist/cardimg/BT1-001.png",
        },
      ],
      out,
    );
    const json = readJsonFile<{
      cards: Record<
        string,
        {
          langs: {
            fr?: { name?: string; nameSource?: string; artUrl?: string };
            en?: { name?: string; nameSource?: string };
          };
        }
      >;
    }>(out);
    expect(json.cards["dbscg:bt1-001"]?.langs.en?.name).toBe("Champa");
    expect(json.cards["dbscg:bt1-001"]?.langs.fr?.name).toBe("Champa");
    expect(json.cards["dbscg:bt1-001"]?.langs.fr?.nameSource).toBe("en");
  });
});

describe("fetchDbsCgFaces", () => {
  let tmp: string;
  let prevData: string | undefined;
  let prevDb: string | undefined;

  beforeEach(() => {
    tmp = mkdtempSync(path.join(os.tmpdir(), "dbscg-fetch-"));
    prevData = process.env.PLACARR_DATA_DIR;
    prevDb = process.env.PLACARR_DBSCG_DB;
    process.env.PLACARR_DATA_DIR = tmp;
    process.env.PLACARR_DBSCG_DB = path.join(
      tmp,
      "dragonball/cg/catalog.sqlite",
    );
    resetDbsCgDbCache();
    writeDbsCgIndex({
      prints: [{ printKey: "dbscg:bt1-001", setCode: "bt1", number: "001" }],
      titles: [
        {
          printKey: "dbscg:bt1-001",
          lang: "fr",
          fullName: "Champa",
        },
      ],
      assets: [
        {
          printKey: "dbscg:bt1-001",
          lang: "fr",
          imageUrl:
            "https://www.dbs-cardgame.com/europe-fr/images/cartes/cardimg/BT1-001.png",
        },
      ],
    });
    resetDbsCgDbCache();
    mockedGet.mockReset();
  });

  afterEach(() => {
    resetDbsCgDbCache();
    if (prevData === undefined) delete process.env.PLACARR_DATA_DIR;
    else process.env.PLACARR_DATA_DIR = prevData;
    if (prevDb === undefined) delete process.env.PLACARR_DBSCG_DB;
    else process.env.PLACARR_DBSCG_DB = prevDb;
    rmSync(tmp, { recursive: true, force: true });
  });

  it("records the chosen face and indexes it, Bandai as the witness", async () => {
    mockedGet.mockResolvedValue({
      data: tinyWebp(),
      status: 200,
    } as never);
    const result = await fetchDbsCgFaces({
      delayMs: 0,
      concurrency: 1,
      langs: ["fr"],
    });
    expect(result.ok).toBe(1);
    // Nothing is copied to a generic name: ranking picks the source dump.
    expect(await chosenFace()).toBe("art.dbscards.webp");
    // dbscards leads because it is the only 400x560 source; every host behind
    // it serves Bandai's 260x363.
    // Bandai answers first: its file names the exact print, so it is what the
    // others are checked against.
    const hosts = mockedGet.mock.calls.map((call) => new URL(call[0]).host);
    expect([...new Set(hosts)]).toEqual([
      "www.dbs-cardgame.com",
      "static.dbscards.fr",
    ]);
    expect(
      existsSync(
        path.join(tmp, "dragonball/cg/cards/fr/bt1/001/art.dbscards.webp"),
      ),
    ).toBe(true);
  });

  it("re-asks only for the sources it does not hold yet", async () => {
    // Bandai's face is already stored; dbscards' is not — as after a pass cut
    // short by a ban. Running again must fetch the missing one and leave the
    // held one alone, without `--force`.
    mkdirSync(path.dirname(artPath()), { recursive: true });
    writeFileSync(
      path.join(path.dirname(artPath()), "art.bandai.png"),
      tinyPng(),
    );
    mockedGet.mockResolvedValue({ data: tinyWebp(), status: 200 } as never);
    await fetchDbsCgFaces({ delayMs: 0, concurrency: 1, langs: ["fr"] });
    const tried = mockedGet.mock.calls.map((call) => String(call[0]));
    expect(tried.some((url) => url.includes("dbscards.fr"))).toBe(true);
    expect(tried.some((url) => url.includes("dbs-cardgame.com"))).toBe(false);
  });

  it("takes back a Bandai face kept in a format Bandai does not serve", async () => {
    // Before 2026-08-15 the pass re-encoded Bandai's PNG to a lossy WebP.
    // Bandai's URL names a `.png`, so a held `.webp` is not what it served:
    // the pass asks again, and the old file leaves once the original is in.
    const dir = path.dirname(artPath());
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "art.dbscards.webp"), tinyWebp());
    writeFileSync(path.join(dir, "art.bandai.webp"), tinyWebp());
    mockedGet.mockResolvedValue({ data: tinyPng(), status: 200 } as never);
    const result = await fetchDbsCgFaces({
      delayMs: 0,
      concurrency: 1,
      langs: ["fr"],
    });
    const tried = mockedGet.mock.calls.map((call) => String(call[0]));
    expect(tried).toEqual([
      "https://www.dbs-cardgame.com/europe-fr/images/cartes/cardimg/BT1-001.png",
    ]);
    expect(result.ok).toBe(1);
    expect(existsSync(path.join(dir, "art.bandai.png"))).toBe(true);
    expect(existsSync(path.join(dir, "art.bandai.webp"))).toBe(false);
    // The other source's file is in the format its URL names: left alone.
    expect(existsSync(path.join(dir, "art.dbscards.webp"))).toBe(true);
  });

  it("keeps the old Bandai face when Bandai no longer has the card", async () => {
    const dir = path.dirname(artPath());
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "art.dbscards.webp"), tinyWebp());
    writeFileSync(path.join(dir, "art.bandai.webp"), tinyWebp());
    mockedGet.mockRejectedValue({ response: { status: 404 } });
    await fetchDbsCgFaces({ delayMs: 0, concurrency: 1, langs: ["fr"] });
    expect(existsSync(path.join(dir, "art.bandai.webp"))).toBe(true);
    expect(existsSync(path.join(dir, "art.bandai.png"))).toBe(false);
  });

  it("asks for nothing once every source is held", async () => {
    const dir = path.dirname(artPath());
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "art.dbscards.webp"), tinyWebp());
    writeFileSync(path.join(dir, "art.bandai.png"), tinyPng());
    const result = await fetchDbsCgFaces({
      delayMs: 0,
      concurrency: 1,
      langs: ["fr"],
    });
    expect(result.skip).toBe(1);
    expect(mockedGet).not.toHaveBeenCalled();
  });

  it("shows the better-scoring stored face, not the first one fetched", async () => {
    const dir = path.dirname(artPath());
    mkdirSync(dir, { recursive: true });
    const { default: sharp } = await import("sharp");
    /*
      Real card sizes, not toy ones: the scorer grades by quality tier, and
      40x56, 120x168 and 260x363 all land in the same tier. Only a size that
      crosses a boundary — here 400x560 against the 40x56 default — actually
      exercises the ranking.
    */
    const big = await sharp({
      create: {
        width: 400,
        height: 560,
        channels: 3,
        background: "#808080",
        noise: { type: "gaussian", mean: 128, sigma: 60 },
      },
    })
      .png()
      .toBuffer();
    // Bandai holds the larger file here; the ranking must prefer it over the
    // nominally better-ranked source.
    writeFileSync(path.join(dir, "art.dbscards.webp"), tinyWebp());
    writeFileSync(path.join(dir, "art.bandai.png"), big);
    await fetchDbsCgFaces({ delayMs: 0, concurrency: 1, langs: ["fr"] });
    // Ranking prefers Bandai's larger file, though dbscards outranks it
    // on source order.
    expect(await chosenFace()).toBe("art.bandai.png");
    const shown = await sharp(
      path.join(path.dirname(artPath()), (await chosenFace())!),
    ).metadata();
    expect(shown.width).toBe(400);
  });

  /**
   * A bulk pass got 403 from dbscards and quietly used Bandai's 260x363 instead,
   * reporting `miss=0 fail=0`. Half the catalogue was downgraded with nothing in
   * the log to show for it — so a refusal to serve now has to be counted.
   */

  it("counts a print whose preferred source refused, though it got a face", async () => {
    mockedGet.mockImplementation(async (url: string) => {
      if (String(url).includes("dbscards.fr")) {
        throw Object.assign(new Error("403"), { response: { status: 403 } });
      }
      return { data: tinyWebp(), status: 200 } as never;
    });
    const result = await fetchDbsCgFaces({
      delayMs: 0,
      concurrency: 1,
      langs: ["fr"],
    });
    // The face exists, so this is not a miss — but it is not the one we wanted.
    expect(result.ok).toBe(1);
    expect(result.miss).toBe(0);
    expect(result.throttled).toBe(1);
  });

  it("stops asking a host that already refused, instead of hammering it", async () => {
    mockedGet.mockImplementation(async (url: string) => {
      if (String(url).includes("dbscards.fr")) {
        throw Object.assign(new Error("403"), { response: { status: 403 } });
      }
      return { data: tinyWebp(), status: 200 } as never;
    });
    // Both locales, so the second one runs after the ban is known.
    await fetchDbsCgFaces({ delayMs: 0, concurrency: 1 });
    const tries = mockedGet.mock.calls
      .map((call) => String(call[0]))
      .filter((url) => url.includes("dbscards.fr"));
    // One refusal is enough to learn; the rest of the run leaves them alone.
    expect(tries.length).toBe(1);
  });

  it("persists a cooldown so the next run does not re-hammer the host", async () => {
    mockedGet.mockImplementation(async (url: string) => {
      if (String(url).includes("dbscards.fr")) {
        throw Object.assign(new Error("403"), { response: { status: 403 } });
      }
      return { data: tinyWebp(), status: 200 } as never;
    });
    await fetchDbsCgFaces({ delayMs: 0, concurrency: 1, langs: ["fr"] });
    expect(
      softbanRemainingMs(path.join(tmp, "dragonball/cg"), Date.now(), "faces"),
    ).toBeGreaterThan(0);

    // A second run must not touch the banned host at all while it cools down.
    mockedGet.mockClear();
    await fetchDbsCgFaces({
      delayMs: 0,
      concurrency: 1,
      langs: ["fr"],
      force: true,
    });
    const tried = mockedGet.mock.calls.map((call) => String(call[0]));
    expect(tried.some((url) => url.includes("dbscards.fr"))).toBe(false);
  });

  it("asks again when the host says nothing, but takes a 404 at its word", async () => {
    /*
      The slow host answers erratically — three cards written off as missing
      all returned 200 on a second look minutes later. A single attempt loses
      them and cannot tell a timeout from a real absence.
    */
    let dbscardsCalls = 0;
    let bandaiCalls = 0;
    mockedGet.mockImplementation(async (url: string) => {
      if (String(url).includes("dbscards.fr")) {
        dbscardsCalls += 1;
        // No `response` at all: what a timeout looks like.
        throw new Error("timeout");
      }
      bandaiCalls += 1;
      throw Object.assign(new Error("404"), { response: { status: 404 } });
    });
    await fetchDbsCgFaces({
      delayMs: 0,
      concurrency: 1,
      langs: ["fr"],
      retryBackoffMs: 0,
    });
    // Two distinct URLs for a French print — the per-set path and the legacy
    // pool — each tried three times (one attempt plus two retries).
    expect(dbscardsCalls).toBe(6);
    // Bandai answered — asking twice would just be noise.
    expect(bandaiCalls).toBe(1);
  });

  describe("quand le stockage objet répond 403 pour une image absente", () => {
    /** Réponse relevée chez Deckplanet le 28 décembre 2026, reçue en binaire. */
    const missingKey = () =>
      Object.assign(new Error("403"), {
        response: {
          status: 403,
          data: Buffer.from(
            '<?xml version="1.0" encoding="UTF-8"?><Error><Code>AccessDenied</Code><Message></Message></Error>',
          ),
        },
      });
    const deckplanet = (url: unknown) => String(url).includes("deckplanet");

    beforeEach(() => {
      writeDbsCgIndex({
        prints: ["001", "002"].map((number) => ({
          printKey: `dbscg:bt1-${number}`,
          setCode: "bt1",
          number,
        })),
        titles: ["001", "002"].map((number) => ({
          printKey: `dbscg:bt1-${number}`,
          lang: "en",
          fullName: "Champa",
        })),
        assets: [],
      });
      resetDbsCgDbCache();
    });
    const run = () =>
      fetchDbsCgFaces({ delayMs: 0, concurrency: 1, langs: ["en"] });
    const deckplanetFace = (number: string) =>
      path.join(
        path.dirname(path.dirname(artPath("en"))),
        number,
        "art.deckplanet.webp",
      );

    it("continue de demander les cartes suivantes", async () => {
      mockedGet.mockImplementation(async (url: string) => {
        if (deckplanet(url) && String(url).includes("BT1-001")) {
          throw missingKey();
        }
        if (deckplanet(url)) return { data: tinyWebp(), status: 200 } as never;
        throw Object.assign(new Error("404"), { response: { status: 404 } });
      });
      const result = await run();
      expect(result.throttled).toBe(0);
      expect(existsSync(deckplanetFace("001"))).toBe(false);
      expect(existsSync(deckplanetFace("002"))).toBe(true);
    });

    it("s'arrête toujours à un vrai refus du même hôte", async () => {
      mockedGet.mockImplementation(async (url: string) => {
        if (deckplanet(url)) {
          throw Object.assign(new Error("403"), {
            response: { status: 403, data: Buffer.from("<h1>Forbidden</h1>") },
          });
        }
        throw Object.assign(new Error("404"), { response: { status: 404 } });
      });
      expect((await run()).throttled).toBe(2);
      expect(
        mockedGet.mock.calls.filter(([url]) => deckplanet(url)),
      ).toHaveLength(1);
    });
  });

  it("déclare chaque image demandée comme une sonde", async () => {
    mockedGet.mockResolvedValue({ data: tinyWebp(), status: 200 } as never);
    await fetchDbsCgFaces({ delayMs: 0, concurrency: 1 });
    expect(mockedGet).toHaveBeenCalled();
    for (const [, options] of mockedGet.mock.calls) {
      expect(options).toMatchObject({ probe: true });
    }
  });

  it("does not count a plain 404 as throttling", async () => {
    mockedGet.mockImplementation(async (url: string) => {
      if (String(url).includes("dbscards.fr")) {
        throw Object.assign(new Error("404"), { response: { status: 404 } });
      }
      return { data: tinyWebp(), status: 200 } as never;
    });
    const result = await fetchDbsCgFaces({
      delayMs: 0,
      concurrency: 1,
      langs: ["fr"],
    });
    expect(result.throttled).toBe(0);
  });
});

/** Ranked art basename on disk (`face.json` is not SSOT). */
async function chosenFace(lang = "fr"): Promise<string | null> {
  return resolveDbsArtFilename(path.dirname(artPath(lang)), lang);
}
