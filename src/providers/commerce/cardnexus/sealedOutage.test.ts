import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("./client", async (original) => ({
  ...(await original<typeof import("./client")>()),
  cardnexusApiKey: () => "test",
  cardnexusGet: get,
  cardnexusPost: post,
}));

import {
  loadSealedProductsIndex,
  persistSealedProductsIndex,
} from "@/providers/shared/sealedProducts/persistProductsIndex";

import { clearExpansionCache, fetchExpansionIndex } from "./expansions";
import { runCardnexusPackSealedStep } from "./fillPackSealed";
import { sealedSetsToAsk } from "./sealedStore";

const PACK = "test/sealed-outage";
const EXPANSIONS = {
  data: [
    { id: 1, code: "aaa", name: "A" },
    { id: 2, code: "bbb", name: "B" },
  ],
  pagination: { hasMore: false },
};

/** Un scellé par extension, sauf celles qui ne répondent pas. */
function answer(silent: readonly number[] = []) {
  post.mockImplementation(
    async (_path: string, body: { expansionId: number[] }) => {
      const id = body.expansionId[0]!;
      if (silent.includes(id)) return null;
      return {
        data: [
          {
            id,
            gameId: "mtg",
            name: `Booster Box ${id}`,
            nameSlug: `booster-box-${id}`,
            productType: "sealed",
            productCategory: "booster_box",
            expansion: { id, code: id === 1 ? "aaa" : "bbb" },
          },
        ],
        pagination: { hasMore: false },
      };
    },
  );
}

const sync = () => {
  // L'étape `products` d'une Sync réécrit l'index sans CardNexus.
  persistSealedProductsIndex(PACK, {});
  return runCardnexusPackSealedStep({
    packId: PACK,
    printGame: "mtg",
    setCodes: ["aaa", "bbb"],
  });
};
const slugs = () =>
  Object.values(loadSealedProductsIndex(PACK).products)
    .map((entry) => entry.slug)
    .sort();

let root = "";
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "cardnexus-sealed-"));
  vi.stubEnv("PLACARR_DATA_DIR", root);
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-20T10:00:00Z") });
  clearExpansionCache();
  get.mockReset().mockResolvedValue(EXPANSIONS);
  post.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

describe("scellés CardNexus pendant une panne", () => {
  // 2026-12-25 : Magic est passé de 2 153 à 6 produits en quatre Sync.
  it("garde les produits d'un set qui ne répond plus", async () => {
    answer();
    await sync();
    expect(slugs()).toEqual(["booster-box-1", "booster-box-2"]);

    vi.setSystemTime(new Date("2026-12-22T10:00:00Z"));
    answer([2]);
    const report = await sync();
    expect(report?.unanswered).toBe(1);
    expect(slugs()).toEqual(["booster-box-1", "booster-box-2"]);
  });

  it("garde tout quand la liste des extensions est en panne", async () => {
    answer();
    await sync();
    vi.setSystemTime(new Date("2026-12-22T10:00:00Z"));
    clearExpansionCache();
    get.mockResolvedValue(null);
    await sync();
    expect(slugs()).toEqual(["booster-box-1", "booster-box-2"]);
  });

  it("retire un produit que la source ne liste plus", async () => {
    answer();
    await sync();
    vi.setSystemTime(new Date("2026-12-22T10:00:00Z"));
    post.mockResolvedValue({ data: [], pagination: { hasMore: false } });
    await sync();
    expect(slugs()).toEqual([]);
  });

  it("une reprise ne redemande que les sets restés sans réponse", async () => {
    answer([2]);
    await sync();
    post.mockClear();
    answer();
    await sync();
    expect(post).toHaveBeenCalledTimes(1);
    expect(slugs()).toEqual(["booster-box-1", "booster-box-2"]);
  });
});

it("ne retient pas une liste d'extensions en échec", async () => {
  get.mockResolvedValueOnce(null);
  expect(await fetchExpansionIndex("mtg")).toBeNull();
  expect((await fetchExpansionIndex("mtg"))?.size).toBe(2);
});

it("demande d'abord les sets jamais répondus, puis les plus anciens", () => {
  const at = (day: number) => ({
    observedAt: `2026-12-${day}T00:00:00Z`,
    products: [],
  });
  expect(
    sealedSetsToAsk(
      ["frais", "recent", "ancien", "jamais"],
      { frais: at(25), recent: at(22), ancien: at(18) },
      new Date("2026-12-25T12:00:00Z"),
    ),
  ).toEqual(["jamais", "ancien", "recent"]);
});

describe("séries annoncées sans scellé", () => {
  const announce = (a?: number, b?: number) =>
    get.mockResolvedValue({
      data: [
        { id: 1, code: "aaa", name: "A", sealedProductCount: a },
        { id: 2, code: "bbb", name: "B", sealedProductCount: b },
      ],
      pagination: { hasMore: false },
    });

  // 2026-12-25 : Yu-Gi-Oh! n'a aucun scellé chez CardNexus et lui coûtait
  // 663 requêtes par Sync, jusqu'à la coupure de l'hôte.
  it("ne demande pas une série annoncée à zéro", async () => {
    announce(1, 0);
    answer();
    const report = await sync();
    expect(post).toHaveBeenCalledTimes(1);
    expect(report).toMatchObject({ announcedEmpty: 1, unanswered: 0 });
    expect(slugs()).toEqual(["booster-box-1"]);
  });

  it("demande quand le nombre n'est pas annoncé", async () => {
    announce(undefined, 1);
    answer();
    await sync();
    expect(slugs()).toEqual(["booster-box-1", "booster-box-2"]);
  });

  it("ne croit plus ces nombres si l'un contredit un produit connu", async () => {
    announce(1, undefined);
    answer([2]);
    await sync();
    vi.setSystemTime(new Date("2026-12-22T10:00:00Z"));
    clearExpansionCache();
    announce(0, 0);
    answer();
    const report = await sync();
    expect(report?.announcedEmpty).toBe(0);
    expect(slugs()).toEqual(["booster-box-1", "booster-box-2"]);
  });
});
