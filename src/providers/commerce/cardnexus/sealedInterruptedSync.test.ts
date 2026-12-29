import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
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

import { ingestSealedProducts } from "@/providers/shared/sealedProducts/ingest";
import { loadSealedProductsIndex } from "@/providers/shared/sealedProducts/persistProductsIndex";

import { clearExpansionCache } from "./expansions";
import { runCardnexusPackSealedStep } from "./fillPackSealed";

const PACK = "dragonball/cg";
const SHOP = "booster-boutique";

function answer(products: { slug: string; cents: number }[]) {
  post.mockResolvedValue({
    data: products.map(({ slug, cents }, i) => ({
      id: i + 1,
      gameId: "dbs",
      name: slug,
      nameSlug: slug,
      productType: "sealed",
      productCategory: "booster_box",
      expansion: { id: 1, code: "BT1" },
      prices: { cardnexus: { regions: { eu: { low: cents / 100 } } } },
    })),
    pagination: { hasMore: false },
  });
}

const cardnexusStep = (setCodes = ["BT1"]) =>
  runCardnexusPackSealedStep({
    packId: PACK,
    printGame: "dbscg",
    setCodes,
  });
const products = () => loadSealedProductsIndex(PACK).products;
const slugs = () =>
  Object.values(products())
    .map((entry) => entry.slug)
    .filter((slug) => slug === SHOP || slug.startsWith("cn-"))
    .sort();

let root = "";
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "sealed-interrupted-"));
  vi.stubEnv("PLACARR_DATA_DIR", root);
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-26T10:00:00Z") });
  const staging = path.join(root, PACK, "staging", "dbscards-products");
  mkdirSync(staging, { recursive: true });
  const row = {
    slug: SHOP,
    path: `/products/boosters/${SHOP}`,
    category: "boosters",
    image: null,
    detailArchived: false,
  };
  writeFileSync(
    path.join(staging, "listings.json"),
    JSON.stringify({ products: [row] }),
  );
  writeFileSync(
    path.join(staging, "products.json"),
    JSON.stringify({ products: [] }),
  );
  clearExpansionCache();
  get.mockReset().mockResolvedValue({
    data: [{ id: 1, code: "BT1", name: "Galactic Battle" }],
    pagination: { hasMore: false },
  });
  post.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

describe("scellés d'une autre source pendant une Sync", () => {
  // 2026-12-28 : une Sync Masters coupée aux faces laissait 321 produits sur 371.
  it("restent après l'étape des produits, même si la Sync s'arrête là", async () => {
    await ingestSealedProducts(PACK);
    answer([{ slug: "cn-a", cents: 1000 }]);
    await cardnexusStep();
    expect(slugs()).toEqual([SHOP, "cn-a"]);

    await ingestSealedProducts(PACK);
    expect(slugs()).toEqual([SHOP, "cn-a"]);
  });

  it("suivent la nouvelle réponse : retrait et remplacement", async () => {
    answer([
      { slug: "cn-a", cents: 1000 },
      { slug: "cn-b", cents: 2000 },
    ]);
    await cardnexusStep();
    await ingestSealedProducts(PACK);
    const key = Object.keys(products()).find((k) => k.endsWith("cn-b"))!;
    const before = products()[key]!.priceCents;

    vi.setSystemTime(new Date("2026-12-28T10:00:00Z"));
    answer([{ slug: "cn-b", cents: 2500 }]);
    await cardnexusStep();
    expect(slugs()).toEqual([SHOP, "cn-b"]);
    expect([before, products()[key]!.priceCents]).toEqual([2000, 2500]);

    vi.setSystemTime(new Date("2026-12-30T10:00:00Z"));
    await ingestSealedProducts(PACK);
    answer([]);
    await cardnexusStep();
    expect(slugs()).toEqual([SHOP]);
  });

  it("ne retire rien d'une série qui n'est pas traitée", async () => {
    answer([{ slug: "cn-a", cents: 1000 }]);
    await cardnexusStep();
    await ingestSealedProducts(PACK);
    await cardnexusStep(["BT2"]);
    expect(slugs()).toEqual([SHOP, "cn-a"]);
  });
});
