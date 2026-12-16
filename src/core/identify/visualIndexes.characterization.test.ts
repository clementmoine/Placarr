/**
 * Comportement figé des quatre index visuels (signaux et embeddings, cartes et
 * produits scellés) : octets écrits sur disque, relecture, recherche, fichiers
 * absents ou corrompus. Les instantanés viennent du code d'avant le socle
 * commun : un écart ici veut dire que les index déjà sur disque ne se relisent
 * plus, ou que l'identification répond autre chose.
 */
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  unlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { invalidatePackDiscovery } from "@/lib/packPaths";

import { embedArtBandBuffer, embedFullFrameBuffer } from "./cardEmbed";
import * as cardEmbedding from "./cardEmbeddingIndex";
import * as cardVisual from "./cardVisualIndex";
import { extractCardVisualSignals } from "./cardVisualSignals";
import { CARD_EMBED_DIM, CARD_EMBED_MODEL, l2Normalize } from "./embedMath";
import * as productEmbedding from "./productEmbeddingIndex";
import * as productVisual from "./productVisualIndex";

// Signaux et vecteurs déduits du contenu du fichier : aucun décodage d'image,
// donc des octets identiques d'une machine à l'autre.
vi.mock("@/core/identify/cardVisualSignals", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./cardVisualSignals")>()),
  extractCardVisualSignals: vi.fn(
    async (raw: Buffer, opts?: { artBand?: boolean }) => {
      const text = raw.toString();
      if (text === "illisible") return null;
      return {
        dHash: `${opts?.artBand ? "bande" : "plein"}:${text}`,
        aHash: `a:${text}`,
        color: `c:${text}`,
      };
    },
  ),
}));

vi.mock("@/core/enrich/media/imageAssets", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/core/enrich/media/imageAssets")>()),
  extractCardArtBand: vi.fn(async (raw: Buffer) =>
    raw.toString() === "illisible" ? null : Buffer.from(`bande ${raw}`),
  ),
}));

vi.mock("@/core/identify/cardEmbed", async (importOriginal) => {
  const vectorOf = async (raw: Buffer) => {
    const vec = new Float32Array(CARD_EMBED_DIM);
    for (const [i, byte] of [...raw].entries()) vec[i] = byte;
    return l2Normalize(vec);
  };
  return {
    ...(await importOriginal<typeof import("./cardEmbed")>()),
    embedArtBandBuffer: vi.fn(vectorOf),
    embedFullFrameBuffer: vi.fn(vectorOf),
  };
});

const PACK = "demo/ligne";
const NOW = new Date("2026-12-16T01:02:03.000Z");
const FACE_TIME = new Date("2026-01-01T00:00:00.000Z");
let root: string;

const inPack = (rel: string) => path.join(root, PACK, rel);

function face(rel: string, content: string, at: Date = FACE_TIME): void {
  mkdirSync(path.dirname(inPack(rel)), { recursive: true });
  writeFileSync(inPack(rel), content);
  utimesSync(inPack(rel), at, at);
}

const sha = (file: string) =>
  createHash("sha256").update(readFileSync(file)).digest("hex");

/** Vecteur unitaire ; `dot` = cosinus voulu avec l'axe 0. */
function atCosine(dot: number, axis = 1): Float32Array {
  const vec = new Float32Array(CARD_EMBED_DIM);
  vec[0] = dot;
  vec[axis] = Math.sqrt(1 - dot * dot);
  return vec;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  root = mkdtempSync(path.join(os.tmpdir(), "placarr-index-visuels-"));
  vi.stubEnv("PLACARR_DATA_DIR", root);
  mkdirSync(path.join(root, PACK), { recursive: true });
  invalidatePackDiscovery();
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  invalidatePackDiscovery();
  rmSync(root, { recursive: true, force: true });
});

function cardRow(
  card: string,
  over: Partial<cardVisual.CardVisualIndexEntry> = {},
): cardVisual.CardVisualIndexEntry {
  return {
    printKey: `demo:s1-${card}`,
    lang: "fr",
    set: "s1",
    card,
    artRel: `cards/fr/s1/${card}/art.webp`,
    hash: "0".repeat(64),
    ...over,
  };
}

function productRow(
  slug: string,
  over: Partial<productVisual.ProductVisualIndexEntry> = {},
): productVisual.ProductVisualIndexEntry {
  return {
    productKey: `${PACK}::${slug}`,
    lang: "fr",
    slug,
    artRel: `products/${slug}/fr/art.webp`,
    hash: "0".repeat(64),
    ...over,
  };
}

const cardFile = (
  entries: cardVisual.CardVisualIndexEntry[],
  packId = PACK,
): cardVisual.CardVisualIndexFile => ({
  version: 3,
  packId,
  lang: "fr",
  builtAt: NOW.toISOString(),
  entries,
});

const productFile = (
  entries: productVisual.ProductVisualIndexEntry[],
  packId = PACK,
): productVisual.ProductVisualIndexFile => ({
  version: 1,
  packId,
  lang: "fr",
  builtAt: NOW.toISOString(),
  entries,
});

/** Hash à `n` bits de l'index tout à zéro. */
const bits = (n: number) => "1".repeat(n) + "0".repeat(64 - n);

describe("index de signaux — cartes", () => {
  const build = (
    over: Partial<Parameters<typeof cardVisual.buildCardVisualIndex>[0]> = {},
  ) =>
    cardVisual.buildCardVisualIndex({
      packId: PACK,
      printGame: "demo",
      alsoSetLangCard: true,
      ...over,
    });

  beforeEach(() => {
    face("cards/fr/s1/001/art.webp", "recto");
    face("cards/fr/s1/001/art.autre.jpg", "autre");
    face("cards/fr/s1/001/back.jpg", "verso jpg");
    face("cards/fr/s1/001/back.webp", "verso");
    face("cards/fr/s1/002/art.webp", "illisible");
    face("cards/fr/s1/003/notes.txt", "rien");
    face("cards/s2/en/010/art.webp", "ten");
    face("cards/s2/pas-une-langue/010/art.webp", "ignorée");
    face("cards/back/en/010/art.webp", "dos commun");
  });

  it("écrit ces octets et ce compteur", async () => {
    await build();
    expect(
      readFileSync(inPack("card-visual-index.json"), "utf8"),
    ).toMatchInlineSnapshot(
      `"{"version":3,"packId":"demo/ligne","lang":"fr","builtAt":"2026-12-16T01:02:03.000Z","entries":[{"printKey":"demo:s1-001","lang":"fr","set":"s1","card":"001","artRel":"cards/fr/s1/001/art.autre.jpg","hash":"bande:autre","aHash":"a:autre","color":"c:autre","fp":"5-19b76daa800"},{"printKey":"demo:s1-001","lang":"fr","set":"s1","card":"001","artRel":"cards/fr/s1/001/art.webp","hash":"bande:recto","aHash":"a:recto","color":"c:recto","fp":"5-19b76daa800"},{"printKey":"demo:s1-001","lang":"fr","set":"s1","card":"001","artRel":"cards/fr/s1/001/back.webp","hash":"bande:verso","aHash":"a:verso","color":"c:verso","fp":"5-19b76daa800"},{"printKey":"demo:s2-010","lang":"en","set":"s2","card":"010","artRel":"cards/s2/en/010/art.webp","hash":"bande:ten","aHash":"a:ten","color":"c:ten","fp":"3-19b76daa800"}]}"`,
    );
    expect(readFileSync(inPack("card-visual-index.json.count"), "utf8")).toBe(
      "4",
    );
    expect(
      vi
        .mocked(extractCardVisualSignals)
        .mock.calls.every(([, opts]) => opts?.artBand === true),
    ).toBe(true);
    expect(cardVisual.listCardVisualIndexPackIds()).toEqual([PACK]);
  });

  it("relit sans décoder ni réécrire, sauf si tout est forcé", async () => {
    const first = await build();
    const file = cardVisual.cardVisualIndexPath(PACK);
    utimesSync(file, FACE_TIME, FACE_TIME);
    vi.setSystemTime(new Date("2027-01-01T00:00:00.000Z"));
    vi.mocked(extractCardVisualSignals).mockClear();
    expect(await build()).toEqual(first);
    // Seule la face illisible, jamais entrée dans l'index, est retentée.
    expect(extractCardVisualSignals).toHaveBeenCalledTimes(1);
    expect(statSync(file).mtimeMs).toBe(FACE_TIME.getTime());

    const forced = await build({ prior: null });
    expect(forced.builtAt).toBe("2027-01-01T00:00:00.000Z");
    expect(forced.entries).toEqual(first.entries);
    expect(statSync(file).mtimeMs).not.toBe(FACE_TIME.getTime());
  });

  it("respecte limit, exclude, setLangCardOnly et write: false", async () => {
    const rels = async (over: Parameters<typeof build>[0]) =>
      (await build({ write: false, ...over })).entries.map((e) => e.artRel);
    expect(await rels({ limit: 1 })).toEqual([
      "cards/fr/s1/001/art.autre.jpg",
      "cards/fr/s1/001/art.webp",
      "cards/fr/s1/001/back.webp",
    ]);
    expect(await rels({ setLangCardOnly: true })).toEqual([
      "cards/s2/en/010/art.webp",
    ]);
    expect(
      await rels({
        exclude: new Set([cardVisual.visualEntryKey("demo:s1-001", "fr")]),
      }),
    ).toEqual(["cards/s2/en/010/art.webp"]);
    expect(existsSync(inPack("card-visual-index.json"))).toBe(false);
    await expect(build({ printGame: " " })).rejects.toThrow(
      "buildCardVisualIndex: printGame is required",
    );
  });

  it("index absent, corrompu ou de version inconnue → null", () => {
    const file = cardVisual.cardVisualIndexPath(PACK);
    expect(cardVisual.loadCardVisualIndex(PACK)).toBeNull();
    for (const version of [1, 2, 3]) {
      writeFileSync(file, JSON.stringify({ version, entries: [] }));
      utimesSync(file, version, version);
      expect(cardVisual.loadCardVisualIndex(PACK)?.version).toBe(version);
    }
    for (const [i, text] of [
      "{ tronqué",
      "null",
      JSON.stringify({ version: 4, entries: [] }),
      JSON.stringify({ version: 3, entries: {} }),
    ].entries()) {
      writeFileSync(file, text);
      utimesSync(file, 100 + i, 100 + i);
      expect(cardVisual.loadCardVisualIndex(PACK)).toBeNull();
    }
  });

  it("garde l'objet en mémoire tant que le mtime ne bouge pas", () => {
    const written = cardVisual.writeCardVisualIndex(cardFile([cardRow("1")]));
    const file = cardVisual.cardVisualIndexPath(PACK);
    expect(cardVisual.loadCardVisualIndex(PACK)).toBe(written);
    utimesSync(file, FACE_TIME, FACE_TIME);
    const reread = cardVisual.loadCardVisualIndex(PACK);
    expect(reread).not.toBe(written);
    expect(reread).toEqual(written);
    unlinkSync(file);
    expect(cardVisual.loadCardVisualIndex(PACK)).toBeNull();
  });

  it("ne réécrit que si version, langue ou contenu comparé change", () => {
    const prior = cardFile([cardRow("1")]);
    const written = (file: cardVisual.CardVisualIndexFile) =>
      cardVisual.writeCardVisualIndexIfChanged(file, prior).written;
    expect(written({ ...prior, builtAt: "plus tard" })).toBe(false);
    // `set` et `card` découlent du printKey : ils ne sont pas comparés.
    expect(written(cardFile([cardRow("1", { set: "autre" })]))).toBe(false);
    expect(written({ ...prior, version: 2 })).toBe(true);
    expect(written({ ...prior, lang: "en" })).toBe(true);
    expect(written(cardFile([]))).toBe(true);
    for (const field of [
      "printKey",
      "lang",
      "artRel",
      "hash",
      "aHash",
      "color",
      "fp",
    ] as const) {
      expect(written(cardFile([cardRow("1", { [field]: "autre" })]))).toBe(
        true,
      );
    }
    expect(cardVisual.writeCardVisualIndexIfChanged(prior, null).written).toBe(
      true,
    );
  });

  it("le repli par langue ne vise que les rectos", () => {
    const front = cardRow("1");
    const back = cardRow("1", { artRel: "cards/fr/s1/1/back.webp" });
    expect(cardVisual.indexEntriesByKey([])).toBeNull();
    expect(cardVisual.indexEntriesByKey(null)).toBeNull();
    expect([...cardVisual.indexEntriesByKey([front, back])!]).toEqual([
      ["demo:s1-1\0fr\0cards/fr/s1/1/art.webp", front],
      ["demo:s1-1\0fr", front],
      ["demo:s1-1\0fr\0cards/fr/s1/1/back.webp", back],
    ]);
  });

  it("classe par distance puis clé, borne et signale l'ambiguïté", () => {
    const index = cardFile([
      cardRow("3", { hash: bits(3) }),
      cardRow("2", { hash: bits(1) }),
      cardRow("1", { hash: bits(1) }),
      cardRow("9", { hash: bits(11) }),
    ]);
    const hits = cardVisual.matchCardVisualHash("0".repeat(64), index);
    expect(hits.map((h) => [h.printKey, h.distance, h.ambiguous])).toEqual([
      ["demo:s1-1", 1, true],
      ["demo:s1-2", 1, true],
      ["demo:s1-3", 3, true],
    ]);
    expect(
      cardVisual.matchCardVisualHash("0".repeat(64), index, {
        limit: 1,
        maxDistance: 20,
      }),
    ).toEqual([
      {
        printKey: "demo:s1-1",
        lang: "fr",
        distance: 1,
        artRel: "cards/fr/s1/1/art.webp",
        packId: PACK,
      },
    ]);
  });

  it("reclasse entre packs et retire l'ambiguïté propre à un pack", () => {
    for (const [packId, hash] of [
      ["demo/a", bits(5)],
      ["demo/b", bits(1)],
    ] as const) {
      mkdirSync(path.join(root, packId), { recursive: true });
      cardVisual.writeCardVisualIndex(
        cardFile([cardRow(packId.slice(-1), { hash })], packId),
      );
    }
    const query = "0".repeat(64);
    const hits = cardVisual.matchCardVisualHashAcrossPacks(query);
    expect(hits.map((h) => [h.packId, h.distance])).toEqual([
      ["demo/b", 1],
      ["demo/a", 5],
    ]);
    expect(hits.every((h) => !("ambiguous" in h))).toBe(true);
    expect(
      cardVisual
        .matchCardVisualHashAcrossPacks(query, { minMargin: 5 })
        .every((h) => h.ambiguous),
    ).toBe(true);
  });
});

describe("index de signaux — produits scellés", () => {
  const build = (
    over: Partial<
      Parameters<typeof productVisual.buildProductVisualIndex>[0]
    > = {},
  ) => productVisual.buildProductVisualIndex({ packId: PACK, ...over });

  beforeEach(() => {
    face("products/boite/fr/art.webp", "boite");
    face("products/boite/fr/art.autre.jpg", "autre");
    face("products/boite/fr/back.webp", "verso ignoré");
    face("products/boite/pas-une-langue/art.webp", "ignorée");
    face("products/coffret/en/art.webp", "coffret");
    face("products/coffret/fr/art.webp", "illisible");
  });

  it("écrit ces octets et ce compteur", async () => {
    await build();
    expect(
      readFileSync(inPack("product-visual-index.json"), "utf8"),
    ).toMatchInlineSnapshot(
      `"{"version":1,"packId":"demo/ligne","lang":"fr","builtAt":"2026-12-16T01:02:03.000Z","entries":[{"productKey":"demo/ligne::boite","lang":"fr","slug":"boite","artRel":"products/boite/fr/art.autre.jpg","hash":"plein:autre","aHash":"a:autre","color":"c:autre","fp":"5-19b76daa800"},{"productKey":"demo/ligne::boite","lang":"fr","slug":"boite","artRel":"products/boite/fr/art.webp","hash":"plein:boite","aHash":"a:boite","color":"c:boite","fp":"5-19b76daa800"},{"productKey":"demo/ligne::coffret","lang":"en","slug":"coffret","artRel":"products/coffret/en/art.webp","hash":"plein:coffret","aHash":"a:coffret","color":"c:coffret","fp":"7-19b76daa800"}]}"`,
    );
    expect(
      readFileSync(inPack("product-visual-index.json.count"), "utf8"),
    ).toBe("3");
    expect(
      vi
        .mocked(extractCardVisualSignals)
        .mock.calls.every(([, opts]) => opts?.artBand === false),
    ).toBe(true);
    expect(productVisual.listProductVisualIndexPackIds()).toEqual([PACK]);
  });

  it("relit sans décoder ni réécrire, sauf si tout est forcé", async () => {
    const first = await build();
    const file = productVisual.productVisualIndexPath(PACK);
    utimesSync(file, FACE_TIME, FACE_TIME);
    vi.setSystemTime(new Date("2027-01-01T00:00:00.000Z"));
    vi.mocked(extractCardVisualSignals).mockClear();
    expect(await build()).toEqual(first);
    expect(extractCardVisualSignals).toHaveBeenCalledTimes(1);
    expect(statSync(file).mtimeMs).toBe(FACE_TIME.getTime());
    const forced = await build({ prior: null });
    expect(forced.builtAt).toBe("2027-01-01T00:00:00.000Z");
    expect(forced.entries).toEqual(first.entries);
  });

  it("respecte limit, lang et write: false", async () => {
    expect((await build({ write: false, limit: 1 })).entries).toHaveLength(1);
    const en = await build({ write: false, lang: "EN" });
    expect(en.lang).toBe("en");
    expect(en.entries.map((e) => e.slug)).toEqual(["coffret"]);
    expect(existsSync(inPack("product-visual-index.json"))).toBe(false);
    await expect(build({ packId: " " })).rejects.toThrow(
      "buildProductVisualIndex: packId is required",
    );
  });

  it("index absent, corrompu ou de version inconnue → null", () => {
    const file = productVisual.productVisualIndexPath(PACK);
    expect(productVisual.loadProductVisualIndex(PACK)).toBeNull();
    writeFileSync(file, JSON.stringify({ version: 1, entries: [] }));
    utimesSync(file, 1, 1);
    expect(productVisual.loadProductVisualIndex(PACK)?.version).toBe(1);
    for (const [i, text] of [
      "{ tronqué",
      "null",
      JSON.stringify({ version: 2, entries: [] }),
      JSON.stringify({ version: 3, entries: [] }),
      JSON.stringify({ version: 1, entries: {} }),
    ].entries()) {
      writeFileSync(file, text);
      utimesSync(file, 100 + i, 100 + i);
      expect(productVisual.loadProductVisualIndex(PACK)).toBeNull();
    }
  });

  it("ne réécrit que si version, langue ou contenu comparé change", () => {
    const prior = productFile([productRow("boite")]);
    const written = (file: productVisual.ProductVisualIndexFile) =>
      productVisual.writeProductVisualIndexIfChanged(file, prior).written;
    expect(written({ ...prior, builtAt: "plus tard" })).toBe(false);
    expect(written({ ...prior, lang: "en" })).toBe(true);
    expect(written(productFile([]))).toBe(true);
    for (const field of [
      "productKey",
      "lang",
      "slug",
      "artRel",
      "hash",
      "aHash",
      "color",
      "fp",
    ] as const) {
      expect(
        written(productFile([productRow("boite", { [field]: "autre" })])),
      ).toBe(true);
    }
  });

  it("le repli par langue vise la dernière face, quelle qu'elle soit", () => {
    const a = productRow("boite");
    const b = productRow("boite", { artRel: "products/boite/fr/art.b.webp" });
    expect(productVisual.productIndexEntriesByKey([])).toBeNull();
    expect([...productVisual.productIndexEntriesByKey([a, b])!]).toEqual([
      [`${a.productKey}\0fr\0${a.artRel}`, a],
      [`${a.productKey}\0fr`, b],
      [`${a.productKey}\0fr\0${b.artRel}`, b],
    ]);
  });

  it("classe par distance puis clé, borne et signale l'ambiguïté", () => {
    const index = productFile([
      productRow("b", { hash: bits(1) }),
      productRow("a", { hash: bits(1) }),
      productRow("loin", { hash: bits(11) }),
    ]);
    const query = "0".repeat(64);
    expect(
      productVisual
        .matchProductVisualHash(query, index)
        .map((h) => [h.slug, h.distance, h.ambiguous]),
    ).toEqual([
      ["a", 1, true],
      ["b", 1, true],
    ]);
    expect(
      productVisual.matchProductVisualHash(query, index, { limit: 1 }),
    ).toEqual([
      {
        productKey: `${PACK}::a`,
        lang: "fr",
        slug: "a",
        distance: 1,
        artRel: "products/a/fr/art.webp",
        packId: PACK,
      },
    ]);
  });
});

describe("index d'embeddings — cartes", () => {
  const entry = (
    card: string,
    over: Partial<cardEmbedding.CardEmbeddingIndexEntry> = {},
  ): cardEmbedding.CardEmbeddingIndexEntry => ({
    printKey: `demo:s1-${card}`,
    lang: "fr",
    set: "s1",
    card,
    artRel: `cards/fr/s1/${card}/art.webp`,
    row: 0,
    ...over,
  });
  const persist = (
    rows: [string, number, Partial<cardEmbedding.CardEmbeddingIndexEntry>?][],
    packId = PACK,
  ) =>
    cardEmbedding.persistCardEmbeddingIndex(
      packId,
      rows.map(([card, , over]) => entry(card, over)),
      rows.map(([, dot]) => atCosine(dot)),
    );

  it("construit l'index depuis les faces et écrit ces octets", async () => {
    face("cards/fr/s1/1/art.webp", "un");
    face("cards/s1/fr/2/art.webp", "deux");
    face("cards/fr/s1/3/art.webp", "illisible");
    const meta = await cardEmbedding.buildCardEmbeddingIndex({
      packId: PACK,
      entries: [
        cardRow("1", { fp: "2-1" }),
        cardRow("2", { artRel: "cards/s1/fr/2/art.webp" }),
        cardRow("3"),
        cardRow("4"),
      ],
    });
    expect(Object.keys(meta)).toEqual([
      "version",
      "packId",
      "model",
      "dim",
      "builtAt",
      "entries",
      "centroid",
    ]);
    expect(embedFullFrameBuffer).not.toHaveBeenCalled();
    const json = readFileSync(inPack("card-embedding-index.json"), "utf8");
    expect(json.replace(/"centroid":.*$/, "…")).toMatchInlineSnapshot(
      `"{"version":1,"packId":"demo/ligne","model":"Xenova/dinov2-small","dim":384,"builtAt":"2026-12-16T01:02:03.000Z","entries":[{"printKey":"demo:s1-1","lang":"fr","set":"s1","card":"1","row":0,"art":"art.webp","fp":"2-1"},{"printKey":"demo:s1-2","lang":"fr","set":"s1","card":"2","row":1,"artRel":"cards/s1/fr/2/art.webp"}],…"`,
    );
    expect({
      json: sha(inPack("card-embedding-index.json")),
      f32: sha(inPack("card-embedding-index.f32")),
      f16: sha(inPack("card-embedding-index.f16")),
    }).toMatchInlineSnapshot(`
      {
        "f16": "5c2a87f8cae28c6ab625480897b86eef6472cb299513c95c8a706af1ae27d058",
        "f32": "e189a554f16ed3fb75106857cb24ecdc8029173f90b0e7f432bd5467c88758be",
        "json": "70ff6af46c119a4486ddeb701b1d0519a0ad30577926e6e9beaf59ea58566392",
      }
    `);
    expect(readdirSync(path.join(root, PACK)).sort()).toEqual([
      "card-embedding-index.f16",
      "card-embedding-index.f32",
      "card-embedding-index.json",
      "cards",
    ]);
    expect(cardEmbedding.listCardEmbeddingIndexPackIds()).toEqual([PACK]);
    expect(cardEmbedding.loadCardEmbeddingIndex(PACK)?.meta).toEqual(meta);
  });

  it("refuse une source vide ou sans aucune face lisible", async () => {
    await expect(
      cardEmbedding.buildCardEmbeddingIndex({ packId: PACK }),
    ).rejects.toThrow(
      `buildCardEmbeddingIndex: no visual index entries for ${PACK}`,
    );
    await expect(
      cardEmbedding.buildCardEmbeddingIndex({
        packId: PACK,
        entries: [cardRow("1")],
      }),
    ).rejects.toThrow(`buildCardEmbeddingIndex: zero embeddings for ${PACK}`);
    expect(() =>
      cardEmbedding.persistCardEmbeddingIndex(PACK, [entry("1")], []),
    ).toThrow("persistCardEmbeddingIndex: entries (1) ≠ vectors (0)");
  });

  it("index absent, corrompu, tronqué ou d'un autre modèle → null", () => {
    const load = () => cardEmbedding.loadCardEmbeddingIndex(PACK);
    expect(load()).toBeNull();
    persist([["1", 1]]);
    const metaPath = cardEmbedding.cardEmbeddingIndexMetaPath(PACK);
    const good = JSON.parse(readFileSync(metaPath, "utf8"));
    expect(load()?.byRow[0]?.printKey).toBe("demo:s1-1");
    for (const over of [
      { model: "autre" },
      { dim: 12 },
      { version: 2 },
      { packId: "autre" },
      { entries: null },
    ]) {
      writeFileSync(metaPath, JSON.stringify({ ...good, ...over }));
      expect(load()).toBeNull();
    }
    writeFileSync(metaPath, "{ tronqué");
    expect(load()).toBeNull();
    // Les cartes ignorent `cropMode`, que seuls les produits exigent.
    writeFileSync(metaPath, JSON.stringify({ ...good, cropMode: "full" }));
    expect(load()?.meta).not.toHaveProperty("cropMode");
    const full = load()?.matrix;
    unlinkSync(cardEmbedding.cardEmbeddingIndexBinPath(PACK));
    expect(load()?.matrix).toEqual(full);
    writeFileSync(cardEmbedding.cardEmbeddingIndexF16Path(PACK), "x");
    expect(load()).toBeNull();
  });

  it("ne réemploie rien d'un autre modèle ou d'une autre dimension", () => {
    persist([["1", 1]]);
    const prior = cardEmbedding.loadCardEmbeddingIndex(PACK)!;
    const reused = (existing: typeof prior | null) =>
      cardEmbedding.partitionEmbeddingWork([cardRow("1")], existing, true).reuse
        .length;
    expect(reused(prior)).toBe(1);
    expect(reused(null)).toBe(0);
    expect(reused({ ...prior, meta: { ...prior.meta, model: "x" } })).toBe(0);
    expect(reused({ ...prior, meta: { ...prior.meta, dim: 1 } })).toBe(0);
  });

  it("compare printKey, lang, artRel, row et fp seulement", () => {
    const equal = (over: Partial<cardEmbedding.CardEmbeddingIndexEntry>) =>
      cardEmbedding.embeddingEntriesEqual([entry("1")], [entry("1", over)]);
    expect(equal({})).toBe(true);
    expect(equal({ set: "x", card: "x" })).toBe(true);
    for (const over of [
      { printKey: "x" },
      { lang: "x" },
      { artRel: "x" },
      { row: 9 },
      { fp: "x" },
    ]) {
      expect(equal(over)).toBe(false);
    }
  });

  it("la langue préférée gagne à 25 milli près, pas au-delà", () => {
    const row = (lang: string, distance: number) => ({
      printKey: "demo:s1-1",
      lang,
      distance,
      artRel: lang,
    });
    const winner = (en: number, fr: number, prefer?: string) =>
      [
        [row("en", en), row("fr", fr)],
        [row("fr", fr), row("en", en)],
      ].map((rows) => cardEmbedding.dedupeByPrintKey(rows, prefer)[0]?.lang);
    expect(winner(10, 35, " FR ")).toEqual(["fr", "fr"]);
    expect(winner(10, 36, "fr")).toEqual(["en", "en"]);
    expect(winner(10, 35)).toEqual(["en", "en"]);
    expect(winner(10, 10)).toEqual(["en", "fr"]);
    expect(cardEmbedding.EMBED_LANG_TIE_EPS).toBe(25);
  });

  it("cherche dans un pack : rang, bornes, marge", () => {
    persist([
      ["1", 0.9],
      ["2", 0.99],
      ["3", 0.5],
    ]);
    const index = cardEmbedding.loadCardEmbeddingIndex(PACK)!;
    const query = atCosine(1);
    expect(cardEmbedding.matchCardEmbedding(query, index)).toEqual([
      {
        printKey: "demo:s1-2",
        lang: "fr",
        distance: 10,
        artRel: "cards/fr/s1/2/art.webp",
        packId: PACK,
      },
      {
        printKey: "demo:s1-1",
        lang: "fr",
        distance: 100,
        artRel: "cards/fr/s1/1/art.webp",
        packId: PACK,
      },
    ]);
    const wide = cardEmbedding.matchCardEmbedding(query, index, {
      maxDistance: 600,
      minMargin: 91,
      limit: 2,
    });
    expect(wide.map((h) => h.ambiguous)).toEqual([true, true]);
  });

  it("cherche entre packs, y compris hors de la présélection", () => {
    // Six packs au centroïde proche mais sans voisin sous le seuil ; la bonne
    // carte est dans un septième dont le centroïde est à l'opposé.
    const packIds: string[] = [];
    for (let i = 0; i < 6; i++) {
      packIds.push(`demo/p${i}`);
      persist([[`${i}`, 0.5]], `demo/p${i}`);
    }
    packIds.push("demo/q");
    persist(
      [
        ["bon", 1],
        ["x", -1],
        ["y", -1],
        ["z", -1],
      ],
      "demo/q",
    );
    const query = atCosine(1);
    const hits = cardEmbedding.matchCardEmbeddingAcrossPacks(query);
    expect(hits.map((h) => [h.packId, h.printKey, h.distance])).toEqual([
      ["demo/q", "demo:s1-bon", 0],
    ]);
    const near = cardEmbedding.matchCardEmbeddingAcrossPacks(query, {
      maxDistance: 500,
      limit: 2,
    });
    // Dès qu'un pack présélectionné répond, les autres ne sont pas relus.
    expect(near.map((h) => [h.packId, h.ambiguous])).toEqual([
      ["demo/p0", true],
      ["demo/p1", true],
    ]);
    expect(
      cardEmbedding.matchCardEmbeddingAcrossPacks(query, { packIds: [] }),
    ).toEqual([]);
    expect(
      cardEmbedding
        .matchCardEmbeddingByCollectorHint(
          query,
          { needle: "3", raw: "3" },
          { maxDistance: 500 },
        )
        .map((h) => [h.packId, h.distance]),
    ).toEqual([["demo/p3", 500]]);
  });

  it("dit si un index est utilisable", () => {
    expect(cardEmbedding.embeddingIndexesAvailable()).toBe(false);
    cardVisual.writeCardVisualIndex(cardFile([cardRow("1")]));
    expect(cardEmbedding.embeddingIndexesAvailable()).toBe(false);
    persist([["1", 1]]);
    expect(cardEmbedding.embeddingIndexesAvailable()).toBe(true);
    expect(cardEmbedding.embeddingIndexesAvailable([])).toBe(true);
    expect(cardEmbedding.embeddingIndexesAvailable(["autre"])).toBe(false);
  });
});

describe("index d'embeddings — produits scellés", () => {
  const entry = (
    slug: string,
    over: Partial<productEmbedding.ProductEmbeddingIndexEntry> = {},
  ): productEmbedding.ProductEmbeddingIndexEntry => ({
    productKey: `${PACK}::${slug}`,
    lang: "fr",
    slug,
    artRel: `products/${slug}/fr/art.webp`,
    row: 0,
    ...over,
  });
  const persist = (rows: [string, number][], packId = PACK) =>
    productEmbedding.persistProductEmbeddingIndex(
      packId,
      rows.map(([slug]) => entry(slug)),
      rows.map(([, dot]) => atCosine(dot)),
    );

  it("construit l'index depuis les faces et écrit ces octets", async () => {
    face("products/boite/fr/art.webp", "boite");
    face("ailleurs/coffret.webp", "coffret");
    const meta = await productEmbedding.buildProductEmbeddingIndex({
      packId: PACK,
      entries: [
        productRow("boite", { fp: "5-1" }),
        productRow("coffret", { artRel: "ailleurs/coffret.webp" }),
        productRow("absent"),
      ],
    });
    expect(Object.keys(meta)).toEqual([
      "cropMode",
      "version",
      "packId",
      "model",
      "dim",
      "builtAt",
      "entries",
      "centroid",
    ]);
    expect(embedArtBandBuffer).not.toHaveBeenCalled();
    const json = readFileSync(inPack("product-embedding-index.json"), "utf8");
    expect(json.replace(/"centroid":.*$/, "…")).toMatchInlineSnapshot(
      `"{"cropMode":"full","version":1,"packId":"demo/ligne","model":"Xenova/dinov2-small","dim":384,"builtAt":"2026-12-16T01:02:03.000Z","entries":[{"productKey":"demo/ligne::boite","lang":"fr","slug":"boite","row":0,"art":"art.webp","fp":"5-1"},{"productKey":"demo/ligne::coffret","lang":"fr","slug":"coffret","row":1,"artRel":"ailleurs/coffret.webp"}],…"`,
    );
    expect({
      json: sha(inPack("product-embedding-index.json")),
      f32: sha(inPack("product-embedding-index.f32")),
      f16: sha(inPack("product-embedding-index.f16")),
    }).toMatchInlineSnapshot(`
      {
        "f16": "ba4ab4e4df5b6c1e0c34c149cd8601670fdd4ddb56a5a64904ef604b0ba5f334",
        "f32": "f9ce2e68f2d544358d88646c7506b90ab069327c2fb063f335e31e14b68bfcaf",
        "json": "7571cf7e5d393087ec7bb390a23acac942b41887f61a4f313ba9dab44ef42ae3",
      }
    `);
    expect(productEmbedding.listProductEmbeddingIndexPackIds()).toEqual([PACK]);
    expect(productEmbedding.loadProductEmbeddingIndex(PACK)?.meta).toEqual(
      meta,
    );
  });

  it("refuse une source vide ou sans aucune face lisible", async () => {
    await expect(
      productEmbedding.buildProductEmbeddingIndex({ packId: PACK }),
    ).rejects.toThrow(
      `buildProductEmbeddingIndex: no visual index entries for ${PACK}`,
    );
    await expect(
      productEmbedding.buildProductEmbeddingIndex({
        packId: PACK,
        entries: [productRow("boite")],
      }),
    ).rejects.toThrow(
      `buildProductEmbeddingIndex: zero embeddings for ${PACK}`,
    );
    expect(() =>
      productEmbedding.persistProductEmbeddingIndex(PACK, [entry("a")], []),
    ).toThrow("persistProductEmbeddingIndex: entries (1) ≠ vectors (0)");
  });

  it("exige un index plein cadre du même modèle", () => {
    const load = () => productEmbedding.loadProductEmbeddingIndex(PACK);
    expect(load()).toBeNull();
    persist([["boite", 1]]);
    expect(load()?.meta.cropMode).toBe("full");
    const metaPath = productEmbedding.productEmbeddingIndexMetaPath(PACK);
    const good = JSON.parse(readFileSync(metaPath, "utf8"));
    for (const over of [
      { cropMode: undefined },
      { cropMode: "artBand" },
      { model: "autre" },
      { packId: "autre" },
    ]) {
      writeFileSync(metaPath, JSON.stringify({ ...good, ...over }));
      expect(load()).toBeNull();
    }
    writeFileSync(metaPath, "{ tronqué");
    expect(load()).toBeNull();
  });

  it("compare productKey, lang, artRel, row et fp seulement", () => {
    const equal = (
      over: Partial<productEmbedding.ProductEmbeddingIndexEntry>,
    ) =>
      productEmbedding.productEmbeddingEntriesEqual(
        [entry("a")],
        [entry("a", over)],
      );
    expect(equal({})).toBe(true);
    expect(equal({ slug: "x" })).toBe(true);
    for (const over of [
      { productKey: "x" },
      { lang: "x" },
      { artRel: "x" },
      { row: 9 },
      { fp: "x" },
    ]) {
      expect(equal(over)).toBe(false);
    }
  });

  it("la langue préférée gagne à 25 milli près, pas au-delà", () => {
    const row = (lang: string, distance: number) => ({
      productKey: `${PACK}::a`,
      slug: "a",
      lang,
      distance,
      artRel: lang,
    });
    const winner = (en: number, fr: number) =>
      [
        [row("en", en), row("fr", fr)],
        [row("fr", fr), row("en", en)],
      ].map((r) => productEmbedding.dedupeByProductKey(r, "fr")[0]?.lang);
    expect(winner(10, 35)).toEqual(["fr", "fr"]);
    expect(winner(10, 36)).toEqual(["en", "en"]);
    expect(productEmbedding.PRODUCT_EMBED_LANG_TIE_EPS).toBe(25);
  });

  it("cherche dans un pack et entre packs", () => {
    persist([
      ["boite", 0.9],
      ["coffret", 0.99],
    ]);
    persist([["autre", 0.985]], "demo/autre");
    const query = atCosine(1);
    const index = productEmbedding.loadProductEmbeddingIndex(PACK)!;
    expect(
      productEmbedding.matchProductEmbedding(query, index, { limit: 1 }),
    ).toEqual([
      {
        productKey: `${PACK}::coffret`,
        lang: "fr",
        slug: "coffret",
        distance: 10,
        artRel: "products/coffret/fr/art.webp",
        packId: PACK,
      },
    ]);
    const across = (minMargin?: number) =>
      productEmbedding
        .matchProductEmbeddingAcrossPacks(query, { minMargin })
        .map((h) => [h.packId, h.slug, h.distance, h.ambiguous]);
    expect(across()).toEqual([
      [PACK, "coffret", 10, true],
      ["demo/autre", "autre", 15, true],
      [PACK, "boite", 100, true],
    ]);
    expect(
      across(5).every(([, , , ambiguous]) => ambiguous === undefined),
    ).toBe(true);
  });

  it("dit si un index est utilisable", () => {
    expect(productEmbedding.productEmbeddingIndexesAvailable()).toBe(false);
    productVisual.writeProductVisualIndex(productFile([productRow("boite")]));
    expect(productEmbedding.productEmbeddingIndexesAvailable()).toBe(false);
    persist([["boite", 1]]);
    expect(productEmbedding.productEmbeddingIndexesAvailable()).toBe(true);
    expect(productEmbedding.productEmbeddingIndexesAvailable(["x"])).toBe(
      false,
    );
  });

  it("partage le modèle et la dimension des cartes", () => {
    persist([["boite", 1]]);
    const meta = productEmbedding.loadProductEmbeddingIndex(PACK)!.meta;
    expect([meta.model, meta.dim]).toEqual([CARD_EMBED_MODEL, CARD_EMBED_DIM]);
  });
});
