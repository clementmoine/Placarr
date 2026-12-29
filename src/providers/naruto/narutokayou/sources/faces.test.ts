import { afterEach, describe, expect, it, vi } from "vitest";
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
import sharp from "sharp";
import {
  enrichChecklistWithOfficialFaces,
  harvestKayouFaces,
  installKayouFaces,
  kayouFacesContentHash,
  uprightKayouHorizontalScan,
} from "./faces";
import { packCardDir } from "@/lib/packPaths";
import type { KayouChecklist } from "../identity";
import { listKayouLenticularPlayroomSamples } from "../playroomSamples";
import type { KayouOfficialCatalog } from "./crawl";
import {
  packCatalogIngestLedgerPath,
  writeCatalogIngestLedger,
  emptyCatalogIngestLedger,
} from "@/providers/shared/catalogIngestLedger";
import { NARUTO_KAYOU_PACK_ID } from "../pack";

const { downloadCardFaceBytes } = vi.hoisted(() => ({
  downloadCardFaceBytes: vi.fn<() => Promise<Buffer | null>>(),
}));
vi.mock(
  "@/providers/shared/cardCatalogue/faceInstall",
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    downloadCardFaceBytes,
  }),
);

// —— kayouOfficialFaces ——
{
  describe("enrichChecklistWithOfficialFaces", () => {
    it("prefers official landscape fronts for wedding ◇MR rows", () => {
      const checklist: KayouChecklist = {
        source: "test",
        url: "https://example/",
        sets: [
          {
            slug: "ninjaageboxn",
            code: "ninjaageboxn",
            label: "N",
            url: "https://example/",
            cards: [
              {
                printed: "NR-CC-MR-001S",
                number: "cc.mr.001s",
                name: "Naruto Uzumaki",
                rarity: "CC-MR",
                faceUrl:
                  "https://capsulecorpgear.com/wp-content/uploads/CC-MR-P001-H-yoccg.jpg",
                faceSource: "capsulecorpgear",
              },
            ],
          },
        ],
      };
      const catalog = {
        source: "test",
        ipId: "ip",
        observed: "",
        crawledAt: "",
        contentHash: "",
        previousHash: null,
        changed: false,
        series: [
          {
            seriesId: "series-x",
            seriesTypeName: "",
            seriesTypeDescription: "",
            productSpecs: {},
            sectionEyebrow: "",
            sectionTitle: "",
            url: "",
            cards: [
              {
                idCode: "NRCCNA-◇MR-001",
                name: "Happy Wedding",
                rarity: "◇MR",
                frontImage:
                  "https://static-sg.kayouofficial.com/wedding-001.png",
                frontWidth: 1028,
                frontHeight: 733,
                backImage: "https://cdn.example/back.png",
              },
            ],
          },
        ],
      } satisfies KayouOfficialCatalog;

      const out = enrichChecklistWithOfficialFaces(checklist, catalog);
      const card = out.sets[0]!.cards[0]!;
      expect(card.faceUrl).toContain("kayouofficial.com");
      expect(card.faceSource).toBe("kayouofficial");
      expect(card.faceUrlAlternates).toContain(
        "https://capsulecorpgear.com/wp-content/uploads/CC-MR-P001-H-yoccg.jpg",
      );
    });
  });
}

{
  const NINJA_AGE: KayouChecklist = {
    source: "test",
    url: "https://example/",
    sets: [
      {
        slug: "ninjaagebox",
        code: "ninjaagebox",
        label: "Ninja Age",
        url: "https://example/",
        cards: [
          {
            printed: "CC-XR-001PL5",
            number: "cc.xr.001pl5",
            name: "Naruto Uzumaki",
            rarity: "CC-XR",
          },
        ],
      },
      {
        slug: "ninjaageboxn",
        code: "ninjaageboxn",
        label: "Ninja Age N",
        url: "https://example/",
        cards: [
          {
            printed: "CC-MR-001S",
            number: "cc.mr.001s",
            name: "Naruto Uzumaki",
            rarity: "CC-MR",
          },
        ],
      },
    ],
  };
  const official = (idCode: string, name = "Ninja") => ({
    idCode,
    name,
    rarity: idCode.split("-")[1]!,
    frontImage: `https://static-sg.kayouofficial.com/${encodeURIComponent(idCode)}.png`,
    backImage: "https://static-sg.kayouofficial.com/back.png",
  });
  const catalogOf = (
    cards: ReturnType<typeof official>[],
  ): KayouOfficialCatalog => ({
    source: "test",
    ipId: "ip",
    observed: "",
    crawledAt: "",
    contentHash: "",
    previousHash: null,
    changed: false,
    series: [
      {
        seriesId: "series-x",
        seriesTypeName: "",
        seriesTypeDescription: "",
        productSpecs: {},
        sectionEyebrow: "",
        sectionTitle: "",
        url: "",
        cards,
      },
    ],
  });

  describe("cartes Ninja Age que seul le site officiel connaît", () => {
    it("les ajoute au coffret sans doubler celles des autres listes", () => {
      const out = enrichChecklistWithOfficialFaces(
        NINJA_AGE,
        catalogOf([
          official("NRCCNA-MR-006"),
          official("NRCCNA-SP-007", "Naruto\nUzumaki"),
          official("NRCCNA-◇MR-001"),
        ]),
      );
      const [box, special] = out.sets;
      expect(box!.cards.map((card) => card.number)).toEqual([
        "cc.xr.001pl5",
        "cc.mr.006",
        "cc.sp.007",
      ]);
      expect(box!.cards[2]).toMatchObject({
        name: "Naruto Uzumaki",
        rarity: "SP",
        faceSource: "kayouofficial",
      });
      expect(special!.cards).toHaveLength(1);
    });

    it("donne à la XR brillante sa propre image, pas celle de la XR simple", () => {
      const out = enrichChecklistWithOfficialFaces(
        NINJA_AGE,
        catalogOf([official("NRCCNA-◇XR-001"), official("NRCCNA-XR-001L5")]),
      );
      expect(out.sets[0]!.cards[0]!.faceUrl).toBe(
        official("NRCCNA-◇XR-001").frontImage,
      );
    });
  });
}

// —— narutocardsFaces ——
{
  describe("uprightKayouHorizontalScan", () => {
    it("leaves CapsuleCorp -H- portrait buffers untouched (CSS landscapePrint)", async () => {
      const buf = Buffer.from("fake-jpeg");
      const out = await uprightKayouHorizontalScan(
        buf,
        "https://capsulecorpgear.com/wp-content/uploads/CC-MR-P001-H-yoccg.jpg",
      );
      expect(out).toBe(buf);
    });
  });

  describe("kayouFacesContentHash / harvest skip", () => {
    const roots: string[] = [];
    afterEach(() => {
      downloadCardFaceBytes.mockReset();
      for (const root of roots.splice(0)) {
        rmSync(root, { recursive: true, force: true });
      }
      vi.unstubAllEnvs();
    });

    const miniChecklist: KayouChecklist = {
      source: "test",
      url: "https://example/",
      sets: [
        {
          slug: "s1",
          code: "s1",
          label: "S1",
          url: "https://example/",
          cards: [
            {
              printed: "001",
              number: "001",
              name: "Naruto",
              rarity: "C",
              faceUrl: "https://example/1.webp",
            },
          ],
        },
      ],
    };

    it("is stable for equal checklists", () => {
      const a = kayouFacesContentHash(miniChecklist);
      const b = kayouFacesContentHash(miniChecklist);
      expect(a).toBe(b);
      expect(a).toMatch(/^[a-f0-9]{64}$/);
    });

    it("harvestKayouFaces skips when ingest ledger is fresh", async () => {
      const root = mkdtempSync(path.join(os.tmpdir(), "kayou-fresh-"));
      roots.push(root);
      vi.stubEnv("PLACARR_DATA_DIR", root);
      const contentHash = kayouFacesContentHash(miniChecklist);
      const ledgerPath = packCatalogIngestLedgerPath(NARUTO_KAYOU_PACK_ID);
      mkdirSync(path.dirname(ledgerPath), { recursive: true });
      const ledger = emptyCatalogIngestLedger();
      ledger.entries["kayou:kayou-faces"] = {
        artefactId: "kayou:kayou-faces",
        contentHash,
        promotedAt: "2026-01-01T00:00:00.000Z",
      };
      writeCatalogIngestLedger(ledgerPath, ledger);

      const out = await harvestKayouFaces({ checklist: miniChecklist });
      expect(out.skippedFresh).toBe(true);
      expect(out.skip).toBe(1);
      expect(out.ok).toBe(0);
    });

    describe("face en attente venue d'une autre adresse", () => {
      const setup = () => {
        const root = mkdtempSync(path.join(os.tmpdir(), "kayou-moved-"));
        roots.push(root);
        vi.stubEnv("PLACARR_DATA_DIR", path.join(root, "data"));
        const stagingDir = path.join(root, "staging");
        mkdirSync(stagingDir, { recursive: true });
        const staged = path.join(stagingDir, "s1-001.webp");
        writeFileSync(staged, "ancienne image");
        return { stagingDir, staged };
      };
      const harvest = (stagingDir: string, installed: string | null) =>
        harvestKayouFaces({
          checklist: miniChecklist,
          stagingDir,
          delayMs: 0,
          installedSourceUrl: () => installed,
        });

      it("est relue quand la source préférée a changé", async () => {
        const { stagingDir, staged } = setup();
        downloadCardFaceBytes.mockResolvedValueOnce(
          await sharp({
            create: {
              width: 40,
              height: 56,
              channels: 3,
              background: "#c00",
            },
          })
            .png()
            .toBuffer(),
        );
        const out = await harvest(stagingDir, "https://ancien.example/1.webp");
        expect(out.ok).toBe(1);
        expect(downloadCardFaceBytes).toHaveBeenCalledWith(
          "https://example/1.webp",
          expect.anything(),
        );
        expect(readFileSync(staged).toString()).not.toBe("ancienne image");
      });

      it("n'est pas étiquetée du nom de la nouvelle source si la lecture échoue", async () => {
        const { stagingDir, staged } = setup();
        downloadCardFaceBytes.mockResolvedValue(null);
        const out = await harvest(stagingDir, "https://ancien.example/1.webp");
        expect(out.fail).toBe(1);
        expect(existsSync(staged)).toBe(false);
      });

      it("est gardée quand l'adresse n'a pas bougé ou n'est pas connue", async () => {
        for (const installed of ["https://example/1.webp", null]) {
          const { stagingDir, staged } = setup();
          const out = await harvest(stagingDir, installed);
          expect(out.skip).toBe(1);
          expect(readFileSync(staged).toString()).toBe("ancienne image");
        }
      });
    });
  });
}

// —— playroomSamples ——
{
  describe("kayou playroom lenticular samples", () => {
    it("ships one face per lenticular family when the catalogue is installed", () => {
      const samples = listKayouLenticularPlayroomSamples();
      expect(samples.map((row) => row.variant)).toEqual([
        "hr-2x2",
        "hr-3x2",
        "hr-3x1",
        "hr-2x1",
        "bp",
        "mr",
        "holo",
      ]);
      for (const sample of samples) {
        expect(sample.imageUrl).toMatch(/^\/assets\/naruto\/kayou\//);
        expect(sample.foilMaskUrl).toContain("full_foil_mask.webp");
      }
      const byVariant = Object.fromEntries(samples.map((s) => [s.variant, s]));
      expect(byVariant["hr-2x2"]?.name).toBe("Sasuke & Naruto");
      expect(byVariant["hr-3x2"]?.printKey).toBe(
        "kayou:smritiheavenscrolls1-nrss.hr.005",
      );
      expect(byVariant["hr-3x1"]?.name).toBe("Ichiraku Ramen");
      expect(byVariant["hr-2x1"]?.name).toBe("Boruto Uzumaki");
    });
  });
}

// —— installKayouFaces ——
{
  describe("installKayouFaces", () => {
    let prevDataDir: string | undefined;
    afterEach(() => {
      if (prevDataDir === undefined) delete process.env.PLACARR_DATA_DIR;
      else process.env.PLACARR_DATA_DIR = prevDataDir;
    });

    it("installs faces in the lang-first card dir the app and probes read", () => {
      // 2026-11-22 : les faces partaient dans `cards/<set>/<lang>/` (ordre
      // d'avant b50d4220) ; le marquage lenticulaire et l'app lisent
      // `cards/<lang>/<set>/` (`packCardDir`) — t4w3 HR 084 perdait sa grille.
      prevDataDir = process.env.PLACARR_DATA_DIR;
      const root = mkdtempSync(path.join(os.tmpdir(), "kayou-faces-install-"));
      process.env.PLACARR_DATA_DIR = path.join(root, "data");
      const staging = path.join(root, "staging");
      mkdirSync(staging, { recursive: true });
      writeFileSync(path.join(staging, "t4w3-nr.hr.084.webp"), "webp");
      const written: { printKey: string; art: string }[] = [];
      const index = {
        writeAssets: (rows: { printKey: string; art: string }[]) =>
          written.push(...rows),
      } as unknown as Parameters<typeof installKayouFaces>[0];

      const out = installKayouFaces(index, {
        stagingDir: staging,
        lang: "en",
        force: true,
        checklist: {
          source: "test",
          url: "https://example/",
          sets: [
            {
              slug: "t4w3",
              code: "t4w3",
              label: "T4W3",
              url: "https://example/",
              cards: [
                {
                  printed: "NR-HR-084",
                  number: "nr.hr.084",
                  name: "Hinata & Naruto",
                  rarity: "HR",
                  faceUrl:
                    "https://narutopia.fr/wp-content/uploads/2023/08/HR-84.webp",
                },
              ],
            },
          ],
        },
      });

      expect(out.faces).toBe(1);
      const art = written[0]!.art;
      expect(
        existsSync(
          packCardDir(NARUTO_KAYOU_PACK_ID, {
            set: "t4w3",
            lang: "en",
            card: "nr.hr.084",
          }) + `/${art}`,
        ),
      ).toBe(true);
      rmSync(root, { recursive: true, force: true });
    });
  });
}
