import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readPackDocumentsIndex } from "@/lib/admin/packDocuments";

describe("harvestPackDocuments", () => {
  let dataDir: string;

  beforeEach(() => {
    dataDir = mkdtempSync(path.join(tmpdir(), "placarr-docs-"));
    vi.stubEnv("PLACARR_DATA_DIR", dataDir);
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    rmSync(dataDir, { recursive: true, force: true });
  });

  it("downloads public PDFs under documents/{lang}/{kind}/ and keeps URL-only stubs", async () => {
    const { harvestPackDocuments } = await import("./harvestPackDocuments");
    const bytes = Buffer.from(
      "%PDF-1.4\n%\n1 0 obj<<>>endobj\ntrailer<<>>\nstartxref\n0\n%%EOF\n",
    );

    const result = await harvestPackDocuments({
      packId: "pokemon",
      curated: [
        {
          url: "https://assets.pokemon.com/assets/cms2/pdf/trading-card-game/rulebook/swsh10_rulebook_en.pdf",
        },
        {
          url: "https://brand.ravensburger-group.com/d/e1vhRSQ7WeNy",
          download: false,
          kind: "brand",
          lang: "und",
        },
      ],
      fetchBytes: async () => bytes,
    });

    expect(result.fetched).toBe(1);
    expect(result.urlOnly).toBe(1);
    expect(result.failed).toBe(0);

    const index = readPackDocumentsIndex("pokemon");
    expect(index.documents).toHaveLength(2);

    const rulebook = index.documents.find((d) => d.kind === "rulebook");
    expect(rulebook?.relativePath).toBe("en/rulebook/swsh10_rulebook_en.pdf");
    expect(rulebook?.sha256).toBeTruthy();
    expect(rulebook?.bytes).toBe(bytes.byteLength);

    const onDisk = path.join(
      dataDir,
      "pokemon/documents",
      rulebook!.relativePath!,
    );
    expect(readFileSync(onDisk)).toEqual(bytes);

    const brand = index.documents.find((d) => d.kind === "brand");
    expect(brand?.relativePath).toBeNull();
    expect(brand?.fetchedAt).toBeNull();
  });

  it("download:true télécharge une URL sans extension, nommée d'après les octets", async () => {
    const { harvestPackDocuments } = await import("./harvestPackDocuments");
    const jpeg = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46,
    ]);
    const pdf = Buffer.from(
      "%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\nstartxref\n0\n%%EOF\n",
    );
    const bytesFor: Record<string, Buffer> = {
      "https://nos-catalogues-promos-v2.e.leclerc/media/7bf5d612": jpeg,
      "https://media.e.leclerc/LEN/document/Reglement_MARVEL.docx?func=proxy":
        pdf,
    };
    const result = await harvestPackDocuments({
      packId: "leclerc/disney26",
      curated: [
        {
          url: "https://nos-catalogues-promos-v2.e.leclerc/media/7bf5d612",
          download: true,
          kind: "brand",
          lang: "fr",
          title: "Catalogue",
        },
        {
          url: "https://media.e.leclerc/LEN/document/Reglement_MARVEL.docx?func=proxy",
          download: true,
          kind: "other",
          lang: "fr",
        },
      ],
      fetchBytes: async (url) => bytesFor[url]!,
    });
    expect(result).toMatchObject({ fetched: 2, urlOnly: 0, failed: 0 });
    const paths = readPackDocumentsIndex("leclerc/disney26")
      .documents.map((d) => d.relativePath)
      .sort();
    expect(paths).toEqual([
      "fr/brand/7bf5d612.jpg",
      "fr/other/reglement_marvel.pdf",
    ]);

    // Relance : rien à retélécharger.
    const again = await harvestPackDocuments({
      packId: "leclerc/disney26",
      curated: [
        {
          url: "https://nos-catalogues-promos-v2.e.leclerc/media/7bf5d612",
          download: true,
          kind: "brand",
          lang: "fr",
          title: "Catalogue",
        },
      ],
      fetchBytes: async () => {
        throw new Error("réseau interdit");
      },
    });
    expect(again).toMatchObject({ skipped: 1, failed: 0 });
  });

  it("promotes localPath bytes without network", async () => {
    const { writeFileSync, mkdirSync } = await import("node:fs");
    const staging = path.join(dataDir, "pokemon/staging/docs");
    mkdirSync(staging, { recursive: true });
    const src = path.join(staging, "local-checklist.pdf");
    writeFileSync(
      src,
      Buffer.from("%PDF-1.4\nlocal\ntrailer<<>>\nstartxref\n0\n%%EOF\n"),
    );

    const { harvestPackDocuments } = await import("./harvestPackDocuments");
    const result = await harvestPackDocuments({
      packId: "pokemon",
      curated: [
        {
          url: "https://example.test/local-checklist.pdf",
          localPath: "staging/docs/local-checklist.pdf",
          lang: "fr",
          kind: "checklist",
        },
      ],
      fetchBytes: async () => {
        throw new Error("network should not be used");
      },
    });

    expect(result.fetched).toBe(1);
    expect(result.failed).toBe(0);
    const index = readPackDocumentsIndex("pokemon");
    const row = index.documents.find((d) => d.kind === "checklist");
    expect(row?.relativePath).toBe("fr/checklist/local-checklist.pdf");
  });

  it("télécharge à l'adresse quand le fichier local déclaré a disparu", async () => {
    const pdf = Buffer.from(
      "%PDF-1.4\nfrom-cdn\ntrailer<<>>\nstartxref\n0\n%%EOF\n",
    );
    const asked: string[] = [];
    const { harvestPackDocuments } = await import("./harvestPackDocuments");
    const result = await harvestPackDocuments({
      packId: "pokemon",
      curated: [
        {
          url: "https://cdn.example.test/deck-checklist-en",
          localPath: "staging/cdn/deck-checklist-en.pdf",
          lang: "en",
          kind: "checklist",
        },
      ],
      fetchBytes: async (url) => {
        asked.push(url);
        return pdf;
      },
    });

    expect(asked).toEqual(["https://cdn.example.test/deck-checklist-en"]);
    expect(result.fetched).toBe(1);
    expect(result.failed).toBe(0);
  });

  it("reste en échec si l'adresse ne rend pas le PDF attendu (lien de visionneuse)", async () => {
    const { harvestPackDocuments } = await import("./harvestPackDocuments");
    const result = await harvestPackDocuments({
      packId: "pokemon",
      curated: [
        {
          url: "https://drive.example.test/file/d/abc/view",
          localPath: "staging/drive/checklist.pdf",
          lang: "en",
          kind: "checklist",
        },
      ],
      fetchBytes: async () => Buffer.from("<!DOCTYPE html><html>viewer</html>"),
    });

    expect(result.fetched).toBe(0);
    expect(result.failed).toBe(1);
    expect(result.errors.join(" ")).toMatch(
      /localPath missing.*staging\/drive\/checklist\.pdf.*pas rendu un PDF/,
    );
  });

  it("télécharge un lien de partage Google Drive par son lien direct", async () => {
    const pdf = Buffer.from(
      "%PDF-1.4\ndrive\ntrailer<<>>\nstartxref\n0\n%%EOF\n",
    );
    const asked: string[] = [];
    const { harvestPackDocuments } = await import("./harvestPackDocuments");
    const result = await harvestPackDocuments({
      packId: "pokemon",
      curated: [
        {
          url: "https://drive.google.com/file/d/AbC_123-x/view?usp=sharing",
          localPath: "staging/drive/checklist.pdf",
          lang: "en",
          kind: "checklist",
        },
      ],
      fetchBytes: async (url) => {
        asked.push(url);
        return pdf;
      },
    });

    expect(asked).toEqual([
      "https://drive.google.com/uc?export=download&id=AbC_123-x",
    ]);
    expect(result.fetched).toBe(1);
  });

  it("honours download:false even when waybackUrl is set", async () => {
    const { harvestPackDocuments } = await import("./harvestPackDocuments");
    const result = await harvestPackDocuments({
      packId: "pokemon",
      curated: [
        {
          url: "http://example.test/truncated.pdf",
          waybackUrl:
            "https://web.archive.org/web/1id_/http://example.test/truncated.pdf",
          download: false,
          lang: "en",
          kind: "other",
          title: "truncated-only",
        },
      ],
      fetchBytes: async () => {
        throw new Error("network should not be used");
      },
    });
    expect(result.urlOnly).toBe(1);
    expect(result.fetched).toBe(0);
    expect(result.failed).toBe(0);
  });

  it("rejects truncated PDFs and falls back from localPath to waybackUrl", async () => {
    const { writeFileSync, mkdirSync } = await import("node:fs");
    const staging = path.join(dataDir, "pokemon/staging/docs");
    mkdirSync(staging, { recursive: true });
    writeFileSync(
      path.join(staging, "truncated.pdf"),
      Buffer.from("%PDF-1.4\ntruncated-no-eof"),
    );
    const complete = Buffer.from(
      "%PDF-1.4\ncomplete\ntrailer<<>>\nstartxref\n0\n%%EOF\n",
    );

    const { harvestPackDocuments } = await import("./harvestPackDocuments");
    const result = await harvestPackDocuments({
      packId: "pokemon",
      curated: [
        {
          url: "https://example.test/truncated.pdf",
          localPath: "staging/docs/truncated.pdf",
          waybackUrl:
            "https://web.archive.org/web/1id_/https://example.test/truncated.pdf",
          lang: "en",
          kind: "other",
        },
      ],
      fetchBytes: async () => complete,
    });

    expect(result.fetched).toBe(1);
    expect(result.failed).toBe(0);
    const index = readPackDocumentsIndex("pokemon");
    const row = index.documents.find((d) => d.id.includes("truncated"));
    expect(row?.bytes).toBe(complete.byteLength);
    expect(
      readFileSync(path.join(dataDir, "pokemon/documents", row!.relativePath!)),
    ).toEqual(complete);
  });

  it("skips re-download when sha256 matches (idempotent)", async () => {
    const { harvestPackDocuments } = await import("./harvestPackDocuments");
    const bytes = Buffer.from(
      "%PDF-1.4\nagain\ntrailer<<>>\nstartxref\n0\n%%EOF\n",
    );
    let fetches = 0;
    const fetchBytes = async () => {
      fetches += 1;
      return bytes;
    };
    const curated = [
      {
        url: "https://assets.pokemon.com/assets/cms2-fr-fr/pdf/trading-card-game/rulebook/xy01_rulebook_fr.pdf",
      },
    ];

    await harvestPackDocuments({
      packId: "pokemon",
      curated,
      fetchBytes,
    });
    const second = await harvestPackDocuments({
      packId: "pokemon",
      curated,
      fetchBytes,
    });

    expect(fetches).toBe(1);
    expect(second.skipped).toBe(1);
    expect(second.fetched).toBe(0);
  });
});
