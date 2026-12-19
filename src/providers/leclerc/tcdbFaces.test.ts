import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import {
  TCDB_LECLERC_SETS,
  buildTcdbLeclercLedger,
  harvestTcdbLeclercSet,
  installTcdbLeclercFaces,
  parseTcdbGalleryHtml,
  parseTcdbGalleryDump,
  syncTcdbLeclercFaces,
  tcdbLeclercCatalogueNumber,
  writeTcdbLeclercLedger,
} from "./tcdbFaces";
import { readJsonFile } from "@/lib/fs/jsonFile";

const DUMP = [
  "#465306 2019 Leclerc Star Wars: Maîtriser la Force",
  "26504370 1 Luke Skywalker FB",
  "26504457 88 Resistance vs Premiere Ordre FB",
  "26504458 A L'Empereur Palpatine FB",
  "#465307 2019 Leclerc Star Wars: Maîtriser la Force - Sticker Backs",
  "26504618 1 Reste en Équilibre! FB",
  "#454652 2021 E.Leclerc Marvel: Révèle ton Pouvoir",
  "25923967 40 Groot F",
  "",
].join("\n");

describe("parseTcdbGalleryDump", () => {
  it("lit set, cid, numéro TCDB, nom (espaces compris) et faces présentes", () => {
    const sets = parseTcdbGalleryDump(DUMP);
    expect(sets.map((s) => [s.sid, s.cards.length])).toEqual([
      ["465306", 3],
      ["465307", 1],
      ["454652", 1],
    ]);
    expect(sets[0]!.setName).toBe("2019 Leclerc Star Wars: Maîtriser la Force");
    expect(sets[0]!.cards[1]).toEqual({
      cid: "26504457",
      tcdbNumber: "88",
      name: "Resistance vs Premiere Ordre",
      front: true,
      back: true,
    });
    expect(sets[2]!.cards[0]).toMatchObject({ front: true, back: false });
  });

  it("ignore une ligne illisible plutôt que de deviner", () => {
    expect(parseTcdbGalleryDump("#1 x\nnope\n")[0]!.cards).toEqual([]);
  });
});

describe("parseTcdbGalleryHtml", () => {
  it("lit cid, numéro brut, nom et présence recto/verso depuis les vignettes", () => {
    const html = `
      <div class="card">
        <a href="/ViewCard.cfm/sid/465306/cid/26504370/2019-Leclerc-Star-Wars-1-Luke-Skywalker" title="Luke Skywalker">Luke</a>
        <img src="/Images/Cards/Non-Sport/465306/465306-26504370Fr.jpg">
        <img src="/Images/Cards/Non-Sport/465306/465306-26504370Bk.jpg">
      </div>
      <div class="card">
        <a href="/ViewCard.cfm/sid/465306/cid/26504458/2019-Leclerc-Star-Wars-A-L-Empereur-Palpatine" title="L Empereur Palpatine">A</a>
        <img src="/Images/Cards/Non-Sport/465306/465306-26504458Fr.jpg">
        <img src="/Images/Cards/Non-Sport/465306/465306-26504458Bk.jpg">
      </div>
      <div class="card">
        <a href="/ViewCard.cfm/sid/454652/cid/25923967/2021-E-Leclerc-Marvel-40-Groot">Groot</a>
        <img src="/Images/Cards/Non-Sport/454652/454652-25923967Fr.jpg">
      </div>
    `;
    expect(
      parseTcdbGalleryHtml(
        html,
        TCDB_LECLERC_SETS.find((set) => set.sid === "465306")!,
      ),
    ).toEqual([
      {
        cid: "26504370",
        tcdbNumber: "1",
        name: "Luke Skywalker",
        front: true,
        back: true,
      },
      {
        cid: "26504458",
        tcdbNumber: "A",
        name: "L Empereur Palpatine",
        front: true,
        back: true,
      },
    ]);
  });
});

describe("harvestTcdbLeclercSet", () => {
  it("replie grand format vers petit format sous le même nom", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "tcdb-harvest-"));
    const jpegBuffer = await jpeg(175, 240);
    const spec = TCDB_LECLERC_SETS.find((s) => s.sid === "465306")!;
    const page = `
      <a href="/ViewCard.cfm/sid/465306/cid/26504370/2019-Leclerc-Star-Wars-1-Luke-Skywalker" title="Luke Skywalker">Luke</a>
      <img src="/Images/Cards/Non-Sport/465306/465306-26504370Fr.jpg">
      <img src="/Images/Cards/Non-Sport/465306/465306-26504370Bk.jpg">
    `;
    const fetched: string[] = [];
    const report = await harvestTcdbLeclercSet(spec, {
      stagingDir: root,
      maxPages: 2,
      fetchPage: async (url) => {
        fetched.push(url);
        return fetched.length === 1 ? page : "<html></html>";
      },
      fetchImage: async (url) => (url.includes("/Large/") ? null : jpegBuffer),
      sleep: async () => {},
    });

    expect(report.cards).toBe(1);
    expect(report.grand).toBe(0);
    expect(report.small).toBe(2);
    expect(readFileSync(path.join(root, "gallery.txt"), "utf8")).toContain(
      "26504370 1 Luke Skywalker FB",
    );
    expect(existsSync(path.join(root, "images", "465306-26504370Fr.jpg"))).toBe(
      true,
    );
    expect(existsSync(path.join(root, "images", "465306-26504370Bk.jpg"))).toBe(
      true,
    );
  });

  it("retente le grand format sur les fichiers récupérés en petit", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "tcdb-harvest-"));
    const smallJpeg = await jpeg(175, 240);
    const largeJpeg = await jpeg(525, 718);
    const spec = TCDB_LECLERC_SETS.find((s) => s.sid === "465306")!;
    const page = `
      <a href="/ViewCard.cfm/sid/465306/cid/26504370/2019-Leclerc-Star-Wars-1-Luke-Skywalker" title="Luke Skywalker">Luke</a>
      <img src="/Images/Cards/Non-Sport/465306/465306-26504370Fr.jpg">
    `;
    let pageRequests = 0;
    let largeRequests = 0;
    const report = await harvestTcdbLeclercSet(spec, {
      stagingDir: root,
      maxPages: 2,
      fetchPage: async () => {
        pageRequests += 1;
        return pageRequests === 1 ? page : "<html></html>";
      },
      fetchImage: async (url) => {
        if (url.includes("/Large/")) {
          largeRequests += 1;
          return largeRequests === 1 ? null : largeJpeg;
        }
        return smallJpeg;
      },
      sleep: async () => {},
    });

    expect(largeRequests).toBe(2);
    expect(report).toMatchObject({ grand: 1, small: 0, refused: 0 });
    const staged = readFileSync(
      path.join(root, "images", "465306-26504370Fr.jpg"),
    );
    expect((await sharp(staged).metadata()).width).toBe(525);
  });

  it("replaces only the fetched sid and preserves other gallery sets", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "tcdb-harvest-"));
    const galleryPath = path.join(root, "gallery.txt");
    writeFileSync(galleryPath, "#999 old set\n1 1 Old Card FB\n");
    const spec = TCDB_LECLERC_SETS.find((s) => s.sid === "465306")!;
    const page = `
      <a href="/ViewCard.cfm/sid/465306/cid/26504370/2019-Leclerc-Star-Wars-1-Luke-Skywalker">Luke</a>
      <img src="/Images/Cards/Non-Sport/465306/465306-26504370Fr.jpg">
      <img src="/Images/Cards/Non-Sport/465306/465306-26504370Bk.jpg">
    `;
    let pageRequests = 0;
    await harvestTcdbLeclercSet(spec, {
      stagingDir: root,
      maxPages: 2,
      fetchPage: async () => {
        pageRequests += 1;
        return pageRequests === 1 ? page : "<html></html>";
      },
      fetchImage: async () => null,
      sleep: async () => {},
    });

    expect(
      parseTcdbGalleryDump(readFileSync(galleryPath, "utf8")).map((s) => s.sid),
    ).toEqual(["999", "465306"]);
  });

  it("fails closed without replacing the prior dump when the gallery fetch fails", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "tcdb-harvest-"));
    const galleryPath = path.join(root, "gallery.txt");
    const prior = "#465306 retained\n1 1 Existing Card FB\n";
    writeFileSync(galleryPath, prior);
    const spec = TCDB_LECLERC_SETS.find((s) => s.sid === "465306")!;

    await expect(
      harvestTcdbLeclercSet(spec, {
        stagingDir: root,
        fetchPage: async () => null,
        fetchImage: async () => null,
      }),
    ).rejects.toThrow(/gallery fetch failed/i);
    expect(readFileSync(galleryPath, "utf8")).toBe(prior);
  });

  it("reproduces the preserved 928-card gallery dump from fetched pages", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "tcdb-golden-"));
    const expected = readFileSync(
      fileURLToPath(
        new URL("./fixtures/tcdb-gallery.expected.txt", import.meta.url),
      ),
      "utf8",
    );
    const sets = parseTcdbGalleryDump(expected);
    const image = await jpeg(525, 718);

    for (const spec of TCDB_LECLERC_SETS) {
      const set = sets.find((candidate) => candidate.sid === spec.sid)!;
      const pages: string[] = [];
      for (let i = 0; i < set.cards.length; i += 10) {
        pages.push(
          set.cards
            .slice(i, i + 10)
            .map((card) => {
              const nameSlug = card.name
                .split(/\s+/)
                .map(encodeURIComponent)
                .join("-");
              const href = `/ViewCard.cfm/sid/${spec.sid}/cid/${card.cid}/Set-${card.tcdbNumber}-${nameSlug}`;
              return `<a href="${href}" title="${card.name}">${card.tcdbNumber}</a>${card.front ? `<img src="/Images/Cards/Non-Sport/${spec.sid}/${spec.sid}-${card.cid}Fr.jpg">` : ""}${card.back ? `<img src="/Images/Cards/Non-Sport/${spec.sid}/${spec.sid}-${card.cid}Bk.jpg">` : ""}`;
            })
            .join("\n"),
        );
      }

      await harvestTcdbLeclercSet(spec, {
        stagingDir: root,
        maxPages: pages.length + 1,
        fetchPage: async (url) => {
          const pageIndex = Number(url.match(/[?&]PageIndex=(\d+)/)?.[1] ?? 1);
          return pages[pageIndex - 1] ?? "<html></html>";
        },
        fetchImage: async () => image,
        sleep: async () => {},
      });
    }

    expect(readFileSync(path.join(root, "gallery.txt"), "utf8")).toBe(expected);
  });
});

describe("tcdbLeclercCatalogueNumber", () => {
  const sw19 = TCDB_LECLERC_SETS.find((s) => s.sid === "465306")!;
  const sw19Backs = TCDB_LECLERC_SETS.find((s) => s.sid === "465307")!;
  it("numéros imprimés → numéros catalogue (zéros, préfixe, lettres déclarées)", () => {
    expect(tcdbLeclercCatalogueNumber(sw19, "1")).toBe("001");
    expect(tcdbLeclercCatalogueNumber(sw19, "A")).toBe("089");
    expect(tcdbLeclercCatalogueNumber(sw19, "H")).toBe("096");
    expect(tcdbLeclercCatalogueNumber(sw19Backs, "1")).toBe("j01");
    expect(tcdbLeclercCatalogueNumber(sw19, "Z")).toBeNull();
    expect(tcdbLeclercCatalogueNumber(sw19, "0")).toBeNull();
  });

  it("chaque sid TCDB est déclaré une fois, avec sa galerie publique", () => {
    const sids = TCDB_LECLERC_SETS.map((s) => s.sid);
    expect(new Set(sids).size).toBe(sids.length);
    for (const s of TCDB_LECLERC_SETS) {
      expect(s.galleryUrl).toMatch(
        new RegExp(`^https://www\\.tcdb\\.com/Gallery\\.cfm/sid/${s.sid}/`),
      );
    }
  });
});

describe("buildTcdbLeclercLedger", () => {
  it("garde les sets de l'opération, avec un lien ouvrable par carte", () => {
    const ledger = buildTcdbLeclercLedger(
      "sw19",
      parseTcdbGalleryDump(DUMP),
      "2026-11-26T00:00:00.000Z",
    );
    expect(ledger.items.map((i) => i.number)).toEqual([
      "001",
      "088",
      "089",
      "j01",
    ]);
    expect(ledger.items[0]).toEqual({
      sid: "465306",
      cid: "26504370",
      tcdbNumber: "1",
      number: "001",
      name: "Luke Skywalker",
      cardUrl: "https://www.tcdb.com/ViewCard.cfm/sid/465306/cid/26504370",
      frontUrl:
        "https://www.tcdb.com/Images/Large/Non-Sport/465306/465306-26504370Fr.jpg",
      backUrl:
        "https://www.tcdb.com/Images/Large/Non-Sport/465306/465306-26504370Bk.jpg",
    });
    const groot = buildTcdbLeclercLedger(
      "marvel21",
      parseTcdbGalleryDump(DUMP),
      "2026-11-26T00:00:00.000Z",
    ).items[0]!;
    expect(groot.backUrl).toBeNull();
  });
});

async function jpeg(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: "#ccc" },
  })
    .jpeg()
    .toBuffer();
}

describe("installTcdbLeclercFaces", () => {
  it("pose recto candidat + verso par carte, citant la fiche TCDB", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "tcdb-"));
    const dumpPath = path.join(root, "gallery.txt");
    const imagesDir = path.join(root, "images");
    const ledgerPath = path.join(root, "tcdb-sw19-faces.json");
    writeFileSync(dumpPath, DUMP);
    mkdirSync(imagesDir, { recursive: true });
    writeFileSync(
      path.join(imagesDir, "465306-26504370Fr.jpg"),
      await jpeg(525, 718),
    );
    writeFileSync(
      path.join(imagesDir, "465306-26504370Bk.jpg"),
      await jpeg(525, 718),
    );
    // 088 : recto seul en staging ; 089 : rien ; j01 : absent du catalogue.
    writeFileSync(
      path.join(imagesDir, "465306-26504457Fr.jpg"),
      await jpeg(525, 718),
    );

    expect(writeTcdbLeclercLedger("sw19", { dumpPath, ledgerPath })).toEqual({
      items: 4,
    });
    expect(readJsonFile<{ items: unknown[] }>(ledgerPath).items).toHaveLength(
      4,
    );

    const rows = [
      { number: "001", fullName: "Luke Skywalker" },
      { number: "088", fullName: "Résistance VS Premier Ordre" },
      { number: "089", fullName: "L'empereur Palpatine" },
    ];
    const assets: unknown[] = [];
    const installed = await installTcdbLeclercFaces(
      {
        listRowsForLanguage: () => rows,
        writeAssets: (r) => {
          assets.push(...r);
          return { assets: r.length };
        },
        clearBacks: () => ({ cleared: 0 }),
      },
      "sw19",
      {
        ledgerPath,
        imagesDir,
        cardDir: (n) => path.join(root, "cards", n),
      },
    );
    expect(installed).toEqual({
      faces: 2,
      backs: 1,
      stockBacks: 0,
      kept: 0,
      missingImages: ["089"],
      unmatched: ["j01"],
    });
    expect(existsSync(path.join(root, "cards", "001", "art.tcdb.jpg"))).toBe(
      true,
    );
    expect(existsSync(path.join(root, "cards", "001", "back.tcdb.jpg"))).toBe(
      true,
    );
    expect(assets).toEqual([
      {
        printKey: "leclerc:sw19-001",
        lang: "fr",
        art: "art.tcdb.jpg",
        back: "back.tcdb.jpg",
        sourceUrl: "https://www.tcdb.com/ViewCard.cfm/sid/465306/cid/26504370",
      },
      {
        printKey: "leclerc:sw19-088",
        lang: "fr",
        art: "art.tcdb.jpg",
        sourceUrl: "https://www.tcdb.com/ViewCard.cfm/sid/465306/cid/26504457",
      },
    ]);
  });

  it("une face déjà meilleure reste affichée ; le verso TCDB est posé sans toucher la citation de la face", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "tcdb-"));
    const dumpPath = path.join(root, "gallery.txt");
    const imagesDir = path.join(root, "images");
    const ledgerPath = path.join(root, "tcdb-sw19-faces.json");
    writeFileSync(dumpPath, DUMP);
    mkdirSync(imagesDir, { recursive: true });
    writeFileSync(
      path.join(imagesDir, "465306-26504370Fr.jpg"),
      await jpeg(300, 410),
    );
    writeFileSync(
      path.join(imagesDir, "465306-26504370Bk.jpg"),
      await jpeg(300, 410),
    );
    const card = path.join(root, "cards", "001");
    mkdirSync(card, { recursive: true });
    await sharp({
      create: { width: 1200, height: 1640, channels: 3, background: "#eee" },
    })
      .jpeg()
      .toFile(path.join(card, "art.scan.jpg"));
    writeTcdbLeclercLedger("sw19", { dumpPath, ledgerPath });

    const assets: unknown[] = [];
    const installed = await installTcdbLeclercFaces(
      {
        listRowsForLanguage: () => [{ number: "001", fullName: "Luke" }],
        writeAssets: (r) => {
          assets.push(...r);
          return { assets: r.length };
        },
        clearBacks: () => ({ cleared: 0 }),
      },
      "sw19",
      { ledgerPath, imagesDir, cardDir: (n) => path.join(root, "cards", n) },
    );
    expect(installed).toMatchObject({ faces: 0, backs: 1, kept: 1 });
    expect(existsSync(path.join(card, "art.tcdb.jpg"))).toBe(true);
    expect(assets).toEqual([
      {
        printKey: "leclerc:sw19-001",
        lang: "fr",
        back: "back.tcdb.jpg",
      },
    ]);
  });

  it("un verso repris à l'identique sur toute la galerie est le dos du set, pas un dos propre", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "tcdb-"));
    const dumpPath = path.join(root, "gallery.txt");
    const imagesDir = path.join(root, "images");
    const ledgerPath = path.join(root, "tcdb-sw19-faces.json");
    writeFileSync(dumpPath, DUMP);
    mkdirSync(imagesDir, { recursive: true });
    // TCDB sert le même fichier de dos pour chaque carte du set.
    const stock = await jpeg(525, 718);
    for (const cid of ["26504370", "26504457", "26504458"]) {
      writeFileSync(path.join(imagesDir, `465306-${cid}Bk.jpg`), stock);
    }
    // Pose d'une Sync précédente, à retirer.
    const card = path.join(root, "cards", "001");
    mkdirSync(card, { recursive: true });
    writeFileSync(path.join(card, "back.tcdb.jpg"), stock);
    writeTcdbLeclercLedger("sw19", { dumpPath, ledgerPath });

    const assets: unknown[] = [];
    const cleared: unknown[] = [];
    const installed = await installTcdbLeclercFaces(
      {
        listRowsForLanguage: () => [
          { number: "001", fullName: "Luke" },
          { number: "088", fullName: "Résistance" },
        ],
        writeAssets: (r) => {
          assets.push(...r);
          return { assets: r.length };
        },
        clearBacks: (r) => {
          cleared.push(...r);
          return { cleared: r.length };
        },
      },
      "sw19",
      { ledgerPath, imagesDir, cardDir: (n) => path.join(root, "cards", n) },
    );
    expect(installed).toMatchObject({ backs: 0, stockBacks: 2 });
    expect(assets).toEqual([]);
    expect(existsSync(path.join(card, "back.tcdb.jpg"))).toBe(false);
    expect(existsSync(path.join(root, "cards", "088", "back.tcdb.jpg"))).toBe(
      false,
    );
    // Un seul exemplaire, candidat de dos commun dans le dossier du set.
    expect(readFileSync(path.join(root, "cards", "back.tcdb.jpg"))).toEqual(
      stock,
    );
    expect(cleared).toEqual([
      { printKey: "leclerc:sw19-001", lang: "fr", back: "back.tcdb.jpg" },
      { printKey: "leclerc:sw19-088", lang: "fr", back: "back.tcdb.jpg" },
    ]);
  });

  it("un fetch TCDB en échec ne casse pas la Sync : le staging existant est installé", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "tcdb-"));
    const imagesDir = path.join(root, "images");
    mkdirSync(imagesDir, { recursive: true });
    writeFileSync(path.join(root, "gallery.txt"), DUMP);
    writeFileSync(
      path.join(imagesDir, "465306-26504370Fr.jpg"),
      await jpeg(525, 718),
    );
    const assets: unknown[] = [];
    const sync = await syncTcdbLeclercFaces(
      {
        listRowsForLanguage: () => [{ number: "001", fullName: "Luke" }],
        writeAssets: (r) => {
          assets.push(...r);
          return { assets: r.length };
        },
        clearBacks: () => ({ cleared: 0 }),
      },
      "sw19",
      {
        stagingDir: root,
        ledgerPath: path.join(root, "tcdb-sw19-faces.json"),
        cardDir: (n) => path.join(root, "cards", n),
        harvest: async (spec) => {
          throw new Error(`TCDB ${spec.sid} gallery fetch failed at page 1`);
        },
      },
    );
    expect(sync.harvests.map((h) => [h.sid, h.error])).toEqual([
      ["465306", "TCDB 465306 gallery fetch failed at page 1"],
      ["465307", "TCDB 465307 gallery fetch failed at page 1"],
    ]);
    expect(sync.ledger).toEqual({ items: 4 });
    expect(sync.installed).toMatchObject({ faces: 1 });
    expect(readFileSync(path.join(root, "gallery.txt"), "utf8")).toBe(DUMP);
    expect(assets).toHaveLength(1);
  });

  it("sans ledger : rien", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "tcdb-"));
    expect(
      await installTcdbLeclercFaces(
        {
          listRowsForLanguage: () => [],
          writeAssets: () => ({ assets: 0 }),
          clearBacks: () => ({ cleared: 0 }),
        },
        "sw19",
        {
          ledgerPath: path.join(root, "none.json"),
          imagesDir: root,
          cardDir: (n) => path.join(root, n),
        },
      ),
    ).toEqual({
      faces: 0,
      backs: 0,
      stockBacks: 0,
      kept: 0,
      missingImages: [],
      unmatched: [],
    });
  });
});

describe("parseTcdbGalleryHtml — galerie du 2026-12-19", () => {
  it("garde le nom entier quand le slug porte une apostrophe, accents compris", () => {
    const spec = TCDB_LECLERC_SETS.find((set) => set.sid === "470099")!;
    const href =
      "/ViewCard.cfm/sid/470099/cid/26748380/2020-Leclerc-Marvel-Deviens-un-H-ros-1-Bienvenue-dans-L'Univers-Marvel!";
    const html = `<table>
      <tr bgcolor="#F7F9F9"><td colspan="2"><h3 class="site" align="center"><a href="${href}" style="text-decoration:none">1</a> - Bienvenue dans L'Univers Marvel! <font size="2"><em></em></font> </h3> <div align="center"><em>Gamora</em></div><br></td></tr>
      <tr bgcolor="#F7F9F9"><td colspan="2"><div class="row"><div class="col-sm-6"><div align="center"> <a href="${href}" style="text-decoration:none"><img loading="lazy" class="img-fluid bshadow" src="/Images/Cards/Non-Sport/470099/470099-26748380Fr.jpg" alt="2020 Leclerc Marvel: Deviens un Héros #1 Bienvenue dans L'Univers Marvel! Front"></a></div></div><div class="col-sm-6"><div align="center"><a href="${href}"><img src="/Images/Cards/Non-Sport/470099/470099-26748380Bk.jpg" alt="Back"></a></div></div></div></td></tr>
    </table>`;
    expect(parseTcdbGalleryHtml(html, spec)).toEqual([
      {
        cid: "26748380",
        tcdbNumber: "1",
        name: "Bienvenue dans L'Univers Marvel!",
        front: true,
        back: true,
      },
    ]);
  });
});
