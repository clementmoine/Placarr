import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const httpGet = vi.hoisted(() => vi.fn());
vi.mock("@/lib/http/httpClient", () => ({ httpGet }));
vi.mock("@/providers/shared/packOwner", () => ({
  refreshPackSetLogos: async () => null,
}));
vi.mock("@/providers/shared/sealedProducts/ingest", () => ({
  ingestSealedProducts: async () => undefined,
}));
vi.mock("./parseProducts", async (original) => ({
  ...(await original<typeof import("./parseProducts")>()),
  parseDbscardsProductListing: (html: string, category: string) =>
    html
      .trim()
      .split(" ")
      .filter(Boolean)
      .map((slug) => ({
        category,
        slug,
        path: `/products/${category}/${slug}`,
        image: null,
        detailArchived: true,
      })),
  parseDbscardsProductPage: (html: string, at: string, category: string) => ({
    path: at,
    slug: path.basename(at),
    category,
    image: null,
    declaredCardCount: 2,
    containsPrints: [
      { slug: /tuile-\w+/.exec(html)?.[0] ?? `carte-de-${path.basename(at)}` },
    ],
  }),
}));
vi.mock("./completePrints", async (original) => ({
  ...(await original<typeof import("./completePrints")>()),
  completeProductContainsPrints: (page: unknown) => page,
}));

import {
  packCatalogIngestLedgerPath,
  readCatalogIngestLedger,
} from "@/providers/shared/catalogIngestLedger";

import {
  promoteAndPurgeTcgCardsProductsStaging,
  tcgCardsProductsDurableDir,
  tcgCardsProductsSkipCrawl,
} from "./productsStagingLifecycle";
import { scrapeDbscardsProducts } from "./scrapeProducts";

const PACK = "demo";
const FOLDER = "shop-products";
let root: string;
/** Le site : contenu d'une adresse, ou l'état HTTP d'une panne (0 : réseau). */
let site: (url: string) => string | number;

beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), "products-crawl-"));
  vi.stubEnv("PLACARR_DATA_DIR", root);
  httpGet.mockReset();
  httpGet.mockImplementation(async (url: string) => {
    const page = site(url.split("?")[0]!);
    if (typeof page === "string") return { data: page };
    throw Object.assign(new Error("panne"), { response: { status: page } });
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

const crawl = () =>
  scrapeDbscardsProducts({
    packId: PACK,
    stagingFolder: FOLDER,
    delayMs: 0,
    listingCategories: ["boosters", "decks"],
    detailCategories: ["boosters", "decks"],
  });
const kept = (name: "listings" | "products") =>
  (
    JSON.parse(
      readFileSync(
        path.join(tcgCardsProductsDurableDir(PACK, FOLDER), `${name}.json`),
        "utf8",
      ),
    ) as { products: { path: string }[] }
  ).products
    .map((row) => path.basename(row.path))
    .sort();
/** Fait vieillir le registre : la Sync suivante relit le site. */
const nextSync = () =>
  tcgCardsProductsSkipCrawl({ packId: PACK, stagingFolder: FOLDER }).skip;

const pad = (text: string) => text.padEnd(600, " ");
const page1 = (url: string, category: string) =>
  url.includes(category) && !/\/\d+$/.test(url);
function full(url: string): string | number {
  if (page1(url, "boosters") && !/b[12]$/.test(url)) return pad("b1 b2");
  if (page1(url, "decks") && !/d1$/.test(url)) return pad("d1");
  return /\/(b1|b2|d1)$/.test(url) ? pad("fiche") : 404;
}

async function firstCrawl() {
  site = full;
  expect(await crawl()).toMatchObject({ listed: 3, detail: 3 });
  expect(nextSync()).toBe(true);
  // Le registre a passé son délai.
  const ledger = packCatalogIngestLedgerPath(PACK);
  expect(readCatalogIngestLedger(ledger)).toBeTruthy();
  rmSync(ledger);
  expect(nextSync()).toBe(false);
}

describe("scrapeDbscardsProducts — site qui tombe", () => {
  it("garde tout quand le site ne répond pas, et le relira", async () => {
    await firstCrawl();
    site = () => 0;
    expect(await crawl()).toMatchObject({
      listed: 3,
      detail: 3,
      printsLinked: 3,
      incomplete: true,
    });
    expect(kept("listings")).toEqual(["b1", "b2", "d1"]);
    expect(kept("products")).toEqual(["b1", "b2", "d1"]);
    expect(nextSync()).toBe(false);
  });

  it("garde la fiche d'un produit dont la page seule est en panne", async () => {
    await firstCrawl();
    site = (url) => (url.endsWith("/b2") ? 503 : full(url));
    expect(await crawl()).toMatchObject({ detail: 3, incomplete: true });
    expect(kept("products")).toEqual(["b1", "b2", "d1"]);
  });

  it("retire un produit que le site, lu en entier, ne vend plus", async () => {
    await firstCrawl();
    site = (url) =>
      page1(url, "boosters") && !/b[12]$/.test(url) ? pad("b1") : full(url);
    const done = await crawl();
    expect(done).toMatchObject({ listed: 2, detail: 2 });
    expect(done.incomplete).toBeUndefined();
    expect(kept("products")).toEqual(["b1", "d1"]);
    expect(nextSync()).toBe(true);
  });

  it("garde les cartes d'un deck dont l'aperçu a tourné", async () => {
    await firstCrawl();
    site = (url) => (/\/(b1|d1)$/.test(url) ? pad("tuile-neuve") : full(url));
    await crawl();
    const { products } = JSON.parse(
      readFileSync(
        path.join(tcgCardsProductsDurableDir(PACK, FOLDER), "products.json"),
        "utf8",
      ),
    ) as { products: { slug: string; containsPrints: { slug: string }[] }[] };
    const cards = (slug: string) =>
      products
        .find((row) => row.slug === slug)
        ?.containsPrints.map((link) => link.slug);
    expect(cards("d1")).toEqual(["tuile-neuve", "carte-de-d1"]);
    expect(cards("b1")).toEqual(["tuile-neuve"]);
  });

  it("relit une liste notée fraîche dont les fiches manquent", async () => {
    await firstCrawl();
    expect((await crawl()).incomplete).toBeUndefined();
    expect(nextSync()).toBe(true);
    // 2026-12-28 : une panne prise pour une lecture complète a laissé 1 fiche
    // sur 420, avec un registre à jour.
    const file = path.join(
      tcgCardsProductsDurableDir(PACK, FOLDER),
      "products.json",
    );
    const graph = JSON.parse(readFileSync(file, "utf8")) as {
      products: unknown[];
    };
    graph.products = graph.products.slice(0, 1);
    writeFileSync(file, JSON.stringify(graph));
    promoteAndPurgeTcgCardsProductsStaging({
      packId: PACK,
      stagingFolder: FOLDER,
    });
    expect(nextSync()).toBe(false);
    expect(await crawl()).toMatchObject({ detail: 3 });
    expect(nextSync()).toBe(true);
  });

  it("ne relit pas sans fin une fiche que le site a retirée", async () => {
    site = (url) => (url.endsWith("/b2") ? 404 : full(url));
    expect(await crawl()).toMatchObject({ listed: 3, detail: 2 });
    expect(nextSync()).toBe(true);
  });

  it("s'arrête sur une annulation sans rien réécrire", async () => {
    await firstCrawl();
    httpGet.mockRejectedValue(
      Object.assign(new Error("annulé"), { name: "AbortError" }),
    );
    await expect(crawl()).rejects.toThrow("annulé");
    expect(kept("products")).toEqual(["b1", "b2", "d1"]);
  });
});
