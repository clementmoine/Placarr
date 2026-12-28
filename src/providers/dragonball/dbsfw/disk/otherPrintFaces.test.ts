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
import { DBS_FW_PACK_ID } from "../indexStore";

const mockedGet = vi.mocked(httpGet);

/* A number holds the base Leader and its parallel; the list says only "L". */
const CDN = "https://static.fw.dbscards.fr/cards/en/fb01";
const BANDAI = "https://www.dbs-cardgame.com/fw/images/cards/card/en";
const BASE = {
  front: `${CDN}/fb01-070-l-17.webp`,
  back: `${CDN}/fb01-070-l-17-back.webp`,
};
const PLUS = {
  front: `${CDN}/fb01-070-l-plus-17.webp`,
  back: `${CDN}/fb01-070-l-plus-17-back.webp`,
};
const entry = (sides: typeof BASE) => ({
  slug: "en-fb01-070-l",
  ref: "fb01-070",
  sku: "FB01-070-L",
  name: "Android 17",
  lang: "en",
  imageFront: sides.back,
  imageBack: sides.front,
});

type Art = Record<"base" | "baseBack" | "plus" | "plusBack", Buffer>;
let art: Art;
let publisher: { base: Buffer; plus: Buffer };
let tmp: string;
let fetchFaces: typeof import("./fetchFaces").fetchDbsFwFaces;

beforeAll(async () => {
  const size = { width: 400, height: 560 };
  art = {
    base: await cardArt(11, size),
    baseBack: await cardArt(12, size),
    plus: await cardArt(13, size),
    plusBack: await cardArt(14, size),
  };
  publisher = {
    base: await cardArt(11, { width: 600, height: 838 }),
    plus: await cardArt(13, { width: 600, height: 838 }),
  };
});

beforeEach(async () => {
  tmp = mkdtempSync(path.join(os.tmpdir(), "dbsfw-other-"));
  vi.stubEnv("PLACARR_DATA_DIR", tmp);
  vi.stubEnv(
    "PLACARR_DBSFW_DB",
    path.join(tmp, "dragonball/fw/catalog.sqlite"),
  );
  vi.resetModules();
  const store = await import("../indexStore");
  const asset = (printKey: string, file: string) => ({
    printKey,
    lang: "en",
    art: `${BANDAI}/${file}`,
  });
  store.writeDbsFwIndex({
    prints: [
      { printKey: "dbsfw:fb01-070", setCode: "fb01", number: "070" },
      {
        printKey: "dbsfw:fb01-070-p1",
        setCode: "fb01",
        number: "070",
        grouping: "p1",
      },
    ],
    titles: ["dbsfw:fb01-070", "dbsfw:fb01-070-p1"].map((printKey) => ({
      printKey,
      lang: "en",
      fullName: "Android 17",
    })),
    assets: [
      asset("dbsfw:fb01-070", "FB01-070_f.webp"),
      asset("dbsfw:fb01-070-p1", "FB01-070_f_p1.webp"),
    ],
  } as never);
  const list = dbscardsIndexPath(DBS_FW_PACK_ID, "en");
  mkdirSync(path.dirname(list), { recursive: true });
  writeFileSync(list, JSON.stringify([entry(BASE), entry(PLUS)]));
  ({ fetchDbsFwFaces: fetchFaces } = await import("./fetchFaces"));
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(tmp, { recursive: true, force: true });
});

function serve(over: Record<string, Buffer | null> = {}) {
  const files: Record<string, Buffer | null> = {
    [`${BANDAI}/FB01-070_f.webp`]: publisher.base,
    [`${BANDAI}/FB01-070_f_p1.webp`]: publisher.plus,
    [BASE.front]: art.base,
    [BASE.back]: art.baseBack,
    [PLUS.front]: art.plus,
    [PLUS.back]: art.plusBack,
    ...over,
  };
  mockedGet.mockReset();
  mockedGet.mockImplementation((async (url: string) => {
    if (files[url]) return { status: 200, data: files[url] };
    throw { response: { status: 404 } };
  }) as never);
}

const dirOf = (card: string) =>
  packCardDir(DBS_FW_PACK_ID, { set: "fb01", lang: "en", card });
const read = (card: string, name: string) =>
  readFileSync(path.join(dirOf(card), name));
const has = (card: string, name: string) =>
  existsSync(path.join(dirOf(card), name));
const put = (card: string, name: string, bytes: Buffer) => {
  mkdirSync(dirOf(card), { recursive: true });
  writeFileSync(path.join(dirOf(card), name), bytes);
};
const run = () => fetchFaces({ langs: ["en"] });

const expectBothRight = () => {
  expect(read("070", "art.dbscards.webp")).toEqual(art.base);
  expect(read("070", "back.dbscards.webp")).toEqual(art.baseBack);
  expect(read("070-p1", "art.dbscards.webp")).toEqual(art.plus);
  expect(read("070-p1", "back.dbscards.webp")).toEqual(art.plusBack);
};

describe("fetchDbsFwFaces — a number and its parallels", () => {
  it("files each print's own picture, printed side first", async () => {
    serve();
    await run();
    expectBothRight();
    mockedGet.mockClear();
    await run();
    expect(mockedGet).not.toHaveBeenCalled();
  });

  it("repairs what was stored back to front, and the base card on its parallel", async () => {
    serve();
    for (const card of ["070", "070-p1"]) {
      put(card, "art.dbscards.webp", art.baseBack);
      put(card, "back.dbscards.webp", art.base);
    }
    await run();
    expectBothRight();
  });

  it("shows Bandai's face when only the base card is listed", async () => {
    serve({ [PLUS.front]: null });
    put("070-p1", "art.dbscards.webp", art.baseBack);
    put("070-p1", "back.dbscards.webp", art.base);
    await run();
    await run();
    expect(has("070-p1", "art.dbscards.webp")).toBe(false);
    expect(has("070-p1", "back.dbscards.webp")).toBe(false);
    expect(read("070-p1", "art.bandai.webp")).toEqual(publisher.plus);
  });

  it("deletes nothing and keeps the right pair when the host refuses us", async () => {
    put("070-p1", "art.bandai.webp", publisher.plus);
    put("070-p1", "art.dbscards.webp", art.baseBack);
    put("070-p1", "back.dbscards.webp", art.base);
    mockedGet.mockReset();
    mockedGet.mockRejectedValue({ response: { status: 403 } } as never);
    await run();
    // The base card's pair leaves the parallel, but stays on the disk.
    expect(read("070-p1", "other-print.art.dbscards.webp")).toEqual(
      art.baseBack,
    );
    expect(read("070-p1", "other-print.back.dbscards.webp")).toEqual(art.base);
    expect(read("070-p1", "art.bandai.webp")).toEqual(publisher.plus);
  });

  it("finds the printed side of a Leader held with one wrong side only", async () => {
    serve();
    put("070", "art.dbscards.webp", art.baseBack);
    await run();
    expect(read("070", "art.dbscards.webp")).toEqual(art.base);
    expect(read("070", "back.dbscards.webp")).toEqual(art.baseBack);
  });
});

describe("fetchDbsFwFaces — une image que l'hôte n'a pas", () => {
  const answer = (status: number, body = "") =>
    mockedGet.mockReset().mockImplementation((async () => {
      throw { response: { status, data: Buffer.from(body) } };
    }) as never);
  const asked = () => mockedGet.mock.calls.map(([url]) => url);

  it("prend un 404 au mot et ne redemande pas", async () => {
    answer(404);
    expect((await run()).throttled).toBe(0);
    // Deux tirages : chacun son image Bandai, puis l'entrée de leur numéro.
    expect(asked()).toHaveLength(4);
    for (const [, options] of mockedGet.mock.calls) {
      expect(options).toMatchObject({ probe: true });
    }
  });

  it("lit le 403 d'une clé absente comme une absence, pas un refus", async () => {
    answer(403, "<Error><Code>AccessDenied</Code></Error>");
    expect((await run()).throttled).toBe(0);
    answer(403, "<h1>Forbidden</h1>");
    expect((await run()).throttled).toBeGreaterThan(0);
  });
});
