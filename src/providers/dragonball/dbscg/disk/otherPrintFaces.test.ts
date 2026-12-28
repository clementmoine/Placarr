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

import sharp from "sharp";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("@/lib/http/httpClient", () => ({ httpGet: vi.fn() }));

import { httpGet } from "@/lib/http/httpClient";
import { packCardDir } from "@/lib/packPaths";
import { dbscardsIndexPath } from "@/providers/shared/tcgcards/scrapeList";

import { cardArt } from "../../../../../tests/helpers/cardArt";
import { installArenaFaces } from "../install/arena";
import {
  DBS_CG_PACK_ID,
  resetDbsCgDbCache,
  writeDbsCgIndex,
} from "../indexStore";
import {
  bandaiFaceUrl,
  dbsMastersFaceUrls,
  fetchDbsCgFaces,
} from "./fetchFaces";

const mockedGet = vi.mocked(httpGet);

/*
  BT5-023 is a common and a promo with the same printed code, so the list
  cannot tell them apart: it answers the promo for both.
*/
const CDN = "https://static.dbscards.fr/cards/en/bt5";
const LISTED_PROMO = `${CDN}/img-bt5-023-c-judge-afterimage.webp`;
const LISTED_BASE = `${CDN}/img-bt5-023-c-afterimage.webp`;
const LEADER_FRONT = `${CDN}/img-bt5-001-c-leader.webp`;
const LEADER_BACK = `${CDN}/img-bt5-001-c-leader-back.webp`;
const BANDAI_LEADER_BACK =
  "https://www.dbs-cardgame.com/images/cardlist/cardimg/BT5-001_b.png";
const BANDAI = {
  base: bandaiFaceUrl("BT5-023", "en"),
  promo: bandaiFaceUrl("BT5-023_PR", "en"),
  leader: bandaiFaceUrl("BT5-001", "en"),
};

const entry = (slug: string, sku: string, front: string, back?: string) => ({
  slug,
  ref: sku.split("-").slice(0, 2).join("-").toLowerCase(),
  sku,
  name: slug,
  lang: "en",
  imageFront: front,
  imageBack: back ?? null,
});

const big = { width: 400, height: 560 };
let art: Record<"base" | "promo" | "front" | "back" | "elsewhere", Buffer>;
let small: Record<"base" | "promo" | "front" | "back", Buffer>;

beforeAll(async () => {
  art = {
    base: await cardArt(1, big),
    promo: await cardArt(2, big),
    front: await cardArt(3, big),
    back: await cardArt(4, big),
    elsewhere: await cardArt(5, big),
  };
  const png = { format: "png" } as const;
  small = {
    base: await cardArt(1, png),
    promo: await cardArt(2, png),
    front: await cardArt(3, png),
    back: await cardArt(4, png),
  };
});

let tmp: string;

beforeEach(() => {
  tmp = mkdtempSync(path.join(os.tmpdir(), "dbscg-other-"));
  vi.stubEnv("PLACARR_DATA_DIR", tmp);
  vi.stubEnv(
    "PLACARR_DBSCG_DB",
    path.join(tmp, "dragonball/cg/catalog.sqlite"),
  );
  resetDbsCgDbCache();
  const list = dbscardsIndexPath(DBS_CG_PACK_ID, "en");
  mkdirSync(path.dirname(list), { recursive: true });
  writeFileSync(
    list,
    JSON.stringify([
      entry("en-bt5-023-c-judge-afterimage", "BT5-023-C", LISTED_PROMO),
      entry("en-bt5-023-c-afterimage", "BT5-023-C", LISTED_BASE),
      entry("en-bt5-001-c-leader", "BT5-001-C", LEADER_BACK, LEADER_FRONT),
    ]),
  );
  const title = (printKey: string, awakenedName: string | null = null) => ({
    printKey,
    lang: "en",
    fullName: "Card",
    rarity: "Common[C]",
    awakenedName,
  });
  writeDbsCgIndex({
    prints: [
      { printKey: "dbscg:bt5-001", setCode: "bt5", number: "001" },
      { printKey: "dbscg:bt5-023", setCode: "bt5", number: "023" },
      {
        printKey: "dbscg:bt5-023-pr",
        setCode: "bt5",
        number: "023",
        grouping: "pr",
      },
    ],
    titles: [
      title("dbscg:bt5-001", "Leader, awakened"),
      title("dbscg:bt5-023"),
      title("dbscg:bt5-023-pr"),
    ],
    assets: [
      {
        printKey: "dbscg:bt5-001",
        lang: "en",
        art: BANDAI.leader,
        back: BANDAI_LEADER_BACK,
      },
    ],
  });
  resetDbsCgDbCache();
});

afterEach(() => {
  vi.unstubAllEnvs();
  resetDbsCgDbCache();
  rmSync(tmp, { recursive: true, force: true });
});

function serve(over: Record<string, Buffer | null> = {}) {
  const files: Record<string, Buffer | null> = {
    [BANDAI.base]: small.base,
    [BANDAI.promo]: small.promo,
    [BANDAI.leader]: small.front,
    [BANDAI_LEADER_BACK]: small.back,
    [LISTED_PROMO]: art.promo,
    [LISTED_BASE]: art.base,
    [LEADER_FRONT]: art.front,
    [LEADER_BACK]: art.back,
    ...over,
  };
  mockedGet.mockReset();
  mockedGet.mockImplementation((async (url: string) => {
    if (files[url]) return { status: 200, data: files[url] };
    throw { response: { status: 404 } };
  }) as never);
}

const dirOf = (card: string) =>
  packCardDir(DBS_CG_PACK_ID, { set: "bt5", lang: "en", card });
const read = (card: string, name: string) =>
  readFileSync(path.join(dirOf(card), name));
const has = (card: string, name: string) =>
  existsSync(path.join(dirOf(card), name));
const put = (card: string, name: string, bytes: Buffer) => {
  mkdirSync(dirOf(card), { recursive: true });
  writeFileSync(path.join(dirOf(card), name), bytes);
};
const run = () =>
  fetchDbsCgFaces({
    delayMs: 0,
    concurrency: 1,
    retryBackoffMs: 0,
    langs: ["en"],
  });
const asked = () => mockedGet.mock.calls.map((call) => String(call[0]));

describe("fetchDbsCgFaces — prints that share a collector number", () => {
  it("gives each print its own picture", async () => {
    serve();
    await run();
    expect(read("023", "art.dbscards.webp")).toEqual(art.base);
    expect(read("023-pr", "art.dbscards.webp")).toEqual(art.promo);
  });

  it("sets aside the promo a base card was holding, then finds its own", async () => {
    serve();
    put("023", "art.dbscards.webp", art.promo);
    await run();
    expect(read("023", "other-print.art.dbscards.webp")).toEqual(art.promo);
    expect(read("023", "art.dbscards.webp")).toEqual(art.base);
  });

  it("falls back on Bandai's face when only the other print is listed", async () => {
    serve({ [LISTED_BASE]: null });
    put("023", "art.dbscards.webp", art.promo);
    await run();
    expect(has("023", "art.dbscards.webp")).toBe(false);
    expect(has("023", "art.bandai.png")).toBe(true);
    serve({ [LISTED_BASE]: null });
    await run();
    // Known to be the promo: not asked again for the base card.
    expect(asked()).not.toContain(LISTED_PROMO);
  });

  it("trades a stamped version for the base card's own picture, once", async () => {
    const stamped = await sharp(art.base)
      .composite([
        {
          input: Buffer.from(
            '<svg width="170" height="80"><rect width="170" height="80" fill="#e80"/></svg>',
          ),
          left: 200,
          top: 230,
        },
      ])
      .webp({ quality: 90 })
      .toBuffer();
    serve({ [LISTED_PROMO]: stamped });
    put("023", "art.dbscards.webp", stamped);
    await run();
    expect(read("023", "art.dbscards.webp")).toEqual(art.base);
    // Same picture under it: not another print, nothing to set aside.
    expect(has("023", "other-print.art.dbscards.webp")).toBe(false);

    // When the stamped one is all there is, it stays and is not asked again.
    put("023", "art.dbscards.webp", stamped);
    serve({ [LISTED_PROMO]: stamped, [LISTED_BASE]: null });
    await run();
    expect(read("023", "art.dbscards.webp")).toEqual(stamped);
    serve({ [LISTED_PROMO]: stamped, [LISTED_BASE]: null });
    await run();
    expect(asked()).not.toContain(LISTED_BASE);
  });

  it("leaves the first answer alone when Bandai has no face to compare", async () => {
    serve({ [BANDAI.base]: null, [BANDAI.promo]: null });
    await run();
    expect(read("023", "art.dbscards.webp")).toEqual(art.promo);
  });

  it("does not take the wrong mirror picture back from the arena clone", async () => {
    const [mirror] = dbsMastersFaceUrls("bt5", "BT5-023");
    serve({ [mirror!]: art.elsewhere });
    const assets = path.join(tmp, "assets");
    mkdirSync(path.join(assets, "BT5"), { recursive: true });
    writeFileSync(path.join(assets, "BT5", "BT5-023.webp"), art.elsewhere);
    await installArenaFaces({ assetsDir: assets });
    expect(has("023", "art.deckplanet.webp")).toBe(true);
    await run();
    expect(has("023", "art.deckplanet.webp")).toBe(false);
    await installArenaFaces({ assetsDir: assets });
    expect(has("023", "art.deckplanet.webp")).toBe(false);
  });
});

describe("fetchDbsCgFaces — Leaders", () => {
  it("does not mistake a Leader stored back to front for another print", async () => {
    serve();
    put("001", "art.dbscards.webp", art.back);
    put("001", "back.dbscards.webp", art.front);
    await run();
    expect(read("001", "art.dbscards.webp")).toEqual(art.front);
    expect(read("001", "back.dbscards.webp")).toEqual(art.back);
    expect(has("001", "other-print.art.dbscards.webp")).toBe(false);
  });

  it("sets both sides aside when the listed pair is another print", async () => {
    serve({ [LEADER_FRONT]: art.elsewhere });
    put("001", "art.dbscards.webp", art.elsewhere);
    put("001", "back.dbscards.webp", art.promo);
    await run();
    expect(has("001", "art.dbscards.webp")).toBe(false);
    expect(has("001", "back.dbscards.webp")).toBe(false);
    // Bandai's own awakened side fills the hole.
    expect(read("001", "back.bandai.png")).toEqual(small.back);
  });

  it("asks Bandai's awakened side only when nobody else has one", async () => {
    serve();
    await run();
    expect(asked()).not.toContain(BANDAI_LEADER_BACK);
    expect(has("001", "back.bandai.png")).toBe(false);
  });
});
