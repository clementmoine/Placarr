import { afterEach, describe, expect, it, vi } from "vitest";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { createLocalPrintsIndex } from "@/providers/shared/cardCatalogue/localPrintsIndex";
import { packCardsDir } from "@/lib/packPaths";
import { loadSealedProductsIndex } from "@/providers/shared/sealedProducts/persistProductsIndex";
import {
  colekaUltraFaceUrl,
  colekaUltraThumbCorroborates,
  colekaUltraThumbIsPlaceholder,
  colekaUltraTitleCorroborates,
  parseColekaUltraListing,
  parseColekaUltraRef,
} from "../parse/coleka";
import { NARUTO_ULTRA_PACK_ID } from "../pack";
import {
  animeCollectionFaceUrl,
  animeCollectionUltraFacesContentHash,
  colekaUltraFacesContentHash,
  ingestColekaAlbum,
  installAnimeCollectionFaces,
  installColekaUltraFaces,
  parseAnimeCollectionUltraFaces,
  readAnimeCollectionFacesLedger,
  readColekaAlbumLedger,
} from "./faces";
import {
  catalogArtefactIsFresh,
  emptyCatalogIngestLedger,
} from "@/providers/shared/catalogIngestLedger";

// —— animecollectionFaces ——
{
  /**
   * AnimeCollection Ultra Challenge faces — parse + install (no live download).
   */

  const roots: string[] = [];
  afterEach(() => {
    for (const root of roots.splice(0)) {
      rmSync(root, { recursive: true, force: true });
    }
    vi.unstubAllEnvs();
  });

  function tmpDataRoot(): string {
    const root = mkdtempSync(path.join(os.tmpdir(), "ac-ultra-"));
    roots.push(root);
    vi.stubEnv("PLACARR_DATA_DIR", root);
    return root;
  }

  // Les <td> vivent dans une <table> : hors table, le parseur HTML5 les jette.
  const FIXTURE = `<table><tr>
  <td class="bloc_carte"><a name="c9771"></a>
  <div class="bc_cadre" style="padding-bottom:1px;">
  	<div class="bc_cadre_numero" title="Normal" style="background:transparent url(images/titres_cartes/orange.jpg) repeat-x;"><div class="bc_texte_numero">01</div></div>
  	<div class="bc_cadre_carte"><img id="img_9771" src="cartes/113/254/h100_9771_carte.jpg" /></div>
  </div>
  </td>
  <td class="bloc_carte"><a name="c9772"></a>
  <div class="bc_cadre" style="padding-bottom:1px;">
  	<div class="bc_cadre_numero" title="Normal"><div class="bc_texte_numero">02</div></div>
  	<div class="bc_cadre_carte"><img id="img_9772" src="cartes/113/254/h100_9772_carte.jpg" /></div>
  </div>
  </td>
  <td class="bloc_carte"><a name="c9877"></a>
  <div class="bc_cadre" style="padding-bottom:1px;">
  	<div class="bc_cadre_numero" title="Checklist"><div class="bc_texte_numero">Checklist </div></div>
  	<div class="bc_cadre_carte"><img id="img_9877" src="cartes/113/254/h100_9877_carte.jpg" /></div>
  </div>
  </td>
  </tr></table>`;

  describe("parseAnimeCollectionUltraFaces", () => {
    it("mappe le numéro imprimé à l’acId et ignore la checklist", () => {
      expect(parseAnimeCollectionUltraFaces(FIXTURE)).toEqual([
        { printed: "1", number: "0001", acId: "9771" },
        { printed: "2", number: "0002", acId: "9772" },
      ]);
    });

    it("prend l’image du bloc de la carte, pas celle du suivant", () => {
      const html = `<table><tr>
        <td class="bloc_carte"><div class="bc_cadre">
          <div class="bc_cadre_numero" title="Normal"><div class="bc_texte_numero">05</div></div>
          <div class="bc_cadre_carte"></div></div></td>
        <td class="bloc_carte"><div class="bc_cadre">
          <div class="bc_cadre_numero" title="Normal"><div class="bc_texte_numero">06</div></div>
          <div class="bc_cadre_carte"><img src="cartes/113/254/h100_9776_carte.jpg" /></div></div></td>
      </tr></table>`;
      expect(parseAnimeCollectionUltraFaces(html)).toEqual([
        { printed: "6", number: "0006", acId: "9776" },
      ]);
    });
  });

  describe("ledger AnimeCollection faces", () => {
    it("porte les cent cartes, alignées sur la checklist laststicker", () => {
      const ledger = readAnimeCollectionFacesLedger();
      expect(ledger.sourceId).toBe("animecollection");
      expect(ledger.faces).toHaveLength(100);
      expect(ledger.faces[0]).toEqual({
        printed: "1",
        number: "0001",
        acId: "9771",
      });
      expect(ledger.faces[96]).toMatchObject({
        printed: "97",
        number: "0097",
        acId: "9880",
      });
      expect(ledger.faces[99]).toEqual({
        printed: "100",
        number: "0100",
        acId: "9876",
      });
      expect(animeCollectionFaceUrl(ledger, "9771")).toBe(
        "http://www.animecollection.fr/cartes/113/254/h400_9771_carte.jpg",
      );
    });
  });

  describe("installAnimeCollectionFaces", () => {
    it("pose art.animecollection.jpg sous cards/fr/uc/{number}/", () => {
      tmpDataRoot();
      const staging = mkdtempSync(path.join(os.tmpdir(), "ac-stage-"));
      roots.push(staging);
      writeFileSync(path.join(staging, "0001.jpg"), Buffer.from("fake-jpeg-1"));
      writeFileSync(path.join(staging, "0002.jpg"), Buffer.from("fake-jpeg-2"));

      const index = createLocalPrintsIndex(NARUTO_ULTRA_PACK_ID);
      index.writePrints([
        {
          printKey: "naruto:uc-0001",
          setCode: "uc",
          number: "0001",
          cardType: "uc",
          titles: [{ lang: "fr", fullName: "Naruto" }],
        },
        {
          printKey: "naruto:uc-0002",
          setCode: "uc",
          number: "0002",
          cardType: "uc",
          titles: [{ lang: "fr", fullName: "Naruto" }],
        },
      ]);

      const report = installAnimeCollectionFaces(index, {
        stagingDir: staging,
      });
      expect(report.faces).toBe(2);
      expect(report.missing).toHaveLength(98);

      const art1 = path.join(
        packCardsDir(NARUTO_ULTRA_PACK_ID),
        "fr",
        "uc",
        "0001",
        "art.animecollection.jpg",
      );
      expect(existsSync(art1)).toBe(true);
      expect(readFileSync(art1, "utf8")).toBe("fake-jpeg-1");
      expect(index.lookupRow("naruto:uc-0001")?.art).toBe(
        "art.animecollection.jpg",
      );
    });
  });
}

// —— colekaUltraFaces ——
{
  /**
   * Coleka Ultra Challenge — parse + install (Flare listing mocked via staging).
   */

  const roots: string[] = [];
  afterEach(() => {
    for (const root of roots.splice(0)) {
      rmSync(root, { recursive: true, force: true });
    }
    vi.unstubAllEnvs();
  });

  function tmpDataRoot(): string {
    const root = mkdtempSync(path.join(os.tmpdir(), "coleka-ultra-"));
    roots.push(root);
    vi.stubEnv("PLACARR_DATA_DIR", root);
    return root;
  }

  function item(opts: {
    ref: string;
    title: string;
    thumb: string;
    href?: string;
  }): string {
    return `<a class="lib_has_2_lines" href="${opts.href ?? "/en/x"}">
      <img src="${opts.thumb}">
      <h3 class="product-title">${opts.title}</h3>
      <span class="ref"> Ref. ${opts.ref} </span>
    </a>`;
  }

  const FIXTURE = `
  <ul>
  ${item({
    ref: "001",
    title: "Carte n°1",
    thumb:
      "https://thumbs.coleka.com/media/item/202105/07/naruto-ultra-challenge-carte-n-1-001_250x250.webp",
  })}
  ${item({
    ref: "100",
    title: "Carte n°100",
    thumb:
      "https://thumbs.coleka.com/media/item/202103/24/naruto-ultra-challenge-panini-naruto-ultra-challenge-100-100_250x250.webp",
  })}
  ${item({
    ref: "099",
    title: "Carte n°99",
    thumb:
      "https://thumbs.coleka.com/media/item/202105/07/naruto-ultra-challenge-carte-n-99-099_250x250.webp",
  })}
  ${item({
    ref: "050",
    title: "Mismatch",
    thumb:
      "https://thumbs.coleka.com/media/item/202105/07/naruto-ultra-challenge-carte-n-99-099_250x250.webp",
  })}
  ${item({
    ref: "005",
    title: "Carte n°5",
    thumb:
      "https://thumbs.coleka.com/media/item/202103/23/cartes-panini-naruto-sakura_250x250.webp",
  })}
  ${item({
    ref: "001",
    title: "Album",
    thumb:
      "https://thumbs.coleka.com/media/item/202103/24/naruto-ultra-challenge-new-item_250x250.webp",
  })}
  </ul>
  `;

  describe("parseColekaUltra", () => {
    it("mappe Ref. + fichier ou titre, refuse gabarit 100 et mismatch, ignore l’album", () => {
      expect(parseColekaUltraRef("001")).toEqual({
        printed: "1",
        number: "0001",
      });
      expect(parseColekaUltraRef("101")).toBeNull();
      expect(
        colekaUltraThumbCorroborates(
          "https://thumbs.coleka.com/x/naruto-ultra-challenge-carte-n-1-001_250x250.webp",
          "1",
        ),
      ).toBe(true);
      expect(colekaUltraTitleCorroborates("Carte n°5", "5")).toBe(true);
      expect(
        colekaUltraThumbIsPlaceholder(
          "https://thumbs.coleka.com/media/item/202103/24/naruto-ultra-challenge-panini-naruto-ultra-challenge-100-100_250x250.webp",
        ),
      ).toBe(true);
      expect(
        colekaUltraFaceUrl(
          "https://thumbs.coleka.com/x/naruto-ultra-challenge-carte-n-1-001_250x250.webp",
        ),
      ).toBe(
        "https://thumbs.coleka.com/x/naruto-ultra-challenge-carte-n-1-001.webp",
      );

      const parsed = parseColekaUltraListing(FIXTURE);
      expect(parsed.cards.map((c) => c.number)).toEqual([
        "0001",
        "0005",
        "0099",
      ]);
      expect(parsed.rejected.some((r) => /gabarit/i.test(r.reason))).toBe(true);
      expect(parsed.rejected.some((r) => r.name === "Mismatch")).toBe(true);
      expect(parsed.rejected.some((r) => /album/i.test(r.reason))).toBe(true);
    });
  });

  describe("installColekaUltraFaces", () => {
    it("pose art.coleka.webp et purge le gabarit 100 de l'index", () => {
      tmpDataRoot();
      const staging = mkdtempSync(
        path.join(os.tmpdir(), "coleka-ultra-stage-"),
      );
      roots.push(staging);
      writeFileSync(path.join(staging, "listing-0.html"), FIXTURE);
      writeFileSync(path.join(staging, "0001.webp"), Buffer.from("coleka-1"));
      writeFileSync(path.join(staging, "0099.webp"), Buffer.from("coleka-99"));

      const index = createLocalPrintsIndex(NARUTO_ULTRA_PACK_ID);
      index.writePrints([
        {
          printKey: "naruto:uc-0001",
          setCode: "uc",
          number: "0001",
          cardType: "uc",
          titles: [{ lang: "fr", fullName: "Naruto" }],
        },
        {
          printKey: "naruto:uc-0005",
          setCode: "uc",
          number: "0005",
          cardType: "uc",
          titles: [{ lang: "fr", fullName: "Sakura" }],
        },
        {
          printKey: "naruto:uc-0099",
          setCode: "uc",
          number: "0099",
          cardType: "uc",
          titles: [{ lang: "fr", fullName: "Jiraiya" }],
        },
        {
          printKey: "naruto:uc-0100",
          setCode: "uc",
          number: "0100",
          cardType: "uc",
          titles: [{ lang: "fr", fullName: "X" }],
        },
      ]);
      writeFileSync(path.join(staging, "0005.webp"), Buffer.from("coleka-5"));
      index.writeAssets([
        {
          printKey: "naruto:uc-0100",
          lang: "fr",
          art: "art.coleka.webp",
        },
      ]);

      const report = installColekaUltraFaces(index, { stagingDir: staging });
      expect(report.faces).toBe(3);
      expect(report.purgedPlaceholders).toEqual(["0100"]);
      expect(report.missing).toEqual([]);
      const art = path.join(
        packCardsDir(NARUTO_ULTRA_PACK_ID),
        "fr",
        "uc",
        "0001",
        "art.coleka.webp",
      );
      expect(existsSync(art)).toBe(true);
      expect(readFileSync(art, "utf8")).toBe("coleka-1");
      expect(index.lookupRow("naruto:uc-0001")?.art).toBe("art.coleka.webp");
      expect(index.lookupRow("naruto:uc-0100")?.art).toBeNull();
    });
  });
}

// —— colekaAlbum ——
{
  const roots: string[] = [];
  afterEach(() => {
    for (const root of roots.splice(0)) {
      rmSync(root, { recursive: true, force: true });
    }
    vi.unstubAllEnvs();
  });

  function tmpDataRoot(): string {
    const root = mkdtempSync(path.join(os.tmpdir(), "coleka-album-"));
    roots.push(root);
    vi.stubEnv("PLACARR_DATA_DIR", root);
    return root;
  }

  const TINY_WEBP = Buffer.from("RIFF....WEBP", "ascii");

  describe("Ultra Challenge Coleka album", () => {
    it("mints the album as a sealed SKU without inventing cards", () => {
      tmpDataRoot();
      const ledger = readColekaAlbumLedger();
      expect(ledger.sku.slug).toBe("collector-album");
      expect(ledger.printedUrl).toBe("www.paninigroup.com");

      const staging = mkdtempSync(path.join(os.tmpdir(), "coleka-stage-"));
      roots.push(staging);
      writeFileSync(path.join(staging, ledger.sku.file), TINY_WEBP);

      const report = ingestColekaAlbum({ stagingDir: staging });
      expect(report).toMatchObject({ written: 1, skipped: 0 });

      const index = loadSealedProductsIndex(NARUTO_ULTRA_PACK_ID);
      expect(Object.keys(index.products)).toEqual([
        "naruto/ultra-challenge::collector-album",
      ]);
      expect(
        index.products["naruto/ultra-challenge::collector-album"],
      ).toMatchObject({
        kind: "coffret",
        name: "Naruto Ultra Challenge collector's album",
        image:
          "/assets/naruto/ultra-challenge/products/collector-album/fr/face",
      });
      expect(existsSync(packCardsDir(NARUTO_ULTRA_PACK_ID))).toBe(false);
    });
  });
}

// —— dig contentHash (Sync skip after purge) ——
{
  describe("animeCollectionUltraFacesContentHash", () => {
    it("is stable and marks ledger fresh", () => {
      const a = animeCollectionUltraFacesContentHash();
      const b = animeCollectionUltraFacesContentHash();
      expect(a).toBe(b);
      expect(a).toMatch(/^[a-f0-9]{64}$/);
      const ledger = emptyCatalogIngestLedger();
      ledger.entries["faces:animecollection-ultra"] = {
        artefactId: "faces:animecollection-ultra",
        contentHash: a,
        promotedAt: "2026-01-01T00:00:00.000Z",
      };
      expect(
        catalogArtefactIsFresh(ledger, "faces:animecollection-ultra", b),
      ).toBe(true);
    });
  });

  describe("colekaUltraFacesContentHash", () => {
    it("is stable and marks ledger fresh", () => {
      const a = colekaUltraFacesContentHash();
      const b = colekaUltraFacesContentHash();
      expect(a).toBe(b);
      expect(a).toMatch(/^[a-f0-9]{64}$/);
      const ledger = emptyCatalogIngestLedger();
      ledger.entries["faces:coleka-ultra"] = {
        artefactId: "faces:coleka-ultra",
        contentHash: a,
        promotedAt: "2026-01-01T00:00:00.000Z",
      };
      expect(catalogArtefactIsFresh(ledger, "faces:coleka-ultra", b)).toBe(
        true,
      );
    });
  });
}

/*
  Coleka sert, pour une carte pas encore photographiée, la couverture de
  l'album avec le numéro en surimpression. Refusé au parse, mais des dumps
  d'avant restaient dans le dossier de la carte : plus grands que le scan
  AnimeCollection, ils gagnaient la vignette (Zabuza 69 à 72). Le gabarit sort
  de l'espace des faces ; ses octets restent à côté.
*/
describe("retireColekaUltraPlaceholderArt", () => {
  it("moves the template out of the face candidates, keeping its bytes", async () => {
    const root = mkdtempSync(path.join(os.tmpdir(), "uc-placeholder-"));
    vi.stubEnv("PLACARR_DATA_DIR", root);
    try {
      const { retireColekaUltraPlaceholderArt } = await import("./faces");
      const dir = path.join(
        packCardsDir("naruto/ultra-challenge"),
        "fr",
        "uc",
        "0069",
      );
      const { mkdirSync } = await import("node:fs");
      mkdirSync(dir, { recursive: true });
      writeFileSync(path.join(dir, "art.coleka.webp"), "template");
      writeFileSync(path.join(dir, "art.animecollection.jpg"), "real");

      expect(retireColekaUltraPlaceholderArt("0069")).toEqual([
        path.join(dir, "rejected.coleka.webp"),
      ]);
      expect(existsSync(path.join(dir, "art.coleka.webp"))).toBe(false);
      expect(readFileSync(path.join(dir, "rejected.coleka.webp"), "utf8")).toBe(
        "template",
      );
      expect(existsSync(path.join(dir, "art.animecollection.jpg"))).toBe(true);
      // Idempotent: nothing left to retire.
      expect(retireColekaUltraPlaceholderArt("0069")).toEqual([]);
    } finally {
      vi.unstubAllEnvs();
      rmSync(root, { recursive: true, force: true });
    }
  });
});
