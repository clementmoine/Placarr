import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { packSealedProductsDir } from "@/lib/packPaths";
import { loadSealedProductsIndex } from "@/providers/shared/sealedProducts/persistProductsIndex";
import {
  indexNarutomythosMarketplaceListings,
  loadNarutomythosMarketplaceIndex,
  type NarutomythosMarketplaceListing,
  quoteFromNarutomythosListings,
  refreshNarutomythosMarketplacePriceOffers,
  resetNarutomythosMarketplaceCache,
} from "./sources/prices";
import { NARUTO_MYTHOS_PACK_ID } from "./pack";
import { readLorenzoneProductsLedger } from "./sealed";

// —— sealedProducts ——
{
  const roots: string[] = [];
  afterEach(() => {
    for (const root of roots.splice(0)) {
      rmSync(root, { recursive: true, force: true });
    }
    vi.unstubAllEnvs();
  });

  function tmpDataRoot(): string {
    const root = mkdtempSync(path.join(os.tmpdir(), "mythos-sealed-"));
    roots.push(root);
    vi.stubEnv("PLACARR_DATA_DIR", root);
    return root;
  }

  const TINY_PNG = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ]);
  /** Fake packshot large enough to pass `artLooksComplete` without a live download. */
  const STAGED_PNG = Buffer.concat([TINY_PNG, Buffer.alloc(600, 1)]);

  describe("lorenzone products ledger", () => {
    it("lists sealed Mythos SKUs with packshots", () => {
      const ledger = readLorenzoneProductsLedger();
      // LorenZone sealed inventory (2026-09): 2 KS1 displays + special packs +
      // Itachi starters + 4 Team Sets + SS2 display + Akatsuki display×2 + Design A×2.
      expect(ledger.products.length).toBe(15);
      expect(
        ledger.products.every((row) => row.imageUrl.startsWith("https://")),
      ).toBe(true);
      expect(ledger.products.every((row) => Boolean(row.catalogueSetId))).toBe(
        true,
      );
      const slugs = new Set(ledger.products.map((row) => row.slug));
      expect(slugs.has("display-konoha-shido-ch1-ed1-fr")).toBe(true);
      expect(slugs.has("display-konoha-shido-ch1-ed2-fr")).toBe(true);
      expect(slugs.has("team-set-konoha-shido-naruto")).toBe(true);
      expect(slugs.has("team-set-konoha-shido-sakura")).toBe(true);
      expect(slugs.has("team-set-konoha-shido-sasuke")).toBe(true);
      expect(slugs.has("team-set-konoha-shido-kakashi")).toBe(true);
      expect(slugs.has("special-pack-akatsuki-design-a-set3-ed1-fr")).toBe(
        true,
      );
      const bySet = new Map<string, number>();
      for (const row of ledger.products) {
        const id = row.catalogueSetId ?? "";
        bySet.set(id, (bySet.get(id) ?? 0) + 1);
      }
      expect(bySet.get("ks1")).toBe(10);
      expect(bySet.get("ss2")).toBe(1);
      expect(bySet.get("ak3")).toBe(4);
    });

    it("keeps display packshots under data products (URL-recoverable)", () => {
      const products = packSealedProductsDir(NARUTO_MYTHOS_PACK_ID);
      for (const slug of [
        "display-konoha-shido-ch1-ed1-fr",
        "display-konoha-shido-ch1-ed2-fr",
      ]) {
        const dest = path.join(products, slug, "fr", "art.lorenzone.png");
        expect(existsSync(dest), dest).toBe(true);
        expect(readFileSync(dest).byteLength).toBeGreaterThan(500);
      }
    });

    it("writes sealed products when packshots are staged", async () => {
      const root = tmpDataRoot();
      const realLedger = path.join(
        process.cwd(),
        "data",
        "naruto",
        "mythos",
        "sources",
        "lorenzone-products.json",
      );
      const destLedger = path.join(
        root,
        "naruto",
        "mythos",
        "sources",
        "lorenzone-products.json",
      );
      mkdirSync(path.dirname(destLedger), { recursive: true });
      copyFileSync(realLedger, destLedger);

      const ledger = readLorenzoneProductsLedger();
      const partial = { ...ledger, products: ledger.products.slice(0, 2) };
      for (const product of partial.products) {
        const dest = path.join(
          packSealedProductsDir(NARUTO_MYTHOS_PACK_ID),
          product.slug,
          product.lang,
          "art.lorenzone.png",
        );
        mkdirSync(path.dirname(dest), { recursive: true });
        writeFileSync(dest, STAGED_PNG);
      }
      const { ingestMythosSealedProducts } = await import("./sealed");
      const { MYTHOS_KANA_BORUTO_TBV6_SLUG } =
        await import("./kanaMangaSealed");
      const report = await ingestMythosSealedProducts({ ledger: partial });
      // 2 LorenZone staged + 1 curated Kana Boruto TBV t.6 manga insert
      expect(report.written).toBe(3);
      const index = loadSealedProductsIndex(NARUTO_MYTHOS_PACK_ID);
      expect(Object.keys(index.products).length).toBe(3);
      for (const key of Object.keys(index.products)) {
        const entry = index.products[key] as { image: string | null };
        expect(entry.image).toMatch(/^\/assets\/naruto\/mythos\//);
      }
      const kanaKey = `naruto/mythos::${MYTHOS_KANA_BORUTO_TBV6_SLUG}`;
      const kana = index.products[kanaKey];
      expect(kana).toBeDefined();
      expect(kana!.kind).toBe("special");
      expect(kana!.name).toMatch(/Boruto/i);
      expect(
        kana!.guaranteedPrints?.some(
          (p) => p.printKey === "mythos:ks1promo-0133-vv2",
        ),
      ).toBe(true);
    });
  });
}

// —— marketplacePriceOffers ——
{
  const listing = (
    partial: Partial<NarutomythosMarketplaceListing> &
      Pick<NarutomythosMarketplaceListing, "id" | "cardId" | "price">,
  ): NarutomythosMarketplaceListing => ({
    status: "ACTIVE",
    currency: "EUR",
    ...partial,
  });

  describe("narutomythos.com marketplace prices", () => {
    beforeEach(() => {
      resetNarutomythosMarketplaceCache();
    });

    it("indexes listings onto official printKeys and keeps the lowest EUR quote", () => {
      const byKey = indexNarutomythosMarketplaceListings([
        listing({
          id: "a",
          cardId: "KS-106-A",
          price: 8,
          card: { nameFr: "Kakashi — A" },
          externalUrl: "https://www.vinted.fr/items/1",
        }),
        listing({
          id: "b",
          cardId: "KS-106-A",
          price: 4,
          card: { nameFr: "Kakashi — A" },
          externalUrl: "https://www.vinted.fr/items/2",
        }),
        listing({ id: "c", cardId: "KS-001", price: 2, status: "SOLD" }),
      ]);

      expect(byKey.get("mythos:ks1-0106-a")?.map((row) => row.id)).toEqual([
        "a",
        "b",
      ]);
      expect(byKey.has("mythos:ks1-0001")).toBe(false);

      const quote = quoteFromNarutomythosListings(
        byKey.get("mythos:ks1-0106-a") ?? [],
      );
      expect(quote).toMatchObject({
        cents: 400,
        currency: "EUR",
        offerCount: 2,
        sourceUrl: "https://www.vinted.fr/items/2",
      });
    });

    it("emits a used EUR offer for the matching printKey", async () => {
      await loadNarutomythosMarketplaceIndex({
        listings: [
          listing({
            id: "x",
            cardId: "KS-106-A",
            price: 4.5,
            card: { nameFr: "Kakashi Hatake — Le Ninja Copieur" },
            externalUrl: "https://www.vinted.fr/items/9",
          }),
        ],
      });

      const offers = await refreshNarutomythosMarketplacePriceOffers({
        barcodes: [],
        cleanedBarcode: "",
        primaryTitle: "Kakashi Hatake — Le Ninja Copieur",
        primaryName: "Kakashi Hatake — Le Ninja Copieur",
        titles: ["Kakashi Hatake — Le Ninja Copieur"],
        acceptanceTitles: ["Kakashi Hatake — Le Ninja Copieur"],
        fallbackNames: [],
        leDenicheurQueries: [],
        shelfType: "tcg",
        printKey: "mythos:ks1-0106-a",
        isPal: false,
        isClassics: false,
      });

      expect(offers).toHaveLength(1);
      expect(offers[0]).toMatchObject({
        source: "narutomythos.com",
        condition: "used",
        priceCents: 450,
        currency: "EUR",
        sourceUrl: "https://www.vinted.fr/items/9",
        metadataScoped: true,
      });
    });
  });
}
