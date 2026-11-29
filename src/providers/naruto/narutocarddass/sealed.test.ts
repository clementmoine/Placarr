import { afterEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { CuratedSealedContentsFile } from "@/providers/shared/sealedProducts/curatedContents";
import type { NarutoAssetRow, NarutoPrintRow } from "./indexStore";
import { narutoCuratedProductsDir } from "./install/curated";
import {
  mapSiteMedThumbsOntoAssets,
  collectorNumbersWithThumb,
  installedTinStagingPaths,
} from "./scrape/scrapeCards";
import {
  NARUTO_SEALED_SKUS,
  narutoCatalogueSealedSpecs,
  NARUTO_SET_LOGOS,
  ingestNarutoSealedProducts,
  starterBook,
  volumeNumber,
  volumeOfficialProducts,
  volumeProductFormat,
  materializeTinBoxPromos,
  starterBoxAccessories,
  starterBoxAccessoriesLedger,
} from "./sealed";
import { NARUTO_PACK_ID } from "./identity";
import { loadSealedProductsIndex } from "@/providers/shared/sealedProducts/persistProductsIndex";
import productsContentsLedger from "./curated/products-contents.json";

/** 1×1 GIF89a — `pickBestNarutoProductDump` skips unmeasurable (0×0) dumps. */
const MEASURABLE_IMAGE = Buffer.from([
  0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00,
  0x2c, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0x02, 0x02, 0x44,
  0x01, 0x00, 0x3b,
]);

// —— sealedProducts ——
{
  const roots: string[] = [];

  function tmpPack(): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "naruto-sealed-"));
    roots.push(root);
    return root;
  }

  afterEach(() => {
    for (const root of roots.splice(0)) {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  /*
    Les sorties japonaises attestées par `cardcheckbox-jp.json` entrent au
    catalogue sans packshot : elles s'ajoutent à tout ce qu'un test met en
    staging. Compter en `n + ATTESTED` garde les tests lisibles et les fait
    suivre le relevé si une sortie s'y ajoute.
  */
  /**
   * Les clés des SKU qui doivent leur existence à un packshot en staging.
   *
   * Les sorties japonaises attestées entrent sans visuel : les compter ici
   * noierait ce que ces tests vérifient — quel dump produit quel SKU.
   */
  function packshotKeys(index: {
    products: Record<string, unknown>;
  }): string[] {
    return Object.entries(index.products)
      .filter(([, raw]) => {
        const entry = raw as { image?: unknown; path?: unknown } | null;
        if (!entry?.image) return false;
        /*
          Les visuels curés vivent dans le provider, pas dans le pack : ils sont
          donc trouvés quel que soit le contenu du pack temporaire d'un test. Les
          compter ici noierait ce que ces tests vérifient — quel dump en staging
          produit quel SKU.
        */
        return !String(entry.path ?? "").startsWith("curated/");
      })
      .map(([key]) => key);
  }

  const NARUTO_PACK_ROOT_FOR_TESTS = "data/naruto/carddass";

  const ATTESTED = narutoCatalogueSealedSpecs().filter(
    (spec) => spec.attested,
  ).length;

  /**
   * Packshots curés non-attestés toujours sur disque (ex. sleeve Hobby).
   * Même logique qu'`ATTESTED` : hors staging du tmp pack.
   */
  const CURATED_ALWAYS_SLUGS = new Set(
    narutoCatalogueSealedSpecs()
      .filter((spec) => {
        if (spec.attested) return false;
        if (
          spec.stagingKind !== "wrappers" &&
          spec.stagingKind !== "jp-boosters"
        ) {
          return false;
        }
        if (!spec.stagingFile) return false;
        return fs.existsSync(
          path.join(
            narutoCuratedProductsDir(),
            spec.stagingKind,
            spec.stagingFile,
          ),
        );
      })
      .map((spec) => spec.slug),
  );
  const CURATED_ALWAYS = CURATED_ALWAYS_SLUGS.size;

  const ATTESTED_SLUGS = new Set(
    narutoCatalogueSealedSpecs()
      .filter((spec) => spec.attested)
      .map((spec) => spec.slug),
  );

  /**
   * `mergeCuratedSealedContents` mints inventory SKUs absent from the ingest
   * index (FR starters / tin-box when the tmp pack has no packshot).
   */
  const CURATED_INVENTORY_STUB_SLUGS = new Set(
    Object.entries<{
      [field: string]: unknown;
      guaranteedPrintKeys?: readonly unknown[];
      guaranteedPrints?: readonly unknown[];
      guaranteedProducts?: readonly unknown[];
    }>(productsContentsLedger.skus)
      .filter(([slug, patch]) => {
        const hasInventory = Boolean(
          (patch.guaranteedPrintKeys && patch.guaranteedPrintKeys.length > 0) ||
          (patch.guaranteedPrints && patch.guaranteedPrints.length > 0) ||
          (patch.guaranteedProducts && patch.guaranteedProducts.length > 0),
        );
        if (!hasInventory) return false;
        if (ATTESTED_SLUGS.has(slug)) return false;
        if (CURATED_ALWAYS_SLUGS.has(slug)) return false;
        return true;
      })
      .map(([slug]) => slug),
  );
  const CURATED_INVENTORY_STUBS = CURATED_INVENTORY_STUB_SLUGS.size;

  /**
   * Staging dumps + attestés + curés toujours présents + stubs merge.
   * `stagedSlugs` that were inventory stubs must not be double-counted.
   */
  function writtenFromStaging(
    n: number,
    stagedSlugs: readonly string[] = [],
  ): number {
    const coveredStubs = stagedSlugs.filter((slug) =>
      CURATED_INVENTORY_STUB_SLUGS.has(slug),
    ).length;
    return (
      n + ATTESTED + CURATED_ALWAYS + (CURATED_INVENTORY_STUBS - coveredStubs)
    );
  }

  describe("Naruto sealed SKUs", async () => {
    it("lists Carddass FR+IT+JP SKUs plus the Coleka s28 display, not FR S6 or chrome", async () => {
      const slugs = NARUTO_SEALED_SKUS.map((row) => row.slug);
      expect(slugs).toEqual([
        "booster-s1",
        "booster-s2",
        "booster-s3",
        "booster-s4",
        "booster-s5",
        "starter-maitre-hokage",
        "starter-pays-du-vent",
        "starter-sceller-le-malefice",
        "starter-detruire-konoha",
        "starter-apprentissage",
        "starter-puissances-cachees",
        "starter-esprit-du-sable",
        "starter-invocation",
        "starter-la-quete",
        "starter-un-nouveau-depart",
        "pack-decouverte",
        // Le bonus de précommande PS1 : quatre cartes connues, pas un booster.
        "ps-yoyaku-tokuten",
        "tin-box",
        "tin-box-hobby",
        "kana-dvd-naruto-vol3",
        "kana-dvd-naruto-vol4",
        "kana-dvd-naruto-vol8",
        "kana-dvd-naruto-vol15",
        "kana-dvd-shippuden-vol21",
        "kana-manga-pack-1-2-3",
        "xbox360-uns3",
        "tin-unbound-power-naruto",
        "tin-guardian-kakashi",
        "tin-ultimate-ninja-way-gaara",
        "tin-ultimate-battle-sasori",
        "display-s1-it",
        "starter-forza-della-foglia",
        "booster-s1-it",
        "display-s2-it",
        "booster-s2-it",
        "booster-s3-it",
        "booster-s3-es",
        "starter-tradimento",
        "starter-lealta",
        "starter-il-fascino-del-male",
        "booster-s6-it",
        "booster-s7-it",
        "booster-s8-it",
        "booster-vol5-jp",
        "display-s13",
        "display-s14",
        "display-s15",
        "display-s17",
        "display-s18",
        "display-s20",
        "display-s24",
        "display-s25",
        "display-s26",
        "display-s16",
        "display-s19",
        "display-s21",
        "display-s22",
        "display-s23",
        "display-s27",
        "display-s7",
        "display-s8",
        "display-s9",
        "display-s10",
        "display-s11",
        "display-s12",
        "booster-s24-en",
        "booster-s24",
        "display-s24-fr",
        "booster-s14",
        "booster-s28-en",
        "booster-s5-en",
        "booster-tp3",
        "booster-s28",
        "display-s28",
        "display-s28-fr",
        "deck-la-tempete-approche",
        "duopack-s24",
        "duopack-s24-organisation-pacifique",
        "duopack-s24-loup-bicephale",
        "duopack-s28",
      ]);
      expect(slugs).not.toContain("booster-s6");
      expect(slugs).not.toContain("display-s6");
      expect(slugs).toContain("starter-il-fascino-del-male");
      expect(slugs).toContain("booster-s6-it");
      expect(slugs).toContain("booster-tp3");
      expect(slugs).toContain("booster-s5-en");
      expect(slugs).toContain("booster-s5");
      expect(slugs).toContain("booster-s28-en");
      expect(slugs).toContain("booster-s14");
      expect(slugs).toContain("booster-s24-en");
      expect(
        NARUTO_SEALED_SKUS.find((row) => row.slug === "booster-s24"),
      ).toMatchObject({
        setCode: "s24",
        kind: "booster",
        lang: "FR",
        declaredCardCount: 8,
        stagingKind: "toywiz",
        attested: true,
      });
      expect(
        NARUTO_SEALED_SKUS.find((row) => row.slug === "booster-s24-en"),
      ).toMatchObject({
        setCode: "s24",
        kind: "booster",
        lang: "EN",
        declaredCardCount: 10,
        stagingKind: "toywiz",
        attested: true,
      });
      expect(
        NARUTO_SEALED_SKUS.find((row) => row.slug === "display-s24-fr"),
      ).toMatchObject({
        setCode: "s24",
        kind: "display",
        lang: "FR",
        stagingKind: "coleka-en-covers",
        attested: true,
      });
      expect(
        NARUTO_SEALED_SKUS.find(
          (row) => row.slug === "starter-il-fascino-del-male",
        )?.setCode,
      ).toBe("s6");
      expect(slugs.some((s) => s.startsWith("booster-s28"))).toBe(true);
      const boosterS28 = NARUTO_SEALED_SKUS.find(
        (row) => row.slug === "booster-s28",
      );
      expect(boosterS28).toMatchObject({
        setCode: "s28",
        kind: "booster",
        lang: "FR",
        declaredCardCount: 8,
        attested: true,
      });
      expect(
        NARUTO_SEALED_SKUS.find((row) => row.slug === "booster-s28-en"),
      ).toMatchObject({
        setCode: "s28",
        kind: "booster",
        lang: "EN",
        declaredCardCount: 10,
        attested: true,
      });
      expect(
        NARUTO_SEALED_SKUS.find((row) => row.slug === "booster-s28-en")
          ?.stagingKind,
      ).toBeUndefined();
      expect(
        NARUTO_SEALED_SKUS.find((row) => row.slug === "booster-s14"),
      ).toMatchObject({
        setCode: "s14",
        kind: "booster",
        lang: "EN",
        declaredCardCount: 10,
        stagingKind: "toywiz",
        attested: true,
      });
      expect(
        NARUTO_SEALED_SKUS.find((row) => row.slug === "booster-tp3"),
      ).toMatchObject({
        setCode: "tp3",
        kind: "booster",
        lang: "EN",
        declaredCardCount: 10,
        attested: true,
      });
      expect(
        NARUTO_SEALED_SKUS.find((row) => row.slug === "booster-s5-en"),
      ).toMatchObject({
        setCode: "s5",
        kind: "booster",
        lang: "EN",
        declaredCardCount: 9,
        attested: true,
      });
      expect(
        NARUTO_SEALED_SKUS.find((row) => row.slug === "duopack-s24"),
      ).toMatchObject({
        setCode: "s24",
        kind: "multipack",
        lang: "FR",
        stagingKind: "wrappers",
        stagingFile: "",
        stagingBackFile: "duopack-s24-back.png",
        attested: true,
      });
      expect(
        NARUTO_SEALED_SKUS.find(
          (row) => row.slug === "duopack-s24-organisation-pacifique",
        ),
      ).toMatchObject({
        setCode: "s24",
        kind: "multipack",
        stagingKind: "wrappers",
        stagingFile: "duopack-s24-organisation-pacifique.png",
        stagingBackFile: "duopack-s24-back.png",
        attested: true,
      });
      expect(
        NARUTO_SEALED_SKUS.find(
          (row) => row.slug === "duopack-s24-loup-bicephale",
        ),
      ).toMatchObject({
        setCode: "s24",
        kind: "multipack",
        stagingKind: "wrappers",
        stagingFile: "duopack-s24-loup-bicephale.png",
        stagingBackFile: "duopack-s24-back.png",
        attested: true,
      });
      const duopack = NARUTO_SEALED_SKUS.find(
        (row) => row.slug === "duopack-s28",
      );
      expect(duopack).toMatchObject({
        setCode: "s28",
        kind: "multipack",
        lang: "FR",
        stagingKind: "wrappers",
        stagingFile: "duopack-s28.png",
        stagingBackFile: "duopack-s28-back.png",
        attested: true,
      });
      expect(
        NARUTO_SEALED_SKUS.some((row) =>
          /chronicles|mini|promo/i.test(row.stagingFile),
        ),
      ).toBe(false);
      expect(Object.keys(NARUTO_SET_LOGOS)).toEqual([
        "s1",
        "s2",
        "s3",
        "s4",
        "s5",
      ]);
      const display = NARUTO_SEALED_SKUS.find(
        (row) => row.slug === "display-s28",
      );
      expect(display?.kind).toBe("display");
      expect(display?.stagingKind).toBe("wrappers");
      expect(display?.stagingFile).toBe("display-s28.png");
      expect(
        NARUTO_SEALED_SKUS.find((row) => row.slug === "display-s28-fr"),
      ).toMatchObject({
        kind: "display",
        stagingKind: "wrappers",
        stagingFile: "display-s28-fr.png",
        lang: "FR",
        attested: true,
      });
      expect(
        NARUTO_SEALED_SKUS.filter((row) => row.lang === "IT").map(
          (row) => row.slug,
        ),
      ).toEqual([
        "display-s1-it",
        "starter-forza-della-foglia",
        "booster-s1-it",
        "display-s2-it",
        "booster-s2-it",
        "booster-s3-it",
        "starter-tradimento",
        "starter-lealta",
        "starter-il-fascino-del-male",
        "booster-s6-it",
        "booster-s7-it",
        "booster-s8-it",
      ]);
      expect(
        NARUTO_SEALED_SKUS.find((row) => row.slug === "booster-s1-it")?.name,
      ).toBe("Booster Serie 1 — La Forza della Foglia");
      expect(
        NARUTO_SEALED_SKUS.find((row) => row.slug === "starter-tradimento")
          ?.name,
      ).toBe("Mazzo Tradimento — L'Eredità del Sogno");
      expect(
        NARUTO_SEALED_SKUS.find((row) => row.slug === "starter-lealta")?.name,
      ).toBe("Mazzo Lealtà — L'Eredità del Sogno");
      expect(
        NARUTO_SEALED_SKUS.filter((row) => row.lang === "ES").map(
          (row) => row.slug,
        ),
      ).toEqual(["booster-s3-es"]);
      const boosterS3Es = NARUTO_SEALED_SKUS.find(
        (row) => row.slug === "booster-s3-es",
      );
      expect(boosterS3Es).toMatchObject({
        setCode: "s3",
        kind: "booster",
        lang: "ES",
        declaredCardCount: 8,
        attested: true,
      });
      /*
        Le scellé japonais est le parent pauvre du catalogue : deux SKU pour une
        ligne de dix-sept volumes. `cardcheckbox-jp.json` en liste une trentaine
        (volumes, starters nommés, feuilles jumbo, coffret) — à minter.
      */
      expect(
        NARUTO_SEALED_SKUS.filter((row) => row.lang === "JA").map(
          (row) => row.slug,
        ),
      ).toEqual(["ps-yoyaku-tokuten", "booster-vol5-jp"]);
    });

    it("never treats a starter or booster as known contents", async () => {
      const root = tmpPack();
      const packshots = path.join(
        root,
        "staging",
        "carddass-fr",
        "images",
        "packshots",
      );
      fs.mkdirSync(path.join(packshots, "logos_series"), { recursive: true });
      fs.writeFileSync(
        path.join(packshots, "booster_s1.gif"),
        MEASURABLE_IMAGE,
      );
      fs.writeFileSync(
        path.join(packshots, "starter_hokage_s1.gif"),
        MEASURABLE_IMAGE,
      );
      fs.writeFileSync(
        path.join(packshots, "logos_series", "logo_s1.gif"),
        MEASURABLE_IMAGE,
      );

      const result = await ingestNarutoSealedProducts({ packRoot: root });
      expect(result.written).toBe(
        writtenFromStaging(2, ["starter-maitre-hokage"]),
      );
      // Two staged packshots + curated-always + every catalogue `attested` SKU.
      const nonAttested = narutoCatalogueSealedSpecs().filter(
        (row) => !row.attested,
      ).length;
      expect(result.skipped).toBe(nonAttested - 2 - CURATED_ALWAYS);

      const index = JSON.parse(
        fs.readFileSync(path.join(root, "products-index.json"), "utf8"),
      ) as {
        products: Record<
          string,
          {
            contentsKnown: boolean;
            prints: unknown[];
            guaranteedPrints?: unknown[];
            image: string;
            setLogo: string | null;
            declaredCardCount: number | null;
          }
        >;
      };
      const booster = index.products["naruto/carddass::booster-s1"]!;
      const starter = index.products["naruto/carddass::starter-maitre-hokage"]!;
      expect(booster.contentsKnown).toBe(false);
      // Ledger curated products-contents — S1–S4 starters inventoriés.
      expect(starter.contentsKnown).toBe(true);
      expect(booster.prints).toEqual([]);
      expect(starter.prints).toEqual([]);
      expect(starter.guaranteedPrints?.length).toBeGreaterThan(0);
      expect(booster.declaredCardCount).toBe(8);
      expect(starter.declaredCardCount).toBe(40);
      expect(booster.image).toBe(
        "/assets/naruto/carddass/products/booster-s1/fr/face",
      );
      expect(starter.setLogo).toBe(
        // Le badge de série découpé (224×88) l'emporte sur le `logos_series` de
        // carddass.fr (100×39) — même image, cinq fois la surface.
        "/assets/naruto/carddass/products/starter-maitre-hokage/fr/logo",
      );
      expect(
        fs.existsSync(
          path.join(root, "products", "booster-s1", "fr", "art.carddass.gif"),
        ),
      ).toBe(true);
      expect(
        fs.existsSync(
          path.join(root, "products", "booster-s1", "fr", "logo.badge.png"),
        ),
      ).toBe(true);
      expect(fs.existsSync(path.join(root, "products", "logo-s1.gif"))).toBe(
        false,
      );
    });

    it("prefers Tric Trac starter boxes over Via Ludibunda and carddass GIFs", async () => {
      const root = tmpPack();
      const packshots = path.join(
        root,
        "staging",
        "carddass-fr",
        "images",
        "packshots",
      );
      fs.mkdirSync(packshots, { recursive: true });
      fs.writeFileSync(
        path.join(packshots, "starter_hokage_s1.gif"),
        MEASURABLE_IMAGE,
      );
      fs.writeFileSync(
        path.join(packshots, "starter_vent_s1.gif"),
        MEASURABLE_IMAGE,
      );
      const shop = path.join(root, "staging", "vialudibunda");
      fs.mkdirSync(shop, { recursive: true });
      fs.writeFileSync(
        path.join(shop, "naruto-serie-1-deck-pays-du-vent.jpg"),
        MEASURABLE_IMAGE,
      );
      fs.writeFileSync(
        path.join(shop, "starter-naruto-serie-1-maitre-hokage.jpg"),
        MEASURABLE_IMAGE,
      );
      const tt = path.join(root, "staging", "trictrac");
      fs.mkdirSync(tt, { recursive: true });
      fs.writeFileSync(
        path.join(tt, "starter-pays-du-vent.jpeg"),
        MEASURABLE_IMAGE,
      );
      fs.writeFileSync(
        path.join(tt, "starter-maitre-hokage.jpeg"),
        MEASURABLE_IMAGE,
      );

      const result = await ingestNarutoSealedProducts({ packRoot: root });
      expect(result.written).toBe(
        writtenFromStaging(2, [
          "starter-pays-du-vent",
          "starter-maitre-hokage",
        ]),
      );
      const index = JSON.parse(
        fs.readFileSync(path.join(root, "products-index.json"), "utf8"),
      ) as { products: Record<string, { image: string; path: string }> };
      const vent = index.products["naruto/carddass::starter-pays-du-vent"]!;
      const hokage = index.products["naruto/carddass::starter-maitre-hokage"]!;
      expect(vent.image).toBe(
        "/assets/naruto/carddass/products/starter-pays-du-vent/fr/face",
      );
      expect(vent.path).toBe(
        "staging/vialudibunda/naruto-serie-1-deck-pays-du-vent.jpg",
      );
      expect(hokage.image).toBe(
        "/assets/naruto/carddass/products/starter-maitre-hokage/fr/face",
      );
      expect(hokage.path).toBe(
        "staging/vialudibunda/starter-naruto-serie-1-maitre-hokage.jpg",
      );
      expect(
        fs.existsSync(
          path.join(
            root,
            "products",
            "starter-pays-du-vent",
            "fr",
            "art.trictrac.jpeg",
          ),
        ),
      ).toBe(true);
      expect(
        fs.existsSync(
          path.join(
            root,
            "products",
            "starter-pays-du-vent",
            "fr",
            "art.vialudibunda.jpg",
          ),
        ),
      ).toBe(true);
      expect(
        fs.existsSync(
          path.join(
            root,
            "products",
            "starter-pays-du-vent",
            "fr",
            "art.carddass.gif",
          ),
        ),
      ).toBe(true);
    });

    it("uses a SciFi-Universe 200px dump when no larger shop packshot exists", async () => {
      const root = tmpPack();
      const shop = path.join(root, "staging", "scifi-universe", "images");
      fs.mkdirSync(shop, { recursive: true });
      fs.writeFileSync(
        path.join(shop, "11650-maitre-hokage.jpg"),
        MEASURABLE_IMAGE,
      );

      const result = await ingestNarutoSealedProducts({ packRoot: root });
      expect(result.written).toBe(
        writtenFromStaging(1, ["starter-maitre-hokage"]),
      );
      const index = JSON.parse(
        fs.readFileSync(path.join(root, "products-index.json"), "utf8"),
      ) as { products: Record<string, { path: string }> };
      expect(
        index.products["naruto/carddass::starter-maitre-hokage"]?.path,
      ).toBe("staging/scifi-universe/images/11650-maitre-hokage.jpg");
    });

    it("keeps Tric Trac over SciFi-Universe when both dumps exist", async () => {
      const root = tmpPack();
      const { default: sharp } = await import("sharp");
      const scifi = path.join(root, "staging", "scifi-universe", "images");
      fs.mkdirSync(scifi, { recursive: true });
      // Stub catalogue dump (~50k px) — must not beat a real listing photo.
      await sharp({
        create: { width: 200, height: 242, channels: 3, background: "#abc" },
      })
        .jpeg()
        .toFile(path.join(scifi, "11650-maitre-hokage.jpg"));
      const tt = path.join(root, "staging", "trictrac");
      fs.mkdirSync(tt, { recursive: true });
      await sharp({
        create: { width: 764, height: 1000, channels: 3, background: "#def" },
      })
        .jpeg()
        .toFile(path.join(tt, "starter-maitre-hokage.jpeg"));

      await ingestNarutoSealedProducts({ packRoot: root });
      const index = JSON.parse(
        fs.readFileSync(path.join(root, "products-index.json"), "utf8"),
      ) as { products: Record<string, { path: string }> };
      expect(
        index.products["naruto/carddass::starter-maitre-hokage"]?.path,
      ).toBe("staging/trictrac/starter-maitre-hokage.jpeg");
    });

    it("prefers the Via Ludibunda S1 booster JPEG over the carddass.fr GIF", async () => {
      const root = tmpPack();
      const packshots = path.join(
        root,
        "staging",
        "carddass-fr",
        "images",
        "packshots",
      );
      fs.mkdirSync(packshots, { recursive: true });
      fs.writeFileSync(
        path.join(packshots, "booster_s1.gif"),
        MEASURABLE_IMAGE,
      );
      const shop = path.join(root, "staging", "vialudibunda");
      fs.mkdirSync(shop, { recursive: true });
      fs.writeFileSync(
        path.join(shop, "naruto-serie-1-booster.jpg"),
        MEASURABLE_IMAGE,
      );
      fs.writeFileSync(
        path.join(shop, "naruto-serie-1-deck-pays-du-vent.jpg"),
        MEASURABLE_IMAGE,
      );

      const result = await ingestNarutoSealedProducts({ packRoot: root });
      expect(result.written).toBe(
        writtenFromStaging(2, ["starter-pays-du-vent"]),
      );
      const index = JSON.parse(
        fs.readFileSync(path.join(root, "products-index.json"), "utf8"),
      ) as { products: Record<string, { image: string; path: string }> };
      const booster = index.products["naruto/carddass::booster-s1"]!;
      const vent = index.products["naruto/carddass::starter-pays-du-vent"]!;
      expect(booster.image).toBe(
        "/assets/naruto/carddass/products/booster-s1/fr/face",
      );
      expect(booster.path).toBe(
        "staging/vialudibunda/naruto-serie-1-booster.jpg",
      );
      expect(vent.image).toBe(
        "/assets/naruto/carddass/products/starter-pays-du-vent/fr/face",
      );
      expect(vent.path).toBe(
        "staging/vialudibunda/naruto-serie-1-deck-pays-du-vent.jpg",
      );
      expect(
        fs.existsSync(
          path.join(
            root,
            "products",
            "booster-s1",
            "fr",
            "art.vialudibunda.jpg",
          ),
        ),
      ).toBe(true);
      expect(
        fs.existsSync(
          path.join(root, "products", "booster-s1", "fr", "art.carddass.gif"),
        ),
      ).toBe(true);
    });

    it("prefers the eBay S2 booster webp over the carddass.fr GIF", async () => {
      const root = tmpPack();
      const { default: sharp } = await import("sharp");
      const packshots = path.join(
        root,
        "staging",
        "carddass-fr",
        "images",
        "packshots",
      );
      fs.mkdirSync(packshots, { recursive: true });
      await sharp({
        create: { width: 200, height: 246, channels: 3, background: "#111" },
      })
        .gif()
        .toFile(path.join(packshots, "booster_s2.gif"));
      const ebay = path.join(root, "staging", "ebay");
      fs.mkdirSync(ebay, { recursive: true });
      await sharp({
        create: { width: 600, height: 800, channels: 3, background: "#222" },
      })
        .webp()
        .toFile(path.join(ebay, "booster-s2.webp"));

      const result = await ingestNarutoSealedProducts({ packRoot: root });
      expect(result.written).toBe(writtenFromStaging(1));
      const index = JSON.parse(
        fs.readFileSync(path.join(root, "products-index.json"), "utf8"),
      ) as { products: Record<string, { image: string; path: string }> };
      const booster = index.products["naruto/carddass::booster-s2"]!;
      expect(booster.image).toBe(
        "/assets/naruto/carddass/products/booster-s2/fr/face",
      );
      expect(booster.path).toBe("staging/ebay/booster-s2.webp");
    });

    it("uses Manga-News Deck Série covers as FR boosters, after shop photos", async () => {
      const root = tmpPack();
      const packshots = path.join(
        root,
        "staging",
        "carddass-fr",
        "images",
        "packshots",
      );
      fs.mkdirSync(packshots, { recursive: true });
      fs.writeFileSync(
        path.join(packshots, "booster_s1.gif"),
        MEASURABLE_IMAGE,
      );
      fs.writeFileSync(
        path.join(packshots, "booster_s3.gif"),
        MEASURABLE_IMAGE,
      );
      const shop = path.join(root, "staging", "vialudibunda");
      fs.mkdirSync(shop, { recursive: true });
      fs.writeFileSync(
        path.join(shop, "naruto-serie-1-booster.jpg"),
        MEASURABLE_IMAGE,
      );
      const mn = path.join(root, "staging", "manga-news", "images");
      fs.mkdirSync(mn, { recursive: true });
      fs.writeFileSync(
        path.join(mn, "tcg-naruto-deck-serie-1.jpg"),
        MEASURABLE_IMAGE,
      );
      fs.writeFileSync(
        path.join(mn, "tcg-naruto-deck-serie-3.jpg"),
        MEASURABLE_IMAGE,
      );

      const result = await ingestNarutoSealedProducts({ packRoot: root });
      expect(result.written).toBe(writtenFromStaging(2));
      const index = JSON.parse(
        fs.readFileSync(path.join(root, "products-index.json"), "utf8"),
      ) as { products: Record<string, { image: string; path: string }> };
      expect(index.products["naruto/carddass::booster-s1"]?.path).toBe(
        "staging/vialudibunda/naruto-serie-1-booster.jpg",
      );
      expect(index.products["naruto/carddass::booster-s3"]?.image).toBe(
        "/assets/naruto/carddass/products/booster-s3/fr/face",
      );
      expect(index.products["naruto/carddass::booster-s3"]?.path).toBe(
        "staging/manga-news/images/tcg-naruto-deck-serie-3.jpg",
      );
    });

    it("promotes the Coleka s28 cover to a display SKU, not a booster", async () => {
      const root = tmpPack();
      const coverDir = path.join(root, "staging", "coleka-s28");
      fs.mkdirSync(coverDir, { recursive: true });
      fs.writeFileSync(path.join(coverDir, "set-cover.webp"), MEASURABLE_IMAGE);

      // Face catalogue = wrappers/display-s28.png (CURATED_ALWAYS) ; Coleka reste dump.
      const result = await ingestNarutoSealedProducts({ enPackRoot: root });
      expect(result.written).toBe(writtenFromStaging(0));
      expect(
        fs.existsSync(
          path.join(
            root,
            "products",
            "display-s28",
            "en",
            "art.reconstructed.png",
          ),
        ),
      ).toBe(true);
      expect(
        fs.existsSync(
          path.join(root, "products", "display-s28", "en", "art.coleka.webp"),
        ),
      ).toBe(true);
      /*
        Ce test attendait aussi un `logo.coleka.webp` jusqu'au 2026-08-20 : la
        couverture servait à la fois de visuel et de logo, et les seize displays
        anglais affichaient donc leur propre photo en guise de logo de série.
        Une couverture de display n'est pas un logo — on n'en pose plus.
      */
      expect(
        fs.existsSync(
          path.join(root, "products", "display-s28", "en", "logo.coleka.webp"),
        ),
      ).toBe(false);
      expect(fs.existsSync(path.join(root, "products", "logo-s28.webp"))).toBe(
        false,
      );
      const index = JSON.parse(
        fs.readFileSync(path.join(root, "products-index.json"), "utf8"),
      ) as {
        products: Record<
          string,
          {
            kind: string;
            contentsKnown: boolean;
            prints: unknown[];
            declaredCardCount: number | null;
            image: string;
            path: string;
            setLogo: string | null;
            lang: string;
          }
        >;
      };
      // path curated/ → exclu de packshotKeys (filtre staging-only).
      expect(packshotKeys(index)).toEqual([]);
      const display = index.products["naruto/carddass::display-s28"]!;
      expect(display.kind).toBe("display");
      expect(display.contentsKnown).toBe(false);
      expect(display.prints).toEqual([]);
      expect(display.declaredCardCount).toBeNull();
      expect(display.path).toBe("curated/products/wrappers/display-s28.png");
      expect(display.image).toBe(
        "/assets/naruto/carddass/products/display-s28/en/face",
      );
      /*
        La couverture du display n'est pas un logo — mais le wordmark du jeu en
        est un, et il est arrivé le même jour. Les seize séries anglaises le
        partagent : c'est le logo du **jeu**, pas d'une série.
      */
      expect(display.setLogo).toBe(
        "/assets/naruto/carddass/products/display-s28/en/logo",
      );
      expect(display.lang).toBe("EN");
    });

    it("promotes Coleka EN CCG covers to display SKUs, not Kayou", async () => {
      const root = tmpPack();
      const coverDir = path.join(root, "staging", "coleka-en-covers");
      fs.mkdirSync(coverDir, { recursive: true });
      fs.writeFileSync(path.join(coverDir, "s13.webp"), MEASURABLE_IMAGE);
      fs.writeFileSync(path.join(coverDir, "s26.webp"), MEASURABLE_IMAGE);

      const result = await ingestNarutoSealedProducts({ enPackRoot: root });
      expect(result.written).toBe(writtenFromStaging(2));
      const index = JSON.parse(
        fs.readFileSync(path.join(root, "products-index.json"), "utf8"),
      ) as {
        products: Record<string, { kind: string; name: string; lang: string }>;
      };
      expect(packshotKeys(index).sort()).toEqual([
        "naruto/carddass::display-s13",
        "naruto/carddass::display-s26",
      ]);
      expect(index.products["naruto/carddass::display-s13"]?.name).toBe(
        "Display Série 13",
      );
      expect(index.products["naruto/carddass::display-s26"]?.name).toBe(
        "Display Série 26",
      );
      expect(index.products["naruto/carddass::display-s13"]?.kind).toBe(
        "display",
      );
      expect(index.products["naruto/carddass::display-s13"]?.lang).toBe("EN");
      expect(fs.existsSync(path.join(root, "products", "kayou.webp"))).toBe(
        false,
      );
    });

    it("keeps Italian CACG SKUs off the catalogue index (JA+FR+EN contract)", async () => {
      const root = tmpPack();
      const shop = path.join(root, "staging", "cardgameclub");
      fs.mkdirSync(shop, { recursive: true });
      fs.writeFileSync(path.join(shop, "booster-s1-it.png"), MEASURABLE_IMAGE);
      fs.writeFileSync(path.join(shop, "display-s1-it.png"), MEASURABLE_IMAGE);

      const result = await ingestNarutoSealedProducts({ packRoot: root });
      // IT staged but not catalogued — only attested JA/FR/EN + curated.
      expect(result.written).toBe(writtenFromStaging(0));
      const index = JSON.parse(
        fs.readFileSync(path.join(root, "products-index.json"), "utf8"),
      ) as { products: Record<string, unknown> };
      expect(index.products["naruto/carddass::booster-s1-it"]).toBeUndefined();
      expect(index.products["naruto/carddass::display-s1-it"]).toBeUndefined();
      expect(
        NARUTO_SEALED_SKUS.some((row) => row.slug === "booster-s1-it"),
      ).toBe(true);
    });

    it("keeps Martina / eBay IT starters off the catalogue index", async () => {
      const root = tmpPack();
      const shop = path.join(root, "staging", "martina");
      fs.mkdirSync(shop, { recursive: true });
      fs.writeFileSync(
        path.join(shop, "starter-il-fascino-del-male.jpg"),
        MEASURABLE_IMAGE,
      );
      const vinted = path.join(root, "staging", "vinted");
      fs.mkdirSync(vinted, { recursive: true });
      fs.writeFileSync(
        path.join(vinted, "starter-il-fascino-del-male-01.webp"),
        MEASURABLE_IMAGE,
      );
      fs.writeFileSync(
        path.join(vinted, "starter-il-fascino-del-male-02.webp"),
        MEASURABLE_IMAGE,
      );

      const result = await ingestNarutoSealedProducts({ packRoot: root });
      expect(result.written).toBe(writtenFromStaging(0));
      const index = JSON.parse(
        fs.readFileSync(path.join(root, "products-index.json"), "utf8"),
      ) as { products: Record<string, unknown> };
      expect(
        index.products["naruto/carddass::starter-il-fascino-del-male"],
      ).toBeUndefined();
      expect(index.products["naruto/carddass::booster-s6-it"]).toBeUndefined();
      expect(index.products["naruto/carddass::booster-s6"]).toBeUndefined();
    });

    it("publishes Tin Box verso from Leboncoin and prefers curated clean face", async () => {
      const root = tmpPack();
      const tt = path.join(root, "staging", "trictrac");
      fs.mkdirSync(tt, { recursive: true });
      fs.writeFileSync(path.join(tt, "tin-box.jpeg"), MEASURABLE_IMAGE);
      const site = path.join(
        root,
        "staging",
        "carddass-fr",
        "images",
        "packshots",
      );
      fs.mkdirSync(site, { recursive: true });
      // Archival only — Tin-boxN is not the catalogue face.
      fs.writeFileSync(path.join(site, "Tin-boxN.jpg"), MEASURABLE_IMAGE);
      const lbc = path.join(root, "staging", "leboncoin");
      fs.mkdirSync(lbc, { recursive: true });
      fs.writeFileSync(path.join(lbc, "tin-box-01.jpg"), MEASURABLE_IMAGE);
      fs.writeFileSync(path.join(lbc, "tin-box-02.jpg"), MEASURABLE_IMAGE);

      const result = await ingestNarutoSealedProducts({ packRoot: root });
      // tin-box + hobby = wrappers curés (CURATED_ALWAYS) ; trictrac/LBC = dumps secondaires.
      expect(result.written).toBe(writtenFromStaging(0));
      const index = JSON.parse(
        fs.readFileSync(path.join(root, "products-index.json"), "utf8"),
      ) as {
        products: Record<
          string,
          {
            name: string;
            declaredCardCount: number | null;
            path: string;
            imageBack: string | null;
            image: string | null;
          }
        >;
      };
      const tin = index.products["naruto/carddass::tin-box"]!;
      expect(tin.name).toBe("Coffret Métal");
      // Curated products-contents : 40 deck + 8 + 8 + 1 promo.
      expect(tin.declaredCardCount).toBe(57);
      expect(tin.path).toBe("curated/products/wrappers/tin-box.png");
      expect(tin.image).toBe(
        "/assets/naruto/carddass/products/tin-box/fr/face",
      );
      expect(tin.imageBack).toBe(
        "/assets/naruto/carddass/products/tin-box/fr/back",
      );
      expect(index.products["naruto/carddass::tin-box-hobby"]!.path).toBe(
        "curated/products/wrappers/tin-box-hobby.png",
      );
    });

    it("publishes Tin Box Hobby with curated clean face without merging Invocation", async () => {
      const root = tmpPack();
      const site = path.join(
        root,
        "staging",
        "carddass-fr",
        "images",
        "packshots",
      );
      fs.mkdirSync(site, { recursive: true });
      // Archival only — Hobby face is curated wrappers/tin-box-hobby.png.
      fs.writeFileSync(path.join(site, "Tin-box-hobby.jpg"), MEASURABLE_IMAGE);
      const tt = path.join(root, "staging", "trictrac");
      fs.mkdirSync(tt, { recursive: true });
      fs.writeFileSync(path.join(tt, "tin-box.jpeg"), MEASURABLE_IMAGE);

      const result = await ingestNarutoSealedProducts({ packRoot: root });
      expect(result.written).toBe(writtenFromStaging(0));
      const index = JSON.parse(
        fs.readFileSync(path.join(root, "products-index.json"), "utf8"),
      ) as {
        products: Record<
          string,
          {
            name: string;
            path: string;
          }
        >;
      };
      expect(index.products["naruto/carddass::tin-box"]!.path).toBe(
        "curated/products/wrappers/tin-box.png",
      );
      const hobby = index.products["naruto/carddass::tin-box-hobby"]!;
      expect(hobby.name).toBe("Tin Box Hobby");
      expect(hobby.path).toBe("curated/products/wrappers/tin-box-hobby.png");
    });

    it("publishes Duopack S28 face+verso from curated wrappers (shops archival)", async () => {
      const root = tmpPack();
      const ebay = path.join(root, "staging", "ebay");
      fs.mkdirSync(ebay, { recursive: true });
      fs.writeFileSync(path.join(ebay, "duopack-s28.webp"), MEASURABLE_IMAGE);
      const kinkai = path.join(root, "staging", "kinkai");
      fs.mkdirSync(kinkai, { recursive: true });
      fs.writeFileSync(
        path.join(kinkai, "duopack-s28-01.webp"),
        MEASURABLE_IMAGE,
      );
      fs.writeFileSync(
        path.join(kinkai, "duopack-s28-02.webp"),
        MEASURABLE_IMAGE,
      );

      const result = await ingestNarutoSealedProducts({ packRoot: root });
      // Attested + curated wrappers — eBay/Kinkai dumps stay archival (ingest false).
      expect(result.written).toBe(writtenFromStaging(0));
      const index = JSON.parse(
        fs.readFileSync(path.join(root, "products-index.json"), "utf8"),
      ) as {
        products: Record<
          string,
          {
            declaredCardCount: number | null;
            path: string;
            imageBack: string | null;
          }
        >;
      };
      const duo = index.products["naruto/carddass::duopack-s28"]!;
      // Curated products-contents : 2×8 + promo PR-096.
      expect(duo.declaredCardCount).toBe(17);
      expect(duo.path).toBe("curated/products/wrappers/duopack-s28.png");
      expect(duo.imageBack).toBe(
        "/assets/naruto/carddass/products/duopack-s28/fr/back",
      );
      expect(
        fs.existsSync(
          path.join(
            root,
            "products",
            "duopack-s28",
            "fr",
            "back.reconstructed.png",
          ),
        ),
      ).toBe(true);
      const org =
        index.products["naruto/carddass::duopack-s24-organisation-pacifique"]!;
      expect(org.path).toBe(
        "curated/products/wrappers/duopack-s24-organisation-pacifique.png",
      );
      expect(org.imageBack).toBe(
        "/assets/naruto/carddass/products/duopack-s24-organisation-pacifique/fr/back",
      );
      const loup =
        index.products["naruto/carddass::duopack-s24-loup-bicephale"]!;
      expect(loup.path).toBe(
        "curated/products/wrappers/duopack-s24-loup-bicephale.png",
      );
      expect(loup.imageBack).toBe(
        "/assets/naruto/carddass/products/duopack-s24-loup-bicephale/fr/back",
      );
    });

    it("publishes FR Storm 3 single booster from Sunny Store with verso", async () => {
      const root = tmpPack();
      const sunny = path.join(root, "staging", "sunnystore");
      fs.mkdirSync(sunny, { recursive: true });
      fs.writeFileSync(
        path.join(sunny, "booster-s28-01.jpg"),
        MEASURABLE_IMAGE,
      );
      fs.writeFileSync(
        path.join(sunny, "booster-s28-02.jpg"),
        MEASURABLE_IMAGE,
      );

      const result = await ingestNarutoSealedProducts({ packRoot: root });
      expect(result.written).toBe(writtenFromStaging(0));
      const index = JSON.parse(
        fs.readFileSync(path.join(root, "products-index.json"), "utf8"),
      ) as {
        products: Record<
          string,
          {
            lang: string;
            declaredCardCount: number | null;
            path: string;
            imageBack: string | null;
          }
        >;
      };
      const booster = index.products["naruto/carddass::booster-s28"]!;
      expect(booster.lang).toBe("FR");
      expect(booster.declaredCardCount).toBe(8);
      expect(booster.path).toBe("staging/sunnystore/booster-s28-01.jpg");
      expect(booster.imageBack).toBe(
        "/assets/naruto/carddass/products/booster-s28/fr/back",
      );
    });

    it("keeps ES Carddass Serie 3 off the catalogue index (JA+FR+EN contract)", async () => {
      const root = tmpPack();
      const sunny = path.join(root, "staging", "sunnystore");
      fs.mkdirSync(sunny, { recursive: true });
      fs.writeFileSync(
        path.join(sunny, "booster-s3-es-01.jpg"),
        MEASURABLE_IMAGE,
      );
      fs.writeFileSync(
        path.join(sunny, "booster-s3-es-02.jpg"),
        MEASURABLE_IMAGE,
      );

      const result = await ingestNarutoSealedProducts({ packRoot: root });
      expect(result.written).toBe(writtenFromStaging(0));
      const index = JSON.parse(
        fs.readFileSync(path.join(root, "products-index.json"), "utf8"),
      ) as { products: Record<string, unknown> };
      expect(index.products["naruto/carddass::booster-s3-es"]).toBeUndefined();
      expect(
        NARUTO_SEALED_SKUS.some((row) => row.slug === "booster-s3-es"),
      ).toBe(true);
    });

    it("publishes EN Tournament Pack 3 chibi from Sunny Store with verso", async () => {
      const root = tmpPack();
      const sunny = path.join(root, "staging", "sunnystore");
      fs.mkdirSync(sunny, { recursive: true });
      fs.writeFileSync(
        path.join(sunny, "booster-tp3-01.jpg"),
        MEASURABLE_IMAGE,
      );
      fs.writeFileSync(
        path.join(sunny, "booster-tp3-02.jpg"),
        MEASURABLE_IMAGE,
      );
      fs.writeFileSync(
        path.join(sunny, "booster-tp3-display.jpg"),
        MEASURABLE_IMAGE,
      );

      const result = await ingestNarutoSealedProducts({ packRoot: root });
      expect(result.written).toBe(writtenFromStaging(0));
      const index = JSON.parse(
        fs.readFileSync(path.join(root, "products-index.json"), "utf8"),
      ) as {
        products: Record<
          string,
          {
            lang: string;
            setCode: string | null;
            declaredCardCount: number | null;
            cardsPerPack: number | null;
            path: string;
            imageBack: string | null;
          }
        >;
      };
      const booster = index.products["naruto/carddass::booster-tp3"]!;
      expect(booster.lang).toBe("EN");
      expect(booster.setCode).toBe("tp3");
      expect(booster.declaredCardCount).toBe(10);
      expect(booster.cardsPerPack).toBe(10);
      expect(booster.path).toBe("staging/sunnystore/booster-tp3-01.jpg");
      expect(booster.imageBack).toBe(
        "/assets/naruto/carddass/products/booster-tp3/en/back",
      );
      expect(index.products["naruto/carddass::display-tp3"]).toBeUndefined();
    });

    it("publishes EN Dream Legacy booster as booster-s5-en (not FR booster-s5)", async () => {
      const root = tmpPack();
      const sunny = path.join(root, "staging", "sunnystore");
      fs.mkdirSync(sunny, { recursive: true });
      fs.writeFileSync(
        path.join(sunny, "booster-s5-en-01.jpg"),
        MEASURABLE_IMAGE,
      );
      fs.writeFileSync(
        path.join(sunny, "booster-s5-en-02.jpg"),
        MEASURABLE_IMAGE,
      );

      const result = await ingestNarutoSealedProducts({ packRoot: root });
      expect(result.written).toBe(writtenFromStaging(0));
      const index = JSON.parse(
        fs.readFileSync(path.join(root, "products-index.json"), "utf8"),
      ) as {
        products: Record<
          string,
          {
            lang: string;
            setCode: string | null;
            declaredCardCount: number | null;
            cardsPerPack: number | null;
            path: string;
            imageBack: string | null;
          }
        >;
      };
      const booster = index.products["naruto/carddass::booster-s5-en"]!;
      expect(booster.lang).toBe("EN");
      expect(booster.setCode).toBe("s5");
      expect(booster.declaredCardCount).toBe(9);
      expect(booster.cardsPerPack).toBe(9);
      expect(booster.path).toBe("staging/sunnystore/booster-s5-en-01.jpg");
      expect(booster.imageBack).toBe(
        "/assets/naruto/carddass/products/booster-s5-en/en/back",
      );
      expect(
        fs.existsSync(
          path.join(
            root,
            "products",
            "booster-s5-en",
            "en",
            "back.sunnystore.jpg",
          ),
        ),
      ).toBe(true);
    });

    it("publishes EN Storm 3 booster as booster-s28-en from Sunny Store USA (not FR)", async () => {
      const root = tmpPack();
      const sunny = path.join(root, "staging", "sunnystore");
      fs.mkdirSync(sunny, { recursive: true });
      fs.writeFileSync(
        path.join(sunny, "booster-s28-en-01.jpg"),
        MEASURABLE_IMAGE,
      );
      fs.writeFileSync(
        path.join(sunny, "booster-s28-en-02.jpg"),
        MEASURABLE_IMAGE,
      );

      const result = await ingestNarutoSealedProducts({ packRoot: root });
      expect(result.written).toBe(writtenFromStaging(0));
      const index = JSON.parse(
        fs.readFileSync(path.join(root, "products-index.json"), "utf8"),
      ) as {
        products: Record<
          string,
          {
            lang: string;
            setCode: string | null;
            declaredCardCount: number | null;
            cardsPerPack: number | null;
            path: string;
            imageBack: string | null;
            setLogo: string | null;
          }
        >;
      };
      const booster = index.products["naruto/carddass::booster-s28-en"]!;
      expect(booster.lang).toBe("EN");
      expect(booster.setCode).toBe("s28");
      expect(booster.declaredCardCount).toBe(10);
      expect(booster.cardsPerPack).toBe(10);
      expect(booster.path).toBe("staging/sunnystore/booster-s28-en-01.jpg");
      expect(booster.imageBack).toBe(
        "/assets/naruto/carddass/products/booster-s28-en/en/back",
      );
      expect(booster.setLogo).toBe(
        "/assets/naruto/carddass/products/booster-s28-en/en/logo",
      );
      expect(
        fs.existsSync(
          path.join(
            root,
            "products",
            "booster-s28-en",
            "en",
            "logo.kingslayer.jpg",
          ),
        ),
      ).toBe(true);
    });

    it("publishes EN Emerging Alliance booster-s14 from ToyWiz", async () => {
      const root = tmpPack();
      const toywiz = path.join(root, "staging", "toywiz");
      fs.mkdirSync(toywiz, { recursive: true });
      fs.writeFileSync(path.join(toywiz, "booster-s14.jpg"), MEASURABLE_IMAGE);
      fs.writeFileSync(
        path.join(toywiz, "booster-s14-alt.jpg"),
        MEASURABLE_IMAGE,
      );

      const result = await ingestNarutoSealedProducts({ packRoot: root });
      expect(result.written).toBe(writtenFromStaging(0));
      const index = JSON.parse(
        fs.readFileSync(path.join(root, "products-index.json"), "utf8"),
      ) as {
        products: Record<
          string,
          {
            lang: string;
            setCode: string | null;
            declaredCardCount: number | null;
            cardsPerPack: number | null;
            path: string;
            setLogo: string | null;
          }
        >;
      };
      const booster = index.products["naruto/carddass::booster-s14"]!;
      expect(booster.lang).toBe("EN");
      expect(booster.setCode).toBe("s14");
      expect(booster.declaredCardCount).toBe(10);
      expect(booster.cardsPerPack).toBe(10);
      expect(booster.path).toBe("staging/toywiz/booster-s14.jpg");
      expect(booster.setLogo).toBe(
        "/assets/naruto/carddass/products/booster-s14/en/logo",
      );
      expect(
        fs.existsSync(
          path.join(
            root,
            "products",
            "booster-s14",
            "en",
            "logo.kingslayer.jpg",
          ),
        ),
      ).toBe(true);
    });

    it("files the JP 巻ノ五 booster on Carddass with 6 cards, not FR s5", async () => {
      const root = tmpPack();
      const shop = path.join(root, "staging", "gradedcardcenter");
      fs.mkdirSync(shop, { recursive: true });
      fs.writeFileSync(
        path.join(shop, "booster-vol5-jp.jpg"),
        MEASURABLE_IMAGE,
      );

      const result = await ingestNarutoSealedProducts({ packRoot: root });
      expect(result.written).toBe(writtenFromStaging(1));
      const index = JSON.parse(
        fs.readFileSync(path.join(root, "products-index.json"), "utf8"),
      ) as {
        products: Record<
          string,
          {
            lang: string;
            setCode: string | null;
            declaredCardCount: number | null;
            contentsKnown: boolean;
            name: string | null;
            image: string;
            path: string;
            setLogo: string | null;
          }
        >;
      };
      expect(packshotKeys(index)).toEqual(["naruto/carddass::booster-vol5-jp"]);
      const booster = index.products["naruto/carddass::booster-vol5-jp"]!;
      expect(booster.lang).toBe("JA");
      expect(booster.setCode).toBe("maki5");
      expect(booster.declaredCardCount).toBe(6);
      expect(booster.contentsKnown).toBe(false);
      expect(booster.name).toContain("巻ノ五");
      expect(booster.setLogo).toBeNull();
      expect(booster.image).toBe(
        "/assets/naruto/carddass/products/booster-vol5-jp/ja/face",
      );
      expect(booster.path).toBe("staging/gradedcardcenter/booster-vol5-jp.jpg");
      expect(index.products["naruto/carddass::booster-s5"]).toBeUndefined();
    });

    it("promotes Goat Coleka-gap boxes to EN displays, not s1–s6", async () => {
      const root = tmpPack();
      const goat = path.join(root, "staging", "goat-en-boxes");
      fs.mkdirSync(goat, { recursive: true });
      fs.writeFileSync(path.join(goat, "s16.gif"), MEASURABLE_IMAGE);
      fs.writeFileSync(path.join(goat, "s19.jpg"), MEASURABLE_IMAGE);
      fs.writeFileSync(path.join(goat, "s1.jpg"), MEASURABLE_IMAGE);

      const result = await ingestNarutoSealedProducts({ enPackRoot: root });
      expect(result.written).toBe(writtenFromStaging(2));
      const index = JSON.parse(
        fs.readFileSync(path.join(root, "products-index.json"), "utf8"),
      ) as {
        products: Record<
          string,
          {
            name: string;
            lang: string;
            kind: string;
            path: string;
            image: string;
          }
        >;
      };
      expect(packshotKeys(index).sort()).toEqual([
        "naruto/carddass::display-s16",
        "naruto/carddass::display-s19",
      ]);
      expect(index.products["naruto/carddass::display-s16"]?.name).toBe(
        "Display Série 16",
      );
      expect(index.products["naruto/carddass::display-s16"]?.lang).toBe("EN");
      expect(index.products["naruto/carddass::display-s16"]?.kind).toBe(
        "display",
      );
      expect(index.products["naruto/carddass::display-s16"]?.path).toBe(
        "staging/goat-en-boxes/s16.gif",
      );
      expect(index.products["naruto/carddass::display-s16"]?.image).toBe(
        "/assets/naruto/carddass/products/display-s16/en/face",
      );
      expect(index.products["naruto/carddass::display-s1"]).toBeUndefined();
      expect(fs.existsSync(path.join(root, "products", "display-s1.jpg"))).toBe(
        false,
      );
    });

    it("writes FR boosters and EN displays into the same Carddass index", async () => {
      const root = tmpPack();
      const packshots = path.join(
        root,
        "staging",
        "carddass-fr",
        "images",
        "packshots",
      );
      fs.mkdirSync(packshots, { recursive: true });
      fs.writeFileSync(
        path.join(packshots, "booster_s1.gif"),
        MEASURABLE_IMAGE,
      );
      const coverDir = path.join(root, "staging", "coleka-s28");
      fs.mkdirSync(coverDir, { recursive: true });
      fs.writeFileSync(path.join(coverDir, "set-cover.webp"), MEASURABLE_IMAGE);

      const result = await ingestNarutoSealedProducts({ packRoot: root });
      // booster-s1 = staging ; display-s28 = wrappers CURATED_ALWAYS.
      expect(result.written).toBe(writtenFromStaging(1));
      const index = JSON.parse(
        fs.readFileSync(path.join(root, "products-index.json"), "utf8"),
      ) as {
        pack: string;
        products: Record<string, { lang: string; image?: string }>;
      };
      expect(index.pack).toBe("naruto/carddass");
      expect(packshotKeys(index).sort()).toEqual([
        "naruto/carddass::booster-s1",
      ]);
      expect(index.products["naruto/carddass::booster-s1"]?.lang).toBe("FR");
      expect(index.products["naruto/carddass::display-s28"]?.lang).toBe("EN");
      expect(index.products["naruto/carddass::display-s28"]?.image).toBe(
        "/assets/naruto/carddass/products/display-s28/en/face",
      );
      expect(
        fs.existsSync(
          path.join(
            root,
            "products",
            "display-s28",
            "en",
            "art.reconstructed.png",
          ),
        ),
      ).toBe(true);
      expect(fs.existsSync(path.join(root, ".en-ccg"))).toBe(false);
    });
  });

  describe("le dos de l'emballage", () => {
    /*
      Sept annonces Mercari montrent le sachet du bonus PS1, recto et verso. Le
      verso porte l'éditeur et son adresse, la centrale service client,
      l'interdiction d'export hors Japon et le texte de contenu — rien de tout
      cela n'est lisible au recto. Le modèle n'avait qu'un visuel par SKU.
    */
    it("installe le verso et le publie sous imageBack", async () => {
      const root = tmpPack();
      fs.mkdirSync(path.join(root, "staging", "tv-tokyo"), { recursive: true });
      fs.mkdirSync(path.join(root, "staging", "mercari"), { recursive: true });
      fs.writeFileSync(
        path.join(root, "staging", "tv-tokyo", "ps-yoyaku-tokuten.gif"),
        MEASURABLE_IMAGE,
      );
      fs.writeFileSync(
        path.join(
          root,
          "staging",
          "mercari",
          "ps-yoyaku-tokuten-wrapper-back.jpg",
        ),
        MEASURABLE_IMAGE,
      );

      await ingestNarutoSealedProducts({ packRoot: root });
      const index = JSON.parse(
        fs.readFileSync(path.join(root, "products-index.json"), "utf8"),
      ) as {
        products: Record<string, { imageBack: string | null; image: string }>;
      };
      const ps = index.products["naruto/carddass::ps-yoyaku-tokuten"];
      expect(ps?.imageBack).toBe(
        "/assets/naruto/carddass/products/ps-yoyaku-tokuten/ja/back",
      );
      // Le recto reste le visuel officiel : le verso ne le remplace pas.
      expect(ps?.image).toBe(
        "/assets/naruto/carddass/products/ps-yoyaku-tokuten/ja/face",
      );
      expect(
        fs.existsSync(
          path.join(
            root,
            "products",
            "ps-yoyaku-tokuten",
            "ja",
            "art.tvtokyo.gif",
          ),
        ),
      ).toBe(true);
    });

    it("garde le verso curé même quand le pack ne contient rien", async () => {
      const root = tmpPack();
      fs.mkdirSync(path.join(root, "staging", "tv-tokyo"), { recursive: true });
      fs.writeFileSync(
        path.join(root, "staging", "tv-tokyo", "ps-yoyaku-tokuten.gif"),
        MEASURABLE_IMAGE,
      );

      await ingestNarutoSealedProducts({ packRoot: root });
      const index = JSON.parse(
        fs.readFileSync(path.join(root, "products-index.json"), "utf8"),
      ) as { products: Record<string, { imageBack: string | null }> };
      /*
        Le verso est une photo choisie à la main : il vit dans `curated/`, donc
        dans le provider et non dans le pack. Il est trouvé quel que soit le
        contenu du pack — c'est tout l'intérêt de ne pas l'avoir mis en staging,
        que la prochaine moisson aurait effacé. Source = `reconstructed`
        (wrappers curés), pas Mercari boutique.
      */
      expect(
        index.products["naruto/carddass::ps-yoyaku-tokuten"]?.imageBack,
      ).toBe("/assets/naruto/carddass/products/ps-yoyaku-tokuten/ja/back");
      expect(
        fs.existsSync(
          path.join(
            root,
            "products",
            "ps-yoyaku-tokuten",
            "ja",
            "back.reconstructed.jpg",
          ),
        ),
      ).toBe(true);
    });
  });

  describe("le logo n'est pas le produit", () => {
    /*
      Relevé le 2026-08-20 : sur les seize displays anglais, `setLogo` était la
      **photo du display elle-même**, octet pour octet — le produit en tout petit.
      Les couvertures Coleka et Goat alimentaient à la fois le visuel et le logo.
      Un doublon renseigne moins que rien : il se fait passer pour une donnée.
    */
    it("ne pose jamais le visuel du produit comme logo de série", async () => {
      const index = loadSealedProductsIndex(NARUTO_PACK_ID);
      const dup: string[] = [];
      for (const [key, entry] of Object.entries(index.products)) {
        if (!entry.image || !entry.setLogo) continue;
        const toDisk = (u: string) =>
          path.join(
            NARUTO_PACK_ROOT_FOR_TESTS,
            u.replace("/assets/naruto/carddass/", ""),
          );
        try {
          const a = fs.readFileSync(toDisk(entry.image));
          const l = fs.readFileSync(toDisk(entry.setLogo));
          if (a.equals(l)) dup.push(key);
        } catch {
          /* fichier absent : hors sujet ici */
        }
      }
      expect(dup).toEqual([]);
    });
  });

  describe("le logo du CCG anglais", () => {
    /*
      Les displays anglais **Shippuden** (s13–s28) partagent un seul logo : le
      wordmark « SHONEN JUMP NARUTO SHIPPUDEN COLLECTIBLE CARD GAME ». Partager
      est légitime ici — c'est le logo du **jeu**, pas d'une série. C'est
      l'inverse du défaut corrigé le même jour, où chaque display portait sa
      propre photo en guise de logo. Le booster-s24 ToyWiz reçoit le même
      wordmark. Les SKU EN précoces (Dream Legacy s5) et Tournament Packs
      (tp*) n'ont pas ce wordmark Shippuden.
    */
    it("pose le wordmark Shippuden sur les SKU EN s13–s28 seulement", () => {
      const index = loadSealedProductsIndex(NARUTO_PACK_ID);
      const shippuden = Object.values(index.products).filter((p) => {
        if ((p.lang ?? "").toLowerCase() !== "en" || !p.setCode) return false;
        const n = /^s(\d+)$/.exec(p.setCode);
        if (!n) return false;
        const series = Number(n[1]);
        return series >= 13 && series <= 28;
      });
      expect(shippuden.length).toBeGreaterThanOrEqual(3);
      expect(shippuden.every((p) => p.setLogo?.endsWith("/logo"))).toBe(true);
      const earlyOrTp = Object.values(index.products).filter(
        (p) =>
          (p.lang ?? "").toLowerCase() === "en" &&
          (p.setCode === "s5" || p.setCode?.startsWith("tp")),
      );
      expect(earlyOrTp.length).toBeGreaterThanOrEqual(1);
      expect(earlyOrTp.every((p) => !p.setLogo?.includes("kingslayer"))).toBe(
        true,
      );
    });
  });

  describe("les faces qu'aucune source ne réclame plus", () => {
    /*
      `installDump` n'élaguait que la même source sous une autre extension. Une
      source **retirée** du modèle laissait donc son fichier sur le disque, et
      comme le choix se fait aux pixels, un fichier périmé et grand continuait de
      battre le fichier juste et petit qui devait le remplacer.

      C'est arrivé pour de bon : la fiche officielle du 巻ノ四 illustre le produit
      par six cartes étalées, sans emballage. On lui a préféré le sachet du site
      de jeu, et le catalogue a pourtant servi la planche de cartes encore une
      moisson entière — le 560×560 gagnait contre le 75×144.
    */
    it("retire la face d'une source que le modèle ne cite plus", async () => {
      const root = tmpPack();
      const staging = path.join(
        root,
        "staging",
        "carddas-jp",
        "www.carddas.com",
        "naruto",
        "image",
        "product",
      );
      fs.mkdirSync(staging, { recursive: true });
      fs.writeFileSync(path.join(staging, "4nd.gif"), MEASURABLE_IMAGE);

      // Ce que la moisson précédente avait posé, du temps où la fiche servait.
      const dest = path.join(root, "products", "booster-vol4-jp", "ja");
      fs.mkdirSync(dest, { recursive: true });
      fs.writeFileSync(
        path.join(dest, "art.carddassofficial.jpg"),
        MEASURABLE_IMAGE,
      );

      await ingestNarutoSealedProducts({ packRoot: root });

      expect(fs.existsSync(path.join(dest, "art.carddassofficial.jpg"))).toBe(
        false,
      );
      expect(fs.existsSync(path.join(dest, "art.carddasjp.gif"))).toBe(true);
    });

    /*
      Le garde-fou. Un staging absent — checkout partiel, moisson non rejouée —
      ne veut pas dire « plus aucune source » : sans cette condition, l'élagage
      viderait des visuels parfaitement valides au premier build incomplet.
    */
    it("ne touche à rien quand aucune source n'a été moissonnée", async () => {
      const root = tmpPack();
      const dest = path.join(root, "products", "booster-vol4-jp", "ja");
      fs.mkdirSync(dest, { recursive: true });
      fs.writeFileSync(
        path.join(dest, "art.carddassofficial.jpg"),
        MEASURABLE_IMAGE,
      );

      await ingestNarutoSealedProducts({ packRoot: root });

      expect(fs.existsSync(path.join(dest, "art.carddassofficial.jpg"))).toBe(
        true,
      );
    });
  });

  describe("le badge de série par-delà les langues", () => {
    /*
      Les badges n'existent que dans deux langues — le français pour les séries
      1 à 5, l'allemand pour les 6 à 9. Le catalogue scellé est JA+FR+EN : les
      SKU DE/IT ne sont plus indexés, mais le repli fr→de reste pour un set
      FR/EN qui n'aurait pas de badge dans sa langue.
    */
    it("sert un badge à chaque SKU catalogue avec setCode s1–s5", async () => {
      const root = tmpPack();
      await ingestNarutoSealedProducts({ packRoot: root });
      const index = JSON.parse(
        fs.readFileSync(path.join(root, "products-index.json"), "utf8"),
      ) as {
        products: Record<
          string,
          { setCode: string | null; lang: string; setLogo: string | null }
        >;
      };
      const rows = Object.values(index.products).filter(
        (row) => row.setCode && /^s[1-5]$/.test(row.setCode),
      );
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((row) => ["JA", "FR", "EN"].includes(row.lang))).toBe(
        true,
      );
      expect(rows.filter((row) => !row.setLogo)).toEqual([]);
    });

    it("garde les fichiers badge DE s6–s9 pour le repli de langue", () => {
      for (const set of ["s6", "s7", "s8", "s9"] as const) {
        expect(
          fs.existsSync(
            path.join(
              narutoCuratedProductsDir(),
              "series-badges",
              "de",
              `${set}.png`,
            ),
          ),
          set,
        ).toBe(true);
      }
    });
  });

  describe("Naruto curated products-contents", () => {
    const ledgerPath = path.join(
      process.cwd(),
      "src/providers/naruto/narutocarddass/curated/products-contents.json",
    );

    it("keeps Carddass FR starter guarantees on NI/TE/TA/CL — not EN CCG N/J/M", () => {
      const ledger = JSON.parse(
        fs.readFileSync(ledgerPath, "utf8"),
      ) as CuratedSealedContentsFile;
      const carddass =
        /^naruto:(?:s\d+|promo|prerelease|tin\d+|tp\d+|maki\d+)-(ni|te|ta|cl|pr)/i;
      const polluted: string[] = [];
      for (const [slug, sku] of Object.entries(ledger.skus)) {
        if (!slug.startsWith("starter-")) continue;
        for (const key of sku.guaranteedPrintKeys ?? []) {
          if (!carddass.test(key)) polluted.push(`${slug}:${key}`);
        }
      }
      expect(polluted).toEqual([]);
      const puissance = ledger.skus["starter-puissances-cachees"]!;
      expect(puissance.guaranteedPrintKeys).toContain("naruto:s3-ni0032");
      expect(puissance.guaranteedPrintKeys).not.toContain("naruto:n-1362");
    });

    it("encodes poster S1–S4 membership with qty summing to 40 (no S1 pollution in Invocation)", () => {
      const ledger = JSON.parse(
        fs.readFileSync(ledgerPath, "utf8"),
      ) as CuratedSealedContentsFile;
      const s1to4Known = [
        "starter-pays-du-vent",
        "starter-maitre-hokage",
        "starter-sceller-le-malefice",
        "starter-detruire-konoha",
        "starter-apprentissage",
        "starter-puissances-cachees",
        "starter-esprit-du-sable",
        "starter-invocation",
      ] as const;
      for (const slug of s1to4Known) {
        const sku = ledger.skus[slug]!;
        const prints = sku.guaranteedPrints ?? [];
        const sum = prints.reduce((n, row) => n + (row.qty ?? 1), 0);
        expect(sum, slug).toBe(40);
        expect(sku.contentsKnown, slug).toBe(true);
      }
      const detruire = ledger.skus["starter-detruire-konoha"]!;
      expect(detruire.declaredCardCount).toBe(40);
      expect(detruire.guaranteedPrintKeys).toContain("naruto:s2-ta0074");
      expect(
        detruire.guaranteedPrints?.find(
          (row) => row.printKey === "naruto:s2-ta0074",
        ),
      ).toEqual({ printKey: "naruto:s2-ta0074", qty: 1 });
      expect(
        detruire.guaranteedPrints?.find(
          (row) => row.printKey === "naruto:s2-te0074",
        ),
      ).toEqual({ printKey: "naruto:s2-te0074", qty: 1 });
      expect(
        detruire.guaranteedPrints?.find(
          (row) => row.printKey === "naruto:s2-ni0075",
        ),
      ).toEqual({ printKey: "naruto:s2-ni0075", qty: 2 });
      const sceller = ledger.skus["starter-sceller-le-malefice"]!;
      for (const key of [
        "naruto:s2-ni0027",
        "naruto:s2-ni0028",
        "naruto:s2-ni0031",
        "naruto:s2-ni0034",
      ]) {
        expect(sceller.guaranteedPrintKeys).toContain(key);
      }
      const inv = ledger.skus["starter-invocation"]!.guaranteedPrintKeys ?? [];
      expect(inv).not.toContain("naruto:s4-ni0001");
      expect(inv).toContain("naruto:s4-ni0156");
      // S5 posters 2026-10-01 : 25 exclusives each ; NI-197 → Nouveau départ.
      const quete = ledger.skus["starter-la-quete"]!;
      const nouveau = ledger.skus["starter-un-nouveau-depart"]!;
      expect(quete.guaranteedPrintKeys).toHaveLength(25);
      expect(nouveau.guaranteedPrintKeys).toHaveLength(25);
      // guaranteedPrints wins over keys at merge — must list all 25 exclusives.
      expect(quete.guaranteedPrints).toHaveLength(25);
      expect(nouveau.guaranteedPrints).toHaveLength(25);
      expect(quete.guaranteedPrintKeys).not.toContain("naruto:s5-ni0197");
      expect(nouveau.guaranteedPrintKeys).toContain("naruto:s5-ni0197");
      expect(quete.contentsKnown).toBe(false);
      expect(nouveau.contentsKnown).toBe(false);
      expect(
        quete.guaranteedPrints?.filter((row) => row.finish === "holo"),
      ).toEqual([
        { printKey: "naruto:s5-ni0218", qty: 1, finish: "holo" },
        { printKey: "naruto:s5-ni0313", qty: 1, finish: "holo" },
      ]);
      expect(
        nouveau.guaranteedPrints?.filter((row) => row.finish === "holo"),
      ).toEqual([
        { printKey: "naruto:s5-ni0219", qty: 1, finish: "holo" },
        { printKey: "naruto:s5-ni0229", qty: 1, finish: "holo" },
      ]);
      expect(
        ledger.skus["starter-maitre-hokage"]!.guaranteedPrints?.filter(
          (row) => row.finish === "holo",
        ),
      ).toEqual([
        { printKey: "naruto:s1-ni0002", qty: 1, finish: "holo" },
        { printKey: "naruto:s1-ni0003", qty: 1, finish: "holo" },
      ]);
      expect(
        ledger.skus["starter-maitre-hokage"]!.guaranteedPrints?.find(
          (row) => row.printKey === "naruto:s1-ni0035",
        ),
      ).toEqual({ printKey: "naruto:s1-ni0035", qty: 2 });
      expect(
        ledger.skus["starter-maitre-hokage"]!.guaranteedPrints?.find(
          (row) => row.printKey === "naruto:s1-ni0047",
        ),
      ).toEqual({ printKey: "naruto:s1-ni0047", qty: 1 });
      expect(
        ledger.skus["starter-pays-du-vent"]!.guaranteedPrints?.filter(
          (row) => row.finish === "holo",
        ),
      ).toEqual([
        { printKey: "naruto:s1-ni0001", qty: 1, finish: "holo" },
        { printKey: "naruto:s1-ni0008", qty: 1, finish: "holo" },
      ]);
      expect(
        ledger.skus["starter-sceller-le-malefice"]!.guaranteedPrints?.filter(
          (row) => row.finish === "holo",
        ),
      ).toEqual([
        { printKey: "naruto:s2-ni0109", qty: 1, finish: "holo" },
        { printKey: "naruto:s2-te0062", qty: 1, finish: "holo" },
      ]);
      expect(
        ledger.skus["starter-detruire-konoha"]!.guaranteedPrints?.filter(
          (row) => row.finish === "holo",
        ),
      ).toEqual([
        { printKey: "naruto:s2-ni0084", qty: 1, finish: "holo" },
        { printKey: "naruto:s2-te0076", qty: 1, finish: "holo" },
      ]);
      expect(
        ledger.skus["starter-esprit-du-sable"]!.guaranteedPrints?.filter(
          (row) => row.finish === "holo",
        ),
      ).toEqual([
        { printKey: "naruto:s4-ni0145", qty: 1, finish: "holo" },
        { printKey: "naruto:s4-ni0177", qty: 1, finish: "holo" },
      ]);
      expect(ledger.skus["starter-esprit-du-sable"]!.guaranteedPrints).toEqual([
        { printKey: "naruto:s4-ni0009", qty: 2 },
        { printKey: "naruto:s4-ni0010", qty: 1 },
        { printKey: "naruto:s4-ni0038", qty: 1 },
        { printKey: "naruto:s4-ni0079", qty: 1 },
        { printKey: "naruto:s4-ni0080", qty: 1 },
        { printKey: "naruto:s4-ni0081", qty: 1 },
        { printKey: "naruto:s4-ni0114", qty: 1 },
        { printKey: "naruto:s4-ni0145", qty: 1, finish: "holo" },
        { printKey: "naruto:s4-ni0169", qty: 1 },
        { printKey: "naruto:s4-ni0170", qty: 2 },
        { printKey: "naruto:s4-ni0171", qty: 1 },
        { printKey: "naruto:s4-ni0177", qty: 1, finish: "holo" },
        { printKey: "naruto:s4-ni0178", qty: 2 },
        { printKey: "naruto:s4-ni0179", qty: 2 },
        { printKey: "naruto:s4-ni0180", qty: 2 },
        { printKey: "naruto:s4-ta0160", qty: 2 },
        { printKey: "naruto:s4-ta0161", qty: 2 },
        { printKey: "naruto:s4-ta0162", qty: 2 },
        { printKey: "naruto:s4-ta0164", qty: 2 },
        { printKey: "naruto:s4-ta0165", qty: 2 },
        { printKey: "naruto:s4-te0138", qty: 2 },
        { printKey: "naruto:s4-te0155", qty: 1 },
        { printKey: "naruto:s4-te0166", qty: 2 },
        { printKey: "naruto:s4-te0167", qty: 2 },
        { printKey: "naruto:s4-te0168", qty: 1 },
        { printKey: "naruto:s4-te0188", qty: 2 },
      ]);
      expect(
        ledger.skus["starter-invocation"]!.guaranteedPrints?.filter(
          (row) => row.finish === "holo",
        ),
      ).toEqual([
        { printKey: "naruto:s4-ni0176", qty: 1, finish: "holo" },
        { printKey: "naruto:s4-ni0204", qty: 1, finish: "holo" },
      ]);
      expect(ledger.skus["starter-invocation"]!.guaranteedPrints).toEqual([
        { printKey: "naruto:s4-ni0027", qty: 1 },
        { printKey: "naruto:s4-ni0028", qty: 2 },
        { printKey: "naruto:s4-ni0049", qty: 1 },
        { printKey: "naruto:s4-ni0050", qty: 1 },
        { printKey: "naruto:s4-ni0099", qty: 1 },
        { printKey: "naruto:s4-ni0127", qty: 1 },
        { printKey: "naruto:s4-ni0156", qty: 2 },
        { printKey: "naruto:s4-ni0157", qty: 1 },
        { printKey: "naruto:s4-ni0165", qty: 1 },
        { printKey: "naruto:s4-ni0173", qty: 2 },
        { printKey: "naruto:s4-ni0174", qty: 2 },
        { printKey: "naruto:s4-ni0175", qty: 2 },
        { printKey: "naruto:s4-ni0176", qty: 1, finish: "holo" },
        { printKey: "naruto:s4-ni0198", qty: 1 },
        { printKey: "naruto:s4-ni0204", qty: 1, finish: "holo" },
        { printKey: "naruto:s4-ta0118", qty: 2 },
        { printKey: "naruto:s4-ta0152", qty: 2 },
        { printKey: "naruto:s4-ta0154", qty: 2 },
        { printKey: "naruto:s4-ta0155", qty: 2 },
        { printKey: "naruto:s4-ta0156", qty: 2 },
        { printKey: "naruto:s4-te0145", qty: 2 },
        { printKey: "naruto:s4-te0146", qty: 2 },
        { printKey: "naruto:s4-te0163", qty: 2 },
        { printKey: "naruto:s4-te0164", qty: 1 },
        { printKey: "naruto:s4-te0165", qty: 1 },
        { printKey: "naruto:s4-te0169", qty: 2 },
      ]);
      expect(
        ledger.skus["starter-apprentissage"]!.guaranteedPrints?.find(
          (row) => row.printKey === "naruto:s3-ta0116",
        ),
      ).toEqual({ printKey: "naruto:s3-ta0116", qty: 2 });
      expect(
        ledger.skus["starter-apprentissage"]!.guaranteedPrints?.find(
          (row) => row.printKey === "naruto:s3-te0113",
        ),
      ).toEqual({ printKey: "naruto:s3-te0113", qty: 1 });
      expect(
        ledger.skus["starter-apprentissage"]!.guaranteedPrints?.filter(
          (row) => row.finish === "holo",
        ),
      ).toEqual([
        { printKey: "naruto:s3-ni0115", qty: 1, finish: "holo" },
        { printKey: "naruto:s3-ni0127", qty: 1, finish: "holo" },
      ]);
      expect(
        ledger.skus["starter-puissances-cachees"]!.guaranteedPrints?.filter(
          (row) => row.finish === "holo",
        ),
      ).toEqual([
        { printKey: "naruto:s3-ni0117", qty: 1, finish: "holo" },
        { printKey: "naruto:s3-te0144", qty: 1, finish: "holo" },
      ]);
      const tin = ledger.skus["tin-box"]!;
      expect(tin.guaranteedPrintKeys).not.toContain("naruto:s4-ni0001");
      expect(tin.guaranteedPrintKeys).toEqual([...inv, "naruto:promo-pr0016"]);
    });

    it("wires US 10×24 for s24/s28 EN SKUs and EU 8×2 + PR-096 for FR duopack", () => {
      const ledger = JSON.parse(
        fs.readFileSync(ledgerPath, "utf8"),
      ) as CuratedSealedContentsFile;
      expect(ledger.skus["booster-s24-en"]).toMatchObject({
        cardsPerPack: 10,
        packsContained: 1,
      });
      expect(ledger.skus["booster-s24"]).toMatchObject({
        cardsPerPack: 8,
        packsContained: 1,
      });
      expect(ledger.skus["booster-s24"]?.notes).toMatch(/ToyWiz|fallback/i);
      expect(ledger.skus["booster-s14"]).toMatchObject({
        cardsPerPack: 10,
        packsContained: 1,
      });
      expect(ledger.skus["booster-s14"]?.notes).toContain("045557235826");
      expect(ledger.skus["booster-s28-en"]).toMatchObject({
        cardsPerPack: 10,
        packsContained: 1,
      });
      expect(ledger.skus["booster-s28-en"]?.notes).toContain("045557236489");
      expect(ledger.skus["booster-s28-en"]?.notes).toContain("SINGAPORE");
      expect(ledger.skus["display-s24"]).toMatchObject({
        cardsPerPack: 10,
        packsContained: 24,
      });
      expect(ledger.skus["display-s24-fr"]).toMatchObject({
        cardsPerPack: 8,
        packsContained: 24,
      });
      expect(ledger.skus["display-s28"]).toMatchObject({
        cardsPerPack: 10,
        packsContained: 24,
      });
      expect(ledger.skus["display-s28-fr"]).toMatchObject({
        cardsPerPack: 8,
        packsContained: 24,
      });
      expect(ledger.skus["duopack-s24"]).toMatchObject({
        cardsPerPack: 8,
        packsContained: 2,
        declaredCardCount: 17,
        behavior: "mixed_bundle",
        randomPoolScope: "none",
        contentsKnown: true,
        guaranteedPrintKeys: ["naruto:s24-j0895"],
        guaranteedProducts: [{ slug: "booster-s24", qty: 2 }],
      });
      expect(ledger.skus["duopack-s24"]?.notes).toContain("3391891963138");
      expect(ledger.skus["duopack-s24-organisation-pacifique"]).toMatchObject({
        randomPoolScope: "none",
        guaranteedPrintKeys: ["naruto:s24-m0873"],
        guaranteedProducts: [{ slug: "booster-s24", qty: 2 }],
      });
      expect(ledger.skus["duopack-s24-loup-bicephale"]).toMatchObject({
        cardsPerPack: 8,
        packsContained: 2,
        declaredCardCount: 17,
        randomPoolScope: "none",
        guaranteedPrintKeys: ["naruto:s24-n1379"],
        guaranteedProducts: [{ slug: "booster-s24", qty: 2 }],
      });
      expect(ledger.skus["duopack-s28"]).toMatchObject({
        cardsPerPack: 8,
        packsContained: 2,
        declaredCardCount: 17,
        behavior: "mixed_bundle",
        randomPoolScope: "none",
        contentsKnown: true,
        guaranteedPrintKeys: ["naruto:promo-pr0096"],
        guaranteedProducts: [{ slug: "booster-s28", qty: 2 }],
      });
      expect(ledger.skus["duopack-s28"]?.notes).toContain("3391891970488");
      expect(ledger.skus["duopack-s28"]?.notes).toContain("7 + 1");
      expect(ledger.skus["booster-s28"]).toMatchObject({
        cardsPerPack: 8,
        packsContained: 1,
      });
      expect(ledger.skus["booster-s28"]?.notes).toContain("3391891969925");
      expect(ledger.skus["booster-s3-es"]).toMatchObject({
        cardsPerPack: 8,
        packsContained: 1,
      });
      expect(ledger.skus["booster-s3-es"]?.notes).toContain("3296580931149");
      expect(ledger.skus["booster-s3-es"]?.notes).toContain("93114");
      expect(ledger.skus["booster-tp3"]).toMatchObject({
        cardsPerPack: 10,
        packsContained: 1,
      });
      expect(ledger.skus["booster-tp3"]?.notes).toContain("045557236182");
      expect(ledger.skus["booster-s5-en"]).toMatchObject({
        cardsPerPack: 9,
        packsContained: 1,
      });
      expect(ledger.skus["booster-s5-en"]?.notes).toContain("045557145996");
      expect(ledger.skus["booster-s5-en"]?.notes).toContain("10 cartas");
      expect(ledger.skus["booster-s6-it"]).toMatchObject({
        cardsPerPack: 8,
        packsContained: 1,
      });
      expect(ledger.skus["booster-s7-it"]).toMatchObject({
        cardsPerPack: 8,
        packsContained: 1,
      });
      expect(ledger.skus["display-s7-it"]).toBeUndefined();
      expect(ledger.skus["booster-s8-it"]).toMatchObject({
        cardsPerPack: 8,
        packsContained: 1,
      });
      expect(
        ledger.skus["starter-il-fascino-del-male"]?.declaredCardCount,
      ).toBe(40);
      expect(ledger.skus["starter-tradimento"]?.declaredCardCount).toBe(40);
      expect(ledger.skus["starter-lealta"]?.declaredCardCount).toBe(40);
      expect(ledger.skus["tin-box"]).toMatchObject({
        cardsPerPack: 8,
        packsContained: 2,
        packsBySet: { s1: 1, s2: 1 },
        guaranteeSets: ["s4", "promo"],
        declaredCardCount: 57,
        behavior: "mixed_bundle",
        randomPoolScope: "none",
        contentsKnown: true,
      });
      expect(ledger.skus["tin-box-hobby"]).toMatchObject({
        cardsPerPack: 8,
        packsContained: 5,
        packsBySet: { s1: 1, s2: 1, s3: 1, s4: 1, s5: 1 },
        guaranteeSets: ["promo"],
        declaredCardCount: 42,
        behavior: "mixed_bundle",
        randomPoolScope: "none",
        contentsKnown: true,
      });
      expect(ledger.skus["pack-decouverte"]).toMatchObject({
        declaredCardCount: 96,
        behavior: "mixed_bundle",
        randomPoolScope: "none",
        contentsKnown: true,
        cardsPerPack: 8,
        packsContained: 2,
        packsBySet: { s1: 2 },
      });
      expect(ledger.skus["pack-decouverte"]?.guaranteedProducts).toEqual([
        { slug: "starter-pays-du-vent", qty: 1 },
        { slug: "starter-maitre-hokage", qty: 1 },
        { slug: "booster-s1", qty: 2 },
      ]);
      expect(
        ledger.skus["pack-decouverte"]?.guaranteedPrints?.length,
      ).toBeGreaterThan(70);
      expect(ledger.skus["pack-decouverte"]?.notes).toMatch(
        /guaranteedProducts/i,
      );
      expect(ledger.skus["tin-box"]?.guaranteedProducts).toEqual([
        { slug: "starter-invocation", qty: 1 },
        { slug: "booster-s1", qty: 1 },
        { slug: "booster-s2", qty: 1 },
      ]);
      expect(ledger.skus["tin-box-hobby"]?.guaranteedProducts).toEqual([
        { slug: "booster-s1", qty: 1 },
        { slug: "booster-s2", qty: 1 },
        { slug: "booster-s3", qty: 1 },
        { slug: "booster-s4", qty: 1 },
        { slug: "booster-s5", qty: 1 },
      ]);
      expect(ledger.skus["tin-box"]?.guaranteedPrintKeys).toContain(
        "naruto:s4-ni0156",
      );
      expect(ledger.skus["tin-box"]?.guaranteedPrintKeys).not.toContain(
        "naruto:s4-ni0001",
      );
      expect(ledger.skus["tin-box"]?.guaranteedPrintKeys).not.toContain(
        "naruto:promo-pr0011",
      );
      expect(ledger.skus["tin-box"]?.guaranteedPrintKeys).toContain(
        "naruto:promo-pr0016",
      );
      expect(ledger.skus["tin-box-hobby"]?.guaranteedPrintKeys).toEqual([
        "naruto:promo-pr0011",
        "naruto:promo-pr0016",
      ]);
      expect(ledger.skus["kana-dvd-naruto-vol3"]).toMatchObject({
        behavior: "random_pack",
        randomPoolScope: "set",
        cardsPerPack: 1,
        declaredCardCount: 1,
        contentsKnown: true,
        guaranteedPrintKeys: [],
      });
      expect(ledger.skus["kana-dvd-naruto-vol4"]).toMatchObject({
        behavior: "random_pack",
        randomPoolScope: "set",
        cardsPerPack: 1,
        declaredCardCount: 1,
        contentsKnown: true,
        guaranteedPrintKeys: [],
      });
      expect(ledger.skus["kana-dvd-naruto-vol8"]).toMatchObject({
        behavior: "random_pack",
        randomPoolScope: "set",
        cardsPerPack: 2,
        declaredCardCount: 2,
        contentsKnown: true,
        guaranteedPrintKeys: [],
      });
      expect(ledger.skus["kana-dvd-naruto-vol15"]).toMatchObject({
        behavior: "random_pack",
        randomPoolScope: "listed",
        declaredCardCount: 1,
        cardsPerPack: 1,
        packsContained: 1,
        contentsKnown: true,
        guaranteedPrintKeys: [],
      });
      expect(ledger.skus["kana-dvd-naruto-vol15"]?.randomPoolPrintKeys).toEqual(
        [
          "naruto:s6-ta0221",
          "naruto:s6-ni0236",
          "naruto:s6-ni0253",
          "naruto:s6-ni0252",
          "naruto:s6-ni0232",
          "naruto:s6-ta0226",
        ],
      );
      expect(
        ledger.skus["kana-dvd-shippuden-vol21"]?.guaranteedPrintKeys,
      ).toEqual(["naruto:promo-pr0100"]);
      expect(ledger.skus["xbox360-uns3"]?.guaranteedPrintKeys).toEqual([
        "naruto:promo-pr0095",
      ]);
      expect(ledger.skus["tin-unbound-power-naruto"]).toMatchObject({
        behavior: "mixed_bundle",
        contentsKnown: false,
        guaranteedPrintKeys: [],
      });
      expect(ledger.skus["tin-guardian-kakashi"]).toMatchObject({
        behavior: "mixed_bundle",
        cardsPerPack: 10,
        packsContained: 4,
        packsBySet: { s8: 1, s11: 2, s12: 1 },
        contentsKnown: false,
      });
      expect(ledger.skus["tin-ultimate-ninja-way-gaara"]).toMatchObject({
        behavior: "mixed_bundle",
        cardsPerPack: 10,
        packsContained: 5,
        packsBySet: { s4: 2, s5: 2, s6: 1 },
        contentsKnown: false,
      });
      expect(ledger.skus["tin-ultimate-battle-sasori"]).toMatchObject({
        behavior: "mixed_bundle",
        cardsPerPack: 10,
        packsContained: 4,
        packsBySet: { s19: 2, s20: 2 },
        contentsKnown: false,
      });
      expect(ledger.skus["kana-manga-pack-1-2-3"]).toMatchObject({
        behavior: "random_pack",
        randomPoolScope: "listed",
        declaredCardCount: 1,
        cardsPerPack: 1,
        packsContained: 1,
        contentsKnown: true,
      });
      expect(ledger.skus["kana-manga-pack-1-2-3"]?.randomPoolPrintKeys).toEqual(
        [
          "naruto:s1-ni0025-prerelease",
          "naruto:s1-ni0019-prerelease",
          "naruto:s1-ni0047-prerelease",
          "naruto:s1-ni0027-prerelease",
          "naruto:s1-ta0005-prerelease",
          "naruto:s1-ta0004-prerelease",
          "naruto:s1-te0015-prerelease",
          "naruto:s1-te0007-prerelease",
          "naruto:s1-te0003-prerelease",
          "naruto:s1-te0036-prerelease",
        ],
      );
      expect(ledger.skus["booster-vol1-jp"]).toMatchObject({
        cardsPerPack: 10,
        packsContained: 1,
      });
    });
  });
}

// —— volumeOfficialProducts ——
{
  describe("volumeNumber", () => {
    it("lit le volume en kanji, unités et dizaines", () => {
      expect(
        volumeNumber("NARUTO CARD GAME　巻ノ四 「～死の森の試験！～ 編」"),
      ).toBe(4);
      expect(volumeNumber("巻ノ十二 ブースターパック")).toBe(12);
      expect(volumeNumber("巻ノ十七 自販機ブースター")).toBe(17);
    });

    it("ignore un titre sans volume", () => {
      expect(volumeNumber("疾風伝 カードゲーム 第五幕")).toBeNull();
    });
  });

  describe("volumeProductFormat", () => {
    /*
      `自販機ブースター` contient le mot `ブースター` : le distributeur doit être
      reconnu avant, sinon il passe pour un sachet ordinaire.
    */
    it("distingue distributeur et starter, et ignore le sachet", () => {
      expect(volumeProductFormat("巻ノ十七 自販機ブースター")).toBe("vending");
      expect(volumeProductFormat("巻ノ十六 構築済みスターターセット")).toBe(
        "starter",
      );
      expect(volumeProductFormat("巻ノ十七 ブースターパック")).toBeNull();
    });
  });

  describe("starterBook", () => {
    it("reconnaît les trois livres que Bandai publie", () => {
      expect(starterBook("巻ノ十六 構築済みスターターセット「豪雷の書」")).toBe(
        "豪雷の書",
      );
      expect(starterBook("巻ノ十二 構築済みスターターBOX「呪印の書」")).toBe(
        "呪印の書",
      );
      expect(starterBook("巻ノ十二 構築済みスターターBOX「木ノ葉の書」")).toBe(
        "木ノ葉の書",
      );
    });
  });

  describe("volumeOfficialProducts", () => {
    const rows = volumeOfficialProducts();

    /*
      La ligne des dix-sept volumes n'était cataloguée que par ses boosters, alors
      que le 疾風伝 l'était par tous ses formats — une incohérence de ma part.
      Chaque format a son JAN, donc son SKU.
    */
    it("rend les distributeurs et les starters, jamais les boosters", () => {
      expect(rows.filter((r) => r.format === "vending")).toHaveLength(3);
      expect(rows.filter((r) => r.format === "starter")).toHaveLength(3);
      expect(rows.some((r) => r.slug.startsWith("booster-"))).toBe(false);
    });

    it("distingue les deux starters d'un même volume par leur livre", () => {
      // Le douzième en a deux : 木ノ葉の書 et 呪印の書.
      const vol12 = rows.filter(
        (r) => r.setCode === "maki12" && r.format === "starter",
      );
      expect(vol12.map((r) => r.slug).sort()).toEqual([
        "starter-jyuin-vol12-jp",
        "starter-konoha-vol12-jp",
      ]);
    });

    it("range les volumes sous maki, jamais maku", () => {
      // `maku` est le code des 幕 du 疾風伝 : les confondre mêlerait deux lignes.
      expect(rows.every((r) => r.setCode.startsWith("maki"))).toBe(true);
      expect(new Set(rows.map((r) => r.slug)).size).toBe(rows.length);
    });
  });
}

// —— tinBoxPromos ——
{
  const roots: string[] = [];

  function tmpPack(): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "naruto-move-"));
    roots.push(root);
    return root;
  }

  afterEach(() => {
    for (const root of roots.splice(0)) {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  describe("mapSiteMedThumbsOntoAssets", () => {
    it("moves used med into cards/thumb.jpg and clears staging", () => {
      const root = tmpPack();
      const medDir = path.join(
        root,
        "staging",
        "carddass-fr",
        "images",
        "cartes",
        "cartes_med",
      );
      const cardDir = path.join(root, "cards", "fr", "s1", "ni0001");
      fs.mkdirSync(medDir, { recursive: true });
      fs.mkdirSync(cardDir, { recursive: true });
      fs.writeFileSync(path.join(cardDir, "art.jpg"), "art");
      fs.writeFileSync(path.join(medDir, "NINJA-001_med.jpg"), "med-bytes");
      fs.writeFileSync(path.join(medDir, "ORPHAN-999_med.jpg"), "orphan");

      const prints: NarutoPrintRow[] = [
        {
          printKey: "naruto:s1-ni0001",
          setCode: "s1",
          number: "ni001",
          cardType: "ni",
        },
      ];
      const assets: NarutoAssetRow[] = [
        { printKey: "naruto:s1-ni0001", lang: "fr", art: "art.jpg" },
      ];

      const mapped = mapSiteMedThumbsOntoAssets(root, prints, assets);
      expect(mapped).toBe(1);
      expect(fs.readFileSync(path.join(cardDir, "thumb.jpg"), "utf8")).toBe(
        "med-bytes",
      );
      expect(fs.existsSync(path.join(medDir, "NINJA-001_med.jpg"))).toBe(false);
      expect(fs.existsSync(path.join(medDir, "ORPHAN-999_med.jpg"))).toBe(true);
    });

    it("does not copy one med onto both retail and promo for the same number", () => {
      const root = tmpPack();
      const medDir = path.join(
        root,
        "staging",
        "carddass-fr",
        "images",
        "cartes",
        "cartes_med",
      );
      const retailDir = path.join(root, "cards", "fr", "s2", "ni0095");
      const promoDir = path.join(root, "cards", "fr", "promo", "ni0095-promo");
      fs.mkdirSync(medDir, { recursive: true });
      fs.mkdirSync(retailDir, { recursive: true });
      fs.mkdirSync(promoDir, { recursive: true });
      fs.writeFileSync(path.join(retailDir, "art.jpg"), "art");
      fs.writeFileSync(path.join(promoDir, "art.jpg"), "art");
      fs.writeFileSync(path.join(medDir, "NINJA-095_med.jpg"), "shared-med");

      const prints: NarutoPrintRow[] = [
        {
          printKey: "naruto:s2-ni0095",
          setCode: "s2",
          number: "ni095",
          cardType: "ni",
        },
        {
          printKey: "naruto:promo-ni0095",
          setCode: "promo",
          number: "ni095",
          cardType: "ni",
        },
      ];
      const assets: NarutoAssetRow[] = [
        { printKey: "naruto:s2-ni0095", lang: "fr", art: "art.jpg" },
        { printKey: "naruto:promo-ni0095", lang: "fr", art: "art.jpg" },
      ];

      expect(mapSiteMedThumbsOntoAssets(root, prints, assets)).toBe(1);
      expect(fs.readFileSync(path.join(retailDir, "thumb.jpg"), "utf8")).toBe(
        "shared-med",
      );
      expect(fs.existsSync(path.join(promoDir, "thumb.jpg"))).toBe(false);
      expect(fs.existsSync(path.join(medDir, "NINJA-095_med.jpg"))).toBe(false);
    });

    it("clears staging without rewriting when thumb.jpg already exists", () => {
      const root = tmpPack();
      const medDir = path.join(
        root,
        "staging",
        "carddass-fr",
        "images",
        "cartes",
        "cartes_med",
      );
      const cardDir = path.join(root, "cards", "fr", "s1", "ni0001");
      fs.mkdirSync(medDir, { recursive: true });
      fs.mkdirSync(cardDir, { recursive: true });
      fs.writeFileSync(path.join(cardDir, "thumb.jpg"), "existing-thumb");
      fs.writeFileSync(path.join(medDir, "NINJA-001_med.jpg"), "med-bytes");

      const prints: NarutoPrintRow[] = [
        {
          printKey: "naruto:s1-ni0001",
          setCode: "s1",
          number: "ni001",
          cardType: "ni",
        },
      ];
      const assets: NarutoAssetRow[] = [
        { printKey: "naruto:s1-ni0001", lang: "fr", art: "art.jpg" },
      ];

      expect(mapSiteMedThumbsOntoAssets(root, prints, assets)).toBe(1);
      expect(fs.readFileSync(path.join(cardDir, "thumb.jpg"), "utf8")).toBe(
        "existing-thumb",
      );
      expect(fs.existsSync(path.join(medDir, "NINJA-001_med.jpg"))).toBe(false);
    });
  });

  describe("collectorNumbersWithThumb / installedTinStagingPaths", () => {
    it("lists numbers that already have thumb.jpg", () => {
      const root = tmpPack();
      const cardDir = path.join(root, "cards", "fr", "s2", "ta091");
      fs.mkdirSync(cardDir, { recursive: true });
      fs.writeFileSync(path.join(cardDir, "thumb.jpg"), MEASURABLE_IMAGE);
      expect([...collectorNumbersWithThumb(root)]).toEqual(["ta091"]);
    });

    it("lists tin staging paths once promo art is installed", () => {
      const root = tmpPack();
      const art = path.join(root, "cards", "fr", "promo", "pr0011", "art.jpg");
      fs.mkdirSync(path.dirname(art), { recursive: true });
      fs.writeFileSync(art, "oro");
      const paths = installedTinStagingPaths(root);
      expect(paths.has("images/cartes/promo/promo-tin-box-oro.jpg")).toBe(true);
      expect(paths.has("images/cartes/promo/orochimaru_promo.jpg")).toBe(true);
    });
  });

  describe("materializeTinBoxPromos", () => {
    it("moves used tin faces out of staging", () => {
      const root = tmpPack();
      const staging = path.join(root, "staging", "carddass-fr");
      const artRel = "images/cartes/promo/promo-tin-box-oro.jpg";
      const thumbRel = "images/cartes/promo/orochimaru_promo.jpg";
      const aliasRel = "images/packshots/carte-promo-tb-N2.jpg";
      for (const rel of [artRel, thumbRel, aliasRel]) {
        const abs = path.join(staging, rel);
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, rel);
      }
      // Only wire PR-11 sources; PR-16 missing → not installed.
      const art16 = path.join(
        staging,
        "images/cartes/promo/promo-tin-box-naruto.jpg",
      );
      fs.mkdirSync(path.dirname(art16), { recursive: true });
      fs.writeFileSync(art16, "pr016-art");
      fs.writeFileSync(
        path.join(staging, "images/packshots/carte-promo-tb-N1.jpg"),
        MEASURABLE_IMAGE,
      );

      const { installed } = materializeTinBoxPromos(root);
      expect(installed).toEqual(["pr011", "pr016"]);
      expect(
        fs.existsSync(
          path.join(root, "cards/fr/promo/pr0011/art.carddass.jpg"),
        ),
      ).toBe(true);
      expect(fs.existsSync(path.join(staging, artRel))).toBe(false);
      expect(fs.existsSync(path.join(staging, thumbRel))).toBe(false);
      // Unused alias stays for inspection.
      expect(fs.existsSync(path.join(staging, aliasRel))).toBe(true);
    });
  });
}

// —— starterBoxAccessories ——
{
  describe("Carddass FR starter box accessories", () => {
    it("attests S1–S2 box extras without making the 40 cards known", () => {
      const sku = starterBoxAccessories("s1");
      expect(sku).toEqual({
        cardCount: 40,
        livretDeJeu: "per-starter",
        plateauDeJeu: "per-starter",
        jetons: 6,
        jetonNarutoAmongTokens: true,
        livretCartesACollectionner: "per-series",
      });
      expect(starterBoxAccessories("s2")?.livretCartesACollectionner).toBe(
        "per-series",
      );
      expect(starterBoxAccessories("s3")).toBeNull();
      expect(starterBoxAccessories("s5")).toBeNull();
    });

    it("keeps the seller's missing Technique / tokens as that copy, not the SKU", () => {
      const ledger = starterBoxAccessoriesLedger();
      expect(ledger.sku.jetons).toBe(6);
      expect(ledger.sku.livretCollectionCoversBothStarters).toBe(true);
      const konoha = ledger.thisCopy.find(
        (row) => row.slug === "starter-detruire-konoha",
      );
      expect(konoha?.cards).toBe("incomplete");
      expect(konoha?.cardsNote).toMatch(/that copy, not the SKU/);
      expect(ledger.sku.cardCount).toBe(40);
    });
  });
}
