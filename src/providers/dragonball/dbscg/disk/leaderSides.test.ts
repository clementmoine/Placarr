import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  existsSync,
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

vi.mock("@/lib/http/httpClient", () => ({ httpGet: vi.fn() }));

import { httpGet } from "@/lib/http/httpClient";
import { packCardDir } from "@/lib/packPaths";
import { dbscardsLeaderSides } from "@/providers/shared/tcgcards/leaderSides";
import { dbscardsIndexPath } from "@/providers/shared/tcgcards/scrapeList";

import {
  DBS_CG_PACK_ID,
  resetDbsCgDbCache,
  writeDbsCgIndex,
} from "../indexStore";
import { dbsCgFaceCandidates, fetchDbsCgFaces } from "./fetchFaces";

const mockedGet = vi.mocked(httpGet);

const CDN = "https://static.dbscards.fr/cards/fr";
/** What the site serves: no suffix = printed front, `-back` = awakened side. */
const FRONT = `${CDN}/bt1/img-bt1-001-r-champa-dieu-de-la-destruction.webp`;
const AWAKENED = `${CDN}/bt1/img-bt1-001-r-champa-dieu-de-la-destruction-back.webp`;
const STRIKES_BACK = `${CDN}/bt11/img-bt11-130-r-the-prince-strikes-back.webp`;

/** As their tile labels it: the "recto" of a Leader is its awakened side. */
const leaderEntry = {
  slug: "bt1-001-r-champa-dieu-de-la-destruction",
  ref: "bt1-001",
  sku: "BT1-001-R",
  name: "Champa // Champa, Dieu de la destruction",
  lang: "fr",
  imageFront: AWAKENED,
  imageBack: FRONT,
};
const ordinaryEntry = {
  slug: "bt11-130-r-the-prince-strikes-back",
  ref: "bt11-130",
  sku: "BT11-130-R",
  name: "The Prince Strikes Back",
  lang: "fr",
  imageFront: STRIKES_BACK,
  imageBack: null,
};

describe("dbscardsLeaderSides", () => {
  it("reads the sides off the filenames, not off the tile labels", () => {
    const sides = { front: FRONT, back: AWAKENED };
    expect(dbscardsLeaderSides(leaderEntry)).toEqual(sides);
    expect(
      dbscardsLeaderSides({ imageFront: FRONT, imageBack: AWAKENED }),
    ).toEqual(sides);
  });

  it("leaves an ordinary card whose name ends in Back alone", () => {
    expect(dbscardsLeaderSides(ordinaryEntry)).toBeNull();
  });

  it("claims nothing when the two files are not one pair", () => {
    expect(
      dbscardsLeaderSides({ imageFront: AWAKENED, imageBack: STRIKES_BACK }),
    ).toBeNull();
  });
});

describe("fetchDbsCgFaces — Leader sides", () => {
  let tmp: string;
  let prevData: string | undefined;
  let prevDb: string | undefined;
  const bytes = {} as Record<"front" | "awakened" | "other", Buffer>;

  beforeAll(async () => {
    const { default: sharp } = await import("sharp");
    const image = (background: string) =>
      sharp({
        create: {
          width: 40,
          height: 56,
          channels: 3,
          background,
          noise: { type: "gaussian", mean: 128, sigma: 60 },
        },
      })
        .webp()
        .toBuffer();
    bytes.front = await image("#aa0000");
    bytes.awakened = await image("#00aa00");
    bytes.other = await image("#0000aa");
  });

  beforeEach(() => {
    tmp = mkdtempSync(path.join(os.tmpdir(), "dbscg-leader-"));
    prevData = process.env.PLACARR_DATA_DIR;
    prevDb = process.env.PLACARR_DBSCG_DB;
    process.env.PLACARR_DATA_DIR = tmp;
    process.env.PLACARR_DBSCG_DB = path.join(
      tmp,
      "dragonball/cg/catalog.sqlite",
    );
    resetDbsCgDbCache();
    const list = dbscardsIndexPath(DBS_CG_PACK_ID, "fr");
    mkdirSync(path.dirname(list), { recursive: true });
    writeFileSync(list, JSON.stringify([leaderEntry, ordinaryEntry]));
    writeDbsCgIndex({
      prints: [{ printKey: "dbscg:bt1-001", setCode: "bt1", number: "001" }],
      titles: [
        {
          printKey: "dbscg:bt1-001",
          lang: "fr",
          fullName: "Champa",
          rarity: "Rare[R]",
          awakenedName: "Champa, Dieu de la destruction",
        },
      ],
      assets: [],
    });
    resetDbsCgDbCache();
    serve();
  });

  afterEach(() => {
    resetDbsCgDbCache();
    if (prevData === undefined) delete process.env.PLACARR_DATA_DIR;
    else process.env.PLACARR_DATA_DIR = prevData;
    if (prevDb === undefined) delete process.env.PLACARR_DBSCG_DB;
    else process.env.PLACARR_DBSCG_DB = prevDb;
    rmSync(tmp, { recursive: true, force: true });
  });

  /** The site's answers; `refused` URLs come back 404. */
  function serve(refused: readonly string[] = []) {
    mockedGet.mockReset();
    mockedGet.mockImplementation((async (url: string) => {
      if (refused.includes(url)) throw { response: { status: 404 } };
      if (url === FRONT) return { status: 200, data: bytes.front };
      if (url === AWAKENED) return { status: 200, data: bytes.awakened };
      throw { response: { status: 404 } };
    }) as never);
  }

  const file = (name: string) =>
    path.join(
      packCardDir(DBS_CG_PACK_ID, { set: "bt1", lang: "fr", card: "001" }),
      name,
    );
  const hold = (art: Buffer, back: Buffer) => {
    mkdirSync(path.dirname(file("x")), { recursive: true });
    writeFileSync(file("art.dbscards.webp"), art);
    writeFileSync(file("back.dbscards.webp"), back);
  };
  const run = () =>
    fetchDbsCgFaces({
      delayMs: 0,
      concurrency: 1,
      retryBackoffMs: 0,
      langs: ["fr"],
    });
  const asked = () =>
    mockedGet.mock.calls
      .map((call) => String(call[0]))
      .filter((url) => url.includes("static.dbscards.fr"));
  const expectRightWayRound = () => {
    expect(readFileSync(file("art.dbscards.webp"))).toEqual(bytes.front);
    expect(readFileSync(file("back.dbscards.webp"))).toEqual(bytes.awakened);
  };

  it("offers the printed front as the art of a listed Leader", () => {
    const [first] = dbsCgFaceCandidates({
      setCode: "bt1",
      number: "001",
      collector: "BT1-001",
      lang: "fr",
      rarity: "Rare[R]",
      fullName: "Champa",
      awakenedName: "Champa, Dieu de la destruction",
    });
    expect(first).toEqual({ source: "dbscards", urls: [FRONT] });
  });

  it("files a new Leader the right way round, one request per side", async () => {
    await run();
    expectRightWayRound();
    expect(asked()).toEqual([FRONT, AWAKENED]);
    serve();
    await run();
    expect(asked()).toEqual([]);
  });

  it("repairs a Leader that holds only its awakened side, filed as art", async () => {
    mkdirSync(path.dirname(file("x")), { recursive: true });
    writeFileSync(file("art.dbscards.webp"), bytes.awakened);
    await run();
    expectRightWayRound();
  });

  it("touches nothing when the host refuses us", async () => {
    hold(bytes.awakened, bytes.other);
    mockedGet.mockReset();
    mockedGet.mockRejectedValue({ response: { status: 403 } } as never);
    const result = await run();
    expect(result.throttled).toBe(1);
    expect(readFileSync(file("art.dbscards.webp"))).toEqual(bytes.awakened);
    expect(readFileSync(file("back.dbscards.webp"))).toEqual(bytes.other);
  });

  it("puts back a Leader already stored the wrong way round", async () => {
    hold(bytes.awakened, bytes.front);
    await run();
    expectRightWayRound();
  });

  it("replaces a verso that was the front a second time", async () => {
    hold(bytes.front, bytes.front);
    await run();
    expectRightWayRound();
  });

  it("asks once, then leaves the pair alone", async () => {
    hold(bytes.awakened, bytes.front);
    await run();
    expect(asked()).toEqual([FRONT, AWAKENED]);
    serve();
    await run();
    expect(asked()).toEqual([]);
  });

  it("changes neither side when one is missing, and asks again later", async () => {
    // Half a repair would show the same side twice.
    hold(bytes.awakened, bytes.other);
    serve([AWAKENED]);
    await run();
    expect(readFileSync(file("art.dbscards.webp"))).toEqual(bytes.awakened);
    expect(readFileSync(file("back.dbscards.webp"))).toEqual(bytes.other);
    serve();
    await run();
    expectRightWayRound();
  });

  it("keeps a lone front when the awakened side was never published", async () => {
    serve([AWAKENED]);
    await run();
    expect(readFileSync(file("art.dbscards.webp"))).toEqual(bytes.front);
    expect(existsSync(file("back.dbscards.webp"))).toBe(false);
  });
});
