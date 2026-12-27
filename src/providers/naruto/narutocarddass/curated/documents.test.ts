import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { classifyPackDocument } from "@/lib/admin/packDocuments";

import {
  CURATED_DOCUMENTS_STAGED_REL,
  loadCarddassCuratedDocuments,
} from "./documents";

const CURATED_DIR = path.dirname(fileURLToPath(import.meta.url));

describe("carddass curated documents", () => {
  let dataDir: string;

  beforeEach(() => {
    dataDir = mkdtempSync(path.join(tmpdir(), "placarr-carddass-docs-"));
    vi.stubEnv("PLACARR_DATA_DIR", dataDir);
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    rmSync(dataDir, { recursive: true, force: true });
  });

  it("lists S5 reconstructed poster face + back as FR checklists", () => {
    const docs = loadCarddassCuratedDocuments();
    const posters = docs.filter((d) =>
      /poster_s5_(face|back)\.png$/i.test(d.localPath ?? ""),
    );
    expect(posters).toHaveLength(2);
    expect(posters.every((d) => d.lang === "fr")).toBe(true);
    expect(posters.every((d) => d.kind === "checklist")).toBe(true);
    expect(posters.map((d) => d.title).sort()).toEqual([
      "Poster Série 5 — dos (starters, 50 cartes)",
      "Poster Série 5 — face (boosters, 92 cartes)",
    ]);
  });

  it("stages curated/documents binaries under sources/curated-documents", async () => {
    const { stageCarddassCuratedDocumentFiles: stage } =
      await import("./documents");
    const report = stage();
    expect(report.staged).toEqual(
      expect.arrayContaining([
        `${CURATED_DOCUMENTS_STAGED_REL}/poster_s5_face.png`,
        `${CURATED_DOCUMENTS_STAGED_REL}/poster_s5_back.png`,
      ]),
    );
    const dest = path.join(
      dataDir,
      "naruto/carddass",
      CURATED_DOCUMENTS_STAGED_REL,
    );
    expect(existsSync(path.join(dest, "poster_s5_face.png"))).toBe(true);
    expect(existsSync(path.join(dest, "poster_s5_back.png"))).toBe(true);
  });

  it("keeps hand-made poster PNGs committed under curated/documents", () => {
    const dir = path.join(CURATED_DIR, "documents");
    const names = readdirSync(dir)
      .filter((n) => n.endsWith(".png"))
      .sort();
    expect(names).toEqual(["poster_s5_back.png", "poster_s5_face.png"]);
  });

  // carddass.fr ne résout plus : sans copie d'archive, la passe documents
  // appelait le domaine mort et la Sync se relançait jusqu'à l'abandon.
  it("fetches every carddass.fr document from its Wayback capture", () => {
    const official = loadCarddassCuratedDocuments().filter((d) =>
      /^https?:\/\/www\.carddass\.fr\//.test(d.url),
    );
    expect(official).toHaveLength(10);
    for (const doc of official) {
      expect(doc.waybackUrl, doc.url).toMatch(
        /^https:\/\/web\.archive\.org\/web\/\d{14}id_\//,
      );
      expect(doc.waybackUrl?.endsWith(doc.url), doc.url).toBe(true);
    }
  });

  it("keeps the ids the documents index already holds", () => {
    const ids = loadCarddassCuratedDocuments()
      .filter((d) => /^https?:\/\/www\.carddass\.fr\//.test(d.url))
      .map((d) => classifyPackDocument(d.url, d).id)
      .sort();
    expect(ids).toEqual([
      "fr-checklist-checklist_naruto_s1",
      "fr-checklist-checklist_naruto_s2",
      "fr-checklist-checklist_naruto_s3",
      "fr-checklist-checklist_naruto_s4",
      "fr-checklist-checklist_naruto_s5",
      "fr-other-faq_generale_naruto",
      "fr-other-faq_jcc_naruto_au_23_juillet_2007",
      "fr-other-mode_d_emploi_logiciel",
      "fr-other-tableaux_pour_jo",
      "fr-rulebook-regles_naruto_sc",
    ]);
  });
});
